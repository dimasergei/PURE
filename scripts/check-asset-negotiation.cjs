'use strict';

// Run against a deployed origin: node --use-env-proxy scripts/check-asset-negotiation.cjs https://getpurelabs.com
const {createHash} = require('node:crypto');
const {JSDOM} = require('jsdom');

async function inspect(origin) {
  const response = await fetch(new URL('/shop', origin), {redirect: 'error'});
  if (!response.ok) throw Error('Catalog HTTP status ' + response.status);
  const dom = new JSDOM(await response.text(), {url: origin});
  const {document} = dom.window;
  const examples = [
    [...document.querySelectorAll('link[rel="stylesheet"][href]')].map(node => node.href),
    [...document.querySelectorAll('script[src]')].map(node => node.src)
  ].map(sources => sources.find(src => new URL(src).origin === origin && /\.[a-f0-9]{16}\.(?:css|js)$/.test(src)));
  dom.window.close();
  const results = [];
  const problems = [];
  for (const asset of examples) {
    if (!asset) throw Error('Catalog lacks a fingerprinted CSS or JS asset');
    const url = new URL(asset);
    const [, fingerprint, extension] = url.pathname.match(/\.([a-f0-9]{16})\.(css|js)$/);
    for (const encoding of ['identity', 'gzip', 'br']) {
      const response = await fetch(asset, {redirect: 'error', headers: {'Accept-Encoding': encoding}});
      // Fetch provides decoded bytes while preserving Content-Encoding.
      const bytes = Buffer.from(await response.arrayBuffer());
      const hash = createHash('sha256').update(bytes).digest('hex');
      const row = {path: url.pathname, requested: encoding, status: response.status, contentEncoding: response.headers.get('content-encoding') || 'identity',
        contentType: response.headers.get('content-type'), cacheControl: response.headers.get('cache-control'), vary: response.headers.get('vary'),
        decodedBytes: bytes.length, sha256: hash};
      results.push(row);
      if (row.status !== 200 || row.contentEncoding !== encoding || !hash.startsWith(fingerprint)
        || !(extension === 'css' ? /^text\/css/ : /^(?:application|text)\/javascript/).test(row.contentType)
        || !/\bimmutable\b/i.test(row.cacheControl || '')) problems.push(url.pathname + ' (' + encoding + ')');
    }
  }
  return {origin, results, problems};
}

if (require.main === module) {
  const origin = new URL(process.argv[2] || 'https://getpurelabs.com').origin;
  inspect(origin).then(report => {
    console.log(JSON.stringify(report, null, 2));
    if (report.problems.length) process.exitCode = 1;
  }).catch(error => {console.error(error.message); process.exitCode = 1;});
}
module.exports = {inspect};
