'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createHash } = require('node:crypto');
const mono = require('./label-type/storefront.json');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'nextzy-app/public/assets/yeezy-products');
const source = filename => sharp(path.join(__dirname, 'studio-products', filename));

// Match each storefront caption's JetBrains Mono Regular and .08em tracking.
// Use outlines so production renders don't depend on installed system fonts.
function glassPrint(code) {
  const tracking = mono.unitsPerEm * 0.08;
  const step = mono.advance + tracking;
  const width = code.length * step - tracking;
  const scale = Math.min(132 / mono.unitsPerEm, 354 / width);
  const baseline = 755 + mono.capHeight * scale / 2;
  const paths = Array.from(code, (letter, index) => {
    if (!mono.paths[letter]) throw Error('Missing glass lettering for ' + code);
    return `<path transform="translate(${index * step - width / 2} 0)" d="${mono.paths[letter]}"/>`;
  });
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1254" height="1254" viewBox="0 0 1254 1254">
    <g fill="#000" transform="translate(627 ${baseline}) scale(${scale} ${-scale})">${paths.join('')}</g>
  </svg>`);
}

// Source sheet, left, top and square size. Keep the original pouch and fridge.
const boxes = {
  'syringes': ['syringe.webp', 0, 0, 1254],
  'alcohol-pads': ['accessories.webp', 682, 68, 504],
  'sharps-container': ['accessories.webp', 49, 665, 564],
  'silicone-caps': ['accessories.webp', 700, 712, 474],
  'vial-organizer': ['case.webp', 0, 0, 1254],
  'travel-pouch': ['supplies.webp', 838, 425, 408],
  'portable-fridge': ['supplies.webp', 823, 835, 409]
};

// Rear photos in reading order, one product in each quadrant.
const rearSheets = {
  'backs-1.webp': ['syringes', 'alcohol-pads', 'vial-organizer', 'travel-pouch'],
  'backs-2.webp': ['sharps-container', 'silicone-caps', 'portable-fridge']
};

const encode = image => image.webp({quality: 95, effort: 5, smartSubsample: true}).toBuffer();

async function supplyBacks() {
  const backs = new Map();
  for (const [sheet, products] of Object.entries(rearSheets)) {
    const { width, height } = await source(sheet).metadata();
    if (width !== height || width % 2) throw Error('Expected a square 2×2 sheet: ' + sheet);
    const side = width / 2;
    for (const [index, file] of products.entries()) {
      const left = (index % 2) * side;
      const top = Math.floor(index / 2) * side;
      backs.set(file, await encode(source(sheet).extract({left, top, width: side, height: side})));
    }
  }
  return backs;
}

async function main() {
  fs.mkdirSync(output, {recursive: true});
  const catalog = fs.readFileSync(path.join(root, 'nextzy-app/lib/products.ts'), 'utf8');
  const rows = Array.from(catalog.matchAll(/^ (compound|supply)\("[^"]+","([^"]+)","([^"]+)".*?"\/assets\/yeezy-products\/([a-z0-9-]+)\.webp"/gm));
  if (rows.length !== 20 || new Set(rows.map(row => row[4])).size !== rows.length) throw Error('Check product artwork mapping.');
  const backs = await supplyBacks();
  // Each type of clear vial shares an unprinted reverse.
  for (const sheet of ['water.webp', 'vial.webp']) backs.set(sheet, await encode(source(sheet)));
  const unique = new Set();
  for (const [, type, code, , file] of rows) {
    let image;
    const vial = type === 'compound' ? 'vial.webp' : file === 'bac-water' ? 'water.webp' : null;
    if (vial) {
      image = source(vial).composite([{input: glassPrint(code)}]);
    } else {
      const [sheet, left, top, width] = boxes[file];
      image = source(sheet).extract({left, top, width, height: width});
    }
    const data = await encode(image);
    const back = backs.get(vial || file);
    if (!back || data.equals(back)) throw Error('Expected a distinct back view for ' + file);
    unique.add(createHash('sha256').update(data).digest('hex'));
    fs.writeFileSync(path.join(output, file + '.webp'), data);
    fs.writeFileSync(path.join(output, file + '-back.webp'), back);
  }
  if (unique.size !== rows.length) throw Error('Duplicate product artwork.');
  console.log('Verified front and back artwork for ' + rows.length + ' products.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
