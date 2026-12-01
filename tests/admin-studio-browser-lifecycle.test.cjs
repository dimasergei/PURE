'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const { JSDOM } = require('jsdom');
const source = fs.readFileSync(require('node:path').join(__dirname, '../admin-studio-browser.js'), 'utf8');
const THREAD = '11111111-1111-4111-8111-111111111111', RUN = '22222222-2222-4222-8222-222222222222';
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
function harness(t) {
  const dom = new JSDOM('<body><main></main></body>', { url: 'https://getpurelabs.com/admin-studio.html', runScripts: 'outside-only' }), { window } = dom;
  const timers = new Map(), calls = []; let nextTimer = 0, heldFrame = null, heldStatus = null;
  let state = { id: 'browser-one', thread_id: THREAD, run_id: RUN, state: 'active', expires_at: new Date(Date.now() + 900000).toISOString() };
  window.setTimeout = (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; }; window.clearTimeout = id => timers.delete(id);
  const frame = () => ({ session: { ...state }, image: { mime: 'image/png', base64: 'iVBORw0KGgo=', width: 1280, height: 800 }, title: 'Website', url: 'https://example.com/', snapshot_id: 'snapshot', controls: [{ ref: 'secure-ref', label: 'Security code', role: 'textbox', type: 'password' }] });
  const ctx = { allowed: () => true, thread: () => ({ id: THREAD }), resumeRun: async () => {}, controls() {}, notice() {},
    async api(action, body) { calls.push({ action, body }); if (action.startsWith('browser_status')) { const result = { configured: true, session: { ...state } }; if (heldStatus) return new Promise(resolve => { heldStatus.resolve = () => resolve(result); }); return result; }
      if (action.startsWith('browser_frame')) { const result = frame(); if (heldFrame) return new Promise(resolve => { heldFrame.resolve = () => resolve(result); }); return result; }
      if (action === 'browser_takeover') { state.state = 'human'; return frame(); }
      if (action === 'browser_close') { state.state = 'closed'; return { closed: true, session: { ...state } }; }
      throw new Error('Unexpected request'); }
  };
  window.eval(source); const service = window.PureStudioModules.browser(ctx), run = { id: RUN, thread_id: THREAD, status: 'running', steps: [{ name: 'browser_action', status: 'running' }] };
  const chip = service.render(run); window.document.querySelector('main').append(chip);
  t.after(() => { service.destroy(); window.close(); });
  return { window, service, chip, run, calls, state, timers, holdFrame: () => (heldFrame = {}), holdStatus: () => (heldStatus = {}), button: text => [...window.document.querySelectorAll('.st-browser-viewer button')].find(node => node.textContent === text) };
}
test('a late watch frame cannot replace the newer manual takeover state', async t => {
  const h = harness(t); await settle(); const pending = h.holdFrame(), opening = h.service.open(); await settle();
  h.button('Take control').click(); await settle(); assert.equal(h.window.document.querySelector('.st-browser-input').hidden, false);
  pending.resolve(); await opening; await settle(); assert.equal(h.window.document.querySelector('.st-browser-input').hidden, false);
  assert.equal(h.window.document.querySelector('.st-browser-state').textContent, 'You are in control');
});
test('a late background status read cannot revert takeover or reopen a hidden viewer', async t => {
  const h = harness(t); await settle(); await h.service.open(); const pending = h.holdStatus(), reading = h.service.refresh(); await settle();
  h.button('Take control').click(); await settle(); pending.resolve(); await reading;
  assert.equal(h.window.document.querySelector('.st-browser-input').hidden, false);
  h.service.hide(); assert.equal(h.window.document.querySelector('.st-browser-viewer'), null);
  assert.equal(h.calls.filter(call => call.action === 'browser_close').length, 0);
});
test('terminal work reconciles release without another render and clears the private viewer image', async t => {
  const h = harness(t); await settle(); await h.service.open(); h.service.render({ ...h.run, status: 'completed' }); await settle();
  h.state.state = 'closed'; const pending = [...h.timers.entries()].find(([, timer]) => timer.delay === 2000); assert.ok(pending, 'release reconciliation timer');
  h.timers.delete(pending[0]); pending[1].fn(); await settle();
  assert.equal(h.chip.hidden, true); assert.equal(h.window.document.querySelector('.st-browser-image').getAttribute('src'), null);
  assert.equal(h.window.document.querySelector('.st-browser-state').textContent, 'Browser session ended');
});
