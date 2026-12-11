'use strict';

const fs = require('node:fs');
const path = require('node:path');

function prepareStorefront({document, nativeShop, out, coreScripts}) {
  document.documentElement.lang = 'en-US';
  document.documentElement.dataset.storefront = 'tesound';
  const assets = path.join(out, 'tesound');
  fs.rmSync(assets, {recursive: true, force: true});
  fs.mkdirSync(assets, {recursive: true});
  for (const file of ['storefront.css', 'storefront-ui.js', 'storefront-commerce.js']) {
    fs.copyFileSync(path.join(__dirname, file), path.join(assets, file));
  }
  fs.cpSync(path.join(__dirname, 'media'), path.join(assets, 'media'), {recursive: true});
  // Use the same age notice, price data and checkout contracts as the native shop.
  for (const id of ['ap-age-dialog', 'ap-toast']) {
    const node = nativeShop.getElementById(id);
    if (!node) throw new Error('Native shop missing ' + id);
    document.getElementById(id)?.remove();
    document.body.append(document.importNode(node, true));
  }
  const sources = new Map(coreScripts.map(url => [url.split('?')[0], url]));
  for (const node of document.querySelectorAll('script[src]')) {
    const source = sources.get(node.getAttribute('src'));
    if (source) node.setAttribute('src', source);
  }
}

module.exports = {prepareStorefront};
