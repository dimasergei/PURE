'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const {digest} = require('../../lib/storefront-asset-versions.cjs');

const mediaRoot = '/assets/pure-design';
// The labelled image occupies only part of the card or detail photograph frame.
const catalogSizes = '(max-width: 959px) calc(28vw - 10px), (max-width: 1240px) 18vw, 180px';
const detailSizes = '(max-width: 767px) clamp(194px, calc(59.5vw - 29px), 328px), (max-width: 1099px) 290px, 328px';
const heroSizes = '(max-width: 360px) 100px, (max-width: 767px) min(170px, calc(23vw + 18px)), (max-width: 1099px) 385px, 520px';
const catalogWidths = [96, 240, 480, 800];
const heroWidths = [240, 480];
const webp = {quality: 86, alphaQuality: 100, effort: 4};
const kernel = 'lanczos3';

async function publishResponsiveMedia({out, assetDir, artwork, visual}) {
  // These are the existing Merchant Center PNG exports of the approved SKU images.
  const files = Array.from(artwork, ([source, preview]) => ({
    source, file: path.join(out, preview.image), widths: catalogWidths, originalWidth: preview.width
  }));
  for (const source of Object.values(visual.vials)) {
    const name = path.basename(source);
    files.push({source: mediaRoot + '/' + name, file: path.join(assetDir, name), widths: heroWidths, originalWidth: 740});
  }
  const hash = crypto.createHash('sha256').update(JSON.stringify({
    catalogWidths, heroWidths, webp, kernel, vipsVersion: sharp.versions.vips, webpVersion: sharp.versions.webp
  }));
  for (const {source, file} of files) hash.update(source).update(fs.readFileSync(file));
  const revision = hash.digest('hex').slice(0, 16);
  const folder = path.join(assetDir, 'media', revision);
  const base = mediaRoot + '/media/' + revision + '/';
  fs.mkdirSync(folder, {recursive: true});

  const candidates = new Map();
  // Constrain peak memory by processing one product at a time.
  for (const {source, file, widths, originalWidth} of files) {
    const stem = path.parse(source).name;
    await Promise.all(widths.map(async width => {
      const target = path.join(folder, stem + '-' + width + '.webp');
      if (fs.existsSync(target)) return;
      const data = await sharp(file).resize({width, kernel}).webp(webp).toBuffer();
      const temporary = target + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(temporary, data);
      await fs.promises.rename(temporary, target);
    }));
    const list = widths.map(width => base + stem + '-' + width + '.webp ' + width + 'w');
    list.push(source + ' ' + originalWidth + 'w');
    candidates.set(source, list.join(', '));
  }
  fs.cpSync(path.join(__dirname, '../media/fonts'), path.join(assetDir, 'fonts'), {recursive: true});
  return candidates;
}

// Keep the complete catalog available to deferred controls while the browser parses
// server-rendered product names, prices and image candidates from the smaller page.
const catalogAssignment = 'document.getElementById("pure-commerce-data").textContent=';

function readCatalogAsset(source) {
  if (!source.startsWith(catalogAssignment) || !source.endsWith(';\n')) throw Error('Invalid generated catalog asset');
  return JSON.parse(JSON.parse(source.slice(catalogAssignment.length, -2)));
}

function publishCatalogPayload(document, node, json, assetDir) {
  const source = catalogAssignment + JSON.stringify(json) + ';\n';
  const name = 'catalog-data.' + digest(source) + '.js';
  const url = mediaRoot + '/' + name;
  fs.writeFileSync(path.join(assetDir, name), source);
  // The deferred script replaces this marker with the versioned catalog.
  // If it fails to load, the commerce client leaves the server-rendered links usable.
  node.textContent = JSON.stringify({source: url, products: []});
  const script = document.createElement('script');
  script.defer = true;
  script.src = url;
  node.after(script);
}

function optimizeImages(document, candidates, assetDir) {
  function setImage(image, sizes, widths) {
    let srcset = candidates.get(image.getAttribute('src'));
    if (srcset && widths) srcset = srcset.split(', ').filter(candidate => widths.has(candidate.split(' ').at(-1))).join(', ');
    if (!srcset) return;
    image.setAttribute('sizes', sizes);
    image.setAttribute('srcset', srcset);
  }
  const cardWidths = new Set(['240w', '480w', '800w']);
  const thumbnailWidths = new Set(['96w', '240w']);
  const roots = [document, ...Array.from(document.querySelectorAll('template#search-product-cards'), node => node.content)];
  for (const root of roots) {
    for (const image of root.querySelectorAll('.product-image img')) {
      setImage(image, image.getAttribute('loading') === 'lazy' ? 'auto, ' + catalogSizes : catalogSizes, cardWidths);
    }
    for (const image of root.querySelectorAll('.size-gallery img')) setImage(image, '48px', thumbnailWidths);
    for (const image of root.querySelectorAll('.detail-image img')) {
      setImage(image, detailSizes);
      image.setAttribute('loading', 'eager');
      image.setAttribute('fetchpriority', 'high');
    }
    for (const image of root.querySelectorAll('.pure-shop-sheet-grid img, .pure-sheet-volume img, .pure-site-mega-category img')) setImage(image, '90px', thumbnailWidths);
  }
  const commerce = document.getElementById('pure-commerce-data');
  if (commerce) {
    const payload = JSON.parse(commerce.textContent);
    for (const product of payload.products) {
      for (const variant of product.variants) variant.srcset = candidates.get(variant.image);
    }
    const json = JSON.stringify(payload).replaceAll('<', '\\u003c');
    if (assetDir && payload.products.length && document.querySelector('#catalog-results,template#search-product-cards')) {
      publishCatalogPayload(document, commerce, json, assetDir);
    } else {
      commerce.textContent = json;
    }
  }

  const hero = document.querySelector('.hero .hero-vial');
  if (!hero) return;
  setImage(hero, heroSizes);
  hero.setAttribute('loading', 'eager');
  const reflection = document.querySelector('[data-pure-hero-reflection]');
  if (reflection) setImage(reflection, heroSizes);
  const preload = document.querySelector('link[rel="preload"][as="image"][href="' + hero.getAttribute('src') + '"]');
  if (preload && hero.srcset) {
    preload.setAttribute('imagesizes', heroSizes);
    preload.setAttribute('imagesrcset', hero.srcset);
  }
  const selector = document.getElementById('pure-hero-variants');
  if (selector) {
    const variants = JSON.parse(selector.textContent);
    for (const variant of Object.values(variants)) variant.srcset = candidates.get(variant.image);
    selector.textContent = JSON.stringify(variants).replaceAll('<', '\\u003c');
  }
}

module.exports = {publishResponsiveMedia, optimizeImages, readCatalogAsset};
