'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config/trybe.json');
const publicFiles = new Set(['index.html', 'shop.html', 'cart.html', 'bulk-orders.html', 'subscribe-and-save.html', 'coas.html', 'about.html', 'partner-program.html']);
const tag = '<script id="pure-trybe" defer src="/trybe-attribution.js"' +
  ' data-pixel-code="' + config.pixelCode + '" data-store-id="' + config.storeId + '"' +
  ' data-custom-domain="' + config.customDomain + '" data-service-url="' + config.serviceUrl + '"></script>';

function buildTrybe(out = path.resolve('public-build'), env = process.env) {
  const enabled = env.TRYBE_PIXEL_ENABLED === 'true' && (!env.VERCEL_ENV || env.VERCEL_ENV === 'production');
  const walk = (directory, prefix = '') => {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
      const relative = prefix + entry.name, file = path.join(directory, entry.name);
      if (entry.isDirectory()) { if (entry.name === 'product') walk(file, relative + '/'); continue; }
      if (!entry.name.endsWith('.html')) continue;
      const original = fs.readFileSync(file, 'utf8');
      let html = original.replace(/<script\b[^>]*\bid=["']pure-trybe["'][^>]*>[\s\S]*?<\/script>\s*/g, '');
      if (enabled && (publicFiles.has(relative) || /^product\/[a-z0-9_-]+\.html$/i.test(relative))) html = html.replace('</head>', tag + '\n</head>');
      if (html !== original) fs.writeFileSync(file, html);
    }
  };
  walk(out);
  const destination = path.join(out, 'trybe-attribution.js');
  if (enabled) fs.copyFileSync(path.join(__dirname, 'trybe-attribution.js'), destination);
  else fs.rmSync(destination, {force: true});
}

if (require.main === module) buildTrybe();
module.exports = {buildTrybe};
