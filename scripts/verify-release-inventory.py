#!/usr/bin/env python3
"""Snapshot published catalog, reports, citations and feed; compare against a clean baseline.

Requires Python 3.10+ and lxml, as does crawl-seo.py. Usage:
  python scripts/verify-release-inventory.py BASELINE_BUILD --snapshot /tmp/baseline.json
  python scripts/verify-release-inventory.py CANDIDATE_BUILD --baseline /tmp/baseline.json --snapshot /tmp/candidate.json
"""
import argparse
import json
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

from lxml import html


ORIGIN = 'https://getpurelabs.com'
GUIDE = '/research-documentation/'
LIBRARY = '/research-library/'


def read_json(file):
    return json.loads(file.read_text())


def load_html(out, row):
    route = row['url'].lstrip('/')
    if not route:
        file = out / 'index.html'
    elif row['owner'] == 'integrated':
        file = out / '__pure_design/pages' / route / 'index.html'
    else:
        if route in ('checkout', 'my-account'):
            route = 'account'
        file = out / (route + '.html')
        if not file.exists():
            file = out / route / 'index.html'
    return html.fromstring(file.read_bytes(), parser=html.HTMLParser(encoding='utf-8'))


def indexed(records, key, label):
    result = {}
    for record in records:
        value = record[key]
        if value in result or not value:
            raise ValueError('Empty or duplicate ' + label + ': ' + str(value))
        result[value] = record
    return result


def normalized_size(value):
    return ''.join(value.casefold().split())


def url_of(value, base):
    url = urllib.parse.urljoin(base, value)
    if urllib.parse.urlsplit(url).scheme not in ('http', 'https'):
        return ''
    return url


def schema_citations(value):
    urls = set()
    if isinstance(value, list):
        for item in value:
            urls.update(schema_citations(item))
    elif isinstance(value, dict):
        for name, item in value.items():
            if name == 'citation':
                for reference in item if isinstance(item, list) else [item]:
                    url = reference
                    if isinstance(reference, dict):
                        url = reference.get('url') or reference.get('@id')
                    if isinstance(url, str) and url.startswith(('https://', 'http://')):
                        urls.add(url)
            else:
                urls.update(schema_citations(item))
    return urls


def source_links(node, route):
    urls = set()
    for href in node.xpath('.//a/@href'):
        url = url_of(href, ORIGIN + route)
        if url and urllib.parse.urlsplit(url).netloc != urllib.parse.urlsplit(ORIGIN).netloc:
            urls.add(url)
    return urls


def inspect_collection(doc, route, schemas, rules, chapters, citations, issues):
    """Keep references scoped to the article that cites them, even inside a collection."""
    if doc.xpath('//head/link[@rel="canonical"]/@href') != [ORIGIN + route]:
        issues.append('Collection is not self-canonical: ' + route)
    parts = {}
    for data in schemas:
        for node in data if isinstance(data, list) else data.get('@graph', [data]):
            if node.get('@type') == 'CollectionPage' and node.get('url') == ORIGIN + route:
                for part in node.get('hasPart', []):
                    ident = part.get('@id')
                    if ident in parts:
                        issues.append('Duplicate chapter schema: ' + str(ident))
                    parts[ident] = part
    articles = doc.xpath('//main//article[@id]')
    if not articles:
        issues.append('Empty research collection: ' + route)
    for article in articles:
        slug = article.get('id')
        source, target = GUIDE + slug, route + '#' + slug
        if (not slug or source in chapters or len(doc.xpath('//*[@id=$id]', id=slug)) != 1 or
                not article.xpath('./h2[normalize-space()]') or not article.xpath('.//section//p[normalize-space()]')):
            issues.append('Missing or duplicate chapter content: ' + target)
        if not doc.xpath('//main//nav//a[@href=$fragment]', fragment='#' + slug):
            issues.append('Chapter not in collection contents: ' + target)
        for previous in (source, '/guides/' + slug):
            if rules.get(previous) != [target]:
                issues.append('Missing exact 301: ' + previous + ' to ' + target)
        part = parts.pop(ORIGIN + target, None)
        if not part:
            issues.append('Missing chapter schema: ' + target)
        chapters[source] = target
        refs = source_links(article, route) | schema_citations(part)
        if refs:
            citations[target] = sorted(refs)
    if parts:
        issues.append('Collection schema contains unlinked chapters: ' + route)


def snapshot(root):
    out = root / 'public-build'
    catalog = indexed(read_json(root / 'lib/catalog.json'), 'id', 'product')
    reports = indexed(read_json(root / 'data/supplier-coas.json')['reports'], 'id', 'report')
    manifest = indexed(read_json(root / 'redesign/release-manifest.json')['pages'], 'url', 'route')
    rules, chapters = {}, {}
    for rule in read_json(root / 'vercel.json').get('redirects', []):
        if rule.get('statusCode') == 301 and not (rule.get('has') or rule.get('missing')):
            rules.setdefault(rule['source'], []).append(rule['destination'])
    variants = {}
    for key, item in catalog.items():
        for variant in item['variants']:
            ident = key + ':' + variant['size']
            if ident in variants:
                raise ValueError('Duplicate variant ' + ident)
            variants[ident] = variant
    routes, products, archive, associations, citations, issues = {}, {}, {}, {}, {}, []
    for route, row in manifest.items():
        routes[route] = {'canonical': row['canonical'], 'indexable': row['indexable']}
        doc = load_html(out, row)
        if route == '/coas' or route.startswith('/product/'):
            if route.startswith('/product/'):
                product = route.split('/')[-1]
                if product not in catalog:
                    issues.append('Published unknown product: ' + route)
                    continue
                sizes = doc.xpath('//*[@id="detail-size"]/option/@value')
                if sorted(sizes) != sorted(v['size'] for v in catalog[product]['variants']):
                    issues.append('Size options differ from catalog: ' + route)
                products[product] = {'name': catalog[product]['name'], 'sku': catalog[product].get('sku_code'), 'route': route,
                                     'sizes': sorted(sizes)}
            for card in doc.xpath('//*[@data-pure-report]'):
                rid = card.get('data-pure-report')
                report = reports.get(rid)
                if not report:
                    issues.append('Unknown rendered report: ' + route + ' ' + rid)
                    continue
                if (card.get('data-report-product'), card.get('data-report-size')) != (report['product_id'], report['size']):
                    issues.append('Incorrect published report association: ' + route + ' ' + rid)
                urls = set(card.xpath('.//@href|.//img/@src'))
                for key in ('document_url', 'source_library_url', 'verification_url'):
                    if report[key] and report[key] not in urls:
                        issues.append('Missing ' + key + ': ' + route + ' ' + rid)
                if route == '/coas':
                    if rid in archive:
                        issues.append('Duplicate archive report: ' + rid)
                    archive[rid] = report
                else:
                    if report['product_id'] != product:
                        issues.append('Report shown on wrong product: ' + rid)
                    associations.setdefault(product, []).append(rid)
        schemas = [json.loads(node.text or 'null') for node in doc.xpath('//script[@type="application/ld+json"]')]
        if route.startswith(LIBRARY):
            if not row['indexable'] or row['canonical'] != route:
                issues.append('Invalid collection manifest: ' + route)
            inspect_collection(doc, route, schemas, rules, chapters, citations, issues)
            continue
        references = schema_citations(schemas)
        # Archived pages use a variety of source-list markup, but scientific source
        # links are ordinary external anchors in the main reading region.
        if route.startswith(GUIDE):
            for main in doc.xpath('//main'):
                references.update(source_links(main, route))
        if references:
            citations[route] = sorted(references)
    if set(products) != set(catalog):
        issues.append('Published product set differs from source catalog.')
    if set(archive) != set(reports):
        issues.append('Published archive differs from source report set.')
    for rid, report in reports.items():
        pid = report['product_id']
        if pid not in catalog or normalized_size(report['size']) not in {normalized_size(v['size']) for v in catalog[pid]['variants']}:
            issues.append('Report has no catalog variant: ' + rid)
        if associations.get(pid, []).count(rid) != 1:
            issues.append('Report must appear once on corresponding product: ' + rid)
    collections = [route for route in routes if route.startswith(LIBRARY)]
    if collections or any(route.startswith(GUIDE) and any(dest.startswith(LIBRARY) for dest in destinations)
                          for route, destinations in rules.items()):
        standalones = [route for route, row in routes.items() if route.startswith(GUIDE) and row['indexable']]
        if len(chapters) != 135 or len(collections) != 10 or len(standalones) != 25:
            issues.append('Expected 25 guides and 135 archived chapters in 10 collections.')
        if set(routes) & set(chapters):
            issues.append('An archived guide remains published as a separate page.')
    feed = {}
    for item in ET.parse(out / 'research-guides.xml').getroot().findall('./channel/item'):
        guid, link = item.findtext('guid'), item.findtext('link')
        if not guid or not link or guid in feed:
            issues.append('Duplicate or empty feed identifier: ' + str(guid))
        feed[guid] = link
        target = urllib.parse.urlsplit(link or '')
        if target.scheme != 'https' or target.netloc != 'getpurelabs.com' or not routes.get(target.path, {}).get('indexable'):
            issues.append('Feed entry lacks an indexable canonical: ' + str(link))
        if target.fragment and (chapters.get((guid or '').removeprefix(ORIGIN)) != link.removeprefix(ORIGIN)
                                or item.find('guid').get('isPermaLink') != 'false'):
            issues.append('Invalid chapter feed link or GUID: ' + str(link))
    for source, target in chapters.items():
        if feed.get(ORIGIN + source) != ORIGIN + target:
            issues.append('Chapter missing from feed: ' + source)
    return {'schema': 2, 'chapters': chapters, 'products': products, 'variants': variants, 'reports': archive, 'productReports': {
        k: sorted(v) for k, v in associations.items()}, 'feed': feed, 'routes': routes, 'citations': citations}, issues


def compare(old, new):
    issues = []
    chapters = new.get('chapters', {})
    for key in ('products', 'variants', 'reports', 'productReports'):
        if old[key] != new[key]:
            for ident in sorted(set(old[key]) | set(new[key])):
                if old[key].get(ident) != new[key].get(ident):
                    issues.append('Changed ' + key + ' record: ' + ident)
    for guid in sorted(set(old['feed']) | set(new['feed'])):
        expected = old['feed'].get(guid)
        source = guid.removeprefix(ORIGIN)
        if guid == expected and source in chapters:
            expected = ORIGIN + chapters[source]
        if expected != new['feed'].get(guid):
            issues.append('Changed feed record: ' + guid)
    for source, target in old.get('chapters', {}).items():
        if chapters.get(source) != target:
            issues.append('Lost chapter or changed 301: ' + source)
    for route, row in old['routes'].items():
        if route in chapters and row == {'canonical': route, 'indexable': True}:
            hub = chapters[route].split('#')[0]
            if new['routes'].get(hub) == {'canonical': hub, 'indexable': True} and route not in new['routes']:
                continue
        if new['routes'].get(route) != row:
            issues.append('Missing or changed canonical/indexability: ' + route)
    for route, refs in old['citations'].items():
        target = chapters.get(route, route)
        issues.extend('Removed citation from ' + route + ': ' + url for url in sorted(set(refs) - set(new['citations'].get(target, []))))
    return issues


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--snapshot', type=Path, required=True)
    parser.add_argument('--baseline', type=Path)
    args = parser.parse_args()
    data, issues = snapshot(args.root.resolve())
    summary = {key: len(data[key]) for key in ('products', 'variants', 'reports', 'feed', 'routes')}
    summary['indexableCanonicals'] = sum(row['indexable'] for row in data['routes'].values())
    summary['standaloneGuides'] = sum(route.startswith(GUIDE) and row['indexable'] for route, row in data['routes'].items())
    summary['researchCollections'] = sum(route.startswith(LIBRARY) for route in data['routes'])
    summary['archivedChapters'] = len(data['chapters'])
    summary['citationRelationships'] = sum(len(urls) for urls in data['citations'].values())
    summary['productReportRelationships'] = sum(len(ids) for ids in data['productReports'].values())
    if args.baseline:
        old = read_json(args.baseline)
        issues.extend(compare(old, data))
        summary['newRoutes'] = sorted(set(data['routes']) - set(old['routes']))
    args.snapshot.parent.mkdir(parents=True, exist_ok=True)
    args.snapshot.write_text(json.dumps(data, indent=2, ensure_ascii=False, sort_keys=True) + '\n')
    print(json.dumps({'summary': summary, 'issues': issues}, indent=2))
    return bool(issues)


if __name__ == '__main__':
    sys.exit(main())
