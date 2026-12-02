'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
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
// App Router hydrates its inline style in the document head. Historical policy
// templates indent their metadata, creating text siblings before that style.
// Remove only those direct nodes, retaining the exact HTML of every element.
function hydrationHead(markup) {
  const prefix = '<!doctype html><html><head>';
  const dom = new JSDOM(prefix + markup + '</head><body></body></html>', {includeNodeLocations: true});
  let head = markup;
  for (const node of [...dom.window.document.head.childNodes].reverse()) {
    if (node.nodeType !== 3 || !/^[\t\n\f\r ]+$/.test(node.nodeValue)) continue;
    const {startOffset, endOffset} = dom.nodeLocation(node);
    head = head.slice(0, startOffset - prefix.length) + head.slice(endOffset - prefix.length);
  }
  dom.window.close();
  return head;
}
function documentParts(route) {
  const html = fs.readFileSync(source(route), 'utf8');
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
  const body = /(<body\b[^>]*>)([\s\S]*)<\/body>/i.exec(html);
  if (!head || !body) throw Error('Storefront document is incomplete: ' + route);
  return { head: hydrationHead(head[1]), bodyTag: body[1], content: body[2] };
}
module.exports = { routes, queryRoute, root, publicRoot, source, documentParts, hydrationHead };
