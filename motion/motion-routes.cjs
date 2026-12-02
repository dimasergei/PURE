'use strict';
const path = require('node:path');
const fs = require('node:fs');
const root = process.cwd();
const publicRoot = path.join(root, 'public-build');
const catalog = require('../lib/catalog.json');
const infoPages = [
  'about', 'bulk-orders', 'cart', 'coas', 'commercial-terms', 'contact',
  'corrections-policy', 'faq', 'gift-cards', 'local', 'medical-disclaimer',
  'membership-terms', 'memberships', 'partner-program', 'partner-terms', 'payment-options',
  'privacy-policy', 'refund-policy', 'research-documentation', 'research-use-policy',
  'shipping-policy', 'shipping-protection', 'shop', 'spin-and-save', 'subscribe-and-save',
  'terms-and-conditions', 'track-order',
];
const queryRoute = 'pure-query-template';
const routes = ['', ...infoPages, ...catalog.map(({ id }) => 'product/' + id), queryRoute];
function source(route) {
  if (!routes.includes(route)) throw Error('Unknown public view: ' + route);
  return route === queryRoute ? path.join(root, 'lib/public-catalog-shell.html')
    : path.join(publicRoot, (route || 'index') + '.html');
}
function documentParts(route) {
  const html = fs.readFileSync(source(route), 'utf8');
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
  const body = /(<body\b[^>]*>)([\s\S]*)<\/body>/i.exec(html);
  if (!head || !body) throw Error('Storefront document is incomplete: ' + route);
  return { head: head[1], bodyTag: body[1], content: body[2] };
}
module.exports = { routes, queryRoute, root, publicRoot, source, documentParts };
