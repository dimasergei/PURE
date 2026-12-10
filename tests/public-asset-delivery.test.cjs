'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {JSDOM} = require('jsdom');
const {createPublicAssetPublisher, restoreDelivery, deliveryInputs} = require('../redesign/integration/public-assets.cjs');

function fixture(t) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pure-public-assets-'));
  const write = (url, source) => {
    const dest = path.join(out, url);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.writeFileSync(dest, source);
  };
  const page = html => {
    const dom = new JSDOM(html);
    t.after(() => dom.window.close());
    return dom.window.document;
  };
  t.after(() => fs.rmSync(out, {recursive:true, force:true}));
  return {out, write, page, read:url => fs.readFileSync(path.join(out, url), 'utf8')};
}

test('public CSS bundles preserve cascade and relative URLs across directories and page rebuilds', async t => {
  const {out, write, page, read} = fixture(t);
  write('/assets/a/one.css', '/* discarded */\n.a { background-image: url(../images/a.webp?v=2#crop); color: red; }');
  write('/assets/b/two.css', '@font-face { font-family: Example; src: url("./face.woff2") format("woff2"); }\n.a { color: blue; }');
  write('/print.css', '.print { color: black; }');
  write('/imports.css', '@import "./base.css"; .after { color: green; }');
  const doc = page('<link rel="stylesheet" href="/assets/a/one.css?v=12"><link rel="stylesheet" href="/assets/b/two.css"><link rel="stylesheet" media="print" href="/print.css"><link rel="stylesheet" href="/imports.css">');
  const publisher = createPublicAssetPublisher(out);
  const original = doc.head.innerHTML;
  await publisher.publish(doc);
  const [combined, print, imported] = doc.querySelectorAll('link');
  assert.equal(doc.querySelectorAll('link').length, 3);
  const combinedURL = combined.getAttribute('href');
  const bytes = read(combinedURL);
  const fingerprint = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  assert.equal(combinedURL, '/assets/pure-static/styles.' + fingerprint + '.css');
  assert.match(bytes, /url\(\/assets\/images\/a\.webp\?v=2#crop\)/);
  assert.match(bytes, /url\(\/assets\/b\/face\.woff2\)/);
  assert.ok(bytes.indexOf('color:red') < bytes.indexOf('color:blue'));
  assert.doesNotMatch(bytes, /discarded/);
  assert.equal(print.getAttribute('media'), 'print');
  assert.match(read(imported.getAttribute('href')), /^@import["\s]+\/base\.css/);
  assert.deepEqual(deliveryInputs(combined, publisher.inputs), ['/assets/a/one.css?v=12', '/assets/b/two.css']);
  const delivered = doc.head.innerHTML;
  restoreDelivery(doc, publisher.inputs);
  assert.equal(doc.head.innerHTML, original);
  await createPublicAssetPublisher(out).publish(doc);
  assert.equal(doc.head.innerHTML, delivered);
  restoreDelivery(doc, publisher.inputs);
  write('/assets/b/two.css', '.a { color: purple; }');
  await createPublicAssetPublisher(out).publish(doc);
  assert.notEqual(doc.querySelector('link').getAttribute('href'), combinedURL);
  assert.equal(read(combinedURL), bytes, 'existing immutable URLs retain their original bytes');
});

test('classic loaders keep lexical globals, inline boundaries, SDK bytes and tag-level options', async t => {
  const {out, write, page, read} = fixture(t);
  write('/catalog.js', '// catalog header\nconst CATALOG = ["fixture"];');
  write('/consume.js', 'globalThis.answer = CATALOG[0];');
  const nav = '/assets/pure-design/navigation.1234567890123456.js';
  const motion = '/assets/pure-design/motion.1234567890123456.js';
  write(nav, '(() => { globalThis.sequence.push("nav"); })();');
  write(motion, '(() => { globalThis.sequence.push("motion"); })();');
  const html = '<script src="/catalog.js"></script><script src="/consume.js" data-config="test"></script>' +
    '<script defer src="' + nav + '"></script><script defer src="' + motion + '"></script>' +
    '<script>globalThis.sequence.push("inline")</script><script async src="' + nav + '"></script>' +
    '<script src="https://cdn.example.org/sdk.js"></script><script integrity="sha384-fixture" src="/signed.js"></script>' +
    '<script type="module" src="/esm.js"></script>';
  const doc = page(html);
  const original = doc.head.innerHTML;
  const publisher = createPublicAssetPublisher(out);
  await publisher.publish(doc);
  const scripts = [...doc.scripts];
  assert.equal(scripts.length, 8);
  assert.equal(scripts[1].dataset.config, 'test');
  assert.equal(scripts[2].hasAttribute('defer'), true);
  assert.equal(scripts[4].hasAttribute('async'), true);
  assert.deepEqual(scripts.slice(5).map(n => n.getAttribute('src')), ['https://cdn.example.org/sdk.js','/signed.js','/esm.js']);
  const context = vm.createContext({sequence:[]});
  for (const script of scripts.slice(0, 5)) {
    const src = script.getAttribute('src');
    vm.runInContext(src ? read(src) : script.textContent, context);
  }
  assert.equal(context.answer, 'fixture');
  assert.deepEqual(context.sequence, ['nav','motion','inline','nav']);
  restoreDelivery(doc, publisher.inputs);
  assert.equal(doc.head.innerHTML, original);
});

test('the delivered analytics loader uses exactly the final public route allowlist', () => {
  const manifest = require('../redesign/release-manifest.json');
  const published = Object.entries(manifest.deliveryAssets)
    .filter(([, sources]) => sources.includes('/marketing-analytics.js'));
  assert.equal(published.length, 1);
  const expected = [...new Set([...manifest.pages.filter(row => row.indexable).map(row => row.url), '/privacy-policy'])].sort();
  for (const url of ['/marketing-analytics.js', published[0][0]]) {
    const js = fs.readFileSync(path.join(__dirname, '../public-build', url), 'utf8');
    const configured = js.match(/publicPaths\s*=\s*new Set\((\[[^\n]*?\])\)/);
    assert.ok(configured, url + ' retains the explicit public routes');
    assert.deepEqual(JSON.parse(configured[1]), expected);
  }
});
