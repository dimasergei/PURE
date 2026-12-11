import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from lxml import html


spec = importlib.util.spec_from_file_location('guides', Path(__file__).resolve().parents[1] / 'scripts/audit-guide-library.py')
guides = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guides)


class GuideLibraryTests(unittest.TestCase):
    def test_boilerplate_and_source_labels_do_not_distinguish_equal_bodies(self):
        native = html.fromstring('''<main><article><h1>First</h1><nav>Different links</nav>
            <p class="guide-meta">Date</p><p>Read <em>the</em> sample code.</p>
            <section class="guide-sources">Source A</section>
            <section class="guide-practical extra">Next steps</section></article></main>''')
        editorial = html.fromstring('''<main><header>Heading</header><article class="ed-article">
            <p>Read the sample code.</p><p data-editorial-author="">Publisher</p></article></main>''')
        bodies = {'/a': guides.read_article(native), '/b': guides.read_article(editorial)}
        self.assertEqual(bodies['/a'], 'read the sample code.')
        self.assertEqual(guides.compare(bodies)['duplicate_bodies'], [['/a', '/b']])

    def test_shared_body_with_small_revision_is_flagged_separately(self):
        words = ' '.join('word' + str(i) for i in range(100))
        result = guides.compare({'/b': words + ' revision', '/a': words, '/c': 'A separate account of a lab result'})
        self.assertEqual(result['duplicate_bodies'], [])
        self.assertEqual([row['urls'] for row in result['similar_bodies']], [['/a', '/b']])

    def test_manifest_exclusions_canonical_robots_sitemap_and_curated_links(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            hub = root / 'public-build/__pure_design/pages/research-documentation'
            (root / 'redesign/integration').mkdir(parents=True)
            core = root / 'redesign/integration/core-readings.json'
            items = [[str(i), f'Topic {i}'] for i in range(25)]
            core.write_text(json.dumps([{'topic': 'Topics', 'items': items}]))
            rows, links, locs = [], [], []
            for i, label in items:
                route = guides.PREFIX + i
                rows.append({'url': route, 'indexable': True})
                links.append(f'<a href="{route}">{label}</a>')
                locs.append(f'<url><loc>{guides.ORIGIN}{route}</loc></url>')
                (hub / i).mkdir(parents=True)
                (hub / i / 'index.html').write_text(f'''<head><title>{label}</title>
                    <link rel="canonical" href="{guides.ORIGIN}{route}"></head>
                    <main><article><h1>{label}</h1><p>Example {i}</p></article></main>''')
            rows.append({'url': guides.PREFIX + 'unit-converter', 'indexable': False})
            (root / 'redesign/release-manifest.json').write_text(json.dumps({'pages': rows}))
            (root / 'public-build/sitemap.xml').write_text('<urlset>' + ''.join(locs) + '</urlset>')
            (hub / 'index.html').write_text('<main id="start-here">' + ''.join(links) + '</main>')
            clean = guides.audit(root)
            self.assertEqual(clean['count'], 25)
            self.assertEqual(clean['issues'], [])
            self.assertEqual(clean['duplicate_titles'], [])
            (hub / 'index.html').write_text('<main id="start-here">' + ''.join(links[1:]) + '</main>')
            document = hub / '1/index.html'
            document.write_text((hub / '2/index.html').read_text().replace('<head>', '<head><meta name="robots" content="noindex,follow">'))
            (root / 'public-build/sitemap.xml').write_text('<urlset>' + ''.join(locs[1:]) + '</urlset>')
            result = guides.audit(root)
            self.assertEqual(result['duplicate_titles'], [[guides.PREFIX + '1', guides.PREFIX + '2']])
            self.assertEqual(result['duplicate_h1s'], result['duplicate_titles'])
            self.assertEqual(result['duplicate_bodies'], result['duplicate_titles'])
            for message in ('Core links', 'Missing hub link', 'Unexpected canonical', 'Excluded by meta robots', 'Guide sitemap'):
                self.assertTrue(any(issue.startswith(message) for issue in result['issues']), message)


inventory_spec = importlib.util.spec_from_file_location('inventory', Path(__file__).resolve().parents[1] / 'scripts/verify-release-inventory.py')
inventory = importlib.util.module_from_spec(inventory_spec)
inventory_spec.loader.exec_module(inventory)


class GuideInventoryTests(unittest.TestCase):
    route = '/research-library/measurement'
    source = '/research-documentation/mass-units'
    target = route + '#mass-units'
    reference = 'https://example.org/units'

    def test_chapter_must_retain_both_direct_redirects_and_its_own_evidence(self):
        page = html.fromstring(f'''<head><link rel="canonical" href="{inventory.ORIGIN}{self.route}"></head>
          <main><nav><a href="#mass-units">Units</a></nav>
          <article id="mass-units"><h2>Units</h2><section><p>A result <a href="{self.reference}">source</a></p></section></article>
          <aside><a href="https://example.org/other">Outside chapter</a></aside></main>''')
        schema = [{'@type': 'CollectionPage', 'url': inventory.ORIGIN + self.route, 'hasPart': [
            {'@id': inventory.ORIGIN + self.target, 'citation': 'https://example.org/standard'}]}]
        rules = {self.source: [self.target], '/guides/mass-units': [self.target]}
        issues, chapters, citations = [], {}, {}
        inventory.inspect_collection(page, self.route, schema, rules, chapters, citations, issues)
        self.assertEqual(issues, [])
        self.assertEqual(chapters, {self.source: self.target})
        self.assertEqual(citations[self.target], ['https://example.org/standard', self.reference])
        rules['/guides/mass-units'] = [self.source]
        del rules[self.source]
        inventory.inspect_collection(page, self.route, schema, rules, {}, {}, issues)
        self.assertEqual(sum(issue.startswith('Missing exact 301') for issue in issues), 2)

    def test_changed_feed_identity_and_citations_on_the_wrong_chapter_fail(self):
        common = {key: {} for key in ('products', 'variants', 'reports', 'productReports')}
        guid = inventory.ORIGIN + self.source
        old = dict(common, routes={self.source: {'canonical': self.source, 'indexable': True}},
                   feed={guid: guid}, citations={self.source: [self.reference]})
        new = dict(common, routes={self.route: {'canonical': self.route, 'indexable': True}},
                   chapters={self.source: self.target}, feed={guid: inventory.ORIGIN + self.target},
                   citations={self.target: [self.reference]})
        self.assertEqual(inventory.compare(old, new), [])
        new['citations'] = {self.route + '#other': [self.reference]}
        new['feed'] = {guid: inventory.ORIGIN + self.route}
        new['routes'][self.route]['indexable'] = False
        issues = inventory.compare(old, new)
        for reason in ('Changed feed record', 'Removed citation', 'Missing or changed canonical/indexability'):
            self.assertTrue(any(issue.startswith(reason) for issue in issues), reason)
