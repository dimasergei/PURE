'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const {createHash} = require('node:crypto');
const {profilePublicAssets} = require('../scripts/profile-public-assets.cjs');

test('offline profiles count actual native and integrated files, duplicate tags and distinct requests', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pure-profile-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  function write(file, bytes) {
    const dest = path.join(root, file);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.writeFileSync(dest, bytes);
  }
  const js = 'window.okay = true;\n'.repeat(100);
  const css = 'body { color: green; }\n'.repeat(100);
  const fingerprint = createHash('sha256').update(js).digest('hex').slice(0, 16);
  const asset = '/assets/app.' + fingerprint + '.js';
  write('public-build' + asset, js);
  write('public-build/static.css', css);
  write('public-build/__pure_design/pages/example/index.html',
    '<link rel="stylesheet" href="/static.css"><script src="'+asset+'?v=one"></script><script src="'+asset+'?v=one"></script>' +
    '<script src="'+asset+'?v=two"></script><script src="https://cdn.example.com/app.js"></script><script>void 0;</script>');
  write('public-build/offer.html', '<link rel="stylesheet" href="/static.css">');
  write('redesign/release-manifest.json', JSON.stringify({pages:[
    {url:'/example', owner:'integrated', indexable:true},
    {url:'/offer', owner:'native', indexable:true},
    {url:'/private', owner:'native', indexable:false}
  ]}));
  const profile = profilePublicAssets(root);
  const jsSizes = {rawBytes:Buffer.byteLength(js), gzipBytes:zlib.gzipSync(js, {level:6}).length,
    brotliBytes:zlib.brotliCompressSync(js, {params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}}).length};
  assert.deepEqual(profilePublicAssets(path.join(root, 'public-build')), profile);
  assert.equal(profile.indexablePages, 2);
  assert.deepEqual(profile.externalUrls, ['https://cdn.example.com/app.js']);
  assert.equal(profile.uniqueLocalUrls, 3);
  assert.equal(profile.uniqueLocalFiles, 2);
  assert.equal(profile.pages['/example'].references, 4);
  assert.equal(profile.pages['/example'].requests, 3);
  assert.equal(profile.pages['/example'].fingerprintedRequests, 2);
  assert.equal(profile.medians.requests, 2);
  assert.equal(profile.totals.references, 5);
  for (const [key, bytes] of Object.entries(jsSizes)) {
    const cssBytes = profile.pages['/offer'][key];
    assert.equal(profile.pages['/example'][key], cssBytes + 2 * bytes);
    assert.equal(profile.medians[key], cssBytes + bytes);
  }
  write('public-build' + asset, js + '// altered');
  assert.throws(() => profilePublicAssets(root), /Content hash differs/);
  write('public-build' + asset, js);
  fs.unlinkSync(path.join(root, 'public-build/static.css'));
  assert.throws(() => profilePublicAssets(root), /static\.css/);
});
