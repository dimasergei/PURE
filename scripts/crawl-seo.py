#!/usr/bin/env python3
"""Anonymous full-site HTTP crawl. Requires Python 3.10+ and lxml (pip install lxml).

Run: python scripts/crawl-seo.py https://getpurelabs.com --report crawl.json --strict
For a local release server supply --canonical-origin https://getpurelabs.com.
Only same-site public GET requests are issued. No forms or account operations are submitted.
The separate crawl-rendered-storefront.py checks JavaScript and browser behavior.
"""
import argparse
import collections
import concurrent.futures
import datetime
import gzip
import hashlib
import json
import math
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from pathlib import Path

from lxml import html

AGENT = 'PURE-Release-Crawl/1.0'
PRIVATE = re.compile(r'^/(?:api(?:/|$)|admin[-/]|__pure_design/|account(?:/|$)|my-account(?:/|$)|track-order(?:/|$)|checkout(?:/|$)|pay(?:[./]|$)|cart(?:/|$))')
PRIVATE_PROBES = {'/my-account', '/track-order', '/checkout', '/cart'}
FILE = re.compile(r'\.(?:png|svg|jpe?g|webp|gif|avif|ico|mp4|webm|woff2?|ttf|js|m?js|css|pdf|csv|json|xml|txt|zip|webmanifest)$', re.I)
CSS_URL = re.compile(r"""url\(\s*["']?([^#'")]+?)["']?\s*\)|@import\s+["']([^"']+)["']""", re.I)
CONTROLS = {'/product/cjc-1295-dac?size=5mg', '/search?q=bpc', '/collections/finished-cosmetics', *PRIVATE_PROBES}
HEADER_NAMES = ['Content-Type', 'Content-Encoding', 'Vary', 'Cache-Control', 'X-Robots-Tag']
SITEMAP_NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
LANG_NS = '{http://www.w3.org/1999/xhtml}'
REDIRECT_PROBES = {'/shop/', '/local/', '/about/', '/coas/', '/product/bpc-157/', '/collections/peptide-blends/', '/collections/peptide-blends.html'}
PARAM_NOINDEX = {'q', 'query', 'search', 'sort', 'category', 'product', 'size', 'topic', 'tag', 'filter'}
MIMES = {'.js': ('application/javascript', 'text/javascript'), '.css': ('text/css',),
         '.png': ('image/png',), '.svg': ('image/svg+xml',), '.webp': ('image/webp',),
         '.woff2': ('font/woff2', 'application/font-woff2'), '.pdf': ('application/pdf',),
         '.mp4': ('video/mp4',), '.xml': ('text/xml', 'application/xml', 'application/rss+xml')}


def clean(value):
    return ' '.join(unicodedata.normalize('NFKC', value).split())


def normalized(value):
    return clean(value).casefold()


def origin_of(url):
    u = urllib.parse.urlsplit(url)
    return f'{u.scheme}://{u.netloc}'


def path_of(url):
    u = urllib.parse.urlsplit(url)
    return (u.path or '/') + (('?' + u.query) if u.query else '')


def linked_url(base, value):
    if not value or value.strip().startswith('#'):
        return None
    u = urllib.parse.urlsplit(urllib.parse.urljoin(base, value.strip()))
    if u.scheme not in ('https', 'http') or not u.hostname or u.username or u.password:
        return None
    return u._replace(fragment='').geturl()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Reader:
    def __init__(self, origin, canonical, workers):
        self.origin = origin
        self.canonical = canonical
        self.workers = workers
        self.origins = {origin, canonical}
        self.failures = []
        self.meta = {}
        self.last_modified = {}

    def internal(self, url):
        return origin_of(url) in self.origins

    def get(self, path):
        url = self.origin + path
        hops = []
        opener = urllib.request.build_opener(NoRedirect)
        for _ in range(8):
            req = urllib.request.Request(url, headers={'User-Agent': AGENT, 'Accept-Encoding': 'gzip'})
            for attempt in range(3):
                try:
                    try:
                        response = opener.open(req, timeout=25)
                    except urllib.error.HTTPError as exc:
                        response = exc
                    with response:
                        wire = response.read()
                        headers = {key: response.headers[key] for key in HEADER_NAMES if response.headers[key]}
                        status = response.status
                        location = response.headers.get('Location')
                    if status not in {429, 502, 503, 504} or attempt == 2:
                        break
                except (OSError, ValueError, EOFError):
                    if attempt == 2:
                        return self.record(path, 0, url, hops, {}, b'', 0)
                time.sleep(0.35 * (attempt + 1))
            if 300 <= status < 400 and location:
                target = linked_url(url, location)
                hops.append({'status': status, 'target': target, 'fragment': urllib.parse.urlsplit(location).fragment})
                if not target or not self.internal(target) or any(x['target'] == target for x in hops[:-1]):
                    return self.record(path, status, url, hops, headers, b'', 0)
                if PRIVATE.match(path_of(target)) and path_of(target) not in PRIVATE_PROBES:
                    return self.record(path, status, url, hops, headers, b'', 0)
                url = self.origin + path_of(target)
                continue
            body = gzip.decompress(wire) if headers.get('Content-Encoding') == 'gzip' else wire
            return self.record(path, status, url, hops, headers, body, len(wire))
        return self.record(path, 0, url, hops, {}, b'', 0)

    def record(self, path, status, url, hops, headers, body, wire):
        info = {'status': status, 'final': path_of(url), 'redirects': hops, 'headers': headers,
                'wireBytes': wire, 'decodedBytes': len(body)}
        self.meta[path] = info
        return path, info, body

    def batch(self, paths):
        with concurrent.futures.ThreadPoolExecutor(max_workers=self.workers) as pool:
            yield from pool.map(self.get, sorted(paths))

    def issue(self, code, path, detail=''):
        self.failures.append({'code': code, 'url': path, 'detail': detail})


def read_sitemaps(reader, robots):
    pending = list(robots.site_maps() or [])
    if not pending:
        reader.issue('robots-missing-sitemap', '/robots.txt')
        pending = [reader.canonical + '/sitemap.xml']
    seen = set()
    pages = {}
    while pending:
        url = pending.pop()
        if not reader.internal(url):
            reader.issue('external-sitemap', '/robots.txt', url)
            continue
        path = path_of(url)
        if path in seen:
            continue
        seen.add(path)
        _, meta, data = reader.get(path)
        if meta['status'] != 200 or meta['redirects']:
            reader.issue('sitemap-http', path, meta['status'])
            continue
        try:
            root = ET.fromstring(data)
        except ET.ParseError:
            reader.issue('sitemap-xml', path)
            continue
        if root.tag == SITEMAP_NS + 'sitemapindex':
            pending += [node.text for node in root.findall('.//' + SITEMAP_NS + 'loc') if node.text]
            continue
        if root.tag != SITEMAP_NS + 'urlset':
            reader.issue('sitemap-root', path, root.tag)
            continue
        for entry in root.findall(SITEMAP_NS + 'url'):
            location = entry.findtext(SITEMAP_NS + 'loc') or ''
            if origin_of(location) != reader.canonical or '?' in location or '#' in location:
                reader.issue('sitemap-location', path, location)
                continue
            route = path_of(location)
            if route in pages:
                reader.issue('sitemap-duplicate', route)
            last_modified = entry.findtext(SITEMAP_NS + 'lastmod')
            if last_modified is not None:
                try:
                    value = last_modified.strip()
                    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}(?:T.+)?', value):
                        raise ValueError('Invalid sitemap date')
                    when = datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
                    if when.date() > datetime.datetime.now(datetime.timezone.utc).date():
                        raise ValueError('Future sitemap date')
                    reader.last_modified[route] = value
                except ValueError:
                    reader.issue('sitemap-lastmod-invalid', route, last_modified)
            pages[route] = {(node.get('hreflang'), node.get('href')) for node in entry.findall(LANG_NS + 'link') if node.get('rel') == 'alternate'}
    return pages, sorted(seen)


def jsonld(reader, route, document):
    types = collections.Counter()

    def walk(node):
        if isinstance(node, list):
            for item in node:
                walk(item)
            return
        if not isinstance(node, dict):
            return
        names = node.get('@type', [])
        names = names if isinstance(names, list) else [names]
        for name in names:
            if not isinstance(name, str):
                reader.issue('schema-type', route)
                continue
            types[name] += 1
        if 'BreadcrumbList' in names:
            items = node.get('itemListElement')
            if not isinstance(items, list) or not items or any(not isinstance(item, dict) or item.get('position') != i or not item.get('name') or (i < len(items) and not item.get('item')) for i, item in enumerate(items, 1)):
                reader.issue('schema-breadcrumb', route)
        if 'FAQPage' in names:
            questions = node.get('mainEntity')
            if not isinstance(questions, list):
                questions = [questions]
            if not questions or any(not isinstance(q, dict) or q.get('@type') != 'Question' or not q.get('name') or not isinstance(q.get('acceptedAnswer'), dict) or not q['acceptedAnswer'].get('text') for q in questions):
                reader.issue('schema-faq', route)
        # Linked list entries can identify articles by name without republishing their fields.
        if 'Article' in names and node.get('url') == reader.canonical + route:
            if not node.get('headline'):
                reader.issue('schema-article-headline', route)
            if 'breadcrumb' in node and 'WebPage' not in names:
                reader.issue('schema-breadcrumb-on-article', route)
        if 'Product' in names and (not node.get('name') or not node.get('sku') or not node.get('offers')):
            reader.issue('schema-product', route)
        if 'Offer' in names:
            try:
                price = float(node['price'])
                if not math.isfinite(price) or price < 0 or not re.fullmatch('[A-Z]{3}', node.get('priceCurrency', '')):
                    raise ValueError
            except (TypeError, KeyError, ValueError):
                reader.issue('schema-offer', route)
        if 'AggregateRating' in names and not (node.get('reviewCount') or node.get('ratingCount')):
            reader.issue('schema-rating-count', route)
        for item in node.values():
            if isinstance(item, (dict, list)):
                walk(item)

    for script in document.xpath('//script[@type="application/ld+json"]'):
        try:
            data = json.loads(script.text or '')
        except ValueError:
            reader.issue('schema-json', route)
            continue
        nodes = data if isinstance(data, list) else [data]
        for item in nodes:
            if not isinstance(item, dict) or not item.get('@context') or not (item.get('@type') or item.get('@graph')):
                reader.issue('schema-context-or-node', route)
        walk(data)
    return dict(types)


def extract(reader, path, body, indexable):
    document = html.fromstring(body, parser=html.HTMLParser(encoding='utf-8'))
    base = reader.canonical + path
    links, assets, external, annexes, external_assets = set(), set(), set(), set(), set()
    anchors = set()
    for a in document.xpath('//a[@href]'):
        href = a.get('href')
        target, fragment = urllib.parse.urldefrag(urllib.parse.urljoin(base, href))
        if fragment and reader.internal(target) and not fragment.startswith(':~:text='):
            anchors.add((path_of(target).partition('?')[0], urllib.parse.unquote(fragment)))
        url = linked_url(base, href)
        if not url:
            continue
        if not reader.internal(url):
            external.add(url)
        elif FILE.search(urllib.parse.urlsplit(url).path) or path_of(url).startswith('/downloads/'):
            assets.add(path_of(url))
            annexes.add(path_of(url))
        else:
            links.add(path_of(url))

    def add_asset(source):
        absolute = linked_url(base, source)
        if absolute and reader.internal(absolute):
            assets.add(path_of(absolute))
        elif absolute:
            external_assets.add(absolute)

    for source in document.xpath('//script/@src|//img/@src|//source/@src|//video/@src|//video/@poster|//audio/@src'):
        add_asset(source)
    for link in document.xpath('//link[@href]'):
        rel = set(link.get('rel', '').lower().split())
        if rel & {'stylesheet', 'preload', 'icon', 'apple-touch-icon', 'manifest'} or link.get('type') == 'application/rss+xml':
            add_asset(link.get('href'))
    for source in document.xpath('//*[@srcset]/@srcset|//*[@imagesrcset]/@imagesrcset'):
        for item in source.split(','):
            if item.strip():
                add_asset(item.split()[0])
    for content in document.xpath('//meta[@property="og:image"]/@content|//meta[@name="twitter:image"]/@content'):
        add_asset(content)
    for css in document.xpath('//*[@style]/@style|//style/text()'):
        for match in CSS_URL.finditer(css):
            add_asset(match.group(1) or match.group(2))
    robots = ','.join(document.xpath('//meta[@name="robots" or @name="googlebot"]/@content') + [reader.meta[path]['headers'].get('X-Robots-Tag', '')]).lower()
    can = document.xpath('//link[@rel="canonical"]/@href')
    alternates = {(link.get('hreflang'), link.get('href')) for link in document.xpath('//link[@hreflang][@rel="alternate"]')}
    summary = {'canonical': can, 'robots': robots, 'lang': document.get('lang'), 'alternates': sorted(alternates)}
    report_links = document.xpath('//*[@data-pure-report]//a/@href')
    report_images = document.xpath('//*[@data-pure-report]//img/@src')
    summary['linkedReportSheets'] = sum(bool(re.search(r'\.(?:jpe?g|png|webp)$', urllib.parse.urlsplit(href).path, re.I)) for href in report_links)
    summary['embeddedReportSheets'] = len(report_images)
    ids = set(document.xpath('//*[@id]/@id|//a[@name]/@name'))
    if indexable:
        duplicates = [value for value, count in collections.Counter(document.xpath('//*[@id and not(ancestor::template)]/@id')).items() if count > 1]
        if duplicates:
            reader.issue('duplicate-dom-ids', path, sorted(duplicates))
        social = {}
        for field in ('og:locale', 'og:title', 'og:description', 'og:url', 'og:image', 'twitter:title', 'twitter:description', 'twitter:image'):
            values = document.xpath('//head/meta[@name=$key or @property=$key]/@content', key=field)
            if len(values) != 1 or not values[0].strip():
                reader.issue('missing-or-duplicate-social', path, field)
            social[field] = values[0].strip() if values else ''
        summary['social'] = social
        if social['og:url'] != reader.canonical + path:
            reader.issue('social-canonical', path, social['og:url'])
        if '-' in (summary['lang'] or '') and summary['lang'].replace('-', '_').lower() != social['og:locale'].lower():
            reader.issue('social-locale-mismatch', path, social['og:locale'])
        titles = document.xpath('//head/title')
        desc = document.xpath('//meta[@name="description"]/@content')
        headings = document.xpath('//h1')
        for name, values in [('title', [n.text_content() for n in titles]), ('description', desc), ('h1', [n.text_content() for n in headings])]:
            summary[name] = clean(values[0]) if values else ''
            if len(values) != 1 or not summary[name]:
                reader.issue(name + '-missing-or-multiple', path, len(values))
        for name in ('og:title', 'twitter:title'):
            if clean(social[name]) != summary['title']:
                reader.issue('social-title-mismatch', path, name)
        for name in ('og:description', 'twitter:description'):
            if clean(social[name]) != summary['description']:
                reader.issue('social-description-mismatch', path, name)
        main = document.xpath('//main')
        if len(main) != 1:
            reader.issue('main-missing-or-multiple', path, len(main))
        summary['schemaTypes'] = jsonld(reader, path, document)
        if not summary['schemaTypes']:
            reader.issue('schema-missing', path)
        for node in document.xpath('//script|//style|//nav|//template|//noscript'):
            node.drop_tree()
        text = clean(' '.join(main[0].itertext())) if main else ''
        summary['mainWords'] = len(text.split())
        summary['mainTextBytes'] = len(text.encode())
        summary['mainContentHash'] = hashlib.sha256(normalized(text).encode()).hexdigest()
        summary['mainTextHtmlRatio'] = round(summary['mainTextBytes'] / len(body), 4) if body else 0
    return summary, links, assets, external, annexes, external_assets, anchors, ids


def depth_from_home(graph):
    depth = {'/': 0}
    queue = collections.deque(['/'])
    while queue:
        route = queue.popleft()
        for target in graph.get(route, []):
            target = target.partition('?')[0]
            if target not in depth:
                depth[target] = depth[route] + 1
                queue.append(target)
    return depth


def static_redirects(routing):
    """Literal first-party rules can be verified against their actual HTTP first hop."""
    if not routing:
        return {}
    redirects = {}
    for rule in json.loads(routing.read_text()).get('redirects', []):
        source, destination = rule['source'], rule['destination']
        if not source.startswith('/') or not destination.startswith('/'):
            continue
        if any(c in source + destination for c in (':', '*', '(', ')')) or PRIVATE.match(source) or PRIVATE.match(destination):
            continue
        if rule.get('has') or rule.get('missing'):
            continue
        redirects[source] = (destination, rule.get('statusCode', 308 if rule.get('permanent') else 307))
    return redirects


def run(args):
    reader = Reader(args.origin.rstrip('/'), args.canonical_origin.rstrip('/'), args.workers)
    _, robots_meta, robot_data = reader.get('/robots.txt')
    robots = urllib.robotparser.RobotFileParser()
    robots.parse(robot_data.decode('utf-8', 'replace').splitlines())
    if robots_meta['status'] != 200:
        reader.issue('robots-http', '/robots.txt', robots_meta['status'])
    sitemap, sitemap_files = read_sitemaps(reader, robots)
    _, lm, text = reader.get('/llms.txt')
    if lm['status'] != 200 or not text.startswith(b'# PURE'):
        reader.issue('llms-index', '/llms.txt', lm['status'])
    else:
        for link in re.findall(r'\]\((https?://[^)]+)\)', text.decode()):
            if not reader.internal(link) or (path_of(link) not in sitemap and path_of(link) not in {'/research-guides.xml', '/sitemap.xml'}):
                reader.issue('llms-noncanonical-link', '/llms.txt', link)
    aliases = static_redirects(args.routing)
    pending = set(sitemap) | CONTROLS | REDIRECT_PROBES | set(aliases)
    seen, blocked, external = set(), set(), set()
    pages, graph, ids = {}, {}, {}
    anchors = collections.defaultdict(set)
    assets = collections.defaultdict(set)
    external_assets = set()
    annexes = collections.defaultdict(set)
    while pending:
        eligible = {route for route in pending if route in PRIVATE_PROBES or (not PRIVATE.match(route) and robots.can_fetch(AGENT, reader.canonical + route))}
        blocked.update(pending - eligible)
        for path in (set(sitemap) & (pending - eligible)):
            reader.issue('sitemap-robots-blocked', path)
        seen.update(pending)
        next_pages = set()
        for path, meta, body in reader.batch(eligible):
            status = meta['status']
            if path in aliases:
                target, expected_status = aliases[path]
                hops = meta['redirects']
                expected_path, _, chapter = target.partition('#')
                if (not hops or hops[0]['status'] != expected_status or not hops[0]['target']
                        or path_of(hops[0]['target']) != expected_path or hops[0]['fragment'] != chapter):
                    reader.issue('declared-redirect-mismatch', path, target)
                if chapter:
                    anchors[(expected_path, chapter)].add(path)
            if path == '/collections/finished-cosmetics':
                if status not in (404, 410):
                    reader.issue('retired-page-status', path, status)
                continue
            if status != 200:
                reader.issue('page-http', path, status)
                continue
            if path in REDIRECT_PROBES and (not meta['redirects'] or meta['final'] != path.removesuffix('/').removesuffix('.html')):
                reader.issue('alias-redirect', path, meta['final'])
            if len(meta['redirects']) > 1:
                reader.issue('redirect-chain', path, meta['redirects'])
            if 'text/html' not in meta['headers'].get('Content-Type', ''):
                reader.issue('page-mime', path, meta['headers'].get('Content-Type'))
                continue
            data, links, sources, references, documents, remote_sources, fragments, page_ids = extract(reader, path, body, path in sitemap)
            pages[path] = data
            if path in sitemap:
                if meta['redirects'] or data['canonical'] != [reader.canonical + path] or 'noindex' in data['robots']:
                    reader.issue('sitemap-canonical-or-indexability', path)
                if data['alternates'] and sitemap[path] and set(map(tuple, data['alternates'])) != sitemap[path]:
                    reader.issue('sitemap-hreflang-mismatch', path)
            else:
                query = urllib.parse.parse_qs(urllib.parse.urlsplit(path).query)
                if (path in PRIVATE_PROBES or set(query) & PARAM_NOINDEX) and 'noindex' not in data['robots']:
                    reader.issue('expected-noindex', path)
                if path.startswith('/product/') and 'size' in query and data['canonical'] != [reader.canonical + path.split('?')[0]]:
                    reader.issue('variant-canonical', path)
                if not meta['redirects'] and 'noindex' not in data['robots'] and data['canonical'] == [reader.canonical + path]:
                    reader.issue('indexable-missing-from-sitemap', path)
            # Parameter variants share their base HTML. Check every discovered variant's
            # response above, and expand the graph once per canonical document.
            if '?' in path or PRIVATE.match(path) or meta['redirects']:
                continue
            graph[path] = sorted(links)
            ids[path] = page_ids
            for fragment in fragments:
                anchors[fragment].add(path)
            for source in sources:
                assets[source].add(path)
            for target in documents:
                annexes[target].add(path)
            next_pages.update(links)
            external.update(references)
            external_assets.update(remote_sources)
        pending = next_pages - seen
    for (target, fragment), sources in anchors.items():
        final = reader.meta.get(target, {}).get('final', target)
        if final in ids and fragment not in ids[final]:
            reader.issue('missing-fragment', target + '#' + fragment, sorted(sources))
    for page in sitemap:
        if page not in pages:
            continue
        for language, href in pages[page]['alternates']:
            target = path_of(href)
            alternate = pages.get(target, {})
            if origin_of(href) != reader.canonical or target not in sitemap or pages[page]['alternates'] != alternate.get('alternates') or (language.lower() != 'x-default' and language.lower() != (alternate.get('lang') or '').lower()):
                reader.issue('hreflang-target-or-reciprocity', page, [language, href])
    for key in ('title', 'description', 'h1', 'mainContentHash'):
        groups = collections.defaultdict(list)
        for route in sorted(sitemap):
            if route in pages:
                groups[normalized(pages[route][key])].append(route)
        for routes in groups.values():
            if len(routes) > 1:
                reader.issue('duplicate-' + key, routes[0], routes)
    depth = depth_from_home(graph)
    for route in sitemap:
        if route in pages:
            pages[route]['homeClickDepth'] = depth.get(route)
        if route not in depth:
            reader.issue('orphan', route)
    completed = set()
    while set(assets) - completed:
        current = set(assets) - completed
        completed.update(current)
        for path, meta, body in reader.batch(current):
            mime = meta['headers'].get('Content-Type', '').split(';')[0]
            suffix = Path(urllib.parse.urlsplit(path).path).suffix.lower()
            if meta['status'] != 200 or (suffix in MIMES and mime not in MIMES[suffix]):
                reader.issue('asset-http-or-mime', path, {'status': meta['status'], 'type': mime, 'references': sorted(assets[path])[:5]})
            if mime == 'text/css':
                for match in CSS_URL.finditer(body.decode('utf-8', 'replace')):
                    url = linked_url(reader.canonical + path, match.group(1) or match.group(2))
                    if url and reader.internal(url):
                        assets[path_of(url)].add(path)
    counts = collections.Counter(i['code'] for i in reader.failures)
    summary = {'canonicalPages': len(sitemap), 'canonicalHttp200': sum(reader.meta.get(u, {}).get('status') == 200 for u in sitemap),
               'indexableWithSchema': sum(bool(pages.get(u, {}).get('schemaTypes')) for u in sitemap),
               'totalHttpUrls': len(reader.meta), 'pageUrlsChecked': len(seen - blocked), 'blockedUrlsSkipped': len(blocked),
               'assetUrlsChecked': len(assets), 'linkedDocumentUrls': len(annexes), 'externalReferenceUrlsInventoried': len(external),
               'internalLinkPairs': sum(map(len, graph.values())), 'fragmentTargets': len(anchors),
               'redirectedLinkDestinations': sorted({target for links in graph.values() for target in links if reader.meta.get(target, {}).get('redirects')}),
               'redirectProbeCount': len(REDIRECT_PROBES), 'declaredRedirectsChecked': len(aliases),
               'linkedReportSheetOccurrences': sum(pages.get(u, {}).get('linkedReportSheets', 0) for u in sitemap),
               'embeddedReportSheetOccurrences': sum(pages.get(u, {}).get('embeddedReportSheets', 0) for u in sitemap), 'homepageClickDepth': dict(sorted(collections.Counter(depth[u] for u in sitemap if u in depth).items())),
               'hreflangHtmlPages': sum(bool(pages.get(u, {}).get('alternates')) for u in sitemap), 'hreflangSitemapPages': sum(map(bool, sitemap.values())),
               'errorsByCode': counts}
    report = {'timestampUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'origin': reader.origin, 'canonicalOrigin': reader.canonical,
              'summary': summary, 'sitemaps': sitemap_files, 'sitemapLastModified': reader.last_modified, 'robots': robot_data.decode('utf-8', 'replace'), 'issues': reader.failures,
              'pages': pages, 'http': reader.meta, 'assets': {k: sorted(v) for k, v in assets.items()}, 'linkedDocuments': {k: sorted(v) for k, v in annexes.items()},
              'blocked': sorted(blocked), 'externalReferences': sorted(external), 'externalAssets': sorted(external_assets), 'links': graph}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False, sort_keys=True) + '\n')
    print(json.dumps(summary, indent=2))
    return 1 if args.strict and reader.failures else 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('origin')
    parser.add_argument('--canonical-origin', default='https://getpurelabs.com')
    parser.add_argument('--routing', type=Path, help='Check all public literal redirects from this built vercel.json')
    parser.add_argument('--workers', type=int, choices=range(1, 25), default=7)
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--strict', action='store_true')
    raise SystemExit(run(parser.parse_args()))
