'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { handleLegacy, retiredStudioActions } = require('../lib/legacy-api.cjs');
const { preparePublic } = require('../scripts/prepare-next-public.cjs');

function request(name, raw = '', options = {}) {
  return Object.assign(Readable.from(raw ? [Buffer.from(raw)] : []), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    url: '/api/' + name, query: { legacy: [name] }, ...options
  });
}
function response() {
  return { code: 200, headers: {}, value: null,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(value) { this.value = value; return this; }
  };
}

test('Next legacy bridge preserves parsed JSON and rewrite-supplied query values', async () => {
  const req = request('customer-config', '{"amount":25}', {
    url: '/api/instagram/callback?code=fixture',
    query: { legacy: ['customer-config'], code: 'fixture', instagram: 'callback' }
  });
  const res = response();
  let handled = false;
  await handleLegacy(req, res, { handlers: { 'customer-config': async incoming => {
    handled = true;
    assert.deepEqual(incoming.body, { amount: 25 });
    assert.equal(incoming.url, '/api/customer-config?code=fixture&instagram=callback');
  } } });
  assert.equal(handled, true);
});

test('Next legacy bridge leaves signed webhook and payment bytes untouched', async () => {
  const raw = '{ "amount":1.00, "event":"fixture" }\n';
  for (const name of ['stripe-webhook', 'checkout', 'admin-notification-retry']) {
    const req = request(name, raw), res = response();
    await handleLegacy(req, res, { handlers: { [name]: async incoming => {
      assert.equal(incoming.body, undefined);
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      assert.equal(Buffer.concat(chunks).toString(), raw);
    } } });
  }
});

test('old model, scheduler and device continuation paths cannot bypass operator approvals', async () => {
  for (const action of retiredStudioActions) {
    const req = request('customer-config', '{}', { url: '/api/customer-config?studio=' + action });
    const res = response();
    await handleLegacy(req, res, { handlers: { 'customer-config': () => assert.fail('retired path executed') } });
    assert.equal(res.code, 410, action);
    assert.equal(res.value.code, 'OPERATOR_ROUTE_REQUIRED');
  }
  const req = request('customer-config', '', { method: 'GET', url: '/api/customer-config?studio=runs' });
  let read = false;
  await handleLegacy(req, response(), { handlers: { 'customer-config': () => { read = true; } } });
  assert.equal(read, true, 'saved history remains readable');
});

test('unknown routes and malformed JSON fail before invoking any business handler', async () => {
  for (const name of ['constructor', '../customer-config', 'unknown']) {
    const res = response();
    await handleLegacy(request(name), res);
    assert.equal(res.code, 404);
  }
  const res = response();
  await handleLegacy(request('customer-config', '{'), res, { handlers: { 'customer-config': () => assert.fail('bad JSON executed') } });
  assert.equal(res.code, 400);
});

test('Next public preparation preserves storefront bytes and removes stale generated bundles', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pure-next-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'public-build'));
  for (const name of ['index.html', 'admin-studio.html', 'shop.html']) await fs.writeFile(path.join(root, 'public-build', name), '<!doctype html>\n' + name);
  await fs.mkdir(path.join(root, 'public'));
  await fs.writeFile(path.join(root, 'public', 'admin-studio-core.obsolete.js'), 'obsolete');
  await preparePublic({ root });
  for (const name of ['index.html', 'admin-studio.html', 'shop.html']) assert.deepEqual(await fs.readFile(path.join(root, 'public', name)), await fs.readFile(path.join(root, 'public-build', name)));
  await assert.rejects(fs.access(path.join(root, 'public', 'admin-studio-core.obsolete.js')));
});

test('Next consumes the existing canonical routes and all operator handlers are server routes', async () => {
  const next = (await import('../next.config.mjs')).default('phase-production-server');
  const routing = require('../config/site-routing.json');
  assert.deepEqual(await next.headers(), routing.headers);
  assert.deepEqual(await next.redirects(), routing.redirects);
  assert.deepEqual((await next.rewrites()).slice(1), routing.rewrites);
  assert.deepEqual((await next.rewrites())[0], { source: '/', destination: '/index.html' });
  assert.equal(require('../vercel.json').framework, 'nextjs');
  for (const route of ['run', 'approve', 'reject', 'rollback', 'queue', 'hook', 'cron/[job]']) {
    const content = await fs.readFile(path.join(__dirname, '../pages/api/' + route + '.ts'), 'utf8');
    assert.match(content, /handleOperator/);
    assert.doesNotMatch(content, /VENICE_.*KEY|NEXT_PUBLIC_/);
  }
  assert.match(await fs.readFile(path.join(__dirname, '../pages/api/hook.ts'), 'utf8'), /bodyParser: false/);
});
