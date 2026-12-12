'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createHash } = require('node:crypto');
const mono = require('./label-type/storefront.json');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'nextzy-app/public/assets/yeezy-products');
const source = filename => sharp(path.join(__dirname, 'studio-products', filename));

// Geometry in pixels on the square 1254px studio photographs.
const powder = {front: 'vial.webp', back: 'vial-back.webp', radius: 278, highlight: 158, refraction: 1.035};
const water = {front: 'water.webp', back: 'water.webp', radius: 243, highlight: 147, refraction: 1.12};
const printWidth = 440, printHeight = 132, samples = 4;

// Rasterize the storefront's JetBrains Mono outlines once per code. Both
// views use this same physical print, including its .08em tracking.
function printMask(code) {
  const tracking = mono.unitsPerEm * 0.08;
  const step = mono.advance + tracking;
  const width = code.length * step - tracking;
  const scale = Math.min(132 / mono.unitsPerEm, 364 / width);
  const baseline = (printHeight + mono.capHeight * scale) / 2;
  const paths = Array.from(code, (letter, index) => {
    if (!mono.paths[letter]) throw Error('Missing glass lettering for ' + code);
    return `<path transform="translate(${index * step - width / 2} 0)" d="${mono.paths[letter]}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${printWidth * samples}" height="${printHeight * samples}" viewBox="0 0 ${printWidth} ${printHeight}">
    <g transform="translate(${printWidth / 2} ${baseline}) scale(${scale} ${-scale})">${paths.join('')}</g>
  </svg>`;
  return sharp(Buffer.from(svg)).ensureAlpha().extractChannel('alpha').raw().toBuffer();
}

async function printVial(vial, mask, rear) {
  const {radius, highlight, refraction} = vial;
  const width = printWidth * samples, height = printHeight * samples;
  const projected = Buffer.alloc(width * height);
  // Inverse projection of a cylindrical wall. Viewed through the opposite
  // wall, the same ink is horizontally mirrored, refracted and out of focus.
  for (let x = 0; x < width; x++) {
    const offset = (x + .5 - width / 2) / samples;
    const angle = Math.asin(offset / radius / (rear ? -refraction : 1));
    const u = Math.floor(width / 2 + radius * angle * samples);
    if (u < 0 || u >= width) continue;
    const rise = Math.round((rear ? -14 : 16) * (1 - Math.cos(angle)) * samples);
    for (let y = Math.max(0, -rise); y < Math.min(height, height - rise); y++) {
      projected[y * width + x] = mask[(y + rise) * width + u];
    }
  }
  const alpha = await sharp(projected, {raw: {width, height, channels: 1}})
    .resize(printWidth, printHeight).blur(rear ? 1.45 : .45).greyscale().raw().toBuffer();
  // Anchor the reflected light to the softboxes visible in each photograph.
  // The front ink is satin black. The far print sits behind the bright glass.
  const input = Buffer.alloc(printWidth * printHeight * 4);
  for (let x = 0; x < printWidth; x++) {
    const distance = Math.abs(x + .5 - printWidth / 2);
    const light = Math.exp(-.5 * ((distance - highlight) / 25) ** 2);
    const edge = (distance / radius) ** 2;
    const tone = rear ? 75 + 58 * light + 44 * edge : 17 + 23 * light + 16 * edge;
    for (let i = x; i < alpha.length; i += printWidth) {
      input[4*i] = input[4*i+1] = input[4*i+2] = Math.round(tone);
      input[4*i+3] = alpha[i];
    }
  }
  const raw = {width: printWidth, height: printHeight, channels: 4};
  const left = 627 - printWidth / 2, top = (rear ? 735 : 755) - printHeight / 2;
  return encode(source(rear ? vial.back : vial.front).composite([{input, raw, left, top}]));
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
  const unique = new Set();
  for (const [, type, code, , file] of rows) {
    let data, back;
    const vial = type === 'compound' ? powder : file === 'bac-water' ? water : null;
    if (vial) {
      const mask = await printMask(code);
      data = await printVial(vial, mask, false);
      back = await printVial(vial, mask, true);
    } else {
      const [sheet, left, top, width] = boxes[file];
      data = await encode(source(sheet).extract({left, top, width, height: width}));
      back = backs.get(file);
    }
    if (!back || data.equals(back)) throw Error('Expected a distinct back view for ' + file);
    for (const view of [data, back]) unique.add(createHash('sha256').update(view).digest('hex'));
    fs.writeFileSync(path.join(output, file + '.webp'), data);
    fs.writeFileSync(path.join(output, file + '-back.webp'), back);
  }
  if (unique.size !== rows.length * 2) throw Error('Duplicate product artwork.');
  console.log('Verified front and back artwork for ' + rows.length + ' products.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
