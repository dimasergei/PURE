'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const header = require('./header.cjs');
const footer = require('./footer.cjs');
const commerce = require('./commerce.cjs');
const sections = new Map([
  ['/shop', '#catalog'], ['/bulk-orders', '#bulk-orders'],
  ['/subscribe-and-save', '#subscribe'], ['/partner-program', '#partner'], ['/contact', '#contact']
]);

function canonicalizeLinks(doc) {
  for (const link of doc.querySelectorAll('a[href]')) {
    const raw = link.getAttribute('href');
    if (!raw || raw.startsWith('#')) continue;
    let url;
    try { url = new URL(raw, 'https://getpurelabs.com'); } catch { continue; }
    if (url.origin !== 'https://getpurelabs.com') continue;
    const pathname = url.pathname.replace(/\.html$/i, '').replace(/\/$/, '') || '/';
    if (sections.has(pathname)) {
      link.setAttribute('href', '/' + url.search + sections.get(pathname));
    } else if (pathname === '/track-order') {
      url.searchParams.set('view', 'tracking');
      link.setAttribute('href', '/account/purchases' + url.search);
    } else if (pathname === '/' && url.hash === '#faq') {
      link.setAttribute('href', '/faq' + url.search);
      link.setAttribute('data-commerce-open', '');
    }
  }
}

// Customer pages keep their content and clients, and share homepage chrome.
function applyShell(source) {
  const dom = new JSDOM(source);
  const doc = dom.window.document;
  const oldHeader = doc.querySelector('body > .ap-header');
  const oldFooter = doc.querySelector('body > .ap-footer');
  if (!oldHeader || !oldFooter || !doc.querySelector('#ap-cart-dialog')) {
    dom.window.close();
    return source;
  }
  const currency = doc.querySelector('#currency-select')?.closest('.pure-currency-control');
  if (!currency) throw new Error('The shared storefront shell needs its display currency control.');
  currency.remove();
  const main = doc.querySelector('body > main');
  if (main && !main.id) main.id = 'ob-page-main';
  oldHeader.insertAdjacentHTML('beforebegin', header({home: false, mainId: main?.id || 'ob-page-main'}));
  oldHeader.remove();
  oldFooter.insertAdjacentHTML('beforebegin', footer({home: false}));
  oldFooter.remove();
  doc.querySelector('.obc-to-top').before(currency);
  doc.querySelectorAll('body > .ap-announcement, .ap-skip, .pure-floating-shop, #ap-mobile-menu').forEach(node => node.remove());
  doc.body.classList.add('ob-shell');
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
  const productPage = /^https:\/\/getpurelabs\.com\/product\/[^/?#]+/.test(canonical);
  const localPage = Boolean(doc.querySelector('main.pure-local'));
  if (productPage || localPage) doc.body.classList.add('ob-store-page', productPage ? 'ob-product-page' : 'ob-local-page');
  const contentPage = !productPage && !localPage && !doc.body.matches('.ap-account-site,.ap-checkout-page') && !main?.matches('.monthly-main');
  if (contentPage) doc.body.classList.add('ob-content-page');
  canonicalizeLinks(doc);
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#000000');
  for (const name of ['page', 'closing', 'commerce', ...(productPage || localPage ? ['store-pages'] : contentPage ? ['customer-pages'] : [])]) {
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/obsidian/' + name + '.css';
    doc.head.append(css);
  }
  if (!doc.querySelector('#oc-workflow')) doc.body.insertAdjacentHTML('beforeend', commerce());
  for (const name of ['page', 'commerce', ...(productPage ? ['store-pages'] : [])]) {
    const js = doc.createElement('script');
    js.defer = true;
    js.src = '/obsidian/' + name + '.js';
    doc.body.append(js);
  }
  const result = dom.serialize();
  dom.window.close();
  return result;
}

module.exports = function buildSharedShell(outputDir) {
  const assets = path.join(outputDir, 'obsidian');
  fs.mkdirSync(assets, {recursive: true});
  for (const file of ['store-pages.css', 'store-pages.js', 'customer-pages.css']) fs.copyFileSync(path.join(__dirname, file), path.join(assets, file));
  function update(filename) {
    const source = fs.readFileSync(filename, 'utf8');
    const updated = applyShell(source);
    if (updated !== source) fs.writeFileSync(filename, updated);
  }
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(filename);
      else if (entry.name.endsWith('.html') && entry.name !== 'index.html' && !entry.name.startsWith('admin-')) update(filename);
    }
  }
  walk(outputDir);
  // Server-rendered catalog/COA searches use this generated template directly.
  const queryTemplate = path.join(__dirname, '..', 'lib', 'public-catalog-shell.html');
  if (fs.existsSync(queryTemplate)) update(queryTemplate);
};
module.exports.applyShell = applyShell;
