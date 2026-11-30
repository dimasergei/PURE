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
  const legacyFetch = api.fetch;
  window.fetch = async (input, options = {}) => {
    const url = new URL(input, 'https://getpurelabs.com');
    if (url.pathname !== '/api/run') return legacyFetch(input, options);
    const jobs = [{ id: 'chat', tier: 'T2' }, { id: 'stock-cover', tier: 'T0' }];
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      assert.equal(body.job_id, 'chat'); assert.equal(body.model, undefined); assert.equal(body.routing, undefined);
      const run = { id: '22222222-2222-4222-8222-222222222222', job_id: 'chat', tier: 'T2', model: 'fixture-job-model', status: 'completed', cost_usd: 0.001, output: 'A useful result', thread_id: body.thread_id, request_id: body.request_id, input_message: body.message };
      api.runs.push(run);
      return new Response(JSON.stringify({ run, approvals: [] }), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ jobs, runs: api.runs, approvals: [], queue: { halted: false } }), { headers: { 'Content-Type': 'application/json' } });
  };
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
  assert.equal(window.document.getElementById('st-model-open').hidden, true);
  assert.equal(window.document.getElementById('st-attach-open').hidden, false);
  assert.equal(prompt.maxLength, 12000);
  assert.equal(window.document.querySelector('.st-branch-trigger').disabled, true);
  assert.match(window.document.querySelector('.st-branch-group').textContent, /Branching operator replies is unavailable/);
  window.document.getElementById('st-thread-title').click();
  const title = window.document.getElementById('st-inline-title'); title.value = 'Fixture operator history';
  title.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await settle();
  assert.match(window.document.getElementById('st-messages').textContent, /A useful result/);
  window.document.getElementById('st-tab-work').click();
  assert.equal(window.document.getElementById('st-operator-work').hidden, false);
  assert.equal(window.document.getElementById('st-timeline').hidden, true);
  window.document.getElementById('st-tab-queue').click();
  assert.equal(window.document.getElementById('st-operator-queue').hidden, false);
  window.document.getElementById('st-new').click(); await settle();
  window.document.querySelector('[data-thread-id="' + api.runs[0].thread_id + '"]').click(); await settle();
  assert.equal(window.document.getElementById('st-timeline').hidden, false);
  assert.match(window.document.getElementById('st-messages').textContent, /synthetic build verification result/);
  assert.match(window.document.getElementById('st-messages').textContent, /A useful result/);
  assert.equal(api.calls.some(call => ['run_start', 'run_continue', 'chat'].includes(call.action)), false);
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
  const config = JSON.parse(await fs.readFile(path.join(root, 'config/site-routing.json'), 'utf8'));
  const immutable = config.headers.filter(rule => rule.headers.some(header => /immutable/.test(header.value)));
  assert.equal(immutable.length, 1);
  assert.equal(immutable[0].source, '/admin-studio-core.:hash([a-f0-9]{16}).:ext(css|js)');
  assert.match(config.headers.find(rule => rule.source === '/admin-studio.html').headers[0].value, /max-age=0, must-revalidate/);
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
