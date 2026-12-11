#!/usr/bin/env python3
"""Offline editorial review of the built documentation library. Requires Python 3.10+ and lxml.

Run python scripts/audit-guide-library.py . --report /tmp/guide-audit.json after npm run build.
Similarity flags are for human review. They do not establish competing search intent.
"""
import argparse
from collections import defaultdict
from itertools import combinations
import json
from pathlib import Path
import re
import unicodedata
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit

from lxml import html


PREFIX = '/research-documentation/'
LIBRARY = '/research-library/'
ORIGIN = 'https://getpurelabs.com'
SHINGLE = 5
THRESHOLD = 0.8


def normalize(text):
    return ' '.join(unicodedata.normalize('NFKC', text).casefold().split())


def read_article(doc):
    """Retain worked examples and tables in both editorial and native guides."""
    articles = [doc] if doc.tag == 'article' else doc.xpath('//main//article')
    if len(articles) != 1:
        raise ValueError('Expected a single article')
    article = articles[0]
    omit = {'guide-kicker', 'guide-meta', 'guide-sources', 'guide-practical', 'guide-related', 'pr-back'}
    for node in list(article.iterdescendants()):
        if (node.tag in {'nav', 'aside', 'footer', 'h1', 'script', 'style', 'svg', 'template'}
                or 'hidden' in node.attrib or 'data-editorial-author' in node.attrib
                or ('ed-box' in node.get('class', '').split() and 'data-editorial-section' not in node.attrib)
                or (node.tag == 'h2' and node.get('id', '').endswith('--title'))
                or omit.intersection(node.get('class', '').split())):
            node.drop_tree()
    return normalize(' '.join(article.itertext()))


def duplicates(values):
    groups = defaultdict(list)
    for path, value in sorted(values.items()):
        groups[value].append(path)
    return [group for group in groups.values() if len(group) > 1]


def compare(bodies):
    shingles = {}
    for path, text in bodies.items():
        words = text.split()
        shingles[path] = {tuple(words[i:i+SHINGLE]) for i in range(len(words) - SHINGLE + 1)}
    near, closest = [], None
    for a, b in combinations(sorted(shingles), 2):
        if bodies[a] == bodies[b]:
            continue
        left, right = shingles[a], shingles[b]
        if not left or not right:
            continue
        common = len(left & right)
        score = common / (len(left) + len(right) - common)
        if not closest or score > closest['jaccard']:
            closest = {'urls': [a, b], 'jaccard': score}
        if score >= THRESHOLD:
            near.append({'urls': [a, b], 'jaccard': score})
    return {'duplicate_bodies': duplicates(bodies), 'similar_bodies': near,
            'closest_nonidentical_pair': closest, 'word_shingle_size': SHINGLE, 'threshold': THRESHOLD}


def audit(root):
    rows = json.loads((root / 'redesign/release-manifest.json').read_text())['pages']
    routes = sorted(r['url'] for r in rows if r['indexable'] and r['url'].startswith(PREFIX))
    collections = sorted(r['url'] for r in rows if r['indexable'] and r['url'].startswith(LIBRARY))
    if not routes or len(set(routes)) != len(routes):
        raise ValueError('Missing or duplicated indexable guide routes in the manifest')
    out = root / 'public-build'
    pages = out / '__pure_design/pages'
    locations = ET.parse(out / 'sitemap.xml').findall('.//{*}loc')
    sitemap = sorted(loc.text for loc in locations if loc.text.startswith((ORIGIN + PREFIX, ORIGIN + LIBRARY)))
    hub = html.fromstring((pages / 'research-documentation/index.html').read_text())
    links = {urlsplit(href).path for href in hub.xpath('//main//a/@href')}
    issues, titles, headings, bodies = [], {}, {}, {}
    if sitemap != sorted(ORIGIN + route for route in routes + collections):
        issues.append('Guide sitemap differs from the manifest')
    core = root / 'redesign/integration/core-readings.json'
    selected = []
    if core.exists():
        selected = [PREFIX + slug for group in json.loads(core.read_text()) for slug, _ in group['items']]
        linked = [urlsplit(href).path for href in hub.xpath('//*[@id="start-here"]//a/@href')]
        if len(set(selected)) != 25 or len(selected) != 25 or set(selected) != set(routes):
            issues.append('Expected 25 distinct, indexable core readings')
        if sorted(link for link in linked if link.startswith(PREFIX)) != sorted(selected):
            issues.append('Core links differ from the selected readings')
    chapters = {}
    for route in routes + collections:
        doc = html.fromstring((pages / route.lstrip('/') / 'index.html').read_text())
        if route not in links:
            issues.append('Missing hub link ' + route)
        if doc.xpath('//head/link[@rel="canonical"]/@href') != [ORIGIN + route]:
            issues.append('Unexpected canonical ' + route)
        robots = ' '.join(doc.xpath('//head/meta[@name="robots" or @name="googlebot"]/@content'))
        if re.search(r'\b(noindex|none)\b', robots, re.I):
            issues.append('Excluded by meta robots ' + route)
        for kind, selector, target in [('title', '//head/title', titles), ('h1', '//main//h1', headings)]:
            nodes = doc.xpath(selector)
            if len(nodes) != 1 or not normalize(nodes[0].text_content()):
                issues.append('Missing, blank or repeated ' + kind + ' ' + route)
            else:
                target[route] = normalize(nodes[0].text_content())
        if route in collections:
            articles = doc.xpath('//main//article[@id]')
            ids = doc.xpath('//*[@id]/@id')
            if not articles or len(ids) != len(set(ids)):
                issues.append('Missing chapters or repeated IDs ' + route)
            for article in articles:
                slug = article.get('id')
                target = route + '#' + slug
                if PREFIX + slug in chapters or PREFIX + slug in routes:
                    issues.append('Repeated guide ' + slug)
                chapters[PREFIX + slug] = target
                bodies[target] = read_article(article)
        else:
            bodies[route] = read_article(doc)
    for target, body in bodies.items():
        if not body:
            issues.append('Empty article ' + target)
    if collections:
        links = sorted(x for x in hub.xpath('//*[@data-pr-entry-link]/@href') if x.startswith((PREFIX, LIBRARY)))
        if len(chapters) != 135 or links != sorted(routes + list(chapters.values())):
            issues.append('The searchable directory must link all 25 guides and 135 chapter anchors')
        rules = json.loads((root / 'vercel.json').read_text())['redirects']
        redirects = {r['source']: r['destination'] for r in rules if r.get('statusCode') == 301}
        for source, target in sorted(chapters.items()):
            if redirects.get(source) != target:
                issues.append('Missing exact 301 ' + source + ' to ' + target)
    return {'count': len(routes), 'guides': routes, 'core_readings': selected, 'issues': issues,
            'collections': collections, 'chapter_count': len(chapters), 'readings_checked': len(bodies),
            'duplicate_titles': duplicates(titles), 'duplicate_h1s': duplicates(headings), **compare(bodies)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = audit(args.root)
    output = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.report:
        args.report.write_text(output)
    else:
        print(output, end='')
    raise SystemExit(int(bool(result['issues'])))
