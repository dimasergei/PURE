'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {site} = require('../config/site.ts');
const {buildHeadSEO} = require('../seo-build.cjs');
const {buildAddedPages} = require('./additive-storefront.cjs');
const {buildQueries} = require('../restore-query-build.cjs');
const {buildTrybe} = require('../trybe-build.cjs');
const {buildLocalPresence} = require('./local-presence-build.cjs');
const {buildResearchGuides} = require('./research-guides-build.cjs');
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
  basis.append('Each row shows the retail price in ');
  const currencyLabel = doc.createElement('span');
  currencyLabel.dataset.displayCurrency = 'code';
  currencyLabel.textContent = currency;
  basis.append(currencyLabel, ' for one vial, before discounts and shipping. Price per mg divides that price by the mass on the vial label and rounds to the nearest cent. For measured content, check the assay result for the lot.');
  guide.append(table, basis);
}

function canadianCatalogGuide(doc) {
  const guide = doc.createElement('section');
  guide.id = 'pure-catalog-canada';
  guide.className = 'ap-container';
  guide.setAttribute('aria-labelledby', 'canada-catalog-heading');
  guide.innerHTML = `
    <h2 id="canada-catalog-heading">Research peptides in Canada</h2>
    <p>PURE fulfills orders for Canadian laboratories. Use the <a href="/shop/browse">catalog search</a> to find a material by name, or browse all products below. For definitions and examples, read <a href="/research-documentation/what-are-peptides">What are peptides?</a></p>
    <div class="pure-catalog-guide-columns">
      <div><h3>Match the material and lot</h3>
        <p>For a single compound such as <a href="/product/ghk-cu">GHK-Cu</a>, check the amount listed for each vial size. For blends such as <a href="/product/glow">GLOW</a> and <a href="/product/klow">KLOW</a>, <a href="/research-documentation/glow-vs-klow">compare the individual ingredients</a> as well as the total weight.</p>
        <p>Look up the material and strength on the <a href="/coas">Testing page</a>. Compare the report’s sample identifier with the lot on the vial. If the connection is unclear, <a href="/contact">ask PURE</a> which report covers your lot.</p>
      </div>
      <div><h3>Currency at checkout</h3>
        <p data-catalog-currency></p>
        <p>Canadian Interac e-Transfers are charged in CAD. Card and direct USDC payments are quoted in USD. Checkout shows the currency and final amount before payment.</p>
      </div>
      <div><h3>Canadian shipping and pickup</h3>
        <p data-catalog-shipping></p>
        <p>Enter your shipping address at checkout for the available services and rates. See the <a href="/shipping-policy">shipping policy</a> for processing and transit estimates, or arrange <a href="/local">Waterloo pickup and local delivery</a>.</p>
      </div>
    </div>`;
  guide.querySelector('[data-catalog-currency]').textContent = `Catalog prices default to ${site.currency.defaultDisplay} in Canada. You can change the display currency. Converted prices are estimates based on the ${site.currency.base} catalog price.`;
  const services = site.shipping.freeServices.CA.map(service => service.replaceAll('_', ' '));
  const shipping = guide.querySelector('[data-catalog-shipping]');
  if (services.length) {
    const serviceList = new Intl.ListFormat('en-CA').format(services);
    shipping.textContent = `Canadian orders qualify for free ${serviceList} shipping from ${site.shipping.freeThresholdLabel} in eligible merchandise after discounts, before points or store credit.`;
  } else {
    shipping.remove();
  }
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
  const guide = canadianCatalogGuide(doc);
  fs.writeFileSync(file, source.replace('</main>', () => '</main>' + guide.outerHTML + directory.outerHTML));
  dom.window.close();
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
  await buildHeadSEO(out, site);
  buildTrybe(out);
  await buildQueries(out, site);
  publishCatalogDirectory(out);
  require('./publish-indexnow-key.cjs').publishIndexNowKey(out);
}

if (require.main === module) publish().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {publish, appendVialPriceComparison};
