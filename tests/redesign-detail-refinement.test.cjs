'use strict';
const {deliveryInputs} = require('../redesign/integration/public-assets.cjs');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {refineDetail} = require('../redesign/integration/detail-refinement.cjs');

const output = path.resolve(process.env.PURE_PUBLIC_BUILD_DIR || path.join(__dirname, '../public-build'));
const release = require(path.join(output, '../redesign/release-manifest.json'));
const {deliveryAssets} = release;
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
    prices: Array.from(card.querySelectorAll('table [data-usd-cents]'), price => price.dataset.usdCents),
    links: Array.from(card.querySelectorAll('table a,.pure-blend-links a'), link => link.getAttribute('href'))
  }));
  const expected = list(native);
  assert.ok(expected.length && expected.every(row => row.prices.length && row.links.length));
  assert.deepEqual(list(doc), expected);
  assert.equal(main.querySelectorAll('[data-collection-product][data-shop-card] [data-quick-add]').length, expected.length);
  for (const client of ['display-pricing.js', 'locale.js']) {
    assert.equal(Array.from(doc.querySelectorAll('script[src]')).flatMap(s => deliveryInputs(s, deliveryAssets)).filter(src => src.split('?')[0] === '/' + client).length, 1);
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

const catalog = require('../lib/catalog.json');

function localShop(t, route) {
  const markup = fs.readFileSync(path.join(output, '__pure_design/pages', route, 'index.html'), 'utf8');
  const dom = new JSDOM(markup, {url:'https://pure.example.test/' + route, runScripts:'outside-only'});
  const w = dom.window, d = w.document;
  t.after(() => w.close());
  assert.equal(d.querySelector('.cosmetic-card, .cosmetic-detail'), null);
  assert.ok(d.querySelector('#ap-age-dialog'), 'store entry dialog is present on ' + route);
  const cart = [];
  w.AltaStore = {
    cart, product:id=>catalog.find(row=>row.id===id),
    addItems(lines) {
      cart.push(...lines);
      w.localStorage.setItem('pp-cart', JSON.stringify(cart));
    }
  };
  let changeLocale;
  w.AltaLocale = {
    effectiveCurrency:'CAD', countryReady:Promise.resolve(), priceFromCad:c => 'CAD-' + c, price:c => 'USD-' + c,
    onChange(handler) { changeLocale = handler; }
  };
  const {source} = JSON.parse(d.getElementById('pure-commerce-data').textContent);
  assert.ok(source, 'the shop identifies its compact catalog data dependency');
  const scripts = [...d.querySelectorAll('script[src]')];
  const emittedIndex = input => scripts.findIndex(node => deliveryInputs(node, deliveryAssets).includes(input));
  const dataIndex = emittedIndex(source), clientIndex = emittedIndex(release.assets['commerce.js']);
  assert.ok(dataIndex >= 0 && clientIndex > dataIndex, 'published catalog data precedes the commerce client');
  for (const index of [dataIndex, clientIndex]) {
    const filename = new URL(scripts[index].src).pathname;
    w.eval(fs.readFileSync(path.join(output, filename), 'utf8'));
  }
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
  assert.deepEqual(sections.map(s => s.querySelectorAll('[data-shop-card]').length), [37,6,2]);
  const all = () => [...d.querySelectorAll('#catalog-results [data-shop-card]')];
  const initial = all();
  assert.equal(new Set(initial.map(card => card.dataset.shopCard)).size, catalog.length);
  for (const section of sections) assert.ok(d.querySelector('[data-catalog-jump][href="#' + section.id + '"]'));
  const selector = '[data-shop-card="bpc-157"] [data-pure-card-size]';
  const links = () => Array.from(d.querySelectorAll('[data-shop-card="bpc-157"] .product-image,[data-shop-card="bpc-157"] .product-body :is(h2,h3) a'), a => a.getAttribute('href'));
  const clean = '/ca/product/bpc-157';
  assert.deepEqual(links(), [clean, clean]);
  change(selector, '10mg');
  assert.deepEqual(links(), [clean + '?size=10mg', clean + '?size=10mg']);
  change(selector, '5mg');
  assert.deepEqual(links(), [clean, clean]);
  change(selector, '10mg');
  change('#catalog-search', 'BPC 157', 'input');
  assert.deepEqual(sections.map(s => s.querySelector('[data-catalog-subtotal]').textContent), ['1','1','0']);
  assert.equal(d.querySelector('[data-catalog-jump="supplies"]').hidden, true);
  change('#catalog-search', '', 'input');
  assert.equal([...d.querySelector('#catalog-category').options].some(option => option.textContent === 'Hair care'), false);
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
  const card = d.querySelector('[data-shop-card="bpc-157"]');
  assert.equal(card.querySelector('.product-image').pathname, clean);
  card.querySelector('[data-quick-add]').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cart.length, 1);
  assert.equal(cart[0].id, 'bpc-157');
});

test('retired assortments, collections and aliases are absent from publication, search and sitemap', t => {
  const {retiredRoutes} = require('../redesign/integration/catalog-retirement.cjs');
  const manifest = release;
  const search = JSON.parse(fs.readFileSync(path.join(output, 'assets/pure-design/search-index.json')));
  const sitemap = read(t, 'sitemap.xml');
  const urls = new Set(Array.from(sitemap.querySelectorAll('loc'), loc => new URL(loc.textContent).pathname));
  const shop = page(t, 'shop');
  const directory = page(t, 'collection-directory');
  for (const route of retiredRoutes) {
    assert.equal(manifest.pages.some(entry => entry.url === route), false, route);
    assert.equal(search.some(entry => entry.url === route), false, route);
    assert.equal(urls.has(route), false, route);
    assert.equal(fs.existsSync(path.join(output, '__pure_design/pages', route, 'index.html')), false, route);
    for (const document of [shop, directory]) {
      assert.equal(document.querySelector('a[href="' + route + '"]'), null, route);
      for (const script of document.querySelectorAll('script[type="application/ld+json"]')) assert.equal(script.textContent.includes(route+'"'), false, route);
    }
  }
  assert.doesNotMatch(directory.querySelector('main').textContent, /personal care|proposed finished products/i);
  const feed = JSON.parse(fs.readFileSync(path.join(output, 'feeds/catalog.json')));
  assert.deepEqual(feed.map(row => row.variant_id).sort(), catalog.flatMap(row => row.variants.map(variant => row.id + ':' + variant.size)).sort());
  assert.ok(manifest.pages.some(entry => entry.url === '/shop/skin-research'));
  assert.ok(manifest.pages.some(entry => entry.url === '/assortment/dihexa'));
});

test('public homepage retains linked business identity and catalog cards retain canonical product links', t => {
  const d = read(t, 'index.html');
  const meta = d.querySelector('meta[name="description"]').content;
  assert.ok(meta.length >= 100 && meta.length <= 130);
  assert.equal(d.querySelector('meta[property="og:description"]').content, meta);
  assert.equal(d.querySelector('meta[name="twitter:description"]').content, meta);
  const cards = Array.from(page(t, 'shop').querySelectorAll('[data-shop-card]'));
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
  const foreground = image.getAttribute('src');
  const variant = require('../assets/products-pure/manifest.json').find(row => row.product_id === 'bpc-157' && row.size === '5mg');
  assert.equal(foreground, '/' + variant.file);
  const raster = '/assets/merchant-center/2026-12-09/' + path.basename(variant.file, '.svg') + '.png';
  const url = new URL(raster, d.querySelector('link[rel=canonical]').href).href;
  assert.ok(fs.existsSync(path.join(output, raster)));
  assert.equal(d.querySelector('meta[property="og:image:type"]').content, 'image/png');
  assert.equal(Number(d.querySelector('meta[property="og:image:width"]').content), image.width);
  assert.equal(Number(d.querySelector('meta[property="og:image:height"]').content), image.height);
  for (const attr of ['property="og:image"', 'name="twitter:image"']) {
    assert.equal(d.querySelector('meta[' + attr + ']').content, url);
    assert.equal(d.querySelector('meta[' + attr.replace('image"', 'image:alt"') + ']').content, image.alt);
  }
});
