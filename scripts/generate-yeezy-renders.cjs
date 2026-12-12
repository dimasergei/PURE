'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { fonts } = require('./label-type/glyphs.json');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'nextzy-app/public/assets/yeezy-products');
const source = filename => sharp(path.join(__dirname, 'studio-products', filename));
const wordmark = fs.readFileSync(path.join(root, 'assets/pure-wordmark-vial.svg'), 'utf8')
  .match(/<path\b[^>]+>/g).join('');

// Use the packaging outlines so label text is identical on machines without system fonts.
function lettering(text, baseline, size, weight = 'bold') {
  const { glyphs, unitsPerEm } = fonts[weight];
  const characters = Array.from(text, letter => glyphs[letter]);
  const width = characters.reduce((total, char) => total + char.advance, 0);
  const scale = Math.min(size / unitsPerEm, 434 / width);
  let cursor = -width / 2;
  const paths = characters.map(char => {
    const rendered = char.path ? '<path transform="translate(' + cursor + ' 0)" d="' + char.path + '"/>' : '';
    cursor += char.advance;
    return rendered;
  });
  return '<g transform="translate(625 '+baseline+') scale('+scale+' '+(-scale)+')">'+paths.join('')+'</g>';
}

function label(name, sku) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1248" height="1248" viewBox="0 0 1248 1248">
    <g transform="translate(471 552) scale(1.06)">${wordmark}</g>
    <g fill="#fafafa">${lettering(name.toUpperCase(), 819, 74)}</g>
    <g fill="#c7c7c7">${lettering(sku, 964, 39, 'regular')}</g>
  </svg>`);
}

// Pixel bounds within the single studio asset sheet. The main vial uses its own high-res source.
const boxes = {
  'syringes': [430, 38, 400], 'alcohol-pads': [840, 26, 401], 'bac-water': [27, 432, 389],
  'vial-organizer': [424, 435, 406], 'travel-pouch': [838, 425, 408],
  'sharps-container': [18, 844, 407], 'silicone-caps': [420, 835, 409], 'portable-fridge': [823, 835, 409]
};

async function main() {
  fs.mkdirSync(output, {recursive: true});
  const catalog = fs.readFileSync(path.join(root, 'nextzy-app/lib/products.ts'), 'utf8');
  const rows = Array.from(catalog.matchAll(/^ (compound|supply)\("[^"]+","([^"]+)","([^"]+)".*?"\/assets\/yeezy-products\/([a-z0-9-]+)\.webp"/gm));
  if (rows.length !== 20 || new Set(rows.map(row => row[4])).size !== rows.length) throw Error('Check product artwork mapping.');
  const unique = new Set();
  for (const [, type, code, name, file] of rows) {
    let image;
    if (type === 'compound') {
      image = source('vial.webp').composite([{input: label(name, code)}]);
    } else {
      const [left, top, width] = boxes[file];
      image = source('supplies.webp').extract({left, top, width, height: width});
      if (file === 'bac-water') {
        const print = await sharp(label(name, code)).resize(300, 270, {fit:'fill'}).png().toBuffer();
        image = image.composite([{input: print, left: 45, top: 77}]);
      }
    }
    const data = await image.webp({quality: 95, effort: 5, smartSubsample: true}).toBuffer();
    unique.add(require('node:crypto').createHash('sha256').update(data).digest('hex'));
    fs.writeFileSync(path.join(output, file + '.webp'), data);
  }
  if (unique.size !== rows.length) throw Error('Duplicate product artwork.');
  console.log('Verified ' + unique.size + ' distinct studio renders.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
