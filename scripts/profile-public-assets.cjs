'use strict';

// Offline CSS/JS delivery measurement for complete, already-built releases.
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {JSDOM} = require('jsdom');
const {pageFile} = require('../redesign/verify.cjs');

const origin = 'https://getpurelabs.com';
const usage = 'Usage: node scripts/profile-public-assets.cjs BUILD [SECOND_BUILD]';
const fields = ['references', 'requests', 'stylesheets', 'scripts', 'fingerprintedRequests', 'rawBytes', 'gzipBytes', 'brotliBytes'];
const emptyStats = () => Object.fromEntries(fields.map(key => [key, 0]));

function profilePublicAssets(directory) {
  const target = path.resolve(directory);
  const out = path.basename(target) === 'public-build' ? target : path.join(target, 'public-build');
  const manifestFile = path.join(path.dirname(out), 'redesign/release-manifest.json');
  const {pages: records} = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const pages = {};
  const files = new Map();
  const externalUrls = new Set();
  const requestedUrls = new Set();

  function size(pathname) {
    if (!files.has(pathname)) {
      const filename = path.resolve(out, '.' + decodeURIComponent(pathname));
      if (!filename.startsWith(out + path.sep)) throw Error('Asset outside release: ' + pathname);
      const bytes = fs.readFileSync(filename);
      const fingerprint = /\.([a-f0-9]{16})\.(?:js|css)$/.exec(pathname);
      if (fingerprint && !createHash('sha256').update(bytes).digest('hex').startsWith(fingerprint[1])) {
        throw Error('Content hash differs from the published asset URL: ' + pathname);
      }
      const gzip = zlib.gzipSync(bytes, {level:6});
      const brotli = zlib.brotliCompressSync(bytes, {params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}});
      if (!bytes.equals(zlib.gunzipSync(gzip)) || !bytes.equals(zlib.brotliDecompressSync(brotli))) {
        throw Error('Compressed representation did not round trip: ' + pathname);
      }
      files.set(pathname, {rawBytes:bytes.length, gzipBytes:gzip.length, brotliBytes:brotli.length});
    }
    return files.get(pathname);
  }

  for (const row of records.filter(page => page.indexable)) {
    const doc = JSDOM.fragment(fs.readFileSync(pageFile(out, row), 'utf8'));
    const stats = emptyStats();
    const seen = new Set();
    for (const tag of doc.querySelectorAll('script[src],link[rel~="stylesheet" i][href]')) {
      const css = tag.tagName === 'LINK';
      const url = new URL(tag.getAttribute(css ? 'href' : 'src'), origin + row.url);
      if (url.origin !== origin) { externalUrls.add(url.href); continue; }
      stats.references++;
      const key = url.pathname + url.search;
      if (seen.has(key)) continue;
      seen.add(key);
      requestedUrls.add(key);
      stats.requests++;
      if (css) stats.stylesheets++; else stats.scripts++;
      if (/\.[a-f0-9]{16}\.(?:js|css)$/.test(url.pathname)) stats.fingerprintedRequests++;
      const bytes = size(url.pathname);
      stats.rawBytes += bytes.rawBytes;
      stats.gzipBytes += bytes.gzipBytes;
      stats.brotliBytes += bytes.brotliBytes;
    }
    pages[row.url] = stats;
  }
  const rows = Object.values(pages);
  if (!rows.length) throw Error('No indexable pages in ' + manifestFile);
  const totals = emptyStats(), medians = emptyStats();
  for (const key of fields) {
    const values = rows.map(row => row[key]).sort((a, b) => a - b);
    totals[key] = values.reduce((sum, value) => sum + value, 0);
    medians[key] = (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
  }
  return {directory:out, indexablePages:rows.length, uniqueLocalUrls:requestedUrls.size, uniqueLocalFiles:files.size,
    externalUrls:[...externalUrls].sort(), totals, medians, pages};
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage);
  } else if (args.length < 1 || args.length > 2) {
    console.error(usage);
    process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(args.map(profilePublicAssets), null, 2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}

module.exports = {profilePublicAssets};
