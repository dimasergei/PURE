'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const exported = path.join(root, 'nextzy-app', 'out');
const destination = path.join(root, 'public-build');

function copyRequired(source, target) {
  if (!fs.existsSync(source)) throw new Error('Nextzy export artifact missing: ' + path.relative(root, source));
  fs.cpSync(source, target, { recursive: true, force: true });
}

if (!fs.existsSync(path.join(exported, 'index.html'))) {
  throw new Error('Nextzy export did not produce out/index.html');
}
fs.mkdirSync(destination, { recursive: true });

// Replace only the public homepage and Next.js static assets. Keep the existing
// PURE /cart, /checkout, /api, policy, account and operational routes intact.
copyRequired(path.join(exported, 'index.html'), path.join(destination, 'index.html'));
for (const name of ['_next', 'product']) {
  const source = path.join(exported, name);
  if (fs.existsSync(source)) copyRequired(source, path.join(destination, name));
}

// Preserve any exported static files without overwriting existing commerce routes.
for (const entry of fs.readdirSync(exported, { withFileTypes: true })) {
  if (entry.name === 'index.html' || entry.name === '_next' || entry.name === 'product') continue;
  const source = path.join(exported, entry.name);
  const target = path.join(destination, entry.name);
  if (!fs.existsSync(target)) copyRequired(source, target);
}
console.log('Integrated Nextzy homepage and product pages into existing PURE public build; existing cart, checkout and API routes retained.');
