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

const cosmetics = require('../lib/cosmetics-catalog.js');
const client = fs.readFileSync(path.resolve(__dirname, '../redesign/client/commerce.js'), 'utf8');

function localShop(t, route) {
  const markup = fs.readFileSync(path.join(output, '__pure_design/pages', route, 'index.html'), 'utf8');
  const dom = new JSDOM(markup, {url:'https://pure.example.test/' + route, runScripts:'outside-only'});
  const w = dom.window, d = w.document;
  t.after(() => w.close());
  assert.ok(d.querySelector('.cosmetic-card, .cosmetic-detail'), 'cosmetics were assembled on ' + route);
  assert.ok(d.querySelector('#ap-age-dialog'), 'store entry dialog is present on ' + route);
  const cart = [];
  w.AltaStore = {
    cart, product:cosmetics.product,
    addItems(lines) {
      cart.push(...lines);
      w.localStorage.setItem('pp-cart', JSON.stringify(cart));
    }
  };
  w.PureCosmetics = cosmetics;
  let changeLocale;
  w.AltaLocale = {
    effectiveCurrency:'CAD', countryReady:Promise.resolve(), priceFromCad:c => 'CAD-' + c, price:c => 'USD-' + c,
    onChange(handler) { changeLocale = handler; }
  };
  w.eval(client);
  const change = (selector, value, event='change') => {
    const field = d.querySelector(selector);
    field.value = value;
    field.dispatchEvent(new w.Event(event, {bubbles:true}));
  };
  return {d, cart, change, currency(code) { w.AltaLocale.effectiveCurrency = code; changeLocale(); }};
}

test('all store sections keep a single set of cards across search, sorting, quantity changes and reset', async t => {
  const {d, cart, change} = localShop(t,'shop');
  const sections = [...d.querySelectorAll('[data-catalog-section]')];
  assert.deepEqual(sections.map(s => s.querySelectorAll('[data-shop-card]').length), [37,6,2,12]);
  const all = () => [...d.querySelectorAll('#catalog-results [data-shop-card]')];
  const initial = all();
  assert.equal(new Set(initial.map(card => card.dataset.shopCard)).size, 57);
  for (const section of sections) assert.ok(d.querySelector('[data-catalog-jump][href="#' + section.id + '"]'));
  const selector = '[data-shop-card="bpc-157"] [data-pure-card-size]';
  const links = () => Array.from(d.querySelectorAll('[data-shop-card="bpc-157"] .product-image,[data-shop-card="bpc-157"] .product-body :is(h2,h3) a'), a => a.getAttribute('href'));
  const clean = '/product/bpc-157';
  assert.deepEqual(links(), [clean, clean]);
  change(selector, '10mg');
  assert.deepEqual(links(), [clean + '?size=10mg', clean + '?size=10mg']);
  change(selector, '5mg');
  assert.deepEqual(links(), [clean, clean]);
  change(selector, '10mg');
  change('#catalog-search', 'BPC 157', 'input');
  assert.deepEqual(sections.map(s => s.querySelector('[data-catalog-subtotal]').textContent), ['1','1','0','0']);
  assert.equal(d.querySelector('[data-catalog-jump="supplies"]').hidden, true);
  change('#catalog-search', '', 'input');
  change('#catalog-category', 'Hair care');
  assert.equal(all().filter(card => !card.hidden).length, 4);
  change('#catalog-category', '');
  change('#catalog-sort', 'price-desc');
  const prices = all().map(card => Number(card.dataset.purePrice));
  assert.deepEqual(prices, prices.slice().sort((a,b) => b-a));
  change('#catalog-search', 'no such product', 'input');
  assert.equal(d.getElementById('catalog-empty').hidden, false);
  d.querySelector('[data-reset-catalog]').click();
  assert.deepEqual(all().map(el => el.dataset.shopCard), initial.map(el => el.dataset.shopCard));
  assert.ok(all().every((card, i) => initial[i] === card));
  assert.equal(d.querySelector(selector).value, '10mg');
  const card = d.querySelector('[data-shop-card="copper-peptide-shampoo"]');
  assert.equal(card.querySelector('.product-image').pathname, '/assortment/copper-peptide-shampoo');
  card.querySelector('[data-quick-add]').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cart.length, 1);
  assert.equal(cart[0].id, 'copper-peptide-shampoo');
});

test('each cosmetic has a single canonical product offer and matches CAD and USD checkout tiers', async t => {
  for (const item of cosmetics.cosmeticsCatalog()) {
    const {d, change, currency, cart} = localShop(t,'assortment/' + item.id);
    assert.equal(d.querySelector('main h1').textContent, item.name);
    const graph = [...d.querySelectorAll('script[type="application/ld+json"]')].flatMap(script => {
      const data = JSON.parse(script.textContent);
      return data['@graph'] || [data];
    });
    const products = graph.filter(node => node['@type'] === 'Product');
    const page = graph.find(node => node['@type'] === 'WebPage');
    const canonical = d.querySelector('link[rel="canonical"]').getAttribute('href');
    assert.equal(products.length, 1);
    const defined = products[0];
    assert.equal(defined['@id'], page.mainEntity['@id']);
    assert.equal(defined.url, canonical);
    assert.equal(defined.sku, item.sku_code);
    assert.equal(defined.name, item.name);
    assert.equal(defined.description, item.blurb);
    assert.equal(defined.image, new URL(item.image, canonical).href);
    assert.equal(defined.brand.name, 'PURE');
    assert.deepEqual(defined.offers, {'@type':'Offer', url:canonical, priceCurrency:'CAD', price:(item.variants[0].cad_cents/100).toFixed(2)});
    assert.doesNotMatch(JSON.stringify(graph), /product concept|proposed assortment|availability|aggregateRating|reviewCount|nutrition|ingredients/i);
    assert.equal(d.querySelectorAll('main [data-detail-product]').length, 1);
    assert.equal(d.querySelectorAll('.care-contents li').length, item.includes?.length || 0);
    assert.equal(d.querySelectorAll('.merch-note, .merch-concept').length, 0);
    for (const qty of [1,2,3,4,5,9,10,100]) {
      const quote = cosmetics.unit(item, item.variants[0], qty);
      change('#detail-quantity', String(qty), 'input');
      currency('CAD');
      assert.equal(d.querySelector('#detail-price').textContent.trim().split(' ')[0], 'CAD-' + quote.cad_cents);
      currency('USD');
      assert.equal(d.querySelector('#detail-price').textContent.trim().split(' ')[0], 'USD-' + quote.usd_cents);
    }
    change('#detail-quantity','5','input');
    d.querySelector('[data-add-product]').click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(cart.length, 1);
    assert.equal(cart[0].id, item.id);
    assert.equal(cart[0].size, item.variants[0].size);
    assert.equal(cart[0].qty, 5);
  }
});

test('shop and care collections expose current names without duplicate product offers', t => {
  for (const [route,count] of Object.entries({
    shop:12, 'collections/finished-cosmetics':12, 'collections/face-care':4, 'collections/body-care':4, 'collections/hair-care':4,
    'collections/skin-care-formats':6, 'collections/scalp-care':3, 'collections/skincare-assortment':8, 'collections/cosmetic-appearance':3
  })) {
    const doc = page(t, route);
    assert.equal(doc.querySelectorAll('[data-cosmetic-product]').length, count);
    const nodes = Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).flatMap(tag => {
      const data = JSON.parse(tag.textContent);
      return data['@graph'] || [data];
    });
    assert.equal(nodes.filter(node => node['@type'] === 'CollectionPage').length, 1);
    assert.equal(nodes.filter(node => node['@type'] === 'Product').length, 0);
    assert.doesNotMatch(JSON.stringify(nodes), /cosmetic concept|finished cosmetic enquiry|proposed |packaging concept/i);
  }
});

test('public homepage has clean default links, nested card headings and linked business identity', t => {
  const d = read(t, 'index.html');
  const meta = d.querySelector('meta[name="description"]').content;
  assert.ok(meta.length >= 100 && meta.length <= 130);
  assert.equal(d.querySelector('meta[property="og:description"]').content, meta);
  assert.equal(d.querySelector('meta[name="twitter:description"]').content, meta);
  const cards = Array.from(d.querySelectorAll('[data-shop-card]'));
  assert.ok(cards.length > 0);
  for (const card of cards) {
    const href = card.querySelector('.product-body h3 a').getAttribute('href');
    assert.match(href, /^\/(product|assortment)\/[\w-]+$/);
    assert.equal(card.querySelector('.product-image').getAttribute('href'), href);
  }
  const graph = JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  const org = graph.find(n => n['@type'] === 'Organization');
  const home = graph.find(n => n['@type'] === 'WebPage');
  assert.equal(home.description, meta);
  assert.equal(home.about['@id'], org['@id']);
  assert.equal(home.isPartOf['@id'], graph.find(n => n['@type'] === 'WebSite')['@id']);
  for (const url of org.sameAs) assert.equal(d.querySelectorAll('footer a[href="' + url + '"]').length, 1);
  assert.equal(d.querySelectorAll('img:not([alt])').length, 0);
  assert.ok(page(t, 'shop/blends').querySelector('main a[href="/collections/peptide-blends"]'));
});

test('shared product previews use the actual main image and its alt text', t => {
  const d = page(t,'product/bpc-157');
  const image = d.querySelector('.detail-image img');
  const url = new URL(image.getAttribute('src'), d.querySelector('link[rel=canonical]').href).href;
  for (const attr of ['property="og:image"', 'name="twitter:image"']) {
    assert.equal(d.querySelector('meta[' + attr + ']').content, url);
    assert.equal(d.querySelector('meta[' + attr.replace('image"', 'image:alt"') + ']').content, image.alt);
  }
});
