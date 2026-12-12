'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const catalogPath = path.join(root, 'lib', 'catalog.json');
const imageMapPath = path.join(root, 'product-images.js');
const publicBuildPath = path.join(root, 'public-build');
const finalize = process.argv.includes('--finalize');
const supplies = [
  { id: 'insulin-syringes', sku_code: 'SY-01', name: 'Syringes', category: 'supplies', group: 'Supplies', form: 'supply', blurb: '31G · 1mL · 10-Pack', variants: [{ size: '31G · 1mL · 10-Pack', price: 8.95 }] },
  { id: 'alcohol-prep-pads', sku_code: 'AP-01', name: 'Alcohol Pads', category: 'supplies', group: 'Supplies', form: 'supply', blurb: '70% Isopropyl · 100ct', variants: [{ size: '70% Isopropyl · 100ct', price: 5.95 }] },
  { id: 'bacteriostatic-water', sku_code: 'BW-01', name: 'Bac Water', category: 'supplies', group: 'Supplies', form: 'supply', blurb: '0.9% Benzyl Alcohol · 30mL', variants: [{ size: '0.9% Benzyl Alcohol · 30mL', price: 14.95 }] },
  { id: 'vial-organizer', sku_code: 'VO-01', name: 'Clear Plastic Multi-Vial Case', category: 'supplies', group: 'Supplies', form: 'supply', blurb: 'Clear Plastic · 12-Slot', variants: [{ size: 'Clear Plastic · 12-Slot', price: 22.95 }] },
  { id: 'insulated-travel-pouch', sku_code: 'TP-01', name: 'Insulated Travel Pouch', category: 'supplies', group: 'Supplies', form: 'supply', blurb: 'Thermal Case + Gel Pack', variants: [{ size: 'Thermal Case + Gel Pack', price: 24.95 }] },
  { id: 'sharps-container', sku_code: 'SC-01', name: 'Sharps Container', category: 'supplies', group: 'Supplies', form: 'supply', blurb: '1-Quart Biohazard Lock', variants: [{ size: '1-Quart Biohazard Lock', price: 9.95 }] },
  { id: 'silicone-vial-caps', sku_code: 'VC-01', name: 'Silicone Vial Caps', category: 'supplies', group: 'Supplies', form: 'supply', blurb: '20mm Dust Covers · 10-Pack', variants: [{ size: '20mm Dust Covers · 10-Pack', price: 6.95 }] },
  { id: 'portable-peptide-fridge', sku_code: 'PF-01', name: 'Portable Peptide Fridge', category: 'supplies', group: 'Supplies', form: 'supply', blurb: 'Digital Temp · USB-C Cooler', variants: [{ size: 'Digital Temp · USB-C Cooler', price: 89.95 }] }
];

const supplyImages = {
  'insulin-syringes': 'assets/yeezy-products/syringes.webp',
  'alcohol-prep-pads': 'assets/yeezy-products/alcohol-pads.webp',
  'bacteriostatic-water': 'assets/yeezy-products/bac-water.webp',
  'vial-organizer': 'assets/yeezy-products/vial-organizer.webp',
  'insulated-travel-pouch': 'assets/yeezy-products/travel-pouch.webp',
  'sharps-container': 'assets/yeezy-products/sharps-container.webp',
  'silicone-vial-caps': 'assets/yeezy-products/silicone-caps.webp',
  'portable-peptide-fridge': 'assets/yeezy-products/portable-fridge.webp'
};

function quoteJs(value) {
  return JSON.stringify(String(value));
}

function injectSuppliesIntoBrowserCatalog(source) {
  if (!source.includes('id: "insulin-syringes"')) {
    const marker = '\n].map((product) => ({';
    const index = source.indexOf(marker);
    if (index < 0) return { source, changed: false };
    const blocks = supplies.map(item => `  {\n    id: ${quoteJs(item.id)},\n    sku_code: ${quoteJs(item.sku_code)},\n    name: ${quoteJs(item.name)},\n    category: "supplies",\n    group: "Supplies",\n    form: "supply",\n    blurb: ${quoteJs(item.blurb)},\n    variants: [[${quoteJs(item.variants[0].size)}, ${item.variants[0].price}]],\n  },`).join('\n');
    source = source.slice(0, index) + '\n' + blocks + source.slice(index);
  }
  if (!source.includes('  "Supplies",\n];')) {
    const groupMarker = '  "Reconstitution Solution & Supplies",\n];';
    if (source.includes(groupMarker)) {
      source = source.replace(groupMarker, '  "Reconstitution Solution & Supplies",\n  "Supplies",\n];');
    }
  }
  return { source, changed: true };
}

function updateBuiltBrowserCatalogs() {
  const candidates = [path.join(publicBuildPath, 'products.js')];
  const staticDir = path.join(publicBuildPath, 'assets', 'pure-static');
  if (fs.existsSync(staticDir)) {
    for (const name of fs.readdirSync(staticDir)) {
      if (/^products\.[a-f0-9]{16}\.js$/.test(name)) candidates.push(path.join(staticDir, name));
    }
  }
  let patched = 0;
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const original = fs.readFileSync(file, 'utf8');
    const result = injectSuppliesIntoBrowserCatalog(original);
    if (!result.source.includes('id: "insulin-syringes"')) continue;
    if (result.source !== original) fs.writeFileSync(file, result.source);
    patched += 1;
  }
  if (fs.existsSync(publicBuildPath) && patched === 0) {
    throw new Error('Could not inject supplies into a built browser catalog.');
  }
  return patched;
}

function updateCatalog() {
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  for (const item of supplies) {
    const index = catalog.findIndex(entry => entry && entry.id === item.id);
    if (index >= 0) catalog[index] = item;
    else catalog.push(item);
  }
  fs.writeFileSync(catalogPath, JSON.stringify(catalog));
}

function updateImageMap() {
  let imageMap = fs.readFileSync(imageMapPath, 'utf8');
  if (imageMap.includes('"insulin-syringes"')) return;

  const fallbackLines = Object.entries(supplyImages)
    .map(([id, src]) => `  "${id}": "${src}",`)
    .join('\n');
  const fallbackEnd = imageMap.indexOf('\n};', imageMap.indexOf('const PRODUCT_IMAGE_FALLBACKS'));
  if (fallbackEnd < 0) throw new Error('Could not locate PRODUCT_IMAGE_FALLBACKS terminator.');
  imageMap = imageMap.slice(0, fallbackEnd) + '\n' + fallbackLines + imageMap.slice(fallbackEnd);

  const variantLines = supplies.map(item => {
    const src = supplyImages[item.id];
    const size = item.variants[0].size.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
    return `  "${item.id}": {\n    "${size}": "${src}"\n  }`;
  }).join(',\n');
  const productEnd = imageMap.lastIndexOf('\n};');
  if (productEnd < 0) throw new Error('Could not locate PRODUCT_IMAGES terminator.');
  imageMap = imageMap.slice(0, productEnd) + ',\n' + variantLines + imageMap.slice(productEnd);
  fs.writeFileSync(imageMapPath, imageMap);
}

function main() {
  updateCatalog();
  updateImageMap();
  const browserCatalogs = finalize ? updateBuiltBrowserCatalogs() : 0;
  console.log(`Catalog supplies ready: ${supplies.length}; browser catalogs patched: ${browserCatalogs}`);
}

try {
  main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
