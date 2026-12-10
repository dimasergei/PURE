'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const { buildStudioAssets, groups } = require('../scripts/build-studio-assets.cjs');
const { fixture } = require('./helpers/admin-studio-work-fixture.cjs');
const root = path.resolve(__dirname, '..');
const settle = async () => { for (let i = 0; i < 15; i++) await new Promise(resolve => setImmediate(resolve)); };
async function output(t) {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-assets-'));
  t.after(() => fs.rm(out, { recursive: true, force: true }));
  return out;
}

test('published Studio bundles execute the real authenticated chat in source order', async t => {
  const out = await output(t), manifest = await buildStudioAssets({ root, out });
  const html = await fs.readFile(path.join(out, 'admin-studio.html'), 'utf8');
  const api = fixture(), errors = [], console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'https://getpurelabs.com/admin-studio.html', runScripts: 'outside-only', virtualConsole: console });
  const { window } = dom;
  window.Headers = Headers; window.TextDecoder = TextDecoder; window.AbortController = AbortController;
  window.fetch = api.fetch;
  window.matchMedia = () => ({ matches: true, addEventListener() {} });
  window.HTMLElement.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  t.after(() => { window.dispatchEvent(new window.Event('pagehide')); window.close(); });
  const scripts = [...window.document.querySelectorAll('script[src]')];
  assert.equal(scripts.length, 4);
  assert.equal(window.document.querySelectorAll('link[rel="stylesheet"]').length, 1);
  for (const element of scripts) {
    const name = new URL(element.src).pathname.slice(1);
    const directory = name.startsWith('admin-studio-core.') ? out : root;
    window.eval(await fs.readFile(path.join(directory, name), 'utf8'));
    if (name === 'admin-auth.js') await window.PureAdminAuth.ready();
    if (name === 'admin-experience.js') window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  }
  await settle();
  assert.equal(window.document.getElementById('st-app').hidden, false);
  const prompt = window.document.getElementById('st-input');
  prompt.value = 'Return a synthetic build verification result.';
  prompt.dispatchEvent(new window.Event('input', { bubbles: true }));
  window.document.getElementById('st-composer').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(api.runs.length, 1);
  assert.equal(api.runs[0].status, 'completed');
  assert.match(window.document.getElementById('st-messages').textContent, /A useful result/);
  assert.deepEqual(errors, []);
  for (const asset of Object.values(manifest.assets)) {
    const bytes = await fs.readFile(path.join(out, asset.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    assert.ok(asset.gzip_bytes < asset.source_gzip_bytes);
  }
});

test('content changes get a new URL while identical builds keep the cache key', async t => {
  const out = await output(t), first = await buildStudioAssets({ root, out });
  assert.deepEqual(await buildStudioAssets({ root, out }), first);
  // Earlier publish transformations, not a stale source copy, become the bytes
  // actually served by the generated page.
  await fs.writeFile(path.join(out, 'admin-studio-apps.js'), await fs.readFile(path.join(root, 'admin-studio-apps.js'), 'utf8') + '\n/* published transform */\n');
  const changed = await buildStudioAssets({ root, out });
  assert.notEqual(changed.assets.js.file, first.assets.js.file);
  assert.equal(changed.assets.css.file, first.assets.css.file);
  const html = await fs.readFile(path.join(out, 'admin-studio.html'), 'utf8');
  assert.ok(html.includes(changed.assets.js.file));
  assert.ok(!html.includes(first.assets.js.file));
  const config = JSON.parse(await fs.readFile(path.join(root, 'vercel.json'), 'utf8'));
  // Other independently hashed assets can also be immutable. Require Studio's
  // exact rule once, without limiting cache rules for the rest of the site.
  const studioRules = config.headers.filter(rule => rule.source === '/admin-studio-core.:hash([a-f0-9]{16}).:ext(css|js)');
  assert.equal(studioRules.length, 1);
  const studioCache = studioRules[0].headers.filter(header => header.key.toLowerCase() === 'cache-control');
  assert.equal(studioCache.length, 1);
  assert.deepEqual(studioCache[0].value.split(',').map(value => value.trim()), ['public', 'max-age=31536000', 'immutable']);
  const pageRules = config.headers.filter(rule => rule.source === '/admin-studio.html');
  assert.equal(pageRules.length, 1);
  const pageCache = pageRules[0].headers.filter(header => header.key.toLowerCase() === 'cache-control');
  assert.equal(pageCache.length, 1);
  assert.deepEqual(pageCache[0].value.split(',').map(value => value.trim()), ['public', 'max-age=0', 'must-revalidate']);
});

test('bundling preserves published branding, font preloads, metadata and labels across rebuilds', async t => {
  const out = await output(t);
  const source = await fs.readFile(path.join(root, 'admin-studio.html'), 'utf8');
  const branding = '<link rel="preload" href="/assets/fonts/archivo-latin-variable.woff" as="font" crossorigin><link rel="stylesheet" href="/pure-brand.css?v=published"><meta name="published-brand" content="PURE">';
  await fs.writeFile(path.join(out, 'admin-studio.html'), source.replace('</head>', branding + '</head>').replace('Studio access', 'Published Studio access'));
  const first = await buildStudioAssets({ root, out });
  await buildStudioAssets({ root, out });
  const html = await fs.readFile(path.join(out, 'admin-studio.html'), 'utf8');
  assert.ok(html.includes(branding));
  assert.ok(html.includes('Published Studio access'));
  const dom = new JSDOM(html);
  assert.equal(dom.window.document.querySelectorAll('link[rel="stylesheet"]').length, 2);
  assert.equal(dom.window.document.querySelectorAll('script[src]').length, 4);
  assert.ok(html.includes(first.assets.css.file));
  assert.ok(html.includes(first.assets.js.file));
  dom.window.close();
});

test('asset assembly refuses a change that would reorder an intervening script', async t => {
  const temporary = await output(t), out = path.join(temporary, 'build');
  const html = await fs.readFile(path.join(root, 'admin-studio.html'), 'utf8');
  await fs.writeFile(path.join(temporary, 'admin-studio.html'), html.replace('<script src="/admin-studio-voice.js', '<script src="/another-module.js" defer></script><script src="/admin-studio-voice.js'));
  for (const name of groups.css) await fs.copyFile(path.join(root, name), path.join(temporary, name));
  await assert.rejects(buildStudioAssets({ root: temporary, out }), /must remain adjacent/);
});
