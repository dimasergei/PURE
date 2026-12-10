'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const editorial = require('../redesign/integration/editorial.cjs');
const client = require('../redesign/client/editorial.js');
const quantity = require('../quantity-pricing.js');
const manifest = require('../redesign/package/page-manifest.json');
const reportPath = path.resolve(root, '../tmp/peptilab-integration/editorial-review.json');
const make = (body, route = '/research-documentation/example') => new JSDOM('<!doctype html><html><head></head><body><main>' + body + '</main></body></html>', { url: 'https://getpurelabs.com' + route });
const apply = (dom, route) => editorial.transformEditorial({ document: dom.window.document, route, root, manifest, nativeDocuments: new Map() });
const page = route => new JSDOM(fs.readFileSync(path.join(root, 'redesign/package/site', route === '/' ? '' : route, 'index.html'), 'utf8'), { url: 'https://getpurelabs.com' + route });
const submit = (dom, form) => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));

test('production prose replaces preview currency statements without changing currency data hooks', () => {
  const dom = make('<p>Catalogue prices in this preview are in US dollars. Each vial size displays its own price.</p><span data-pure-currency-label="">USD</span><button aria-label="Add material to demo cart">+</button>');
  apply(dom, '/');
  assert.match(dom.window.document.querySelector('main p').textContent, /payable amount and currency in the order summary/);
  assert.equal(dom.window.document.querySelector('[data-pure-currency-label]').textContent, 'USD');
  assert.equal(dom.window.document.querySelector('button').getAttribute('aria-label'), 'Add material to cart');
  dom.window.close();
});

test('English and French national guides state the current CAD threshold and eligibility basis', () => {
  for (const route of ['/buying-in-canada', '/fr/guide-achat-canada']) {
    const dom = page(route); apply(dom, route);
    const text = dom.window.document.querySelector('main').textContent;
    assert.doesNotMatch(text, /preview catalog|catalogue de démonstration|dollars américains/);
    assert.match(text, /149/);
    assert.match(text, route.startsWith('/fr/') ? /après rabais, avant l’utilisation de points ou de crédit/ : /after discounts, before points or store credit/);
    dom.window.close();
  }
});

test('city pages identify Waterloo fulfillment and bound postal validation to format and province', () => {
  for (const route of ['/delivery/ontario/toronto', '/fr/livraison/montreal']) {
    const dom = page(route); apply(dom, route);
    const d = dom.window.document;
    assert.match(d.querySelector('[data-editorial-origin]').textContent, /Waterloo/);
    assert.equal(d.querySelectorAll('[data-editorial-origin]').length, 1);
    assert.equal(d.querySelector('form[data-svc-postal]').noValidate, true);
    assert.equal(d.querySelector('output').getAttribute('role'), 'status');
    assert.match(d.querySelector('form[data-svc-postal]').nextElementSibling.textContent, route.startsWith('/fr/') ? /ni la ville/ : /does not confirm an address, city/);
    dom.window.close();
  }
});

test('specific stock-record enhancement uses documented concentration definitions and correct arithmetic', () => {
  const route = '/research-documentation/interpreting-a-peptide-stock-record';
  const dom = page(route); apply(dom, route);
  const section = dom.window.document.querySelector('[data-editorial-section="practical-review"]');
  assert.match(section.textContent, /12 mg.*6 mL.*2 mg\/mL.*2 g\/L/);
  assert.match(section.textContent, /600 g\/mol.*3\.33 mmol\/L/);
  assert.ok(section.querySelector('a[href="https://goldbook.iupac.org/terms/view/M03713"]'));
  assert.ok(section.querySelector('a[href="/research-tools/molar-concentration"]'));
  assert.doesNotMatch(section.textContent, /inject|syringe|dose/);
  dom.window.close();
});

test('concept scope and existing noindex decisions remain distinct from live catalogue offerings', () => {
  const route = '/assortment/tissue-research-pair';
  const dom = page(route); apply(dom, route);
  assert.equal(dom.window.document.documentElement.dataset.editorialIndexing, 'noindex');
  assert.match(dom.window.document.querySelector('[data-editorial-concept]').textContent, /does not establish a stocked bundle/);
  assert.equal(manifest.find(item => item.clean === route).indexable, false);
  dom.window.close();
});

test('three canonical consolidations point to existing matching product collections without changing routes', () => {
  assert.equal(Object.keys(editorial.canonicalOverrides).length, 3);
  for (const [from, to] of Object.entries(editorial.canonicalOverrides)) {
    assert.ok(manifest.some(item => item.clean === from));
    assert.ok(manifest.some(item => item.clean === to));
    assert.ok(editorial.canonicalRationales[from]);
  }
  assert.equal(editorial.canonicalOverrides['/collections/solution-formats'], undefined);
  assert.equal(editorial.canonicalOverrides['/collections/metabolic-reference'], undefined);
});

test('postal format checker accepts provincial initials and rejects bad patterns and wrong provinces', () => {
  for (const [code, letters, province] of [['M5V 3A8', 'KLMNP', 'ON'], ['h2x1y4', 'GHJ', 'QC'], ['T2N 1N4', 'T', 'AB'], ['V6T 1Z4', 'V', 'BC'], ['R3T 2N2', 'R', 'MB'], ['B3H 4R2', 'B', 'NS']]) {
    const result = client.postalResult(code, letters, province, false);
    assert.equal(result.ok, true, code);
    assert.match(result.text, /does not verify an address, city or delivery service/);
  }
  for (const code of ['', '123456', 'D5V 3A8', 'M5V 3D8', '<b>x</b>', 'M5V', 'M5V-3A8']) assert.equal(client.postalResult(code, 'KLMNP', 'ON', false).ok, false, code);
  assert.equal(client.postalResult('M5V3A8', 'GHJ', 'QC', true).ok, false);
  assert.match(client.postalResult('H2X1Y4', 'GHJ', 'QC', true).text, /Cela ne confirme pas une adresse/);
  // N2L is accepted on an Ontario page, but explicitly does not verify Toronto.
  assert.equal(client.postalResult('N2L3G1', 'KLMNP', 'ON', false).ok, true);
});

test('quantity checker matches the current engine at tier boundaries and rejects unorderable entries', () => {
  for (const total of [0, 1, 9, 10, 49, 50, 99, 100]) {
    const result = client.tierResult([String(total), '0', '0'], quantity.TIERS, 100);
    assert.equal(result.ok, true);
    assert.equal(result.bps, quantity.bulkRate(total), String(total));
  }
  assert.equal(client.tierResult(['30', '30', '30'], quantity.TIERS, 100).bps, 6000);
  for (const values of [['', '0', '0'], ['-1', '1', '0'], ['1.5', '0', '0'], ['101', '0', '0'], ['Infinity', '0', '0'], ['NaN', '0', '0']]) {
    assert.equal(client.tierResult(values, quantity.TIERS, 100).ok, false, values.join(','));
  }
  assert.equal(client.tierResult(['10'], null, 100).ok, false);
  assert.equal(client.tierResult(['10'], [{ min: 10, bps: 99999 }], 100).ok, false);
});

test('postal client displays accessible errors, clears stale results and never claims address validation', () => {
  const route = '/delivery/ontario/toronto';
  const dom = page(route); apply(dom, route); client.install(dom.window.document, dom.window);
  const form = dom.window.document.querySelector('[data-svc-postal]');
  const input = form.elements.namedItem('postal');
  const out = form.querySelector('output');
  input.value = 'H2X1Y4'; submit(dom, form);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.match(out.textContent, /different postal region/);
  input.value = 'm5v 3a8'; input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(out.textContent, '');
  assert.equal(input.hasAttribute('aria-invalid'), false);
  submit(dom, form);
  assert.match(out.textContent, /M5V 3A8.*does not verify an address/);
  assert.equal(out.dataset.editorialState, 'success');
  dom.window.close();
});

test('bulk form is connected to current tiers and exposes invalid fields', () => {
  const route = '/programmes/volume-estimate';
  const dom = page(route); apply(dom, route); client.install(dom.window.document, dom.window);
  const form = dom.window.document.querySelector('[data-svc-tier]');
  assert.equal(form.dataset.bulkVersion, quantity.VERSION);
  form.elements.namedItem('units1').value = '49';
  form.elements.namedItem('units2').value = '1';
  form.elements.namedItem('units3').value = '0';
  submit(dom, form);
  assert.match(form.querySelector('output').textContent, /50 vials.*60%.*exact unit prices/);
  form.elements.namedItem('units1').value = '-1'; submit(dom, form);
  assert.equal(form.elements.namedItem('units1').getAttribute('aria-invalid'), 'true');
  assert.match(form.querySelector('output').textContent, /whole number/);
  dom.window.close();
});

test('guide section buttons focus their target and update the document fragment', () => {
  const dom = make('<button data-ed-jump="guide-step-0">Read the result</button><section id="guide-step-0"><h2>Result</h2></section>');
  apply(dom, '/research-documentation/example'); client.install(dom.window.document, dom.window);
  dom.window.document.querySelector('button').click();
  assert.equal(dom.window.document.activeElement.id, 'guide-step-0');
  assert.equal(dom.window.location.hash, '#guide-step-0');
  assert.equal(dom.window.document.querySelector('button').getAttribute('aria-controls'), 'guide-step-0');
  dom.window.close();
});

test('directory filters combine topic and accent-insensitive text and announce empty states', () => {
  const dom = make('<section data-ed-filter><input data-ed-query><select data-ed-topic><option value="">All</option><option value="Evidence">Evidence</option></select><p data-ed-count></p><div data-ed-item data-topic="Evidence">Québec evidence</div><div data-ed-item data-topic="Procurement">Québec receiving</div><p hidden data-ed-empty>No guides match</p></section>');
  const directory = dom.window.document.querySelector('section');
  directory.querySelector('input').value = 'quebec';
  directory.querySelector('select').value = 'Evidence';
  assert.equal(client.filterDirectory(directory), 1);
  assert.equal(directory.querySelector('[data-ed-count]').textContent, '1 guide');
  directory.querySelector('input').value = 'no matching topic';
  assert.equal(client.filterDirectory(directory), 0);
  assert.equal(directory.querySelector('[data-ed-empty]').hidden, false);
  dom.window.close();
});

test('fallback contact form only prepares an escaped, reviewable mailto draft', () => {
  const dom = make('<form data-ed-contact><select name="topic"><option>Lab documentation</option></select><input name="reference"><textarea name="message"></textarea><section data-ed-draft hidden></section></form>');
  client.install(dom.window.document, dom.window);
  const form = dom.window.document.querySelector('form');
  form.elements.namedItem('reference').value = 'ABC-123';
  form.elements.namedItem('message').value = '<img src=x onerror=alert(1)> & question';
  submit(dom, form);
  const draft = form.querySelector('[data-ed-draft]');
  assert.equal(draft.hidden, false);
  assert.equal(draft.querySelector('img'), null);
  assert.match(draft.textContent, /<img src=x onerror=alert\(1\)> & question/);
  assert.match(draft.querySelector('a').href, /^mailto:support@getpurelabs\.com\?subject=/);
  assert.match(draft.textContent, /before sending/);
  dom.window.close();
});

test('report lookup retains a native, usable GET action', () => {
  const dom = make('<form data-ed-report><input name="query" type="search"><button>Search</button></form>');
  apply(dom, '/testing-process');
  const form = dom.window.document.querySelector('form');
  assert.equal(form.getAttribute('action'), '/coas');
  assert.equal(form.method, 'get');
  assert.equal(form.querySelector('input').name, 'q');
  dom.window.close();
});

test('all 312 package routes preserve headings and primary links while receiving idempotent editorial transforms', { timeout: 180000 }, () => {
  assert.equal(manifest.length, 312);
  const routeResults = [];
  const sourcePreviewDelegation = new Set(['/privacy-policy']);
  for (const entry of manifest) {
    const dom = page(entry.clean);
    const d = dom.window.document;
    const originalMain = d.querySelector('main');
    const heading = originalMain.querySelector('h1')?.textContent || '';
    const originalSources = [...originalMain.querySelectorAll('a[href^="https://"]')].map(a => a.href);
    const before = originalMain.textContent.replace(/\s+/g, ' ').trim();
    const result = apply(dom, entry.clean);
    assert.equal(d.querySelector('main h1')?.textContent || '', heading, entry.clean);
    const links = new Set([...d.querySelectorAll('main a[href^="https://"]')].map(a => a.href));
    for (const href of originalSources) assert.ok(links.has(href), entry.clean + ' source link retained ' + href);
    const afterFirst = d.querySelector('main').innerHTML;
    apply(dom, entry.clean);
    assert.equal(d.querySelector('main').innerHTML, afterFirst, entry.clean + ' idempotence');
    const after = d.querySelector('main').textContent.replace(/\s+/g, ' ').trim();
    if (!sourcePreviewDelegation.has(entry.clean)) assert.doesNotMatch(after, /this preview|private catalog|preview catalog|catalogue de démonstration|demo cart/i, entry.clean);
    assert.doesNotMatch(after, /\bBOGO\b|buy one get one|every batch is tested|all batches are tested|made in Canada|manufactured in Canada/i, entry.clean);
    assert.ok(!result.canonical || manifest.some(item => item.clean === result.canonical));
    routeResults.push({ route: entry.clean, originalRoute: entry.route, originalIndexable: entry.indexable, headingPreserved: true, originalPrimaryLinksPreserved: true, idempotent: true, wordsBefore: before.split(/\s+/).length, wordsAfter: after.split(/\s+/).length, changes: result.changes, canonical: result.canonical });
    dom.window.close();
  }
  const previous = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : {};
  const report = {
    ...previous,
    stage: 'implemented-and-focused-tested',
    timestamp: new Date().toISOString(),
    timestampToronto: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', dateStyle: 'full', timeStyle: 'long' }).format(new Date()),
    inputRoutes: manifest.length,
    preservedRoutes: routeResults.length,
    inheritedNonindexableRoutes: manifest.filter(item => item.indexable === false).length,
    changedRoutes: routeResults.filter(item => item.changes.length).length,
    canonicalOverrides: editorial.canonicalOverrides,
    canonicalRationales: editorial.canonicalRationales,
    preservedDistinctCollectionRoutes: ['/collections/metabolic-reference', '/collections/solution-formats'],
    sourceChecks: editorial.checkedSources,
    sourceCheckScope: 'Primary sources for new concentration/uncertainty additions and postal-region validation were checked. The audit retained the original cited links and scientific prose on other saved articles; it does not claim a fresh independent scientific review of every citation.',
    currentFactSources: ['config/site.ts', 'config/local-presence.json', 'lib/business-profile.cjs', 'quantity-pricing.js'],
    interactionsOwned: ['[data-ed-jump]', '[data-ed-filter]', '[data-svc-postal]', '[data-svc-tier]', '[data-ed-contact] fallback draft', '[data-ed-report] native GET'],
    integrationDependencies: {
      root: 'Actual native policy, about, local, account and gift-card content replace saved preview bodies; root handles shell, metadata, sitemap and client injection.',
      commerce: 'Current prices, currency labels, product specifications, all catalogue cards, COA records and product purchase controls are merged by commerce.cjs.',
      laboratoryResources: 'The current guides, calculators, glossary, FAQ and worksheets are retained by the resource integration; legacy calculator routes use the current engine.'
    },
    scientificScope: 'The five source clinical-keyword hits concern regulatory records, official labels and nonclinical specifications. No human dosing, administration or treatment instructions were added. Fulfilled-stock-to-tested-lot matching is not claimed.',
    rankingScope: 'Content usefulness and accurate indexing signals are implementation outcomes. No ranking, traffic, backlinks, revenue or indexation gain is asserted.',
    hashes: Object.fromEntries(['redesign/integration/editorial.cjs', 'redesign/client/editorial.js', 'tests/redesign-editorial.test.cjs'].map(file => [file, createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')])),
    routeResults
  };
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
});

test('material scientific editions retain original records, named authorship, primary citations and correction access', () => {
  const {editions} = require('../redesign/integration/scientific-editions.cjs');
  for (const [slug, edition] of Object.entries(editions)) {
    const route = '/research-documentation/' + slug, dom = page(route), d = dom.window.document;
    const h1 = d.querySelector('main h1').textContent;
    const original = [...d.querySelectorAll('.ed-article section')].map(section => section.textContent);
    apply(dom, route);
    apply(dom, route);
    assert.equal(d.title, edition.title);
    assert.equal(d.querySelector('meta[name="description"]').content, edition.description);
    assert.equal(d.querySelector('main h1').textContent, h1);
    for (const text of original) assert.ok(d.querySelector('main').textContent.includes(text));
    const study = d.querySelector('[data-editorial-section="scientific-case-study"]');
    assert.equal(d.querySelectorAll('[data-editorial-section="scientific-case-study"]').length, 1);
    const article = JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent)['@graph'].find(node => node['@type'] === 'Article');
    assert.equal(study.querySelector('time').dateTime, article.dateModified);
    assert.ok(study.querySelector('a[href="/corrections-policy"]'));
    assert.equal(article.author.name, 'PURE');
    assert.match(d.querySelector('[data-editorial-author]').textContent, /automated editorial assistance/);
    for (const url of edition.citations) {
      assert.ok(study.querySelector('a[href="' + url + '"]'));
      assert.ok(article.citation.includes(url));
    }
    assert.ok(study.querySelector('a[href="/coas"]'));
    assert.match(study.textContent, slug.startsWith('reference') ? /99\.9% ± 0\.1%/ : /M-41/);
    dom.window.close();
  }
});

test('collection and order guidance compare eligible destinations and preserve dynamic currency labels', () => {
  const {country} = require('../lib/display-locale');
  const config = require('../config/checkout.json');
  for (const [code, expected] of [['CA', 'CAD'], ['US', 'USD'], [undefined, 'USD']]) {
    assert.equal(country({headers: {'x-vercel-ip-country': code}}).suggested_currency, expected);
    if (code) assert.ok(config.shipping_countries.includes(code));
  }
  const route = '/research-documentation/currency-and-order-totals';
  const currency = page(route); apply(currency, route);
  const note = currency.window.document.querySelector('[data-editorial-section="practical-review"]');
  assert.match(note.textContent, /shared catalog starts in USD.*Canadian pricing is available in CAD.*explicit currency selection takes precedence/);
  assert.match(note.textContent, /payment method’s currency/);
  assert.ok(note.querySelector('a[href="/shipping-policy"]'));
  currency.window.close();
  for (const slug of ['supplies', 'research-peptides']) {
    const route = '/shop/' + slug, dom = page(route); apply(dom, route); apply(dom, route);
    const intro = dom.window.document.querySelector('.shop-intro');
    assert.ok(intro.querySelector('a[href="/research-documentation/currency-and-order-totals"]'));
    assert.equal(intro.querySelectorAll('[data-pure-currency-label]').length, 1);
    assert.equal(intro.querySelector('[data-pure-currency-label]').textContent, 'USD');
    const links = slug === 'supplies' ? ['/product/bac-3', '/product/bac-10', '/research-documentation/reference-material-certificate-values'] : ['/research-documentation/reading-a-coa'];
    for (const href of links) assert.ok(intro.querySelector('a[href="' + href + '"]'));
    dom.window.close();
  }
});

test('report lookup and testing context connect each priority guide through static anchors', () => {
  const destinations = ['reading-a-coa','purity-identity-and-assay','report-traceability'];
  for (const route of ['/coas','/testing-process','/product/bpc-157']) {
    const dom = route === '/product/bpc-157' ? make('<section><h2 id="product-report-title">Supplier records</h2></section>', route) : page(route);
    apply(dom, route); apply(dom, route);
    const list = dom.window.document.querySelectorAll('[data-report-reading-path],[data-editorial-section="supplier-report-methods"]');
    assert.equal(list.length, 1);
    for (const slug of destinations) assert.ok(list[0].querySelector('a[href="/research-documentation/' + slug + '"]'));
    dom.window.close();
  }
});

test('new scientific record examples include a contextual primary source, dated attribution and an accessible original trace', () => {
  for (const slug of ['reading-peptide-hplc-area-percent','reading-a-peptide-mass-spectrum','reading-peptide-solubility-statements','storage-records-for-research-peptides']) {
    const route='/research-documentation/'+slug, dom=page(route); apply(dom,route); apply(dom,route);
    const d=dom.window.document, example=d.querySelector('[data-editorial-section="practical-review"]');
    const primary=example.querySelector('p > a[href^="https://"]');
    const article=JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent)['@graph'].find(node=>node['@type']==='Article');
    assert.ok(article.citation.includes(primary.href));
    assert.equal(example.querySelector('time').dateTime,article.dateModified);
    assert.ok(example.querySelector('a[href="/corrections-policy"]'));
    if(slug==='reading-peptide-hplc-area-percent'){
      const svg=example.querySelector('figure svg[role=img]');
      for(const id of svg.getAttribute('aria-labelledby').split(' '))assert.ok(d.getElementById(id));
      assert.match(example.querySelector('figcaption').textContent,/schematic.*no laboratory sample/);
    }
    dom.window.close();
  }
});
