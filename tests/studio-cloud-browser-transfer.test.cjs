'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { uploadFile, MAX_UPLOAD } = require('../lib/studio-cloud-browser-transfer');
const NONCE = 'a'.repeat(24);

function fixture(html = '<form><label for="attachment">Attachment</label><input id="attachment" type="file"></form>') {
  const dom = new JSDOM(html, { url: 'https://public.example/upload', runScripts: 'outside-only' });
  const { window } = dom, input = window.document.querySelector('input'), events = [], calls = [];
  // jsdom does not implement DataTransfer. Fast tests exercise guards and event
  // ordering; the separate Chromium runner verifies native FileList behavior.
  const selected = new WeakMap();
  Object.defineProperty(window.HTMLInputElement.prototype, 'files', { configurable: true, get() { return selected.get(this) || []; }, set(value) { selected.set(this, value); } });
  window.DataTransfer = class { constructor() { this.files = []; this.items = { add: file => this.files.push(file) }; } };
  window.HTMLElement.prototype.getBoundingClientRect = () => ({ width: 200, height: 40 });
  const label = input.getAttribute('aria-label') || [...(input.labels || [])].map(el => el.textContent).join(' ') || input.name || 'input';
  window.__pureStudioSnapshot = { nonce: NONCE, href: window.location.href, origin: window.performance.timeOrigin, references: new Map([['1', { el: input, name: label, type: input.type, sensitive: false }]]) };
  for (const type of ['input', 'change']) window.document.querySelector('form').addEventListener(type, event => events.push({ type: event.type, composed: event.composed }));
  const page = { async evaluate(fn, argument) { calls.push(argument); if (page.before) await page.before(argument); return vm.runInContext('(' + fn.toString() + ')(' + JSON.stringify(argument) + ')', dom.getInternalVMContext()); } };
  let effects = 0;
  const bytes = Buffer.from([0, 10, 13, 127, 128, 255]);
  const args = { snapshotId: NONCE, ref: '1', file: { name: 'résumé.csv', mime: 'text/csv', size: bytes.length }, bytes, onEffect: () => effects++ };
  return { dom, window, input, page, args, events, calls, effects: () => effects, read: file => new Promise((resolve, reject) => { const reader = new window.FileReader(); reader.onload = () => resolve(Buffer.from(reader.result)); reader.onerror = reject; reader.readAsArrayBuffer(file); }) };
}

test('selects the exact binary file and dispatches one input then one change, without returning bytes', async t => {
  const f = fixture(); t.after(() => f.dom.window.close());
  const result = await uploadFile(f.page, f.args);
  assert.deepEqual(result, { uploaded: true, name: 'résumé.csv', mime: 'text/csv', size: 6 });
  assert.deepEqual(await f.read(f.input.files[0]), f.args.bytes);
  assert.deepEqual(f.events, [{ type: 'input', composed: true }, { type: 'change', composed: false }]);
  assert.equal(f.effects(), 1); assert.equal(f.calls.length, 2);
  assert.equal(Object.hasOwn(f.calls[0], 'base64'), false);
  assert.doesNotMatch(JSON.stringify(result), /base64|content|data:|AAoNf4D\//);
});

test('rejects oversized, mismatched and unsafe file metadata before sending anything to the page', async t => {
  const f = fixture(); t.after(() => f.dom.window.close());
  for (const change of [
    { bytes: Buffer.from('short') },
    { file: { ...f.args.file, size: -1 } },
    { file: { ...f.args.file, name: '../private.csv' } },
    { file: { ...f.args.file, mime: 'text/csv\r\nprivate' } },
    { file: { ...f.args.file, name: 'x'.repeat(241) } },
    { bytes: new Uint8Array(6) }
  ]) await assert.rejects(uploadFile(f.page, { ...f.args, ...change }), { code: 'BROWSER_UPLOAD_INVALID', effect_not_started: true });
  await assert.rejects(uploadFile(f.page, { ...f.args, bytes: Buffer.alloc(MAX_UPLOAD + 1), file: { ...f.args.file, size: MAX_UPLOAD + 1 } }), { code: 'BROWSER_UPLOAD_TOO_LARGE' });
  assert.equal(f.calls.length, 0); assert.equal(f.effects(), 0);
});

test('rejects navigation, replacement, renamed and disabled controls against the exact snapshot', async () => {
  const changes = [
    f => { f.window.__pureStudioSnapshot.nonce = 'b'.repeat(24); },
    f => { f.dom.reconfigure({ url: 'https://public.example/other' }); },
    f => { f.window.__pureStudioSnapshot.origin--; },
    f => { f.input.outerHTML = '<input id="attachment" type="file">'; },
    f => { f.input.setAttribute('aria-label', 'Changed destination'); },
    f => { f.input.type = 'text'; },
    f => { f.input.disabled = true; }
  ];
  for (const change of changes) {
    const f = fixture(); try { change(f); await assert.rejects(uploadFile(f.page, f.args), { code: 'BROWSER_STALE_REFERENCE' }); assert.equal(f.effects(), 0); assert.deepEqual(f.events, []); } finally { f.dom.window.close(); }
  }
});

test('sensitive upload fields require manual takeover and effective fieldset disabling is respected', async t => {
  const f = fixture('<form><label for="secret-document">Private key</label><input id="secret-document" type="file"></form>'); t.after(() => f.dom.window.close());
  await assert.rejects(uploadFile(f.page, f.args), { code: 'BROWSER_HANDOFF_REQUIRED', effect_not_started: true });
  assert.equal(f.effects(), 0); assert.equal((await uploadFile(f.page, { ...f.args, human: true })).uploaded, true);
  const disabled = fixture('<form><fieldset disabled><input type="file"></fieldset></form>'); t.after(() => disabled.dom.window.close());
  await assert.rejects(uploadFile(disabled.page, disabled.args), { code: 'BROWSER_STALE_REFERENCE' });
});

test('honors normal extension, MIME and media accept filters and rejects mismatches', async () => {
  for (const [accept, mime, name, accepted] of [
    ['.CSV', 'text/csv', 'REPORT.CSV', true],
    ['application/pdf, .csv', 'text/csv', 'report.csv', true],
    ['text/csv', 'text/csv', 'report.csv', true],
    ['image/*', 'image/png', 'photo.png', true],
    ['image/*', 'text/csv', 'report.csv', false],
    ['.pdf', 'text/csv', 'report.csv', false],
    ['application/pdf', 'text/csv', 'report.csv', false],
    ['invalid-filter', 'text/csv', 'report.csv', false]
  ]) {
    const f = fixture(); try {
      f.input.accept = accept;
      const pending = uploadFile(f.page, { ...f.args, file: { ...f.args.file, name, mime } });
      if (accepted) assert.equal((await pending).uploaded, true);
      else { await assert.rejects(pending, { code: 'BROWSER_FILE_TYPE_NOT_ACCEPTED' }); assert.equal(f.effects(), 0); assert.equal(f.events.length, 0); }
    } finally { f.dom.window.close(); }
  }
});

test('directory-only and hidden file pickers fail explicitly without changing any selection', async () => {
  for (const [attribute, value, code] of [['webkitdirectory', '', 'BROWSER_UPLOAD_UNSUPPORTED'], ['hidden', '', 'BROWSER_ELEMENT_OBSCURED'], ['style', 'display:none', 'BROWSER_ELEMENT_OBSCURED']]) {
    const f = fixture(); try { f.input.setAttribute(attribute, value); await assert.rejects(uploadFile(f.page, f.args), { code }); assert.equal(f.effects(), 0); assert.equal(f.events.length, 0); } finally { f.dom.window.close(); }
  }
});

test('rechecks the destination after preflight and never selects a file into a changed control', async () => {
  for (const [change, code] of [[f => { f.input.accept = '.pdf'; }, 'BROWSER_FILE_TYPE_NOT_ACCEPTED'], [f => { f.input.outerHTML = '<input id="attachment" type="file">'; }, 'BROWSER_STALE_REFERENCE']]) {
    const f = fixture(); try {
      f.page.before = argument => { if (argument.commit) change(f); };
      await assert.rejects(uploadFile(f.page, f.args), { code });
      assert.equal(f.input.files.length, 0); assert.equal(f.events.length, 0);
      assert.equal(f.calls.length, 2);
    } finally { f.dom.window.close(); }
  }
});

test('abort after preflight stops before any bytes or mutation are sent', async t => {
  const f = fixture(), controller = new AbortController(); t.after(() => f.dom.window.close());
  f.page.before = () => controller.abort();
  await assert.rejects(uploadFile(f.page, { ...f.args, signal: controller.signal }), { code: 'BROWSER_STOPPED', effect_not_started: true });
  assert.equal(f.calls.length, 1); assert.equal(f.effects(), 0); assert.equal(f.events.length, 0);
});

test('bounds browser-side base64 decoding and does not retry an uncertain mutation', async t => {
  const f = fixture(); t.after(() => f.dom.window.close());
  f.page.before = argument => { if (argument.commit) argument.base64 = 'not!valid'; };
  await assert.rejects(uploadFile(f.page, f.args), { code: 'BROWSER_UPLOAD_INVALID' });
  assert.equal(f.events.length, 0);
  f.calls.length = 0;
  f.page.before = argument => { if (argument.commit) throw Object.assign(new Error('Connection ended'), { code: 'BROWSER_DISCONNECTED' }); };
  await assert.rejects(uploadFile(f.page, f.args), { code: 'BROWSER_DISCONNECTED' });
  assert.equal(f.calls.length, 2); assert.equal(f.events.length, 0);
});

test('supports empty files and the exact 3 MiB boundary', async () => {
  for (const size of [0, MAX_UPLOAD]) {
    const f = fixture(); try {
      const bytes = Buffer.alloc(size, 0xf0), result = await uploadFile(f.page, { ...f.args, file: { ...f.args.file, size }, bytes });
      assert.equal(result.size, size); assert.equal(f.input.files[0].size, size);
      assert.deepEqual(await f.read(f.input.files[0]), bytes);
    } finally { f.dom.window.close(); }
  }
});
