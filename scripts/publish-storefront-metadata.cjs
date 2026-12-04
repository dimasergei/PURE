'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {site} = require('../config/site.ts');
const {promotions} = require('../config/checkout.json');
const {buildHeadSEO} = require('../seo-build.cjs');
const {buildAddedPages} = require('./additive-storefront.cjs');
const {buildQueries} = require('../restore-query-build.cjs');
const {buildTrybe} = require('../trybe-build.cjs');
const {buildLocalPresence} = require('./local-presence-build.cjs');

async function publish(out = path.resolve('public-build')) {
  // Use the same verified facts in public documents and serverless form/search handlers.
  fs.writeFileSync(path.resolve('lib/public-site-facts.json'), JSON.stringify(site) + '\n');
  await buildAddedPages(out, site);
  buildLocalPresence(out, site);
  await buildHeadSEO(out, site);
  buildTrybe(out);
  await buildQueries(out, site);
  // Browser renderers and the server use the same pricing switch, including on
  // query-backed pages that start with the generated public catalog shell.
  if (promotions.paused) {
    const stamp = file => {
      const html = fs.readFileSync(file, 'utf8');
      const result = html.replace(/<html\b(?![^>]*\bdata-promotions-paused)/i, '<html data-promotions-paused');
      if (result !== html) fs.writeFileSync(file, result);
    };
    const walk = dir => {
      for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.name.endsWith('.html')) stamp(file);
      }
    };
    walk(out);
    stamp(path.resolve('lib/public-catalog-shell.html'));
  }
}

if (require.main === module) publish().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {publish};
