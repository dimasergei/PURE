'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {site} = require('../config/site.ts');
const catalog = require('../lib/catalog.json');
const {appendVialPriceComparison} = require('../scripts/publish-storefront-metadata.cjs');
const pricing = require('../display-pricing.js');

function assertVialPrices(guide) {
  const money = new Intl.NumberFormat('en-CA', {style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol'});
  const table = guide.querySelector('table.pure-catalog-vial-prices');
  assert.equal(table.closest('details, [hidden]'), null);
  assert.match(table.caption.textContent, /per milligram/);
  const basis = guide.querySelector('#' + table.getAttribute('aria-describedby')).textContent;
  assert.match(basis, /retail price for one vial, before discounts and shipping/);
  assert.doesNotMatch(basis, /\b(?:CAD|USD)\b|CA\$/);
  assert.match(basis, /mass on the vial label/);
  assert.match(basis, /assay result for the lot/);
  const rows = Array.from(table.tBodies[0].rows);
  const sizes = [['bpc-157', '5mg', 5], ['bpc-157', '10mg', 10], ['ghk-cu', '50mg', 50], ['ghk-cu', '100mg', 100]];
  assert.equal(rows.length, sizes.length);
  for (const [index, [id, size, mass]] of sizes.entries()) {
    const product = catalog.find(product => product.id === id);
    const variant = product.variants.find(variant => variant.size === size);
    const row = rows[index];
    const link = row.querySelector('th[scope="row"] a');
    assert.equal(link.getAttribute('href'), '/product/' + id + '?size=' + size);
    assert.equal(link.textContent, product.name + ', ' + mass + ' mg');
    const cadPrice = Math.round(Math.round(variant.price * 100) * pricing.reference.usdToCad) / 100;
    assert.equal(row.cells[1].textContent, money.format(cadPrice));
    assert.equal(row.cells[2].textContent, money.format(cadPrice / mass));
    assert.equal(row.cells[2].querySelector('[data-price-divisor]').dataset.priceDivisor, String(mass));
    assert.equal(row.cells[1].querySelector('[data-usd-cents]').dataset.usdCents, String(Math.round(variant.price * 100)));
    assert.doesNotMatch(row.textContent, /CA\$/);
  }
}

function assertVialPriceEligibility(doc) {
  const guide = doc.createElement('div');
  const singleMaterial = {id: 'bpc-157', name: 'BPC-157', category: 'injectables'};
  const ineligibleSizes = ['10mg x 5', '10mg + 5mg', '10 IU', '10 mL', '2mg/mL', '0mg'];
  const variants = ineligibleSizes.map(size => ({size, price: 9}));
  variants.push({size: '1mg', bulk_price: 19}, {size: '2mg', price: -1});
  const sample = {...singleMaterial, variants};
  const blend = {...singleMaterial, id: 'ghk-cu', premixed_blend: true, variants: [{size: '10mg', price: 8}]};
  appendVialPriceComparison(guide, [sample, blend]);
  assert.equal(guide.children.length, 0, 'Omit the comparison when all labels or prices are ineligible');
  variants.push({size: '1.5 mg', price: 10, bulk_price: 20});
  appendVialPriceComparison(guide, [sample, blend]);
  assert.equal(guide.querySelectorAll('tbody tr').length, 1);
  assert.equal(guide.querySelector('tbody a').getAttribute('href'), '/product/bpc-157?size=1.5%20mg');
  const expected = new Intl.NumberFormat('en-CA', {style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol'}).format(Math.round(1000 * pricing.reference.usdToCad) / 100 / 1.5);
  assert.equal(guide.querySelector('tbody tr').lastElementChild.textContent, expected);
}

function assertPublishedShop() {
  const read = file => fs.readFileSync(file, 'utf8');
  const shop = new JSDOM(read('public-build/shop.html'));
  const doc = shop.window.document;
  assert.equal(doc.title, 'Research Catalog for Peptides, Blends & Laboratory Supplies | PURE');
  assert.equal(doc.querySelector('link[rel="canonical"]').href, site.origin + '/shop');
  const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.equal(graph.find(node => node['@type'] === 'CollectionPage').url, site.origin + '/shop');
  assert.equal(doc.querySelectorAll('#pure-catalog-canada').length, 1);
  const guide = doc.querySelector('#ap-main + #pure-catalog-canada');
  assert.equal(guide.querySelector('h2').textContent, 'Compare laboratory research materials');
  assert.equal(guide.closest('details, [hidden]'), null);
  assertVialPrices(guide);
  assertVialPriceEligibility(doc);
  assert.ok(guide.querySelector('[data-catalog-shipping]').textContent.includes(site.shipping.freeThresholdLabel));
  assert.match(guide.querySelector('[data-catalog-currency]').textContent,/selected currency/);
  assert.doesNotMatch(guide.textContent,/\b(?:USD|CAD)\b|CA\$/);
  assert.match(guide.textContent, /same currency and exact total/);
  assert.match(guide.textContent, /Available payment methods appear at checkout/);
  for (const href of ['/buying-in-the-united-states', '/buying-in-canada', '/shop/browse', '/coas', '/research-documentation/what-are-peptides', '/research-documentation/glow-vs-klow', '/shipping-policy', '/product/ghk-cu', '/product/glow', '/product/klow']) {
    assert.ok(guide.querySelector('a[href="' + href + '"]'), 'National catalog links to ' + href);
  }
  const shippingLink = guide.querySelector('a[href="/shipping-policy"]');
  assert.doesNotMatch(guide.textContent, /pick[ -]?up|local delivery/i);
  assert.equal(shippingLink.closest('details, [hidden]'), null);
  assert.equal(doc.querySelectorAll('#pure-catalog-directory').length, 1);
  assert.ok(doc.querySelector('#pure-catalog-canada + details#pure-catalog-directory a[href^="/product/"]'));
  doc.getElementById('ap-main').replaceChildren();
  assert.ok(guide.isConnected, 'Catalog render keeps the national buying guide visible');
  assertVialPrices(guide);
  assert.equal(doc.querySelector('#pure-catalog-local'), null, 'Legacy local link block removed');
  shop.window.close();
  for (const file of ['public-build/cart.html', 'lib/public-catalog-shell.html']) {
    assert.doesNotMatch(read(file), /id="pure-catalog-(?:canada|local|directory)"/, 'Shop links stay out of ' + file);
  }
}

if (require.main === module) assertPublishedShop();
module.exports = {assertPublishedShop};
