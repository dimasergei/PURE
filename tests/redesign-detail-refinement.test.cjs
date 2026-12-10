'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {refineDetail} = require('../redesign/integration/detail-refinement.cjs');

const output = path.resolve(__dirname, '../public-build');
function read(t, file) {
  const dom = new JSDOM(fs.readFileSync(path.join(output, file), 'utf8'));
  t.after(() => dom.window.close());
  return dom.window.document;
}
const page = (t, route) => read(t, '__pure_design/pages/' + route + '/index.html');

test('blend comparison keeps the native variants, prices, links and images in the shared storefront', t => {
  const native = read(t, 'collections/peptide-blends.html');
  const doc = page(t, 'collections/peptide-blends');
  const main = doc.querySelector('main#view');
  assert.equal(main.querySelectorAll('h1').length, 1);
  assert.equal(main.querySelector('h1').textContent, native.querySelector('main h1').textContent);
  assert.equal(main.getAttribute('aria-labelledby'), main.querySelector('h1').id);
  assert.equal(main.querySelector('.ed-page'), null, 'support fallback must not leak into the collection');
  const list = d => Array.from(d.querySelectorAll('main [data-collection-product]'), card => ({
    id: card.dataset.collectionProduct,
    image: card.querySelector('img').getAttribute('src'),
    prices: Array.from(card.querySelectorAll('[data-usd-cents]'), price => price.dataset.usdCents),
    links: Array.from(card.querySelectorAll('a'), link => link.getAttribute('href'))
  }));
  const expected = list(native);
  assert.ok(expected.length && expected.every(row => row.prices.length && row.links.length));
  assert.deepEqual(list(doc), expected);
  for (const client of ['display-pricing.js', 'locale.js']) {
    assert.equal(Array.from(doc.scripts).filter(s => s.getAttribute('src')?.split('?')[0] === '/' + client).length, 1);
  }
  refineDetail(doc, '/collections/peptide-blends', native);
  assert.deepEqual(list(doc), expected);
  assert.throws(() => refineDetail(doc, '/collections/peptide-blends', null), /native peptide comparison/);
});

test('report and catalog controls have named search regions and each report has a unique heading', t => {
  for (const route of ['shop', 'shop/blends', 'coas', 'product/bpc-157']) {
    const doc = page(t, route);
    const main = doc.querySelector('main');
    if (!route.startsWith('product/')) assert.ok(main.querySelector('[role="search"][aria-label]'));
    if (route.startsWith('shop')) continue;
    const cards = Array.from(main.querySelectorAll('[data-pure-report]'));
    assert.ok(cards.length);
    const headings = cards.map(card => doc.getElementById(card.getAttribute('aria-labelledby')));
    assert.equal(new Set(headings).size, cards.length);
    cards.forEach((card, i) => assert.equal(headings[i], card.querySelector('h2,h3')));
  }
});
