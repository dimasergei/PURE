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
  const local = '<p id="pure-catalog-local" class="ap-container"><a class="nl-document-link" href="/local">Waterloo pickup and local delivery</a></p>';
  fs.writeFileSync(file, source.replace('</main>', () => '</main>' + local + directory.outerHTML));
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
}

if (require.main === module) publish().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {publish};
