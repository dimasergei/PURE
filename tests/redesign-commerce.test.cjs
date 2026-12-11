'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {createCommerceContext, transformCommerce} = require('../redesign/integration/commerce.cjs');
const {optimizeImages, readCatalogAsset} = require('../redesign/integration/responsive-media.cjs');
const {transformPresentation} = require('../redesign/integration/presentation.cjs');
const {installShell} = require('../redesign/integration/shell.cjs');
const {productIntro} = require('../lib/product-static-content.cjs');
const catalog = require('../lib/catalog.json');
const pricing = require('../display-pricing.js');
const quantityPricing = require('../quantity-pricing.js');
const reports = require('../data/supplier-coas.json').reports;
const root = path.resolve(__dirname, '..');
const nativeDocuments = new Map(catalog.map(product => ['/product/' + product.id, new JSDOM(productIntro(product)).window.document]));
const context = createCommerceContext({root, nativeDocuments, manifest: require('../redesign/package/page-manifest.json')});
const client = fs.readFileSync(path.join(root, 'redesign/client/commerce.js'), 'utf8');

function page(route, query = '') {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'redesign/package/site', route === '/' ? '' : route.slice(1), 'index.html'), 'utf8'), {url: 'https://getpurelabs.com' + route + query, runScripts: 'outside-only', pretendToBeVisual: true});
  transformCommerce({document: dom.window.document, route, nativeDocument: nativeDocuments.get(route), context});
  transformPresentation(dom.window.document, route);
  return dom;
}

function enhance(dom, {closedGate = true, currency = 'CAD', denyStorage = false} = {}) {
  const {window} = dom;
  const document = window.document;
  const gate = document.createElement('dialog'); gate.id = 'ap-age-dialog';
  gate.innerHTML = '<button data-action="age-confirm">Confirm</button>';
  if (!closedGate) gate.setAttribute('open', '');
  document.body.append(gate);
  let lines = [];
  const additions = [];
  const messages = [];
  const listeners = [];
  window.PureDisplayPricing = pricing;
  window.AltaLocale = {
    effectiveCurrency: currency, countryReady: Promise.resolve(),
    price: usdCents => '<span class="pure-price" data-usd-cents="' + usdCents + '"><span class="pure-price-value">' + pricing.formatUsdCents(usdCents, {currency}) + '</span></span>',
    onChange(listener) { listeners.push(listener); }
  };
  window.AltaStore = {
    product(id) { return catalog.find(product => product.id === id); },
    get cart() { return lines; },
    toast(message) { messages.push(message); },
    bulkAmounts(price, count, units) {
      const unit = currency === 'CAD' ? pricing.cadCents(Math.round(price * 100)) : Math.round(price * 100);
      const grossCents = unit * count;
      return {grossCents, netCents: grossCents - quantityPricing.bulkDiscountCents(grossCents, units)};
    },
    bulkMoney(cents, {divisor}) { return pricing.formatUsdCents(Math.round(cents / divisor), {currency: 'USD'}); },
    addItems(items) {
      additions.push(...items);
      for (const item of items) {
        const product = this.product(item.id), variant = product.variants.find(variant => variant.size === item.size);
        const existing = lines.find(line => line.id === item.id && line.size === item.size);
        if (existing && existing.qty + item.qty > 100) throw new Error('A cart line can contain up to 100 units.');
        if (existing) existing.qty += item.qty;
        else lines.push({...item, price: variant.price, name: product.name, key: item.id + ':' + item.size});
      }
      window.localStorage.setItem('pp-cart', JSON.stringify(lines));
      window.dispatchEvent(new window.CustomEvent('alta:cart'));
    }
  };
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new window.Event('close')); };
  if (denyStorage) window.Storage.prototype.setItem = function () { throw new Error('Storage denied'); };
  window.eval(client);
  return {additions, messages, gate, listeners, document, window};
}
const tick = () => new Promise(resolve => setImmediate(resolve));
function change(dom, selector, value, type = 'change') {
  const node = dom.window.document.querySelector(selector); node.value = value; node.dispatchEvent(new dom.window.Event(type, {bubbles: true})); return node;
}

test('all 45 catalog entries and 84 variants use current USD markup without script execution', () => {
  const dom = page('/shop');
  const {document} = dom.window;
  assert.equal(document.querySelectorAll('[data-shop-card]').length, 45);
  const payload = JSON.parse(document.getElementById('pure-commerce-data').textContent);
  assert.equal(payload.products.reduce((sum, product) => sum + product.variants.length, 0), 84);
  assert.equal(document.querySelector('[data-pure-search],[data-pure-order]'), null);
  for (const destination of ['/coas', '/volume-pricing', '/shipping-policy']) {
    assert.ok(document.querySelector('.shop-intro a[href="' + destination + '"]'));
  }
  for (const product of catalog) {
    const card = document.querySelector('[data-shop-card="' + product.id + '"]');
    assert.equal(card.querySelector('.card-money').textContent, pricing.formatUsdCents(Math.round(product.variants[0].price * 100)));
    assert.equal(Number(card.querySelector('[data-usd-cents]').dataset.usdCents), Math.round(product.variants[0].price * 100));
    assert.equal(card.querySelector('.card-desc').textContent, product.blurb);
    assert.equal(card.querySelector('[data-quick-add]').disabled, true);
    assert.equal(card.hidden, false);
  }
  assert.equal(document.querySelector('[data-card-size]'), null, 'native delegated selectors cannot replace redesigned cards');
  assert.doesNotMatch(document.querySelector('#view').innerHTML, /demo cart|original product page|Prices are shown in USD/);
  dom.window.close();
});

test('all 45 current scientific notes and 117 related product links survive transformation unchanged', () => {
  let related = 0;
  for (const product of catalog) {
    const dom = page('/product/' + product.id);
    const source = nativeDocuments.get('/product/' + product.id).querySelector('[data-product-reference]');
    const actual = dom.window.document.querySelector('[data-product-reference]');
    assert.equal(actual.innerHTML, source.innerHTML, product.id);
    const heading = [...actual.querySelectorAll('h2')].find(node => node.textContent === 'Related materials');
    related += heading?.nextElementSibling.querySelectorAll('a').length || 0;
    assert.equal(dom.window.document.querySelectorAll('[role="tabpanel"][hidden]').length, 0);
    assert.equal(dom.window.document.querySelector('.detail-tabs').hidden, true);
    assert.equal(dom.window.document.getElementById('detail-quantity').max, '100');
    dom.window.close();
  }
  assert.equal(related, 117);
});

test('report archive contains all 87 safe originals and four explicit WBS provenance labels', () => {
  const dom = page('/coas'); const document = dom.window.document;
  const cards = [...document.querySelectorAll('#report-results [data-pure-report]')];
  assert.equal(cards.length, 87);
  assert.equal(cards.filter(card => /Laboratory verificationNot independently confirmed/.test(card.textContent)).length, 4);
  assert.equal(cards.filter(card => card.querySelectorAll('.labs-chip').length===1 && ['Sample reference','Supplier report'].includes(card.querySelector('.labs-chip').textContent)).length, 87);
  assert.equal(document.querySelectorAll('#report-results .report-intake').length,1);
  assert.equal(document.querySelectorAll('#report-results .labs-report-info').length,87);
  assert.doesNotMatch(document.querySelector('#report-results').textContent, /Lot matched|Fulfilled-lot match/);
  for (const report of reports) {
    const card = document.getElementById('report-' + report.id);
    assert.equal(card.hidden, false);
    if (report.document_type === 'images') {
      assert.deepEqual([...card.querySelectorAll('.coa-image-sheets img')].map(img => img.src), report.document_pages);
      assert.ok([...card.querySelectorAll('img')].every(img => img.alt.includes(report.report_id)));
      assert.ok([...card.querySelectorAll('a')].some(link => link.href === report.source_library_url));
      assert.ok([...card.querySelectorAll('a')].every(link => !report.document_pages.includes(link.href)));
    } else {
      assert.ok([...card.querySelectorAll('a')].some(link => link.href === report.document_url));
    }
    assert.ok(card.textContent.includes(report.supplier));
    assert.ok(card.textContent.includes(report.report_client));
  }
  assert.match(document.querySelector('.lede').textContent, /none is linked to PURE inventory or a fulfilled order/);
  dom.window.close();
});

test('product report panels contain current references for all strengths, including WBS', () => {
  const dom = page('/product/retatrutide');
  const cards = dom.window.document.querySelectorAll('#panel-documents [data-pure-report]');
  assert.equal(cards.length, reports.filter(report => report.product_id === 'retatrutide').length);
  assert.equal([...cards].filter(card => /Laboratory verificationNot independently confirmed/.test(card.textContent)).length, 2);
  assert.ok(dom.window.document.querySelector('#panel-overview [data-product-report-summary]'));
  dom.window.close();
});

test('primary static bulk estimates apply quantity discounts to the USD bulk list', () => {
  const dom = page('/product/bpc-157'); const variant = catalog.find(product => product.id === 'bpc-157').variants[0];
  for (const node of dom.window.document.querySelectorAll('[data-pure-bulk-estimate]')) {
    const units = Number(node.dataset.bulkUnits);
    const gross = Math.round(variant.bulk_price * 100) * units;
    assert.equal(node.textContent, pricing.formatUsdCents((gross - quantityPricing.bulkDiscountCents(gross, units)) / units, {currency:"USD"}));
  }
  assert.match(dom.window.document.querySelector('.bulk-table').textContent, /Regular cart purchases use the displayed retail unit price/);
  dom.window.close();
});

test('detail selection, quantity, persisted cart and clean cart link use the native API', async () => {
  const dom = page('/product/bpc-157', '?size=10mg'); const api = enhance(dom);
  assert.equal(api.document.querySelector('#detail-size').value, '10mg');
  const selectedReport = reports.find(report => report.product_id === 'bpc-157' && report.size === '10mg');
  assert.ok(api.document.querySelector('#detail-reports').href.endsWith('size=10mg#report-' + selectedReport.id));
  assert.match(api.document.querySelector('#detail-reports').textContent, /Supplier sample report · 10mg/);
  const expectedImage = require('../assets/products-pure/manifest.json').find(image => image.product_id === 'bpc-157' && image.size === '10mg');
  assert.equal(api.document.querySelector('.detail-image img').getAttribute('src'), '/' + expectedImage.file);
  change(dom, '#detail-quantity', '3', 'input');
  api.document.querySelector('[data-add-product]').click(); await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(api.additions)), [{id: 'bpc-157', size: '10mg', qty: 3}]);
  assert.equal(JSON.parse(api.window.localStorage.getItem('pp-cart'))[0].qty, 3);
  assert.equal(api.document.querySelector('[data-cart-feedback] a').getAttribute('href'), '/cart');
  change(dom, '#detail-size', '5mg');
  assert.equal(api.window.location.search, '?qty=3', 'returning to the default size keeps only the selected quantity');
  assert.equal(api.document.querySelector('[data-cart-feedback]').hidden, true);
  dom.window.close();
});

test('a regional switch preserves the edited quantity in both the counterpart link and the current history entry', () => {
  const dom = page('/product/bpc-157', '?size=10mg&qty=8#reviews');
  const d = dom.window.document;
  for (const code of ['USD','CAD']) {
    const link = d.createElement('a');
    link.dataset.marketOffer = code;
    d.querySelector('.retail-currency').after(link);
  }
  const {window} = enhance(dom);
  const url = () => new URL(window.location.href);
  const cad = () => new URL(d.querySelector('[data-market-offer="CAD"]').href);
  assert.equal(d.querySelector('#detail-quantity').value, '8');
  const entries = window.history.length;
  for (const qty of ['4', '1', '100']) {
    change(dom, '#detail-quantity', qty, 'input');
    assert.equal(url().search, cad().search);
    assert.equal(url().searchParams.get('qty'), qty === '1' ? null : qty);
    assert.equal(url().searchParams.get('size'), '10mg');
    assert.equal(cad().pathname, '/ca/product/bpc-157');
    assert.equal(cad().hash, '#reviews');
    assert.equal(window.history.length, entries);
  }
  for (const invalid of ['', '101', '1.5']) {
    change(dom, '#detail-quantity', invalid, 'input');
    assert.equal(url().searchParams.get('qty'), '100');
  }
  const restored = page('/product/bpc-157', url().search + url().hash);
  enhance(restored);
  assert.equal(restored.window.document.querySelector('#detail-quantity').value, '100');
  assert.equal(restored.window.document.querySelector('#detail-size').value, '10mg');
  restored.window.close();
  dom.window.close();
});

test('responsive detail, gallery and zoom images follow the selected SKU', () => {
  const dom = page('/product/bpc-157');
  const document = dom.window.document;
  const product = JSON.parse(document.getElementById('pure-commerce-data').textContent).products.find(p => p.id === 'bpc-157');
  const candidates = new Map(product.variants.map(variant => [
    variant.image, '/media/' + variant.size + '-240.webp 240w, ' + variant.image + ' 1081w'
  ]));
  optimizeImages(document, candidates);
  const image = document.querySelector('.detail-image img');
  const thumb = document.querySelector('.size-gallery img');
  assert.equal(image.getAttribute('fetchpriority'), 'high');
  assert.equal(image.getAttribute('loading'), 'eager');
  assert.equal(thumb.getAttribute('loading'), 'lazy');
  assert.equal(thumb.sizes, '48px');
  enhance(dom);
  for (const variant of [...product.variants].reverse()) {
    change(dom, '#detail-size', variant.size);
    assert.equal(image.srcset, candidates.get(variant.image));
    assert.equal(image.getAttribute('src'), variant.image);
    document.querySelector('[data-zoom]').click();
    const zoom = document.querySelector('.pure-product-zoom img');
    assert.equal(new URL(zoom.src).pathname, variant.image);
    document.querySelector('.pure-zoom-close').click();
  }
  dom.window.close();
});

test('shop hydration loads a content-addressed catalog before its client while retaining every static product', t => {
  const directory = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pure-responsive-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const dom = page('/shop');
  t.after(() => dom.window.close());
  const document = dom.window.document;
  const node = document.getElementById('pure-commerce-data');
  const original = JSON.parse(node.textContent);
  const sku = original.products[0].variants[0];
  const candidates = new Map([[sku.image, '/small.webp 96w, /card.webp 240w, /retina.webp 480w, /large.webp 800w, ' + sku.image + ' 1081w']]);
  optimizeImages(document, candidates, directory);
  assert.equal(document.querySelectorAll('[data-shop-card]').length, 45);
  const image = document.querySelector('.product-image img');
  assert.equal(image.srcset, '/card.webp 240w, /retina.webp 480w, /large.webp 800w');
  const marker = JSON.parse(node.textContent);
  assert.doesNotThrow(() => dom.window.eval(client));
  assert.ok(document.querySelector('[data-shop-card] a[href^="/product/"]'));
  assert.equal(document.querySelector('[data-quick-add]').disabled, true);
  assert.ok(node.textContent.length < 130);
  assert.equal(node.nextElementSibling.getAttribute('src'), marker.source);
  assert.equal(node.nextElementSibling.hasAttribute('defer'), true);
  const source = fs.readFileSync(path.join(directory, path.basename(marker.source)), 'utf8');
  assert.ok(marker.source.includes(require('../lib/storefront-asset-versions.cjs').digest(source)));
  assert.equal(readCatalogAsset(source).products.length, 45);
  dom.window.eval(source);
  enhance(dom);
  const card = document.querySelector('[data-shop-card="retatrutide"]');
  assert.equal(card.querySelector('[data-quick-add]').disabled, false);
  change(dom, '[data-shop-card="retatrutide"] [data-pure-card-size]', '15mg');
  assert.match(card.querySelector('.product-image img').src, /15mg/);
});

test('hero preload, reflection and selector use the matching responsive artwork', () => {
  const fallback = '/assets/pure-design/bottle.webp';
  const alternate = '/assets/pure-design/second.webp';
  const contents = '<link rel="preload" as="image" href="' + fallback + '">' +
    '<div class="hero"><img class="hero-vial" src="' + fallback + '">' +
    '<img data-pure-hero-reflection src="' + fallback + '"></div>' +
    '<script type="application/json" id="pure-hero-variants">' + JSON.stringify({second:{image:alternate}}) + '</script>';
  const dom = new JSDOM(contents);
  const document = dom.window.document;
  const candidates = new Map([fallback, alternate].map(src => [src, src.replace('.webp','-240.webp') + ' 240w, ' + src + ' 740w']));
  optimizeImages(document, candidates);
  const image = document.querySelector('.hero-vial');
  assert.equal(image.srcset, candidates.get(fallback));
  assert.equal(document.querySelector('[data-pure-hero-reflection]').srcset, image.srcset);
  const preload = document.querySelector('[as="image"]');
  assert.equal(preload.getAttribute('imagesizes'), image.sizes);
  assert.equal(preload.getAttribute('imagesrcset'), image.srcset);
  assert.equal(JSON.parse(document.getElementById('pure-hero-variants').textContent).second.srcset, candidates.get(alternate));
  dom.window.close();
});

test('quick add respects the chosen card size and avoids the native card change selector', async () => {
  const dom = page('/shop'); const api = enhance(dom);
  const selector = '[data-shop-card="retatrutide"] [data-pure-card-size]';
  change(dom, selector, '30mg');
  const card = api.document.querySelector('[data-shop-card="retatrutide"]');
  const variant = catalog[0].variants.find(variant => variant.size === '30mg');
  assert.equal(card.querySelector('.card-money').textContent, pricing.formatUsdCents(Math.round(variant.price * 100),{currency:'CAD'}));
  assert.match(card.querySelector('.product-image').href, /size=30mg$/);
  card.querySelector('[data-quick-add]').click(); await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(api.additions)), [{id: 'retatrutide', size: '30mg', qty: 1}]);
  assert.ok(api.document.querySelector('[data-shop-card="retatrutide"]'));
  dom.window.close();
});

test('entry dialog, denied storage and invalid quantity prevent cart writes', async t => {
  for (const scenario of [
    {name: 'entry confirmation', options: {closedGate: false}, expected: /entry confirmation/},
    {name: 'blocked storage', options: {denyStorage: true}, expected: /Allow site storage/},
    {name: 'invalid quantity', value: '101', expected: /between 1 and 100/},
    {name: 'fractional quantity', value: '1.5', expected: /whole quantity/}
  ]) await t.test(scenario.name, async () => {
    const dom = page('/product/bpc-157'); const api = enhance(dom, scenario.options);
    if (scenario.value) change(dom, '#detail-quantity', scenario.value, 'input');
    api.document.querySelector('[data-add-product]').click(); await tick();
    assert.equal(api.additions.length, 0);
    assert.match(api.document.querySelector('[data-cart-feedback]').textContent, scenario.expected);
    dom.window.close();
  });
});

test('research peptide heading is static and its Geist preload precedes page assets', t => {
  const route = '/shop/research-peptides';
  const dom = page(route);
  t.after(() => dom.window.close());
  const {document} = dom.window;
  installShell(document, route);
  installShell(document, route);
  assert.equal(document.querySelector('main h1#page-title').textContent, 'Research peptides');
  const preloads = document.querySelectorAll('link[rel="preload"][as="font"][data-pure-font-preload]');
  assert.equal(preloads.length, 1);
  const [font] = preloads;
  assert.equal(font.getAttribute('href'), '/assets/pure-design/geist-latin.woff2');
  assert.equal(font.getAttribute('crossorigin'), 'anonymous');
  assert.equal(font.getAttribute('fetchpriority'), 'high');
  const firstAsset = document.head.querySelector('link[rel="stylesheet"],script[src]');
  assert.ok(font.compareDocumentPosition(firstAsset) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
});

test('research peptide collection preserves rendered cards on initial enhancement and restores catalog order after a sort', t => {
  const dom = page('/shop/research-peptides');
  t.after(() => dom.window.close());
  const grid = dom.window.document.getElementById('catalog-results');
  const cards = () => [...grid.querySelectorAll('[data-shop-card]')];
  const initial = cards();
  assert.equal(initial.length, 43);
  const observer = new dom.window.MutationObserver(() => {});
  observer.observe(grid, {childList:true});
  enhance(dom);
  assert.equal(observer.takeRecords().length, 0);
  observer.disconnect();
  change(dom, '#catalog-sort', 'name');
  assert.notDeepEqual(cards(), initial);
  change(dom, '#catalog-sort', 'default');
  assert.deepEqual(cards(), initial);
});

test('catalog text, group, price sorting and reset operate on the full static list', () => {
  const dom = page('/shop'); const api = enhance(dom);
  change(dom, '#catalog-search', 'BPC 157', 'input');
  assert.deepEqual([...api.document.querySelectorAll('#catalog-results [data-shop-card]:not([hidden])')].map(card => card.dataset.shopCard), ['bpc-157', 'bpc-tb-500']);
  change(dom, '#catalog-search', '', 'input'); change(dom, '#catalog-category', 'Tissue research');
  assert.equal(api.document.querySelectorAll('#catalog-results [data-shop-card]:not([hidden])').length, 7);
  change(dom, '#catalog-category', ''); change(dom, '#catalog-sort', 'price-desc');
  const values = [...api.document.querySelectorAll('#catalog-results [data-shop-card]')].map(card => Number(card.dataset.purePrice));
  assert.deepEqual(values, values.slice().sort((a, b) => b - a));
  change(dom, '#catalog-search', 'no-such-compound', 'input');
  assert.equal(api.document.querySelector('#catalog-empty').hidden, false);
  api.document.querySelector('[data-reset-catalog]').click();
  assert.equal(api.document.querySelectorAll('#catalog-results [data-shop-card]:not([hidden])').length, 45);
  assert.equal(api.document.activeElement.id, 'catalog-search');
  dom.window.close();
});

test('report URL filters, exact size matching, supplier selection and clear are accessible', () => {
  const dom = page('/coas', '?product=tirzepatide&size=30mg'); const api = enhance(dom);
  const visible = () => [...api.document.querySelectorAll('#report-results [data-pure-report]:not([hidden])')];
  assert.equal(visible().length, reports.filter(report => report.product_id === 'tirzepatide' && report.size === '30mg').length);
  change(dom, '#report-supplier', 'wbspeptide');
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].dataset.pureReport, 'wbs-janoshik-205038');
  api.document.querySelector('[data-reset-reports]').click();
  assert.equal(visible().length, 87); assert.equal(api.document.activeElement.id, 'report-search');
  change(dom, '#report-search', '10mg', 'input');
  assert.ok(visible().length > 0); assert.ok(visible().every(report => !report.dataset.reportSize.startsWith('100')));
  change(dom, '#report-search', 'not-a-real-lot', 'input');
  assert.equal(api.document.querySelector('#report-empty').hidden, false);
  dom.window.close();
});

test('tabs support arrow, Home and End keys; image dialog returns focus', () => {
  const dom = page('/product/bpc-157'); const api = enhance(dom);
  const tabs = [...api.document.querySelectorAll('[data-product-tab]')];
  assert.equal(api.document.querySelectorAll('[role="tabpanel"]:not([hidden])').length, 1);
  tabs[0].focus(); tabs[0].dispatchEvent(new api.window.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
  assert.equal(api.document.activeElement, tabs[1]); assert.equal(api.document.querySelector('#panel-specs').hidden, false);
  tabs[1].dispatchEvent(new api.window.KeyboardEvent('keydown', {key: 'End', bubbles: true}));
  assert.equal(api.document.activeElement, tabs.at(-1));
  assert.equal(tabs.at(-1).getAttribute('aria-controls'), 'reviews');
  tabs.at(-1).dispatchEvent(new api.window.KeyboardEvent('keydown', {key: 'Home', bubbles: true}));
  assert.equal(api.document.activeElement, tabs[0]);
  api.document.querySelector('[data-zoom]').click();
  assert.equal(api.document.querySelector('.pure-product-zoom').open, true);
  assert.equal(api.document.activeElement.className, 'pure-zoom-close');
  api.document.querySelector('.pure-zoom-close').click();
  assert.equal(api.document.activeElement, api.document.querySelector('[data-zoom]'));
  dom.window.close();
});

test('each featured filter has a current product and report lookup submits a clean URL without JavaScript', () => {
  const dom = page('/'); const document = dom.window.document;
  assert.equal(document.getElementById('home-report').getAttribute('action'), '/coas');
  assert.equal(document.querySelector('#home-report input').name, 'q');
  assert.match(document.querySelector('#home-report').textContent, /87 records/);
  enhance(dom);
  for (const button of document.querySelectorAll('[data-feature-group]')) {
    button.click();
    assert.ok(document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])').length > 0, button.textContent);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
  }
  dom.window.close();
});

test('featured products stay fully available without JavaScript or valid commerce data', async t => {
  for (const scenario of ['no script', 'missing payload', 'invalid JSON', 'null payload', 'unsupported version']) await t.test(scenario, st => {
    const dom = page('/'); st.after(() => dom.window.close());
    const document = dom.window.document;
    const payload = document.getElementById('pure-commerce-data');
    if (scenario === 'missing payload') payload.remove();
    if (scenario === 'invalid JSON') payload.textContent = '{';
    if (scenario === 'null payload') payload.textContent = 'null';
    if (scenario === 'unsupported version') payload.textContent = JSON.stringify({version: 999, products: []});
    if (scenario !== 'no script') enhance(dom);
    assert.equal(document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])').length, 9);
    const toggle = document.querySelector('[data-pure-featured-toggle]');
    assert.equal(toggle.hidden, true);
    assert.equal(toggle.getAttribute('aria-controls'), 'featured-grid');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  });
});

test('featured disclosure starts at four and keeps size selection and native quick add intact', async t => {
  const dom = page('/'); t.after(() => dom.window.close());
  const api = enhance(dom), document = api.document;
  const cards = [...document.querySelectorAll('#featured-grid [data-shop-card]')];
  const toggle = document.querySelector('[data-pure-featured-toggle]');
  assert.deepEqual(cards.filter(card => !card.hidden), cards.slice(0, 4));
  assert.equal(toggle.hidden, false);
  assert.equal(toggle.textContent, 'Show all products');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(document.querySelector('[data-feature-count]').textContent, '4 of 9 featured products shown.');
  const card = document.querySelector('#featured-grid [data-shop-card="retatrutide"]');
  change(dom, '#featured-grid [data-shop-card="retatrutide"] [data-pure-card-size]', '30mg');
  assert.match(card.querySelector('.product-image').getAttribute('href'), /size=30mg$/);
  card.querySelector('[data-quick-add]').click(); await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(api.additions)), [{id: 'retatrutide', size: '30mg', qty: 1}]);
  assert.equal(document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])').length, 4);
  toggle.dispatchEvent(new api.window.MouseEvent('click', {bubbles: true, detail: 1}));
  assert.equal(document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])').length, 9);
  assert.equal(toggle.textContent, 'Show fewer products');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(document.querySelector('[data-feature-count]').textContent, '9 of 9 featured products shown.');
});

test('featured limit applies to current filter matches and a filter change resets disclosure', t => {
  const dom = page('/'); t.after(() => dom.window.close());
  const document = dom.window.document;
  const cards = [...document.querySelectorAll('#featured-grid [data-shop-card]')];
  for (const card of cards.slice(0, 6)) card.dataset.pureGroup = 'Tissue research';
  enhance(dom);
  const toggle = document.querySelector('[data-pure-featured-toggle]');
  document.querySelector('[data-feature-group="Tissue research"]').click();
  assert.deepEqual(cards.filter(card => !card.hidden), cards.slice(0, 4));
  assert.equal(document.querySelector('[data-feature-count]').textContent, '4 of 6 featured products shown in Tissue research.');
  toggle.click();
  assert.deepEqual(cards.filter(card => !card.hidden), cards.slice(0, 6));
  assert.equal(document.querySelector('[data-feature-count]').textContent, '6 of 6 featured products shown in Tissue research.');
  document.querySelector('[data-feature-group=""]').click();
  assert.deepEqual(cards.filter(card => !card.hidden), cards.slice(0, 4));
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  document.querySelector('[data-feature-group="Neuroscience research"]').click();
  assert.equal(cards.filter(card => !card.hidden).length, 1);
  assert.equal(toggle.hidden, true);
});

test('featured keyboard disclosure and filters do not leave focus or scroll-reveal state on hidden cards', t => {
  const dom = page('/'); t.after(() => dom.window.close());
  const api = enhance(dom), document = api.document;
  const cards = [...document.querySelectorAll('#featured-grid [data-shop-card]')];
  api.window.matchMedia = () => ({matches: false, addEventListener() {}});
  api.window.MutationObserver = undefined;
  api.window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  for (const card of cards) card.getBoundingClientRect = () => ({top: 1400, width: 300, height: 500});
  api.window.eval(fs.readFileSync(path.join(root, 'redesign/client/motion.js'), 'utf8'));
  assert.equal(document.querySelectorAll('#featured-grid .pure-reveal-pending').length, 4);
  const toggle = document.querySelector('[data-pure-featured-toggle]');
  toggle.focus(); toggle.click();
  assert.equal(document.activeElement, cards[4].querySelector('a[href]'));
  assert.equal(document.querySelectorAll('#featured-grid .pure-reveal-pending').length, 0);
  cards[8].querySelector('a[href]').focus(); toggle.click();
  assert.equal(document.activeElement, toggle);
  assert.equal(cards[8].hidden, true);
  toggle.click();
  const focused = document.activeElement.closest('[data-shop-card]');
  const filter = [...document.querySelectorAll('[data-feature-group]')].find(button => button.dataset.featureGroup && button.dataset.featureGroup !== focused.dataset.pureGroup);
  filter.click();
  assert.equal(document.activeElement, filter);
  assert.equal(focused.hidden, true);
  assert.equal(document.querySelectorAll('#featured-grid .pure-reveal-pending').length, 0);
});

test('featured enhancement preserves existing product focus and fails open without a disclosure control', async t => {
  await t.test('focused later product stays visible during initialization', st => {
    const dom = page('/'); st.after(() => dom.window.close());
    const document = dom.window.document;
    const link = document.querySelectorAll('#featured-grid [data-shop-card]')[8].querySelector('a[href]');
    link.focus(); enhance(dom);
    assert.equal(document.activeElement, link);
    assert.equal(document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])').length, 9);
    assert.equal(document.querySelector('[data-pure-featured-toggle]').getAttribute('aria-expanded'), 'true');
  });
  await t.test('absent toggle never truncates the list', st => {
    const dom = page('/'); st.after(() => dom.window.close());
    const document = dom.window.document;
    document.querySelector('[data-pure-featured-toggle]').remove(); enhance(dom);
    assert.equal(document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])').length, 9);
    document.querySelector('[data-feature-group="Cellular research"]').click();
    const visible = [...document.querySelectorAll('#featured-grid [data-shop-card]:not([hidden])')];
    assert.ok(visible.length > 0);
    assert.ok(visible.every(card => card.dataset.pureGroup === 'Cellular research'));
  });
});

test('client does not invoke old routing, perform checkout writes or fetch a replacement catalog', () => {
  assert.doesNotMatch(client, /fetch\(|XMLHttpRequest|store\.js|search\.js|\.hash\s*=|location\.href\s*=|payment|\/api\//);
  assert.doesNotMatch(client, /addEventListener\(['"]click['"][\s\S]*closest\(['"]a\[/);
});

test('catalog sizes use their own PURE artwork, dated availability and same product review target', () => {
  const images = require('../assets/products-pure/manifest.json');
  const stock = require('../lib/product-availability.cjs');
  const dom = page('/shop');
  const {document} = enhance(dom);
  const payload = JSON.parse(document.getElementById('pure-commerce-data').textContent);
  for (const product of payload.products) {
    const card = document.querySelector('[data-shop-card="' + product.id + '"]');
    for (const variant of product.variants) {
      if (product.variants.length > 1) change(dom, '[data-shop-card="' + product.id + '"] [data-pure-card-size]', variant.size);
      assert.equal(card.querySelector('.product-image img').getAttribute('src'),
        '/' + images.find(row => row.product_id === product.id && row.size === variant.size).file);
      assert.equal(card.querySelector('.card-stock').textContent, 'Available to order');
      assert.equal(variant.confirmedOn, stock.availabilityConfirmedOn);
      assert.equal(card.querySelector('[data-product-rating]').href, card.querySelector('.product-image').href + '#reviews');
    }
  }
  dom.window.close();
});

test('PDP primary and sticky totals match checkout rounding in both currencies, and gallery selection synchronizes', () => {
  const {priceLines} = require('../lib/manual-commerce');
  for (const currency of ['CAD','USD']) {
    const dom = page('/product/cagrilintide', '?size=10mg#reviews');
    const {document} = enhance(dom, {currency});
    assert.equal(document.querySelector('#reviews').hidden, false);
    const button = document.querySelector('[data-gallery-choice="5mg"]');
    button.click();
    assert.equal(document.querySelector('[data-size-choice="5mg"]').getAttribute('aria-pressed'), 'true');
    assert.equal(new URL(document.querySelector('[data-volume-link]').href).searchParams.get('size'), '5mg');
    const raw = catalog.find(row => row.id === 'cagrilintide').variants.find(v => v.size === '5mg');
    const unit = Math.round(raw.price * 100);
    const fx = currency === 'USD' ? 1000000 : Math.round(pricing.reference.usdToCad * 1000000);
    for (const qty of [1, 7, 49, 100]) {
      change(dom, '#detail-quantity', String(qty), 'input');
      const quote = priceLines([{qty,unit_price_usd_cents:unit}], 'member', currency, fx);
      const expected = new Intl.NumberFormat('en-CA',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(quote.subtotal_cents / 100);
      for (const add of document.querySelectorAll('[data-add-product]')) assert.equal(add.textContent, 'Add to cart · ' + expected);
    }
    document.getElementById('tab-specs').click();
    document.querySelector('.detail-copy [href="#reviews"]').click();
    assert.equal(document.getElementById('tab-reviews').getAttribute('aria-selected'), 'true');
    dom.window.close();
  }
});

test('search results clone the shared card and use its selected native cart variant', async () => {
  const dom = new JSDOM('<main><ul id="results"></ul></main>', {url:'https://getpurelabs.com/search', runScripts:'outside-only'});
  const d = dom.window.document;
  transformCommerce({document:d, route:'/search', nativeDocument:null, context});
  const shelf = d.getElementById('search-product-cards');
  assert.equal(shelf.content.querySelectorAll('[data-shop-card]').length, catalog.length);
  const {additions,window} = enhance(dom);
  const card = shelf.content.querySelector('[data-shop-card="bpc-157"]').cloneNode(true);
  d.getElementById('results').append(card);
  card.dispatchEvent(new window.CustomEvent('pure:products-rendered',{bubbles:true}));
  change(dom, '#results [data-pure-card-size]', '10mg');
  card.querySelector('[data-quick-add]').click();
  await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(additions)), [{id:'bpc-157',size:'10mg',qty:1}]);
  assert.match(card.querySelector('.card-feedback').textContent, /added to your cart/);
  dom.window.close();
});

test('an unavailable chosen variant disables detail and card purchase across currency changes', () => {
  for (const route of ['/product/bpc-157','/shop']) {
    const dom = page(route);
    const doc = dom.window.document;
    const node = doc.getElementById('pure-commerce-data');
    const payload = JSON.parse(node.textContent);
    payload.products.find(p => p.id === 'bpc-157').variants[1].stock = 'out_of_stock';
    node.textContent = JSON.stringify(payload);
    const {listeners} = enhance(dom);
    const detail = route.startsWith('/product/');
    change(dom, detail ? '#detail-size' : '[data-shop-card="bpc-157"] [data-pure-card-size]', '10mg');
    listeners[0]();
    const add = doc.querySelector(detail ? '[data-add-product]' : '[data-shop-card="bpc-157"] [data-quick-add]');
    assert.equal(add.disabled, true);
    const state = doc.querySelector(detail ? '[data-variant-availability]' : '[data-shop-card="bpc-157"] .card-stock');
    assert.match(state.textContent, /out of stock/i);
    dom.window.close();
  }
});

test.after(() => { for (const document of nativeDocuments.values()) document.defaultView.close(); });

for (const [currency, marketProduct] of [['USD', '/product/bpc-157'], ['CAD', '/ca/product/bpc-157']]) {
  test(currency + ' catalog search handles punctuation and exact sizes, then restores the matching market link on return', () => {
    const dom = page('/shop');
    const {document, window} = enhance(dom, {currency});
    try {
      change(dom, '#catalog-search', 'BPC.157 5 mg', 'input');
      const card = document.querySelector('[data-shop-card="bpc-157"]');
      assert.equal(card.hidden, false);
      assert.equal(document.querySelector('[data-shop-card="retatrutide"]').hidden, true);
      const select = card.querySelector('[data-pure-card-size]');
      select.value = '10mg';
      select.dispatchEvent(new window.Event('change', {bubbles:true}));
      change(dom, '#catalog-sort', 'price');
      const saved = JSON.parse(JSON.stringify(window.history.state));
      assert.equal(saved.pureCatalog.sizes['bpc-157'], '10mg');
      assert.equal(saved.pureCatalog.query, 'BPC.157 5 mg');
      change(dom, '#catalog-search', 'unknown laboratory item', 'input');
      assert.equal(document.getElementById('catalog-empty').hidden, false);
      window.history.replaceState(saved, '');
      window.dispatchEvent(new window.PageTransitionEvent('pageshow', {persisted:true}));
      assert.equal(document.getElementById('catalog-search').value, saved.pureCatalog.query);
      assert.equal(document.getElementById('catalog-sort').value, 'price');
      assert.equal(card.hidden, false);
      const href = marketProduct + '?size=10mg';
      assert.equal(card.querySelector('.product-image').getAttribute('href'), href);
      assert.equal(card.querySelector('[data-product-rating]').getAttribute('href'), href + '#reviews');
      document.querySelector('[data-reset-catalog]').click();
      assert.equal(document.querySelectorAll('[data-shop-card]:not([hidden])').length, 45);
    } finally { dom.window.close(); }
  });
}

test('an unchanged market notification preserves the focused strength control and rendered price', () => {
  const dom = page('/shop');
  const {document, listeners} = enhance(dom);
  try {
    const card = document.querySelector('[data-shop-card="retatrutide"]');
    const select = card.querySelector('[data-pure-card-size]');
    change(dom, '[data-shop-card="retatrutide"] [data-pure-card-size]', '15mg');
    const priceNode = card.querySelector('.card-money').firstElementChild;
    select.focus();
    for (const notify of listeners) notify({reason:'rates'});
    assert.equal(card.querySelector('.card-money').firstElementChild, priceNode);
    assert.equal(document.activeElement, select);
    assert.equal(card.querySelector('[data-quick-add]').disabled, false);
    assert.match(card.querySelector('.product-image').href, /size=15mg$/);
  } finally { dom.window.close(); }
});

test('default size uses clean market links and retains quantity and fragment', () => {
  const dom = page('/product/bac-3', '?size=3%20mL&qty=2#reviews');
  const d = dom.window.document;
  const link = d.createElement('a');
  link.dataset.marketOffer = 'CAD';
  d.querySelector('.retail-currency').after(link);
  enhance(dom);
  assert.equal(link.getAttribute('href'), '/ca/product/bac-3?qty=2#reviews');
  change(dom, '#detail-quantity', '1', 'input');
  assert.equal(link.getAttribute('href'), '/ca/product/bac-3#reviews');
  dom.window.close();
});

test('buy box keeps size, volume preview, mobile CTA and three cart shortcuts in sync', async t => {
  const route = '/product/bpc-157', dom = page(route);
  t.after(() => dom.window.close());
  const d = dom.window.document;
  require('../redesign/integration/buy-box.cjs').enhanceCommerce(d, route, context);
  let observe;
  dom.window.IntersectionObserver = class {
    constructor(callback) { observe = callback; }
    observe(target) { assert.ok(target.matches('.shop-add-row')); }
  };
  const api = enhance(dom, {currency:'USD'});
  const radios = d.querySelectorAll('.size-picker input[type=radio]');
  assert.equal(radios.length, 2);
  assert.equal(radios[0].checked, true);
  radios[1].click();
  assert.equal(radios[0].checked, false);
  assert.equal(d.querySelector('#detail-size').value, '10mg');
  assert.equal(d.querySelector('.pure-volume-preview a').getAttribute('href'), '/volume-pricing?product=bpc-157&size=10mg');
  assert.deepEqual([...d.querySelectorAll('.pure-volume-preview span')].map(s => s.textContent), ['10+ 50% off','50+ 60% off']);
  assert.equal(d.querySelector('.pure-volume-preview').closest('details'), null);
  assert.equal(d.querySelectorAll('.pure-buy-assurance svg').length, 3);
  assert.equal(d.querySelector('[aria-label="Breadcrumb"] [aria-current=page]').textContent, 'BPC-157');
  const sticky = d.querySelector('.sticky-purchase');
  for (const [bottom,intersects,hidden] of [[890,false,true],[210,true,true],[-1,false,false],[10,true,true]]) {
    observe([{isIntersecting:intersects,boundingClientRect:{bottom}}]);
    assert.equal(sticky.hidden, hidden);
  }
  assert.match(sticky.textContent, /BPC-157/);
  assert.match(sticky.textContent, /10mg/);
  assert.equal(sticky.querySelector('button').textContent,d.querySelector('.shop-add-row [data-add-product]').textContent);
  const links = [...d.querySelectorAll('.pure-pair button[data-quick-add]')];
  for (const button of links) { button.click(); await tick(); }
  assert.deepEqual(api.additions.map(item=>item.id), ['bac-3','bpc-tb-500','tb-500']);
  assert.ok(api.additions.every(item=>item.qty===1));
});

test('unavailable sizes remain discoverable with email notification and category breadcrumbs', t => {
  const route = '/product/bpc-157', dom = page(route);
  const category = '/shop/research-peptides', shop = page(category);
  t.after(() => {dom.window.close(); shop.window.close();});
  const d = dom.window.document, byId = new Map(context.byId);
  const product = byId.get('bpc-157');
  byId.set('bpc-157',{...product,variants:product.variants.map((v,i)=>i ? {...v,stock_status:'out_of_stock'} : v)});
  const {enhanceCommerce} = require('../redesign/integration/buy-box.cjs');
  enhanceCommerce(d,route,{...context,byId});
  assert.equal(d.querySelector('input[data-size-choice="10mg"]').disabled, true);
  assert.equal(d.querySelector('#detail-size option[value="10mg"]').disabled, true);
  assert.match(d.querySelector('.pure-size-options').textContent, /10mg · Out of stock/);
  assert.match(decodeURIComponent(d.querySelector('.pure-size-options a').href), /^mailto:support@getpurelabs.com.*BPC-157 10mg/);
  enhanceCommerce(shop.window.document,category,context);
  const trail = shop.window.document.querySelector('[aria-label="Breadcrumb"]');
  assert.ok(trail.querySelector('a[href="/"]'));
  assert.ok(trail.querySelector('a[href="/shop"]'));
  assert.ok(trail.querySelector('[aria-current="page"]'));
});

test('all product and size filters return exactly the matching report IDs, including zero', t => {
  const dom = page('/coas', '?product=adamax&size=10mg#report-' + reports[0].id);
  t.after(() => dom.window.close());
  const {document} = enhance(dom);
  const visible = () => [...document.querySelectorAll('[data-pure-report]:not([hidden])')].map(r=>r.dataset.pureReport).sort();
  assert.deepEqual(visible(), []);
  assert.equal(document.querySelector('#report-product').options.length, catalog.length+1);
  assert.match(document.querySelector('#report-count').textContent, /Adamax.*10mg/);
  assert.ok(document.querySelector('#report-empty a[href="/contact"]'));
  const navigate = query => {
    dom.window.history.replaceState(null,'','/coas?'+query);
    dom.window.dispatchEvent(new dom.window.PopStateEvent('popstate'));
  };
  for (const p of catalog) {
    for (const size of ['',...p.variants.map(v=>v.size)]) {
      navigate(new URLSearchParams({product:p.id, size}));
      const expected = reports.filter(row=>row.product_id===p.id && (!size || row.size===size));
      assert.deepEqual(visible(), expected.map(r=>r.id).sort(), p.id+' '+size);
    }
  }
  for(const query of ['product=unlisted','product=%3Cimg%20onerror=oops%3E','size=10mg&product=adamax','supplier=unknown','laboratory=unknown','product=tb-500&product=bpc-157','size=5mg&size=10mg','size=10mg!']){
    navigate(query);
    assert.deepEqual(visible(),[],query);
    assert.equal(document.querySelector('#report-count img'),null);
  }
  for (const lot of ['FLL-0629','KIZN072426']) {
    navigate('q='+lot);
    assert.deepEqual(visible(),reports.filter(r=>r.lot===lot).map(r=>r.id).sort());
  }
  navigate('utm_source=lab&product=adamax');
  document.querySelector('[data-reset-reports]').click();
  assert.equal(dom.window.location.search, '?utm_source=lab');
  assert.equal(visible().length,reports.length);
});

test('quantity changes keep the default URL clean and preserve regional paths and tracking keys', t => {
  for (const prefix of ['', '/ca']) {
    const dom = page('/product/bac-3','?utm_medium=bio#reviews');
    t.after(()=>dom.window.close());
    const path=prefix+'/product/bac-3';
    dom.window.history.replaceState({},'',path+'?utm_medium=bio#reviews');
    enhance(dom);
    for (const quantity of [2,1]) {
      change(dom,'#detail-quantity',String(quantity),'input');
      assert.equal(dom.window.location.href,'https://getpurelabs.com'+path+'?utm_medium=bio'+(quantity===2?'&qty=2':'')+'#reviews');
    }
  }
});
