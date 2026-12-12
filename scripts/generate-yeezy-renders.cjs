'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { fonts } = require('./label-type/glyphs.json');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'nextzy-app/public/assets/yeezy-products');
const source = filename => sharp(path.join(__dirname, 'studio-products', filename));

// Only the catalog code is printed on the glass. Outlines avoid system font differences.
function glassPrint(code) {
  const { glyphs, unitsPerEm } = fonts.bold;
  const characters = Array.from(code, letter => glyphs[letter]);
  const width = characters.reduce((total, char) => total + char.advance, 0);
  const scale = Math.min(132 / unitsPerEm, 354 / width);
  let cursor = -width / 2;
  const paths = characters.map(char => {
    const rendered = char.path ? '<path transform="translate(' + cursor + ' 0)" d="' + char.path + '"/>' : '';
    cursor += char.advance;
    return rendered;
  });
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1254" height="1254" viewBox="0 0 1254 1254">
    <g fill="#101010" transform="translate(627 803) scale(${scale} ${-scale})">${paths.join('')}</g>
  </svg>`);
}

// Source sheet, left, top and square size. Keep the original organizer, pouch and fridge.
const boxes = {
  'syringes': ['accessories.webp', 47, 46, 568],
  'alcohol-pads': ['accessories.webp', 682, 68, 504],
  'sharps-container': ['accessories.webp', 49, 665, 564],
  'silicone-caps': ['accessories.webp', 700, 712, 474],
  'vial-organizer': ['supplies.webp', 424, 435, 406],
  'travel-pouch': ['supplies.webp', 838, 425, 408],
  'portable-fridge': ['supplies.webp', 823, 835, 409]
};

async function main() {
  fs.mkdirSync(output, {recursive: true});
  const catalog = fs.readFileSync(path.join(root, 'nextzy-app/lib/products.ts'), 'utf8');
  const rows = Array.from(catalog.matchAll(/^ (compound|supply)\("[^"]+","([^"]+)","([^"]+)".*?"\/assets\/yeezy-products\/([a-z0-9-]+)\.webp"/gm));
  if (rows.length !== 20 || new Set(rows.map(row => row[4])).size !== rows.length) throw Error('Check product artwork mapping.');
  const unique = new Set();
  for (const [, type, code, , file] of rows) {
    let image;
    if (type === 'compound' || file === 'bac-water') {
      image = source(file === 'bac-water' ? 'water.webp' : 'vial.webp').composite([{input: glassPrint(code)}]);
    } else {
      const [sheet, left, top, width] = boxes[file];
      image = source(sheet).extract({left, top, width, height: width});
    }
    const data = await image.webp({quality: 95, effort: 5, smartSubsample: true}).toBuffer();
    unique.add(require('node:crypto').createHash('sha256').update(data).digest('hex'));
    fs.writeFileSync(path.join(output, file + '.webp'), data);
  }
  if (unique.size !== rows.length) throw Error('Duplicate product artwork.');
  console.log('Verified ' + unique.size + ' distinct studio renders.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
