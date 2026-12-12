'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const exported = path.join(root, 'nextzy-app', 'out');
const destination = path.join(root, 'public-build');
const configPath = path.join(root, 'vercel.json');
const ids = [
  'retatrutide','tirzepatide','semaglutide','cagrilintide',
  'bpc-157','tb-500','bpc-tb-500','kpv','ghk-cu','glow','cjc-ipamorelin','nad',
  'insulin-syringes','alcohol-prep-pads','bacteriostatic-water','vial-organizer',
  'insulated-travel-pouch','sharps-container','silicone-vial-caps','portable-peptide-fridge'
];

function copyRequired(source, target) {
  if (!fs.existsSync(source)) throw new Error('Nextzy export artifact missing: ' + path.relative(root, source));
  fs.cpSync(source, target, { recursive: true, force: true });
}
function assertExists(file, label) {
  if (!fs.existsSync(file)) throw new Error('Required storefront integration route missing: ' + label);
}

assertExists(path.join(exported, 'index.html'), 'Yeezy-style homepage');
for (const id of ids) {
  const flat = path.join(exported, 'product', id + '.html');
  const nested = path.join(exported, 'product', id, 'index.html');
  if (!fs.existsSync(flat) && !fs.existsSync(nested)) throw new Error('Product route missing for ' + id);
}
assertExists(path.join(destination, 'cart.html'), 'existing native /cart');
assertExists(path.join(destination, 'account.html'), 'existing account /checkout handoff');

copyRequired(path.join(exported, 'index.html'), path.join(destination, 'index.html'));
for (const name of ['_next', 'product']) {
  const source = path.join(exported, name);
  if (fs.existsSync(source)) copyRequired(source, path.join(destination, name));
}
copyRequired(
  path.join(exported, 'assets', 'yeezy-products'),
  path.join(destination, 'assets', 'yeezy-products')
);

for (const id of ids) {
  const flat = path.join(destination, 'product', id + '.html');
  const nested = path.join(destination, 'product', id, 'index.html');
  if (!fs.existsSync(flat) && fs.existsSync(nested)) fs.copyFileSync(nested, flat);
  assertExists(flat, 'public product route /product/' + id);
}
for (const entry of fs.readdirSync(exported, { withFileTypes: true })) {
  if (entry.name === 'index.html' || entry.name === '_next' || entry.name === 'product' || entry.name === 'assets') continue;
  const source = path.join(exported, entry.name);
  const target = path.join(destination, entry.name);
  if (!fs.existsSync(target)) copyRequired(source, target);
}

const homepage = fs.readFileSync(path.join(destination, 'index.html'), 'utf8');
for (const marker of ['Products', 'Supplies', 'COAs', 'Panels', 'Terms', 'Contact', 'Bag (']) {
  if (!homepage.includes(marker)) throw new Error('Homepage marker missing: ' + marker);
}
if (!homepage.includes('justify-center')) {
  throw new Error('Yeezy footer navigation is not centered.');
}
if (homepage.includes('fixed inset-x-0 bottom-0')) {
  throw new Error('Yeezy footer navigation must appear at the end of the catalog, not as a fixed overlay.');
}
if (homepage.includes('#09090B') || homepage.includes('#09090b')) {
  throw new Error('Obsidian homepage styling survived the white-canvas refactor.');
}

const productPage = fs.readFileSync(path.join(destination, 'product', 'retatrutide.html'), 'utf8');
for (const marker of [
  'Full-screen product viewer',
  'Previous product image',
  'Next product image',
  'Choose Retatrutide option',
  'Open bag'
]) {
  if (!productPage.includes(marker)) throw new Error('Rendered Yeezy product viewer marker missing: ' + marker);
}
const viewerSource = fs.readFileSync(path.join(root, 'nextzy-app', 'components', 'product-drawer.tsx'), 'utf8');
for (const marker of [
  'Select size',
  'Show product information',
  'addVariant(nextSize:string)',
  'setPanel("information")',
  'Test matrix'
]) {
  if (!viewerSource.includes(marker)) throw new Error('Interactive Yeezy product viewer control missing: ' + marker);
}
if (viewerSource.includes('slide-in-from-right') || viewerSource.includes('sm:max-w-[620px]')) {
  throw new Error('Legacy right-side product drawer survived the full-screen viewer refactor.');
}

for (const file of ['retatrutide.webp','syringes.webp','portable-fridge.webp']) {
  assertExists(path.join(destination, 'assets', 'yeezy-products', file), 'studio render ' + file);
}

const catalog = JSON.parse(fs.readFileSync(path.join(root, 'lib', 'catalog.json'), 'utf8'));
for (const id of ids.slice(12)) {
  if (!catalog.some(item => item && item.id === id)) throw new Error('Checkout catalog missing supply: ' + id);
}

const browserCatalogPath = path.join(destination, 'products.js');
assertExists(browserCatalogPath, 'native browser product catalog');
const browserCatalog = fs.readFileSync(browserCatalogPath, 'utf8');
for (const id of ids.slice(12)) {
  if (!browserCatalog.includes(`id: "${id}"`)) throw new Error('Native cart browser catalog missing supply: ' + id);
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const storefrontRewrites = [
  { source: '/', destination: '/index.html' },
  { source: '/shop', destination: '/index.html' },
  ...ids.map(id => ({ source: '/product/' + id, destination: '/product/' + id + '.html' })),
  { source: '/cart', destination: '/cart.html' }
];
const ownedSources = new Set(storefrontRewrites.map(route => route.source));
const preserved = Array.isArray(config.rewrites)
  ? config.rewrites.filter(route => !ownedSources.has(route && route.source))
  : [];
config.buildCommand = 'npm run build';
config.outputDirectory = 'public-build';
config.rewrites = [...storefrontRewrites, ...preserved];
fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');

for (const id of ids) {
  const route = config.rewrites.find(entry => entry.source === '/product/' + id);
  if (!route || route.destination !== '/product/' + id + '.html') throw new Error('Vercel product rewrite missing for ' + id);
}
if (!config.rewrites.some(entry => entry.source === '/' && entry.destination === '/index.html')) throw new Error('Vercel homepage rewrite is not pointed at the new storefront.');
if (!config.rewrites.some(entry => entry.source === '/cart' && entry.destination === '/cart.html')) throw new Error('Native cart rewrite was not preserved.');

console.log(`Yeezy storefront integration verified: ${ids.length} product pages, full-screen product viewer, centered selector, white homepage, centered end-of-catalog footer, studio renders, native cart browser catalog and checkout/account handoff preserved.`);
