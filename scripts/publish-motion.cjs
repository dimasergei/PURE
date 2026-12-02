'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {routes, queryRoute, root, publicRoot, source, documentParts} = require('../motion/motion-routes.cjs');
const exported = path.join(root, 'out');

// Preserve the existing per-SKU metadata, pricing controls and native billing scripts.
for (const route of routes) {
  const original = documentParts(route);
  const file = path.join(exported, (route || 'index') + '.html');
  const next = fs.readFileSync(file, 'utf8');
  if (!next.includes('id="pure-storefront-document"')) throw Error('Missing App Router view: ' + route);
  const body = original.bodyTag.replace(/class="([^"]*)"/, (_, classes) => 'class="' + classes + ' pure-motion-store"');
  const html = next.replace(/<head>([\s\S]*?)<\/head>/i, (_, nextHead) => {
    const assets = nextHead.replace(/<meta\b[^>]*(?:charset=|name="(?:viewport|next-size-adjust)")[^>]*>/gi, '');
    return '<head>' + original.head + assets + '</head>';
  }).replace(/<body\b[^>]*>/i, () => body);
  fs.writeFileSync(source(route), html);
}

// The existing Vercel functions continue to serve private and query-driven routes.
fs.cpSync(path.join(exported, '_next'), path.join(publicRoot, '_next'), {recursive:true});
for (const name of fs.readdirSync(exported, {recursive:true})) {
  if (!name.endsWith('.txt') || name.includes(queryRoute) || name.startsWith('_next/')) continue;
  const target = path.join(publicRoot, name);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  fs.copyFileSync(path.join(exported, name), target);
}
const film = path.join(exported,'videos','hero-vials.mp4');
if (fs.existsSync(film)) {
  fs.mkdirSync(path.join(publicRoot,'videos'), {recursive:true});
  fs.copyFileSync(film, path.join(publicRoot,'videos','hero-vials.mp4'));
}
console.log('Published ' + (routes.length - 1) + ' motion storefront views and the live query shell.');

require('./motion-preview.cjs').publish(publicRoot).catch(error => {
  // A failed optional marketing proof must never take down the storefront build.
  console.warn('Preview campaign verification unavailable:', error.message);
});
