'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const exported = path.join(root, 'nextzy-app', 'out');
const destination = path.join(root, 'public-build');
const ids = ['retatrutide','tirzepatide','semaglutide','cagrilintide','bpc-157','tb-500','bpc-tb-500','kpv','ghk-cu','glow','cjc-ipamorelin','nad'];

function copyRequired(source, target) {
  if (!fs.existsSync(source)) throw new Error('Nextzy export artifact missing: ' + path.relative(root, source));
  fs.cpSync(source, target, { recursive: true, force: true });
}
function assertExists(file, label) {
  if (!fs.existsSync(file)) throw new Error('Required storefront integration route missing: ' + label);
}

assertExists(path.join(exported, 'index.html'), 'Nextzy homepage');
for (const id of ids) {
  const flat = path.join(exported, 'product', id + '.html');
  const nested = path.join(exported, 'product', id, 'index.html');
  if (!fs.existsSync(flat) && !fs.existsSync(nested)) throw new Error('Nextzy product route missing for ' + id);
}
assertExists(path.join(destination, 'cart.html'), 'existing native /cart');
assertExists(path.join(destination, 'account.html'), 'existing account /checkout handoff');

// Replace only the homepage and the twelve selected product pages. Preserve
// existing cart, account/checkout, policy, API, admin and research routes.
copyRequired(path.join(exported, 'index.html'), path.join(destination, 'index.html'));
for (const name of ['_next', 'product']) {
  const source = path.join(exported, name);
  if (fs.existsSync(source)) copyRequired(source, path.join(destination, name));
}
for (const id of ids) {
  const flat = path.join(destination, 'product', id + '.html');
  const nested = path.join(destination, 'product', id, 'index.html');
  if (!fs.existsSync(flat) && fs.existsSync(nested)) fs.copyFileSync(nested, flat);
  assertExists(flat, 'public product route /product/' + id);
}
for (const entry of fs.readdirSync(exported, { withFileTypes: true })) {
  if (entry.name === 'index.html' || entry.name === '_next' || entry.name === 'product') continue;
  const source = path.join(exported, entry.name);
  const target = path.join(destination, entry.name);
  if (!fs.existsSync(target)) copyRequired(source, target);
}

const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const rewrites = config.rewrites || [];
for (const id of ids) {
  const route = rewrites.find(x => x.source === '/product/' + id);
  if (!route || route.destination !== '/product/' + id + '.html') throw new Error('Vercel product rewrite missing for ' + id);
}
if (!rewrites.some(x => x.source === '/' && x.destination === '/index.html')) throw new Error('Vercel homepage rewrite is not pointed at Nextzy.');
if (!rewrites.some(x => x.source === '/cart' && x.destination === '/cart.html')) throw new Error('Native cart rewrite was not preserved.');
console.log('Nextzy integration verified: 12 product pages, homepage, native cart and existing checkout/account handoff preserved.');
