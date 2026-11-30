'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'admin-studio-runs.js'), 'utf8');
const id = '11111111-1111-4111-8111-111111111111';
async function setup(t, terminal = false, replayed = []) {
  const window = {}, calls = [], finished = [], errors = [];
  vm.runInNewContext(source, { window, document: { visibilityState: 'visible' }, crypto: { randomUUID }, setTimeout, clearTimeout, AbortController, TextDecoder });
  const approval = { kind: 'provider', step_key: 'tool:0:0', provider: 'Gmail', forms: [] };
  let status = 'waiting'; const run = () => ({ id, thread_id: id, status, last_seq: 1 });
  const runs = window.PureStudioModules.runs({ allowed: () => true, thread: () => ({ id }), onFinished: r => finished.push(r.status), onError: e => errors.push(e),
    async api(action, body) {
      calls.push({ action, body: body && JSON.parse(JSON.stringify(body)) });
      if (action.startsWith('run&')) return { run: run(), events: [{ run_id: id, seq: 1, type: 'waiting', payload: { reason: 'approval_required', retryable: false, approval } }, ...replayed] };
      if (action.startsWith('run_events&')) return { run: run(), events: [] };
      if (action === 'run_approve') { status = terminal ? 'cancelled' : 'queued'; return { run: run() }; }
      if (action === 'run_continue') { status = 'completed'; return new Response(JSON.stringify({ run: run(), events: [] }), { headers: { 'content-type': 'application/json' } }); }
      throw new Error(action);
    }
  });
  t.after(() => runs.reset()); await runs.load(id); await new Promise(resolve => setImmediate(resolve));
  return { runs, calls, finished, errors };
}
test('provider choices are explicit, bound to the pending step, and submitted without continuation secrets', async t => {
  const h = await setup(t), responses = { choice: { action: 'accept', content: { choice: 'ALLOW_ONCE' } } };
  await h.runs.approve('approve'); await h.runs.approve('deny');
  assert.equal(h.calls.filter(c => c.action === 'run_approve').length, 0);
  await h.runs.approve('respond', responses);
  const sent = h.calls.find(c => c.action === 'run_approve').body;
  assert.equal(sent.step_key, 'tool:0:0'); assert.equal(sent.decision, 'respond'); assert.deepEqual(sent.input_responses, responses);
  assert.deepEqual(Object.keys(sent).sort(), ['decision', 'input_responses', 'request_id', 'run_id', 'step_key']);
  assert.equal(h.calls.filter(c => c.action === 'run_continue').length, 1); assert.equal(h.runs.snapshot().approval, null); assert.deepEqual(h.errors, []);
});
test('a terminal provider decision never starts another task slice', async t => {
  const h = await setup(t, true); await h.runs.approve('respond', { choice: { action: 'decline' } });
  assert.equal(h.calls.filter(c => c.action === 'run_continue').length, 0); assert.equal(h.runs.snapshot().approval, null);
  assert.deepEqual(h.finished, ['cancelled']); assert.deepEqual(h.errors, []);
});
test('replaying resolved or cancelled approvals cannot restore an actionable form', async t => {
  for (const type of ['tool_approval', 'run_cancelled']) {
    const h = await setup(t, false, [{ run_id: id, seq: 2, type, payload: type === 'tool_approval' ? { step_key: 'tool:0:0', decision: 'respond' } : { run: { id, status: 'cancelled' } } }]);
    assert.equal(h.runs.snapshot().approval, null);
    await h.runs.approve('respond', { choice: { action: 'accept', content: { choice: 'ALLOW_ONCE' } } });
    assert.equal(h.calls.filter(c => c.action === 'run_approve').length, 0);
  }
});
