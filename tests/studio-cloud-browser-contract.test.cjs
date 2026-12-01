'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { fixture } = require('./helpers/studio-storage-fixture.cjs');
const cloud = require('../lib/studio-cloud-browser');
const vault = require('../lib/studio-crypto');
const { problem } = require('../lib/studio-network');
const env = { STUDIO_CLOUD_BROWSER_PROVIDER: 'browserbase', BROWSERBASE_API_KEY: 'synthetic-browser-contract-key', BROWSERBASE_PROJECT_ID: '00000000-0000-4000-8000-000000000001', STUDIO_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64url') };
let f;
test.before(async () => { f = await fixture(); });
test.beforeEach(async () => { await f.reset(); });
test.after(async () => { await f?.pg.close(); });

// Real encrypted PostgreSQL receipts plus real DOM snapshot expressions. The
// external REST/CDP boundaries model navigation context loss and provider bytes;
// they do not substitute an application result or bypass the actual serializer.
async function browser({ html = '<h1>Account</h1><input type="password" aria-label="Password"><a href="https://public.example.com/next">Next page</a>', contextLoss = false, uncertainStart = false, connectionHost = 'connect.browserbase.com' } = {}) {
  const thread = await f.thread(), { run } = await f.store.startRun({ threadId: thread.id, expectedThreadVersion: thread.version, requestId: randomUUID(), text: 'Inspect the synthetic browser.', routing: { mode: 'auto_free', provider: 'venice' } });
  const dom = new JSDOM(html, { url: 'https://public.example.com/', runScripts: 'outside-only' }), w = dom.window;
  w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 10, top: 10, right: 110, bottom: 50, width: 100, height: 40 });
  w.HTMLElement.prototype.scrollIntoView = function () { w.__hit = this; };
  w.document.elementFromPoint = () => w.__hit || w.document.querySelector('a');
  const requests = [], commands = []; let contextLost = false, clicked = false;
  const service = cloud.createCloudBrowser({ env, actor: f.actor, store: f.store, lookup: async () => [{ address: '8.8.8.8', family: 4 }],
    request: async (url, options) => {
      requests.push({ url, options }); const path = new URL(url).pathname; let value;
      if (path === '/v1/contexts' && options.method === 'POST') value = { id: 'context-contract' };
      else if (path === '/v1/sessions' && options.method === 'POST') {
        if (uncertainStart) throw new Error('Synthetic session response lost after dispatch.');
        value = { id: 'session-contract', projectId: env.BROWSERBASE_PROJECT_ID, status: 'RUNNING', connectUrl: 'wss://' + connectionHost + '?apiKey=synthetic-connection' };
      }
      else if (path === '/v1/sessions/session-contract' && options.method === 'POST') value = { id: 'session-contract', status: 'COMPLETED' };
      else if (path === '/v1/sessions/session-contract') value = { id: 'session-contract', projectId: env.BROWSERBASE_PROJECT_ID, status: 'RUNNING', connectUrl: 'wss://' + connectionHost + '?apiKey=synthetic-connection' };
      else throw new Error('Unexpected provider route');
      return { status: 200, text: JSON.stringify(value), body: Buffer.from(JSON.stringify(value)) };
    },
    connect: async () => {
      const listeners = new Map();
      return { on(name, handler) { listeners.set(name, [...(listeners.get(name) || []), handler]); }, close() {},
        async send(method, params = {}, session) {
          commands.push({ method, params, session });
          if (method === 'Target.getTargets') return { targetInfos: [{ type: 'page', targetId: 'page-contract', url: w.location.href }] };
          if (method === 'Target.attachToTarget') return { sessionId: 'cdp-contract' };
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame-contract' } } };
          if (method === 'Page.createIsolatedWorld') return { executionContextId: clicked ? 2 : 1 };
          if (method === 'Runtime.evaluate') {
            if (contextLoss && clicked && !contextLost) { contextLost = true; throw problem('BROWSER_COMMAND_FAILED', 'The browser could not complete Runtime.evaluate. Refresh its snapshot before continuing.', 409); }
            let value = vm.runInContext(params.expression, dom.getInternalVMContext()); if (params.awaitPromise) value = await value;
            return { result: params.returnByValue ? { value: JSON.parse(JSON.stringify(value)) } : { objectId: 'object-contract' } };
          }
          if (method === 'Page.captureScreenshot') return { data: Buffer.from('synthetic image').toString('base64') };
          if (method === 'Input.dispatchMouseEvent' && params.type === 'mousePressed') w.__hit?.focus();
          if (method === 'Input.dispatchMouseEvent' && params.type === 'mouseReleased' && w.__hit?.localName === 'a') {
            clicked = true; dom.reconfigure({ url: 'https://public.example.com/next' });
            queueMicrotask(() => { for (const name of ['Page.frameNavigated','Page.domContentEventFired','Page.frameStoppedLoading']) for (const handler of listeners.get(name) || []) handler({ frame: { id: 'frame-contract', url: w.location.href }, frameId: 'frame-contract' }, 'cdp-contract'); });
          }
          if (method === 'Input.insertText') w.document.activeElement.value = params.text;
          return {};
        }
      };
    }
  });
  return { service, thread, run, dom, requests, commands,
    execute: (operation, args = {}, idempotency_key = randomUUID()) => service.execute({ operation, args, run_id: run.id, thread_id: thread.id, idempotency_key }) };
}

// Browserbase's own Stagehand issue #435 records the service's regional CDP
// host. It is not the long AWS region identifier accepted by the initial mock.
test('a real regional Browserbase connection hostname reaches CDP after session allocation', async () => {
  const b = await browser({ connectionHost: 'connect.usw2.browserbase.com' });
  try {
    const result = await b.execute('browser_start');
    assert.equal(result.content.url, 'https://public.example.com/');
    assert.equal(b.requests.filter(row => new URL(row.url).pathname === '/v1/sessions' && row.options.method === 'POST').length, 1);
    assert.ok(b.commands.some(row => row.method === 'Browser.setDownloadBehavior'));
  } finally { b.dom.window.close(); }
});

test('closing an unused browser has no provider allocation, including through the model tool', async () => {
  const b = await browser();
  try {
    assert.equal((await b.service.close({ thread_id: b.thread.id, run_id: b.run.id })).closed, false);
    const result = await b.execute('browser_close');
    assert.equal(result.content.closed, false);
    assert.deepEqual(b.requests, [], 'A close-only action must never create a billable Browserbase session or context');
  } finally { b.dom.window.close(); }
});

test('a navigation context change is observed again without replaying its click', async () => {
  const b = await browser({ contextLoss: true });
  try {
    const first = await b.execute('browser_snapshot'), ref = first.content.controls.find(control => control.label === 'Next page').ref;
    const key = randomUUID(), result = await b.execute('browser_click', { ref }, key);
    assert.equal(result.content.url, 'https://public.example.com/next');
    assert.deepEqual(await b.execute('browser_click', { ref }, key), result);
    assert.equal(b.commands.filter(command => command.method === 'Input.dispatchMouseEvent' && command.params.type === 'mousePressed').length, 1);
  } finally { b.dom.window.close(); }
});

test('a dense Unicode page fits the actual encrypted receipt envelope and remains pageable', async () => {
  const html = '<main>' + Array.from({ length: 200 }, () => '<p>' + '漢'.repeat(180) + '</p>').join('') + Array.from({ length: 50 }, (_, i) => '<button type="button">' + i + ' ' + '語'.repeat(100) + '</button>').join('') + '</main>';
  const b = await browser({ html });
  try {
    const result = await b.execute('browser_snapshot');
    assert.ok(result.content.text.length > 0); assert.ok(result.content.controls.length > 0);
    assert.ok(result.content.next_offset !== null || result.content.next_text_offset !== null, 'Truncated observations expose a continuation');
    const expectedText = [...b.dom.window.document.querySelectorAll('p,button')].map(el => el.textContent.replace(/\s+/g, ' ').trim().slice(0, 180) + ' ').join('');
    assert.equal(result.content.text, expectedText.slice(0, result.content.text.length));
    const nextText = await b.execute('browser_snapshot', { text_offset: result.content.next_text_offset });
    assert.equal(nextText.content.text, expectedText.slice(result.content.next_text_offset, result.content.next_text_offset + nextText.content.text.length), 'UTF-8 truncation retains the correct UTF-16 DOM pagination offset');
    const controls = [...result.content.controls]; let offset = result.content.next_offset;
    while (offset !== null) {
      const page = await b.execute('browser_snapshot', { offset });
      assert.ok(page.content.controls.length > 0); controls.push(...page.content.controls);
      assert.ok(page.content.next_offset === null || page.content.next_offset > offset); offset = page.content.next_offset;
    }
    assert.equal(controls.length, 50); assert.equal(new Set(controls.map(control => control.label)).size, 50);
    const saved = await f.store.recordList({ namespace: 'job', prefix: 'cloud-browser:', limit: 100 });
    for (const row of saved) if (row.value.secret) assert.ok(Buffer.byteLength(JSON.stringify(vault.open(row.value.secret, 'cloud-browser:' + f.owner + ':' + row.key, env))) <= 49152);
  } finally { b.dom.window.close(); }
});

test('closing an existing session releases it once and never allocates a replacement', async () => {
  const b = await browser();
  try {
    await b.execute('browser_snapshot');
    const key = randomUUID(), closed = await b.execute('browser_close', {}, key), count = b.requests.length;
    assert.equal(closed.content.closed, true);
    assert.deepEqual(await b.execute('browser_close', {}, key), closed); assert.equal(b.requests.length, count);
    assert.equal((await b.execute('browser_close')).content.closed, false);
    assert.equal(b.requests.filter(request => new URL(request.url).pathname === '/v1/sessions' && request.options.method === 'POST').length, 1);
    assert.equal(b.requests.filter(request => new URL(request.url).pathname === '/v1/sessions/session-contract' && request.options.method === 'POST').length, 1);
  } finally { b.dom.window.close(); }
});

test('model close cannot erase an unknown provider allocation and permit a second billed start', async () => {
  const b = await browser({ uncertainStart: true });
  try {
    await assert.rejects(b.execute('browser_snapshot'), { code: 'BROWSER_PROVIDER_UNCERTAIN' });
    await assert.rejects(b.execute('browser_close'), { code: 'BROWSER_RELEASE_UNCERTAIN' });
    assert.equal((await b.service.status({ thread_id: b.thread.id })).session.state, 'uncertain');
    await assert.rejects(b.execute('browser_snapshot'), { code: 'BROWSER_START_UNCERTAIN' });
    assert.equal(b.requests.filter(request => new URL(request.url).pathname === '/v1/sessions' && request.options.method === 'POST').length, 1);
  } finally { b.dom.window.close(); }
});

test('manual password input is absent even after decrypting all persisted browser records', async () => {
  const b = await browser(), secret = 'owner-private-contract-password';
  try {
    await b.execute('browser_snapshot');
    const handed = await b.service.handoff({ thread_id: b.thread.id }), ref = handed.controls.find(control => control.type === 'password').ref;
    const view = await b.service.humanInput({ thread_id: b.thread.id, operation: 'type', args: { ref, text: secret }, request_id: randomUUID() });
    assert.equal(b.dom.window.document.querySelector('input').value, secret);
    assert.ok(!JSON.stringify(view).includes(secret));
    const saved = await f.store.recordList({ namespace: 'job', prefix: 'cloud-browser:', limit: 100 });
    for (const row of saved) if (row.value.secret) assert.ok(!JSON.stringify(vault.open(row.value.secret, 'cloud-browser:' + f.owner + ':' + row.key, env)).includes(secret), 'Encryption alone is insufficient: the secret must not be journalled at all');
  } finally { b.dom.window.close(); }
});

test('Space cannot activate a focused website action before the owner confirms it', async () => {
  const b = await browser({ html: '<button type="button" aria-label="Send message">Send message</button>' });
  try {
    await b.execute('browser_snapshot');
    b.dom.window.document.querySelector('button').focus();
    const key = randomUUID();
    await assert.rejects(b.execute('browser_key', { key: 'Space' }, key), { code: 'BROWSER_CONFIRMATION_REQUIRED', effect_not_started: true });
    assert.equal(b.commands.filter(command => command.method === 'Input.dispatchKeyEvent').length, 0);
    await b.service.execute({ operation: 'browser_key', args: { key: 'Space' }, run_id: b.run.id, thread_id: b.thread.id, idempotency_key: key, approved: true });
    assert.equal(b.commands.filter(command => command.method === 'Input.dispatchKeyEvent').length, 2);
  } finally { b.dom.window.close(); }
});
