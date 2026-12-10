'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');

const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character]));
const normalize = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-‐‑‒–—]/g, '').replace(/(\d)\s+(?=mg\b|mcg\b|ml\b|iu\b)/g, '$1').replace(/[^a-z0-9.+/]+/g, ' ').trim();
const cents = value => Math.round(value * 100);

function createCommerceContext({root, nativeDocuments, manifest}) {
  if (!(nativeDocuments instanceof Map) || !Array.isArray(manifest)) throw new TypeError('Native documents and the page manifest are required.');
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'lib/catalog.json'), 'utf8'));
  const browserCatalog = JSON.parse(vm.runInNewContext(fs.readFileSync(path.join(root, 'products.js'), 'utf8') + '\nJSON.stringify(CATALOG)', Object.create(null), {timeout: 1000}));
  if (JSON.stringify(catalog) !== JSON.stringify(browserCatalog)) throw new Error('The server and browser catalogs must match before publishing commerce pages.');
  const byId = new Map();
  for (const product of catalog) {
    if (!/^[a-z0-9-]+$/.test(product.id) || byId.has(product.id) || !product.variants?.length) throw new Error('Invalid catalog product.');
    const sizes = new Set();
    for (const variant of product.variants) {
      if (!variant.size || sizes.has(variant.size) || [variant.price, variant.bulk_price ?? variant.price].some(value => !Number.isFinite(value) || value <= 0 || Math.abs(value * 100 - cents(value)) > 1e-7)) throw new Error('Invalid catalog size or price for ' + product.id + '.');
      sizes.add(variant.size);
    }
    byId.set(product.id, product);
  }
  const supplier = require(path.join(root, 'supplier-coas.js'));
  const reportData = JSON.parse(fs.readFileSync(path.join(root, 'data/supplier-coas.json'), 'utf8'));
  if (!reportData.reports.every(supplier.validReport)) throw new Error('Every published supplier reference must have a safe original document and an unconfirmed inventory-lot link.');
  const reports = reportData.reports;
  const publicPriceMarkup = require(path.join(root, 'lib/public-price-markup.cjs')).publicPriceMarkup;
  const pricing = require(path.join(root, 'display-pricing.js'));
  const quantity = require(path.join(root, 'quantity-pricing.js'));
  const images = new Map(JSON.parse(fs.readFileSync(path.join(root, 'assets/products-pure/manifest.json'), 'utf8')).map(row => [JSON.stringify([row.product_id, row.size]), '/' + row.file.replace(/^\//, '')]));
  const packageShop = new JSDOM(fs.readFileSync(path.join(root, 'redesign/package/site/shop/index.html'), 'utf8'));
  const groupById = new Map();
  const cardTemplates = new Map();
  for (const card of packageShop.window.document.querySelectorAll('[data-shop-card]')) {
    groupById.set(card.dataset.shopCard, card.querySelector('.product-type')?.textContent.trim() || byId.get(card.dataset.shopCard)?.group || '');
    cardTemplates.set(card.dataset.shopCard, card.outerHTML);
  }
  packageShop.window.close();
  const nativeReferences = new Map();
  for (const product of catalog) {
    const native = nativeDocuments.get('/product/' + product.id);
    const reference = native?.querySelector('[data-product-reference]');
    if (!reference) throw new Error('The current scientific reference is missing for ' + product.id + '.');
    nativeReferences.set(product.id, reference);
  }
  const productPages = new Set(manifest.filter(page => page.clean?.startsWith('/product/')).map(page => page.clean.slice('/product/'.length)));
  if (catalog.some(product => !productPages.has(product.id))) throw new Error('Every current catalog product must have a redesigned product page.');
  return {root, catalog, byId, reports, reportData, publicPriceMarkup, pricing, quantity, images, groupById, cardTemplates, nativeReferences, safeUrl: supplier.safeUrl};
}

function price(context, variant) {
  return context.publicPriceMarkup(cents(variant.price));
}

function bulkMarkup(context, variant) {
  const usdCents = cents(variant.bulk_price ?? variant.price);
  const rows = [10, 50].map(units => {
    const gross = context.pricing.cadCents(usdCents) * units;
    const net = gross - context.quantity.bulkDiscountCents(gross, units);
    const unit = context.pricing.formatCadCents(net / units);
    return '<tr><th scope="row">' + (units === 10 ? '10–49' : '50+') + '</th><td>' + (context.quantity.bulkRate(units) / 100) + '% off</td><td data-pure-bulk-estimate data-bulk-usd-cents="' + usdCents + '" data-bulk-units="' + units + '">' + escape(unit) + '</td></tr>';
  }).join('');
  return '<details class="bulk-table"><summary>Volume pricing <span>10+ units</span></summary><p>Bulk rates apply to the bulk list price in <a href="/bulk-orders">Bulk Orders</a>. Sizes of one compound count together. Regular cart purchases use the displayed retail unit price.</p><table class="shop-specs"><caption>Bulk order estimates per unit</caption><thead><tr><th scope="col">Units per compound</th><th scope="col">Bulk rate</th><th scope="col">Unit estimate</th></tr></thead><tbody>' + rows + '</tbody></table><p>Shipping, applicable taxes and final totals are confirmed at checkout.</p><a href="/bulk-orders">Open bulk ordering →</a></details>';
}

function renderReport(report, context, {prefix = 'report-', heading = 'h2'} = {}) {
  const original = context.safeUrl(report.document_url);
  const library = context.safeUrl(report.source_library_url);
  const verification = context.safeUrl(report.verification_url);
  const unverified = report.verification_status === 'supplier_original_inspected_lab_confirmation_unavailable';
  const fields = [['Printed lot', report.lot], ['Report ID', report.report_id], ['Laboratory', report.lab_name], ['Date issued', report.report_date || 'Not stated'], ['Supplier source', report.supplier], ['Report client', report.report_client], ['Certificate publisher', report.publisher], ['Fulfilled-lot match', 'Not confirmed']];
  if (unverified) fields.push(['Laboratory verification', 'Not independently confirmed']);
  if (report.reported_manufacturer) fields.push(['Reported manufacturer', report.reported_manufacturer]);
  const metadata = fields.filter(([, value]) => value).map(([label, value]) => '<div><dt>' + escape(label) + '</dt><dd>' + escape(value) + '</dd></div>').join('');
  const pages = (report.document_pages || []).filter(url => context.safeUrl(url) && url !== original);
  return '<article class="report-card" id="' + escape(prefix + report.id) + '" data-pure-report="' + escape(report.id) + '" data-report-product="' + escape(report.product_id) + '" data-report-size="' + escape(report.size) + '" data-report-laboratory="' + escape(report.lab_name) + '" data-report-supplier="' + escape(report.supplier_id) + '" data-report-search="' + escape(normalize([report.product, report.size, report.sample_name, report.lot, report.lab_name, report.report_id, report.supplier, report.report_client, report.supplier_sku].join(' '))) + '">'
    + '<p class="product-type">Supplier sample reference</p><' + heading + '>' + escape(report.product) + ' <small>' + escape(report.size) + '</small></' + heading + '><dl class="report-metadata">' + metadata + '</dl>'
    + '<p class="report-scope">' + escape(report.match_note || 'This report describes the supplier-submitted sample. A match to PURE inventory or the lot supplied with your order is not confirmed.') + '</p>'
    + '<div class="report-actions"><a class="product-link" href="' + escape(original) + '" target="_blank" rel="noopener noreferrer">Open original ' + (report.document_type === 'images' ? 'report image' : 'report') + ' ↗</a>'
    + pages.map((url, index) => '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">Additional report page ' + (index + 2) + ' ↗</a>').join('')
    + (library ? '<a class="product-link" href="' + escape(library) + '" target="_blank" rel="noopener noreferrer">Supplier source ↗</a>' : '')
    + (verification ? '<a class="product-link" href="' + escape(verification) + '" target="_blank" rel="noopener noreferrer">Verify certificate ↗</a>' : '')
    + '<a class="product-link" href="/product/' + encodeURIComponent(report.product_id) + '?size=' + encodeURIComponent(report.size) + '">View catalog item</a></div></article>';
}

function updateCard(card, context, used) {
  const product = context.byId.get(card.dataset.shopCard);
  if (!product) throw new Error('Unknown product card: ' + card.dataset.shopCard);
  used.add(product.id);
  const first = product.variants[0];
  card.dataset.pureGroup = context.groupById.get(product.id) || product.group;
  card.dataset.pureSearch = normalize([product.name, product.id, product.group, card.dataset.pureGroup, product.blurb, ...product.variants.map(variant => variant.size)].join(' '));
  card.dataset.pureOrder = String(context.catalog.indexOf(product));
  card.dataset.pureSize = first.size;
  card.dataset.purePrice = String(cents(first.price));
  const name = card.querySelector('.product-body h2 a, .product-body h3 a');
  if (name) name.textContent = product.name;
  const description = card.querySelector('.card-desc');
  if (description) description.textContent = product.blurb;
  const size = card.querySelector('.card-size');
  if (size) size.innerHTML = '<span class="commerce-sr">Size for ' + escape(product.name) + '</span>' + (product.variants.length > 1
    ? '<select data-pure-card-size>' + product.variants.map(variant => '<option value="' + escape(variant.size) + '">' + escape(variant.size) + '</option>').join('') + '</select>'
    : '<span>' + escape(first.size) + '</span>');
  const amount = card.querySelector('.card-money');
  if (!amount) throw new Error('Product card price missing for ' + product.id);
  amount.innerHTML = price(context, first);
  for (const link of card.querySelectorAll('.product-image, .product-body h2 a, .product-body h3 a')) link.setAttribute('href', '/product/' + encodeURIComponent(product.id) + '?size=' + encodeURIComponent(first.size));
  const image = card.querySelector('.product-image img');
  if (image) {
    image.dataset.pureDefaultImage = image.getAttribute('src');
    image.alt = product.name + ' ' + first.size + ' packaging';
  }
  const button = card.querySelector('[data-quick-add]');
  if (button) {
    button.disabled = true;
    button.type = 'button';
    button.setAttribute('aria-label', 'Add ' + product.name + ' ' + first.size + ' to cart');
  }
}

function updateDetail(document, route, nativeDocument, context, used) {
  const detail = document.querySelector('[data-detail-product]');
  if (!detail) return;
  const product = context.byId.get(detail.dataset.detailProduct);
  if (!product || route !== '/product/' + product.id) throw new Error('Product detail does not match its current canonical route.');
  used.add(product.id);
  const first = product.variants[0];
  const reference = nativeDocument?.querySelector('[data-product-reference]') || context.nativeReferences.get(product.id);
  if (!reference) throw new Error('Product scientific notes are missing for ' + product.id);
  document.querySelector('#page-title').textContent = product.name;
  document.querySelector('.detail-blurb').textContent = product.blurb;
  document.querySelector('#detail-price').innerHTML = price(context, first) + ' <small>per unit</small>';
  const selector = document.querySelector('#detail-size');
  selector.innerHTML = product.variants.map(variant => '<option value="' + escape(variant.size) + '">' + escape(variant.size) + '</option>').join('');
  selector.dataset.pureDetailSize = product.id;
  const quantity = document.querySelector('#detail-quantity');
  quantity.setAttribute('min', '1'); quantity.setAttribute('max', '100'); quantity.setAttribute('step', '1');
  const add = document.querySelector('[data-add-product]');
  add.disabled = true;
  add.setAttribute('aria-describedby', 'pure-purchase-help');
  const feedback = document.querySelector('[data-cart-feedback]');
  feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite'); feedback.setAttribute('aria-atomic', 'true');
  document.querySelector('[data-detail-bulk]').innerHTML = bulkMarkup(context, first);
  const note = document.createElement('p');
  note.id = 'pure-purchase-help'; note.className = 'pure-purchase-note';
  note.innerHTML = 'Listed prices exclude shipping and applicable taxes. Final totals are shown at checkout. <a href="/shipping-policy">Shipping information</a>.';
  detail.querySelector('.intended-use').before(note);
  const overview = document.querySelector('#panel-overview');
  overview.replaceChildren(document.importNode(reference, true));
  overview.firstElementChild.classList.add('pure-product-reference');
  const specs = document.querySelector('#panel-specs');
  specs.innerHTML = '<h2>Catalog specifications</h2><table class="shop-specs"><tbody><tr><th scope="row">Material</th><td>' + escape(product.name) + '</td></tr><tr><th scope="row">Research group</th><td>' + escape(context.groupById.get(product.id) || product.group) + '</td></tr><tr><th scope="row">Selected size</th><td data-selected-size>' + escape(first.size) + '</td></tr><tr><th scope="row">Available sizes</th><td>' + product.variants.map(variant => escape(variant.size)).join(' · ') + '</td></tr><tr><th scope="row">Display currency</th><td data-pure-currency-label>CAD</td></tr></tbody></table>';
  const relatedReports = context.reports.filter(report => report.product_id === product.id);
  const documents = document.querySelector('#panel-documents');
  documents.innerHTML = '<h2>Supplier documentation</h2><p>These references match the named compound and nominal strength. Each report describes the supplier-submitted sample; a match to the lot fulfilled with your order is not confirmed. <a href="/contact">Request the report for your fulfilled lot</a>.</p>'
    + (relatedReports.length ? '<div class="report-grid product-report-grid">' + relatedReports.map(report => renderReport(report, context, {prefix: 'product-report-', heading: 'h3'})).join('') + '</div>' : '<p>No matching supplier reference is currently published for this product.</p>')
    + '<p><a href="/coas?product=' + encodeURIComponent(product.id) + '">Browse the report archive for ' + escape(product.name) + '</a>.</p>';
  // Tabs enhance a complete document. No-JavaScript visitors can read every panel.
  for (const panel of document.querySelectorAll('[role="tabpanel"]')) { panel.hidden = false; panel.tabIndex = 0; }
  const tabs = document.querySelector('.detail-tabs');
  if (tabs) tabs.hidden = true;
  const image = detail.querySelector('.detail-image img');
  if (image) { image.dataset.pureDefaultImage = image.getAttribute('src'); image.alt = product.name + ' ' + first.size + ' packaging'; }
  const noScript = document.createElement('noscript');
  noScript.innerHTML = '<p class="pure-purchase-note">Enable JavaScript to select a size and quantity for your cart, or <a href="/contact">contact PURE</a> for ordering assistance. Every current size and price is listed below.</p>';
  detail.querySelector('.shop-add-row').after(noScript);
}

function updateReports(document, context) {
  const results = document.querySelector('#report-results');
  if (!results) return;
  results.innerHTML = context.reports.map(report => renderReport(report, context)).join('');
  const introduction = document.querySelector('.page-intro .lede');
  if (introduction) introduction.textContent = 'Search by compound, printed lot, or laboratory report ID. These supplier references describe submitted samples; none is linked to PURE inventory or a fulfilled order.';
  const filters = document.querySelector('.report-filters');
  const productOptions = [...new Set(context.reports.map(report => report.product_id))].map(id => ({id, name: context.byId.get(id)?.name || id})).sort((a, b) => a.name.localeCompare(b.name));
  const supplierOptions = [...new Map(context.reports.map(report => [report.supplier_id, report.supplier])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  filters.insertAdjacentHTML('beforeend', '<label class="field">Product<select id="report-product"><option value="">All products</option>' + productOptions.map(product => '<option value="' + escape(product.id) + '">' + escape(product.name) + '</option>').join('') + '</select></label><label class="field">Supplier source<select id="report-supplier"><option value="">All suppliers</option>' + supplierOptions.map(([id, name]) => '<option value="' + escape(id) + '">' + escape(name) + '</option>').join('') + '</select></label><button type="button" class="button secondary" data-reset-reports hidden>Clear filters</button>');
  document.querySelector('#report-lab').innerHTML = '<option value="">All laboratories</option>' + [...new Set(context.reports.map(report => report.lab_name))].sort().map(lab => '<option>' + escape(lab) + '</option>').join('');
  document.querySelector('#report-count').textContent = context.reports.length + ' supplier reports';
  document.querySelector('#report-count').setAttribute('aria-live', 'polite');
  results.insertAdjacentHTML('beforebegin', '<p class="pure-report-provenance">Supplier source and report client are shown separately. The four WBS-published report originals were inspected; independent laboratory verification was unavailable. Fulfilled-lot matches remain unconfirmed. <a href="/research-documentation/batch-numbers-and-lot-labels">How to match a lot</a>.</p>');
  results.insertAdjacentHTML('afterend', '<p id="report-empty" class="empty-state" hidden>No supplier reports match these filters. Clear the filters or <a href="/contact">request documentation</a>.</p>');
}

function transformCommerce({document, route, nativeDocument, context}) {
  const used = new Set();
  // Each featured filter has a useful static result, including neuroscience.
  const featured = document.querySelector('#featured-grid');
  if (featured) {
    const present = new Set([...featured.querySelectorAll('[data-shop-card]')].map(card => context.groupById.get(card.dataset.shopCard)));
    for (const button of document.querySelectorAll('[data-feature-group]')) {
      const group = button.dataset.featureGroup;
      if (!group || present.has(group)) continue;
      const product = context.catalog.find(product => context.groupById.get(product.id) === group);
      if (product && context.cardTemplates.has(product.id)) { featured.insertAdjacentHTML('beforeend', context.cardTemplates.get(product.id)); present.add(group); }
    }
    featured.insertAdjacentHTML('afterend', '<p class="commerce-sr" data-feature-count role="status" aria-live="polite"></p>');
  }
  for (const card of document.querySelectorAll('[data-shop-card]')) updateCard(card, context, used);
  updateDetail(document, route, nativeDocument, context, used);
  updateReports(document, context);
  const catalog = document.querySelector('#catalog-results');
  if (catalog) {
    document.querySelector('#catalog-count')?.setAttribute('aria-live', 'polite');
    catalog.insertAdjacentHTML('afterend', '<p id="catalog-empty" class="empty-state" hidden>No products match these filters. Try another name, size or research group.</p>');
    const groups = document.querySelector('#catalog-category');
    if (groups) {
      const initial = groups.value;
      const choices = [...new Set([...catalog.querySelectorAll('[data-shop-card]')].map(card => card.dataset.pureGroup))].sort();
      groups.innerHTML = '<option value="">All research groups</option>' + choices.map(group => '<option' + (group === initial ? ' selected' : '') + '>' + escape(group) + '</option>').join('');
    }
    for (const paragraph of document.querySelectorAll('.shop-intro p')) {
      if (/Prices are shown in USD\./.test(paragraph.textContent)) paragraph.innerHTML = 'Prices are displayed in <span data-pure-currency-label>CAD</span> and adjust to the checkout currency for your location. Open a product to compare its sizes and review the supplier’s original records.';
    }
  }
  const lookup = document.querySelector('#home-report');
  if (lookup) {
    lookup.action = '/coas'; lookup.method = 'get';
    const field = lookup.querySelector('input');
    if (field) field.name = 'q';
    const archiveLink = lookup.querySelector('a[href*="coas"]');
    if (archiveLink) archiveLink.textContent = 'Browse all ' + context.reports.length + ' records';
  }
  for (const obsolete of document.querySelectorAll('[data-original-product], .pure-release-pdp-note')) obsolete.remove();
  for (const button of document.querySelectorAll('[data-quick-add]')) button.setAttribute('aria-label', button.getAttribute('aria-label').replace('demo cart', 'cart'));
  const products = [...used].map(id => {
    const product = context.byId.get(id);
    return {id, name: product.name, group: context.groupById.get(id) || product.group, variants: product.variants.map(variant => ({size: variant.size, usdCents: cents(variant.price), bulkUsdCents: cents(variant.bulk_price ?? variant.price), image: context.images.get(JSON.stringify([id, variant.size])) || null}))};
  });
  const payload = document.createElement('script');
  payload.id = 'pure-commerce-data'; payload.type = 'application/json';
  payload.textContent = JSON.stringify({version: 1, products, reportCount: context.reports.length}).replace(/</g, '\\u003c');
  document.body.append(payload);
  if (!document.querySelector('#app-status')) {
    const status = document.createElement('p'); status.id = 'app-status'; status.className = 'commerce-sr'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.setAttribute('aria-atomic', 'true'); document.body.append(status);
  }
  return {products: products.length, reports: document.querySelector('#report-results') ? context.reports.length : 0};
}

module.exports = {createCommerceContext, transformCommerce};
