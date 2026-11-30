'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'admin-studio.html'), 'utf8');
const source = fs.readFileSync(path.join(root, 'admin-studio-operator.js'), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)); };
const ids = ['stock-cover', 'reorder-point', 'price-watch', 'cart-recovery', 'winback', 'review-request', 'daily-brief', 'ad-copy', 'supplier-chase', 'stockout-risk', 'margin-audit', 'support-triage'];
const row = (id = 'run-fixture', fields = {}) => ({ id, job_id: 'stock-cover', tier: 'T0', model: 'fixture-model', status: 'completed', cost_usd: 0.0023, output: 'Fixture output', created_at: '2026-11-30T12:00:00Z', ...fields });
function fixture() {
  return {
    calls: [], jobs: [{ id: 'chat', tier: 'T2' }, ...ids.map(id => ({ id, tier: ['ad-copy', 'supplier-chase', 'margin-audit'].includes(id) ? 'T2' : 'T0' }))],
    runs: [], history: [], approvals: [], queue: { halted: false }, failReads: false,
    snapshot() { return clone({ jobs: this.jobs, runs: this.runs, approvals: this.approvals, queue: this.queue }); },
    async fetch(url, options) {
      const body = options.body ? JSON.parse(options.body) : null;
      this.calls.push({ url, method: options.method, body, signal: options.signal });
      if (this.intercept) { const response = await this.intercept(url, options, body); if (response) return response; }
      let value;
      if (options.method === 'GET') {
        if (this.failReads) return new Response(JSON.stringify({ error: 'Fixture read failed' }), { status: 503 });
        const params = new URL(url, 'https://getpurelabs.com').searchParams;
        value = params.has('thread_id') ? { runs: clone(this.history.filter(run => run.thread_id === params.get('thread_id'))) }
          : params.has('id') ? { run: clone([...this.runs, ...this.history].find(run => run.id === params.get('id'))) } : this.snapshot();
      } else if (url === '/api/run') {
        const run = row('run-' + this.calls.length, { job_id: body.job_id, tier: body.job_id === 'chat' ? 'T2' : this.jobs.find(item => item.id === body.job_id).tier,
          ...(body.job_id === 'chat' ? { thread_id: body.thread_id, request_id: body.request_id, input_message: body.message } : {}) });
        this.runs.unshift(run); value = { run: clone(run), approvals: clone(this.approvals) };
      } else if (url === '/api/approve') {
        const approval = this.approvals.find(item => item.id === body.id); approval.status = 'approved'; approval.rollback_token = 'fixture-rollback-token';
        value = { approval: clone(approval), rollback_token: approval.rollback_token };
      } else if (url === '/api/reject') { this.approvals.find(item => item.id === body.id).status = 'rejected'; value = { ok: true }; }
      else if (url === '/api/rollback') { this.approvals[0].status = 'rolled_back'; value = { approval: clone(this.approvals[0]) }; }
      else if (url === '/api/queue') { this.queue.halted = false; this.queue.reason = null; value = { queue: clone(this.queue) }; }
      else if (url === '/api/run?cancel=1') { this.runs.find(item => item.id === body.id).status = 'cancelled'; value = { run: clone(this.runs.find(item => item.id === body.id)) }; }
      else throw new Error('Unexpected fixture route: ' + url);
      return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
    }
  };
}
async function harness(t, api = fixture()) {
  const errors = [], log = new VirtualConsole(); log.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'https://getpurelabs.com/admin-studio.html', runScripts: 'outside-only', virtualConsole: log });
  const { window } = dom, document = window.document, $ = id => document.getElementById('st-' + id);
  window.AbortController = AbortController; window.eval(source);
  let allowed = true, operator; const chatRuns = [], notices = [];
  const node = (tag, cls, content) => { const element = document.createElement(tag); if (cls) element.className = cls; if (content !== undefined) element.textContent = content; return element; };
  const button = (content, cls, action) => { const element = node('button', cls, content); element.type = 'button'; if (action) element.onclick = action; return element; };
  operator = window.PureStudioModules.operator({ auth: { fetch: api.fetch.bind(api) }, allowed: () => allowed, node, button, thread: () => ({ id: 'thread-fixture' }),
    notice: value => notices.push(value), onChatRun: run => chatRuns.push(clone(run)), onMode: mode => operator.setMode(mode) });
  t.after(() => { allowed = false; operator.reset(); window.dispatchEvent(new window.Event('pagehide')); window.close(); assert.deepEqual(errors, []); });
  operator.reset(); await operator.refresh();
  return { api, window, document, $, operator, chatRuns, notices, signout() { allowed = false; operator.reset(); } };
}
function approval(fields = {}) {
  return { id: 'approval-fixture', run_id: 'run-fixture', tool: 'fixture_update', target: 'Fixture target', before_json: { amount: 5 }, after_json: { amount: 6 },
    expected_effect: 'Fixture expected effect', rollback_json: { restore: 5 }, idem_key: 'fixture-idem-key', status: 'pending', ...fields };
}

test('all twelve server jobs appear; every run row displays its actual tier and cost without filling nulls', async t => {
  const api = fixture(); api.runs = [row(), row('unknown-fixture', { tier: null, cost_usd: null })]; api.approvals = [approval()];
  const h = await harness(t, api); h.operator.setMode('work');
  assert.deepEqual([...h.$('job-select').options].map(option => option.value), ids);
  const rows = [...h.$('operator-work').querySelectorAll('[data-operator-run]')];
  assert.equal(rows.length, 2); assert.equal(rows[0].querySelector('.st-tier-chip').textContent, 'T0'); assert.equal(rows[0].querySelector('[data-run-cost]').textContent, '$0.0023 USD');
  assert.equal(rows[1].querySelector('.st-tier-chip').textContent, 'Tier unknown'); assert.equal(rows[1].querySelector('[data-run-cost]').textContent, 'Cost unknown');
  assert.equal(h.$('model-open').hidden, true); assert.equal(h.$('queue-count').textContent, '1');
  h.operator.setMode('queue'); assert.equal(h.$('operator-work').hidden, true); assert.equal(h.$('operator-queue').hidden, false);
  assert.equal(h.$('tab-queue').getAttribute('aria-selected'), 'true');
});

test('a Work submission sends only job_id and double clicking cannot create two runs', async t => {
  const h = await harness(t); h.operator.setMode('work');
  h.$('job-select').value = 'margin-audit'; h.$('job-select').dispatchEvent(new h.window.Event('change'));
  const start = h.$('job-run'); start.click(); start.click(); await settle();
  const posts = h.api.calls.filter(call => call.method === 'POST'); assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].body, { job_id: 'margin-audit' });
  assert.equal(h.$('operator-work').querySelector('.st-tier-chip').textContent, 'T2');
});

test('approval contents remain inert text and writes require their action buttons; rollback uses the confirmed token', async t => {
  const api = fixture(); api.approvals = [approval({ target: '<img src=x onerror=alert(1)>', expected_effect: '<script>bad()</script>' })];
  const h = await harness(t, api); h.operator.setMode('queue');
  const card = h.$('operator-queue').querySelector('[data-approval-id]');
  for (const expected of ['Target', 'Before', 'After', 'Expected effect', 'Rollback plan']) assert.match(card.textContent, new RegExp(expected));
  assert.equal(card.querySelector('img,script'), null); assert.match(card.textContent, /<script>bad\(\)<\/script>/);
  assert.equal(h.api.calls.some(call => call.method === 'POST'), false);
  assert.equal(card.querySelector('[data-approval-action=rollback]').disabled, true);
  card.querySelector('[data-approval-action=approve]').click(); await settle();
  assert.deepEqual(h.api.calls.find(call => call.url === '/api/approve').body, { id: 'approval-fixture' });
  const confirmed = h.$('operator-queue').querySelector('[data-approval-id]');
  assert.equal(confirmed.querySelector('[data-approval-action=approve]').disabled, true);
  assert.equal(confirmed.querySelector('[data-approval-action=rollback]').disabled, false);
  confirmed.querySelector('[data-approval-action=rollback]').click(); await settle();
  assert.deepEqual(h.api.calls.find(call => call.url === '/api/rollback').body, { token: 'fixture-rollback-token' });
  assert.equal(h.window.localStorage.length, 0); assert.equal(h.window.sessionStorage.length, 0);
});

test('polling preserves a rejection draft and focus while another run changes', async t => {
  const api = fixture(); api.approvals = [approval()]; const h = await harness(t, api); h.operator.setMode('queue');
  h.$('operator-queue').querySelector('[data-approval-action=reject]').click();
  let input = h.$('operator-queue').querySelector('[name=note]'); input.value = 'Check the fulfilled lot first.'; input.dispatchEvent(new h.window.Event('input')); input.setSelectionRange(6, 10);
  api.runs = [row()]; await h.operator.refresh(false);
  input = h.$('operator-queue').querySelector('[name=note]'); assert.equal(input.value, 'Check the fulfilled lot first.'); assert.equal(h.document.activeElement, input); assert.equal(input.selectionStart, 6); assert.equal(input.selectionEnd, 10);
  input.closest('form').dispatchEvent(new h.window.Event('submit', { cancelable: true })); await settle();
  assert.deepEqual(h.api.calls.find(call => call.url === '/api/reject').body, { id: 'approval-fixture', note: input.value });
  assert.equal(h.$('queue-count').hidden, true);
});

test('a stale snapshot cannot overwrite a newer refresh or reappear after sign-out', async t => {
  const h = await harness(t); let release, hold = true;
  h.api.intercept = async (url, options) => { if (url === '/api/run' && options.method === 'GET' && hold) { hold = false; return new Promise(resolve => { release = () => resolve(new Response(JSON.stringify({ jobs: h.api.jobs, runs: [row('stale')], approvals: [approval()], queue: null }))); }); } };
  const old = h.operator.refresh(); await settle(); h.api.runs = [row('fresh')]; await h.operator.refresh(); release(); await old;
  assert.equal(h.$('operator-work').querySelector('[data-operator-run]').dataset.operatorRun, 'fresh');
  hold = true; const pending = h.operator.refresh(); await settle(); h.signout(); release(); await pending;
  assert.equal(h.$('operator-work').querySelector('[data-operator-run]'), null); assert.equal(h.$('queue-count').hidden, true);
});

test('an earlier polling response cannot erase a confirmed Chat submission', async t => {
  const h = await harness(t); let release, hold = true;
  h.api.intercept = async (url, options) => {
    if (url === '/api/run' && options.method === 'GET' && hold) {
      hold = false;
      return new Promise(resolve => { release = () => resolve(new Response(JSON.stringify({ jobs: h.api.jobs, runs: [], approvals: [], queue: { halted: false } }))); });
    }
  };
  const old = h.operator.refresh(false); await settle();
  assert.equal(await h.operator.sendChat({ message: 'Fixture follow-up', thread_id: 'thread-fixture', request_id: 'request-fixture' }), true);
  const accepted = h.operator.snapshot().runs[0].id;
  release(); await old;
  assert.equal(h.operator.snapshot().runs[0].id, accepted);
  assert.equal(h.$('operator-work').querySelector('[data-operator-run]').dataset.operatorRun, accepted);
});

test('failed reads retry once, stop polling, and preserve the confirmed last snapshot', async t => {
  const api = fixture(); api.runs = [row()]; const h = await harness(t, api); const before = api.calls.length;
  api.failReads = true; await h.operator.refresh();
  assert.equal(api.calls.length - before, 2); assert.match(h.$('operator-work').textContent, /Fixture read failed/); assert.equal(h.operator.ready(), false);
  assert.ok(h.$('operator-work').querySelector('[data-operator-run="run-fixture"]')); assert.equal(h.$('job-run').disabled, true);
  api.failReads = false; await h.operator.refresh(); assert.equal(h.operator.ready(), true);
});

test('Chat sends its fixed job and snapshot context; confirmed output survives restore and does not expose routing fields', async t => {
  const h = await harness(t); const input = { message: 'Fixture operator question', thread_id: 'thread-fixture', request_id: 'request-fixture', model: 'untrusted-model', routing: { tier: 'T4' } };
  assert.equal(await h.operator.sendChat(input), true);
  const post = h.api.calls.find(call => call.method === 'POST');
  assert.deepEqual(post.body, { job_id: 'chat', message: input.message, thread_id: input.thread_id, request_id: input.request_id });
  assert.equal(h.chatRuns.at(-1).output, 'Fixture output');
  h.operator.restoreThread('thread-fixture'); h.operator.renderChat(); assert.match(h.$('run').textContent, /T2/); assert.match(h.$('run').textContent, /\$0\.0023 USD/);
});

test('server aggregate pending count wins over a bounded approval list and halt prevents launching jobs', async t => {
  const api = fixture(); api.queue = { halted: true, reason: 'Balance below floor', pending_count: 37 }; api.approvals = [approval()];
  const h = await harness(t, api); h.operator.setMode('work');
  assert.equal(h.$('queue-count').textContent, '37'); assert.equal(h.$('job-run').disabled, true); assert.match(h.$('operator-work').textContent, /Queue halted. Balance below floor/);
  h.$('job-run').click(); await settle(); assert.equal(api.calls.some(call => call.method === 'POST'), false);
});

test('a saved queued Chat remains observable, restores cancellation, and stops only on the server receipt', async t => {
  const api = fixture(); api.intercept = async (url, options, body) => {
    if (url !== '/api/run' || options.method !== 'POST') return null;
    const saved = row('queued-chat', { job_id: 'chat', tier: 'T2', status: 'queued', cost_usd: 0, output: '', thread_id: body.thread_id, request_id: body.request_id, input_message: body.message });
    api.runs.unshift(saved); return new Response(JSON.stringify({ run: saved }), { status: 202 });
  };
  const h = await harness(t, api); await h.operator.sendChat({ message: 'Fixture queued question', thread_id: 'thread-fixture', request_id: 'queued-request' });
  assert.equal(h.operator.chatPending(), true); assert.equal(h.api.calls.filter(call => call.method === 'POST').length, 1);
  h.operator.restoreThread('thread-fixture'); h.operator.renderChat(); assert.equal(h.$('run').querySelector('.st-tier-chip').textContent, 'T2'); assert.match(h.$('run').textContent, /\$0\.00 USD/);
  await h.operator.cancel(); assert.equal(h.operator.chatPending(), false);
  assert.deepEqual(h.api.calls.find(call => call.url === '/api/run?cancel=1').body, { id: 'queued-chat' });
});

test('identical snapshots preserve run DOM and do not reparse the same Chat response', async t => {
  const api = fixture(); api.runs = [row('chat-cache', { job_id: 'chat', tier: 'T2', thread_id: 'thread-fixture', request_id: 'cached-request', input_message: 'Fixture cached question' })];
  const h = await harness(t, api); h.operator.renderChat(); const card = h.$('run').firstChild, run = h.$('operator-work').querySelector('[data-operator-run]'), count = h.chatRuns.length;
  await h.operator.refresh(false); h.operator.renderChat();
  assert.equal(h.chatRuns.length, count); assert.equal(h.$('run').firstChild, card); assert.equal(h.$('operator-work').querySelector('[data-operator-run]'), run);
});

test('resume is offered only for a halted queue and waits for the verified server state', async t => {
  const api = fixture(); api.queue = { halted: true, reason: 'Balance below floor' }; const h = await harness(t, api); h.operator.setMode('queue');
  assert.ok(h.$('queue-resume')); assert.equal(api.calls.filter(call => call.method === 'POST').length, 0);
  h.$('queue-resume').click(); await settle();
  assert.deepEqual(api.calls.find(call => call.url === '/api/queue').body, { action: 'resume' });
  assert.equal(h.$('queue-resume'), null); assert.equal(h.operator.ready(), true);
});

test('an unverified external adapter is visibly blocked while rejection remains available', async t => {
  const api = fixture(); api.approvals = [approval({ executable: false, execution_block_reason: 'Atomic execution has not been verified.', reason: 'Review required.' })];
  const h = await harness(t, api); h.operator.setMode('queue'); const card = h.$('operator-queue').querySelector('[data-approval-id]');
  assert.match(card.textContent, /Execution blocked.*Atomic execution has not been verified/); assert.match(card.textContent, /Review required/);
  const approve = card.querySelector('[data-approval-action=approve]'); assert.equal(approve.disabled, true); approve.click(); await settle(); assert.equal(api.calls.some(call => call.method === 'POST'), false);
  assert.equal(card.querySelector('[data-approval-action=reject]').disabled, false);
});

test('reservation cost is distinguished from confirmed usage and attachment IDs remain context only', async t => {
  const api = fixture(); api.runs = [row('reservation', { cost_usd: 0.35, cost_basis: 'reservation' })]; const h = await harness(t, api);
  assert.equal(h.$('operator-work').querySelector('[data-run-cost]').textContent, '$0.35 USD · reserved');
  const ids = ['11111111-1111-4111-8111-111111111111'];
  await h.operator.sendChat({ message: 'Review this document.', thread_id: 'thread-fixture', request_id: 'attachment-request', attachment_ids: ids, model: 'ignored' });
  const post = api.calls.find(call => call.method === 'POST'); assert.deepEqual(post.body.attachment_ids, ids); assert.equal(post.body.model, undefined); assert.equal(post.body.job_id, 'chat');
});

test('a selected conversation restores its bounded runs outside the global snapshot and retains its tier receipt', async t => {
  const api = fixture(); api.runs = [row('recent-global')]; api.history = [row('older-chat', { job_id: 'chat', tier: 'T2', thread_id: 'thread-fixture', request_id: 'older-request', input_message: 'Earlier fixture question', output: 'Earlier confirmed reply' })];
  const h = await harness(t, api); await h.operator.loadThread('thread-fixture');
  assert.ok(api.calls.some(call => call.url === '/api/run?thread_id=thread-fixture')); assert.equal(h.chatRuns.at(-1).output, 'Earlier confirmed reply');
  h.operator.renderChat(); assert.match(h.$('run').textContent, /T2/);
  await h.operator.refresh(false); h.operator.renderChat(); assert.match(h.$('run').textContent, /T2/); assert.equal(h.$('operator-work').querySelectorAll('[data-operator-run]').length, 1);
});
