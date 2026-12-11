'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {site} = require('../config/site.ts');
const {buildHeadSEO} = require('../seo-build.cjs');
const {buildAddedPages} = require('./additive-storefront.cjs');
const {buildQueries} = require('../restore-query-build.cjs');
const {publishNativeNavigation} = require('../lib/storefront-asset-versions.cjs');
const {buildTrybe} = require('../trybe-build.cjs');
const {buildLocalPresence} = require('./local-presence-build.cjs');
const {buildResearchGuides} = require('./research-guides-build.cjs');
const {buildResearchTools} = require('./research-tools-build.cjs');
const {buildCollections} = require('./catalog-collections-build.cjs');
const {buildBusinessProfile} = require('./business-profile-build.cjs');
const {buildBulkExamples} = require('./bulk-pricing-examples-build.cjs');
const {JSDOM} = require('jsdom');
const catalog = require('../lib/catalog.json');
const pricing = require('../display-pricing.js');
const {publicPriceMarkup} = require('../lib/public-price-markup.cjs');

function appendVialPriceComparison(guide, products) {
  const doc = guide.ownerDocument;
  const currency = site.currency.defaultDisplay || pricing.defaultCurrency;
  const table = doc.createElement('table');
  table.className = 'pure-catalog-vial-prices';
  table.createCaption().textContent = 'Compare vial prices per milligram';
  table.setAttribute('aria-describedby', 'catalog-vial-price-basis');
  const head = table.createTHead().insertRow();
  for (const label of ['Material and vial size', 'Vial price', 'Price per mg']) {
    const th = doc.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    head.append(th);
  }
  const body = table.createTBody();
  // These two single-material lines sell individual vials. Only compare exact mg labels.
  for (const id of ['bpc-157', 'ghk-cu']) {
    const product = products.find(item => item.id === id);
    if (!product || product.premixed_blend || product.category !== 'injectables' || product.form) continue;
    let count = 0;
    for (const variant of product.variants) {
      const match = /^(\d+(?:\.\d+)?)\s*mg$/i.exec(variant.size);
      const mass = match ? Number(match[1]) : 0;
      if (!Number.isFinite(mass) || mass <= 0 || !Number.isFinite(variant.price) || variant.price <= 0) continue;
      const row = body.insertRow();
      const label = doc.createElement('th');
      label.scope = 'row';
      const link = doc.createElement('a');
      link.href = '/product/' + encodeURIComponent(id) + '?size=' + encodeURIComponent(variant.size);
      link.textContent = product.name + ', ' + match[1] + ' mg';
      label.append(link);
      row.append(label);
      row.insertCell().innerHTML = publicPriceMarkup(Math.round(variant.price * 100), {currency});
      row.insertCell().innerHTML = publicPriceMarkup(Math.round(variant.price * 100), {currency, divisor: mass});
      count += 1;
      if (count === 2) break;
    }
  }
  if (!body.rows.length) return;
  const basis = doc.createElement('p');
  basis.id = 'catalog-vial-price-basis';
  basis.append('Each row shows the retail price for one vial, before discounts and shipping. Price per mg divides that price by the mass on the vial label and rounds to the nearest cent. For measured content, check the assay result for the lot.');
  const unit = doc.createElement('span');
  unit.dataset.displayCurrency='code';
  unit.textContent=currency;
  basis.append(' Prices in ', unit, '.');
  guide.append(table, basis);
}

function catalogBuyingGuide(doc) {
  const guide = doc.createElement('section');
  guide.id = 'pure-catalog-canada';
  guide.className = 'ap-container';
  guide.setAttribute('aria-labelledby', 'canada-catalog-heading');
  guide.innerHTML = `
    <h2 id="canada-catalog-heading">Compare laboratory research materials</h2>
    <p>PURE ships eligible laboratory research orders from Waterloo, Ontario. Read the <a href="/buying-in-the-united-states">US buying guide</a> or <a href="/buying-in-canada">Canadian buying guide</a>. Use the <a href="/shop/browse">catalog search</a> to find a material by name, or browse all products below. For definitions and examples, read <a href="/research-documentation/what-are-peptides">What are peptides?</a></p>
    <div class="pure-catalog-guide-columns">
      <div><h3>Match the material and lot</h3>
        <p>For a single compound such as <a href="/product/ghk-cu">GHK-Cu</a>, check the amount listed for each vial size. For blends such as <a href="/product/glow">GLOW</a> and <a href="/product/klow">KLOW</a>, <a href="/research-documentation/glow-vs-klow">compare the individual ingredients</a> as well as the total weight.</p>
        <p>Look up the material and strength on the <a href="/coas">Testing page</a>. Compare the report’s sample identifier with the lot on the vial. If the connection is unclear, <a href="/contact">ask PURE</a> which report covers your lot.</p>
      </div>
      <div><h3>Currency at checkout</h3>
        <p data-catalog-currency></p>
        <p>Your order summary and payment page use the same currency and exact total. Available payment methods appear at checkout.</p>
      </div>
      <div><h3>Shipping from Waterloo</h3>
        <p data-catalog-shipping></p>
        <p>Enter your shipping address at checkout for the available services and rates. See the <a href="/shipping-policy">shipping policy</a> for processing and transit estimates.</p>
      </div>
    </div>`;
  guide.querySelector('[data-catalog-currency]').textContent = 'Check the selected currency beside the catalog price. Confirm the payable currency and exact total at checkout.';
  guide.querySelector('[data-catalog-shipping]').textContent = site.shipping.freeSummary;
  appendVialPriceComparison(guide, catalog);
  return guide;
}

// Publish shop links beside the interactive grid, after deriving the query and cart shells.
function publishCatalogDirectory(out) {
  const file = path.join(out, 'shop.html');
  const source = fs.readFileSync(file, 'utf8');
  const dom = new JSDOM();
  const doc = dom.window.document;
  const directory = doc.createElement('details');
  directory.id = 'pure-catalog-directory';
  directory.className = 'ap-container';
  const summary = doc.createElement('summary');
  summary.textContent = 'Browse all products by name';
  const list = doc.createElement('ul');
  for (const product of [...catalog].sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const link = doc.createElement('a');
    link.href = '/product/' + encodeURIComponent(product.id);
    link.textContent = product.variants.length === 1 ? product.name + ' ' + product.variants[0].size : product.name;
    const item = doc.createElement('li');
    item.append(link);
    list.append(item);
  }
  directory.append(summary, list);
  if (!source.includes('</main>')) throw Error('Shop page is missing its main element.');
  const guide = catalogBuyingGuide(doc);
  fs.writeFileSync(file, source.replace('</main>', () => '</main>' + guide.outerHTML + directory.outerHTML));
  dom.window.close();
}

function publishPublicAnalytics(out, indexedRoutes, env = process.env) {
  const privateRoute = /^\/(?:track-order|account|my-account|admin|api|pay|invoice|checkout|cart|bulk-checkout|monthly-checkout|monthly-orders|bulk-orders\/checkout|subscribe-and-save\/checkout)(?:[-/.]|$)/i;
  const publicPaths = [...new Set([...indexedRoutes, '/privacy-policy'].map(route => {
    const normalized = route.replace(/\/+$/, '').replace(/\.html$/, '') || '/';
    return normalized === '/index' ? '/' : normalized;
  }).filter(route => !privateRoute.test(route)))].sort();
  const googleAnalyticsId = env.GOOGLE_ANALYTICS_MEASUREMENT_ID?.trim() || '';
  if (googleAnalyticsId && !/^G-[A-Z0-9]+$/.test(googleAnalyticsId)) {
    throw Error('GOOGLE_ANALYTICS_MEASUREMENT_ID must be a GA4 web measurement ID (G-…).');
  }
  const source = fs.readFileSync(path.join(__dirname, '..', 'marketing-analytics.js'), 'utf8');
  for (const marker of ['/* PUBLIC_PATHS */ []', '/* GA4_MEASUREMENT_ID */ null']) {
    if (!source.includes(marker)) throw Error('Missing public analytics build marker: ' + marker);
  }
  const loader = source
    .replace('/* PUBLIC_PATHS */ []', JSON.stringify(publicPaths))
    .replace('/* GA4_MEASUREMENT_ID */ null', JSON.stringify(googleAnalyticsId || null));
  const files = publicPaths.map(route => {
    const file = path.join(out, route === '/' ? 'index.html' : route.slice(1) + '.html');
    const fallback = path.join(out, route.slice(1), 'index.html');
    if (fs.existsSync(file)) return file;
    if (fs.existsSync(fallback)) return fallback;
    throw Error('Public marketing page missing: ' + route);
  });
  fs.writeFileSync(path.join(out, 'marketing-analytics.js'), loader);
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    let found = false;
    let updated = html.replace(/<script\b[^>]*\bsrc=["']\/marketing-analytics\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi, tag => {
      if (found) return '';
      found = true;
      return tag;
    });
    if (!found) {
      if (!/<\/head>/i.test(updated)) throw Error('Public marketing page has no head: ' + file);
      updated = updated.replace(/<\/head>/i, '<script defer src="/marketing-analytics.js"></script></head>');
    }
    if (updated !== html) fs.writeFileSync(file, updated);
  }
  return publicPaths;
}

async function publish(out = path.resolve('public-build')) {
  // Use the same verified facts in public documents and serverless form/search handlers.
  fs.writeFileSync(path.resolve('lib/public-site-facts.json'), JSON.stringify(site) + '\n');
  // The metadata command also runs independently on previously published output.
  // Start with the original shop shell so the directory never leaks into derived pages.
  const shopFile = path.join(out, 'shop.html');
  const shop = fs.readFileSync(shopFile, 'utf8');
  const clean = shop
    .replace(/<section id="pure-catalog-canada"[^>]*>[\s\S]*?<\/section>/, '')
    .replace(/<p id="pure-catalog-local"[^>]*>[\s\S]*?<\/p>/, '')
    .replace(/<details id="pure-catalog-directory"[^>]*>[\s\S]*?<\/details>/, '');
  if (clean !== shop) fs.writeFileSync(shopFile, clean);
  await buildAddedPages(out, site);
  buildLocalPresence(out, site);
  buildResearchGuides(out, site);
  buildResearchTools(out, site);
  buildCollections(out, site);
  buildBusinessProfile(out, site);
  buildBulkExamples(out, site);
  const indexedRoutes = await buildHeadSEO(out, site);
  publishPublicAnalytics(out, indexedRoutes);
  buildTrybe(out);
  publishNativeNavigation(out);
  await buildQueries(out, site);
  publishCatalogDirectory(out);
  require('./publish-indexnow-key.cjs').publishIndexNowKey(out);
}

if (require.main === module) publish().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {publish, appendVialPriceComparison, publishPublicAnalytics};
