'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../admin-studio-runs.js'), 'utf8');
const runId = '11111111-1111-4111-8111-111111111111', threadId = '11111111-1111-4111-8111-222222222222';
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
function harness(api, hooks = {}) {
  const timers = new Map(), calls = [], finishes = [], changes = []; let next = 0;
  const sandbox = { window: {}, document: { visibilityState: 'visible' }, crypto, TextDecoder, AbortController, URL, console,
    setTimeout(fn, delay) { const id = ++next; timers.set(id, { fn, delay }); return id; }, clearTimeout(id) { timers.delete(id); } };
  vm.runInNewContext(source, sandbox);
  const runs = sandbox.window.PureStudioModules.runs({ allowed: () => true, api: async (action, body, options) => { calls.push({ action, body }); return api(action, body, options); }, onFinished: run => finishes.push(run.status), onChange: run => { changes.push(run?.status); hooks.onChange?.(run); }, onCommentary: hooks.onCommentary, onText: hooks.onText, onError: error => { throw error; } });
  return { runs, calls, finishes, changes, fire(delay) { const pair = [...timers].find(([, value]) => value.delay === delay); assert.ok(pair, 'Expected a scheduled observer after ' + delay + 'ms'); timers.delete(pair[0]); pair[1].fn(); }, timers };
}
const event = (seq, type, payload) => ({ run_id: runId, seq, type, payload });
const started = event(1, 'run_started', { run: { id: runId, thread_id: threadId, status: 'running', mode: 'work' } });
const encode = value => new TextEncoder().encode('event: ' + value.type + '\ndata: ' + JSON.stringify(value) + '\n\n');

test('streaming keeps one next read pending before applying event callbacks', async () => {
  const waiting = [], pulls = []; let reads = 0, cancelled = 0, released = 0;
  const reader = {
    read() { reads++; return new Promise((resolve, reject) => waiting.push({ resolve, reject })); },
    cancel() { cancelled++; for (const request of waiting.splice(0)) request.resolve({ done: true }); return Promise.resolve(); },
    releaseLock() { released++; }
  };
  const h = harness(async (action, body, options) => {
    assert.equal(action, 'run_start'); options.signal.addEventListener('abort', () => { for (const request of waiting.splice(0)) request.reject(new Error('Synthetic aborted read')); });
    return { headers: new Headers({ 'Content-Type': 'text/event-stream' }), body: { getReader: () => reader } };
  }, { onChange(run) { if (run?.seq) pulls.push({ seq: run.seq, pending: waiting.length }); } });
  const running = h.runs.start({ thread_id: threadId, request_id: threadId, mode: 'work' }); await settle();
  waiting.shift().resolve({ value: encode(started), done: false }); await settle();
  assert.equal(reads, 2); assert.equal(waiting.length, 1);
  assert.ok(pulls.length); assert.ok(pulls.every(value => value.pending === 1), 'the next pull is armed before rendering can make the consumer busy');
  waiting.shift().resolve({ value: encode(event(2, 'progress', { phase: 'model', message: 'A later update arrived before completion.' })), done: false }); await settle();
  assert.equal(h.runs.snapshot().progress.phase, 'model'); assert.equal(h.runs.snapshot().progress.message, ''); assert.equal(waiting.length, 1);
  h.runs.detach(); await running; assert.equal(waiting.length, 0); assert.equal(cancelled, 1); assert.equal(released, 1);
});

test('a malformed frame cancels and consumes the pending read before saved-event recovery', async () => {
  let reads = 0, rejectRead, cancelled = 0, released = 0;
  const chunk = new Uint8Array([...encode(started), ...new TextEncoder().encode('data: {broken}\n\n')]);
  const reader = { read() { reads++; return reads === 1 ? Promise.resolve({ value: chunk, done: false }) : new Promise((resolve, reject) => { rejectRead = reject; }); },
    cancel() { cancelled++; rejectRead?.(new Error('Pending read cancelled')); return Promise.resolve(); }, releaseLock() { released++; } };
  const h = harness(async action => action === 'run_start' ? { headers: new Headers({ 'Content-Type': 'text/event-stream' }), body: { getReader: () => reader } }
    : { run: { id: runId, status: 'completed', last_seq: 2 }, events: [event(2, 'run_completed', { run: { id: runId, status: 'completed' }, output_text: 'Saved response.' })] });
  await h.runs.start({ thread_id: threadId, request_id: threadId, mode: 'work' }); await settle();
  assert.equal(reads, 2); assert.equal(cancelled, 1); assert.equal(released, 1); assert.equal(h.runs.snapshot().text, 'Saved response.');
  assert.deepEqual(h.finishes, ['completed']); assert.equal(h.calls.filter(call => call.action === 'run_start').length, 1); h.runs.detach();
});

test('a silent stream falls back to saved events without resubmitting or cancelling the task', async () => {
  let complete = false;
  const stream = new ReadableStream({ start(controller) { controller.enqueue(encode(started)); } });
  const h = harness(async action => {
    if (action === 'run_start') return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
    assert.match(action, /^run_events&/);
    return { run: { id: runId, status: complete ? 'completed' : 'running', last_seq: complete ? 2 : 1 }, events: complete ? [event(2, 'run_completed', { run: { id: runId, status: 'completed' }, output_text: 'Saved answer.' })] : [] };
  });
  const pending = h.runs.start({ thread_id: threadId, request_id: threadId, mode: 'work' }); await settle();
  assert.equal(h.runs.snapshot().id, runId); complete = true; h.fire(45000); await pending; await settle();
  assert.equal(h.runs.snapshot().status, 'completed'); assert.equal(h.runs.snapshot().text, 'Saved answer.');
  assert.deepEqual(h.finishes, ['completed']); assert.equal(h.calls.filter(call => call.action === 'run_start').length, 1);
  assert.equal(h.calls.some(call => ['run_continue', 'run_cancel'].includes(call.action)), false); h.runs.detach();
});

test('a timed provider wait keeps observing and sees scheduler completion without Continue', async () => {
  let complete = false;
  const waiting = event(2, 'waiting', { reason: 'PROVIDER_RATE_LIMITED', message: 'Provider asked for a later retry.', retryable: true, retry_at: '2099-01-01T00:00:00.000Z' });
  const h = harness(async action => {
    if (action === 'run_start') return new Response(new ReadableStream({ start(controller) { controller.enqueue(encode(started)); controller.enqueue(encode(waiting)); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } });
    assert.match(action, /^run_events&/);
    return { run: { id: runId, status: complete ? 'completed' : 'waiting', last_seq: complete ? 3 : 2 }, events: complete ? [event(3, 'run_completed', { run: { id: runId, status: 'completed' }, output_text: 'Completed automatically.' })] : [] };
  });
  await h.runs.start({ thread_id: threadId, request_id: threadId, mode: 'work' }); await settle();
  assert.equal(h.runs.snapshot().status, 'waiting'); complete = true; h.fire(5000); await settle();
  assert.equal(h.runs.snapshot().status, 'completed'); assert.deepEqual(h.finishes, ['completed']);
  assert.equal(h.calls.some(call => call.action === 'run_continue'), false); h.runs.detach();
});

test('concurrent foreground observations share a request and retain the current activity', async () => {
  let release, reads = 0;
  const h = harness(async action => {
    if (action === 'run') return { run: { id: runId, status: 'running', last_seq: 2 }, events: [started, event(2, 'progress', { phase: 'model', message: 'Thinking through your request.' })] };
    if (action.startsWith('run&id=')) return { run: { id: runId, status: 'running', last_seq: 2 }, events: [started, event(2, 'progress', { phase: 'model', message: 'Thinking through your request.' })] };
    reads++; return new Promise(resolve => { release = () => resolve({ run: { id: runId, status: 'running', last_seq: 2 }, events: [] }); });
  });
  await h.runs.load(runId); await settle();
  const first = h.runs.refresh(), second = h.runs.refresh(); assert.equal(reads, 1);
  release(); await Promise.all([first, second]); await settle();
  assert.equal((h.runs.snapshot().progress_updates || []).length, 0); assert.equal(h.runs.snapshot().progress.phase, 'model'); assert.equal(h.runs.snapshot().seq, 2);
  assert.equal(h.calls.filter(call => call.action.startsWith('run&id=')).length, 1); h.runs.detach();
});

test('a scheduler restart clears the previous offline wait before new model work', async () => {
  const events = [started,
    event(2, 'waiting', { reason: 'awaiting_tool', device_name: 'Office Mac', connection_state: 'offline', message: 'Waiting for Office Mac to reconnect.' }),
    event(3, 'run_started', { run: { id: runId, thread_id: threadId, status: 'running', mode: 'work' } }),
    event(4, 'progress', { phase: 'model', message: 'Reviewing the completed browser result.' })];
  const h = harness(async action => ({ run: { id: runId, status: 'running', last_seq: 4 }, events: action.startsWith('run&id=') ? events : [] }));
  await h.runs.load(runId); await settle();
  assert.equal(h.runs.snapshot().status, 'running'); assert.equal(h.runs.snapshot().wait_reason, null);
  assert.equal(h.runs.snapshot().device_wait, null); assert.equal(h.runs.snapshot().reason, '');
  assert.equal(h.runs.snapshot().progress.message, ''); assert.equal(h.runs.snapshot().progress.phase, 'model'); h.runs.detach();
});

test('public commentary stays separate from live response text and repeated receipts do not duplicate it', async () => {
  const notes = [], text = [];
  const events = [started,
    event(2, 'text_delta', { text: 'The source lists a seven-day lead time. I will check the second supplier.' }),
    event(3, 'assistant_commentary', { key: 'model:0', text: 'The source lists a seven-day lead time. I will check the second supplier.' }),
    event(4, 'assistant_commentary', { key: 'model:0', text: 'The source lists a seven-day lead time. I will check the second supplier.' }),
    event(5, 'tool_started', { step_id: threadId, name: 'read_file', activity: 'read_files' }),
    event(6, 'route_selected', { model_id: 'fixture/model' }),
    event(7, 'text_delta', { text: 'The completed comparison.' }),
    event(8, 'run_completed', { run: { id: runId, status: 'completed' }, output_text: 'The completed comparison.' })];
  const h = harness(async () => new Response(new ReadableStream({ start(controller) { for (const item of events) controller.enqueue(encode(item)); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } }), {
    onCommentary: (value, run) => { notes.push({ ...value }); assert.equal(run.text, ''); assert.equal(run.response_started, false); },
    onText: value => text.push(value)
  });
  await h.runs.start({ thread_id: threadId, request_id: threadId, mode: 'work' });
  assert.deepEqual(notes.map(value => value.key), ['model:0']);
  assert.equal(h.runs.snapshot().commentary_updates.length, 1);
  assert.equal(h.runs.snapshot().text, 'The completed comparison.');
  assert.equal(text.at(-1), 'The completed comparison.');
  assert.equal(h.runs.snapshot().progress_updates.some(value => value.kind === 'commentary'), false);
  h.runs.detach();
});

test('saved commentary replays once after hydration without rendering generic phase prose', async () => {
  const notes = [], observed = [];
  const events = [started,
    event(2, 'progress', { phase: 'preparing', message: 'Loading the conversation and workspace context.' }),
    event(3, 'assistant_commentary', { key: 'model:0', text: 'The first file has no delivery date. I will check the next source.' }),
    event(4, 'progress', { phase: 'routing', message: 'Checking available models for this task.' }),
    event(5, 'progress', { phase: 'model', message: 'Reviewing the results and planning the next step.' })];
  const h = harness(async action => ({ run: { id: runId, thread_id: threadId, status: 'running', last_seq: events.length }, events: action.startsWith('run&id=') ? events : [] }), {
    onCommentary: (value, run) => { notes.push(value.key); observed.push(run.seq); }
  });
  await h.runs.load(runId); await settle(); await h.runs.refresh();
  assert.deepEqual(notes, ['model:0']); assert.deepEqual(observed, [5]);
  assert.equal((h.runs.snapshot().progress_updates || []).length, 0);
  assert.equal(h.runs.snapshot().progress.message, '');
  h.runs.detach();
});

test('unchanged saved-run polls do not publish redundant UI updates and reconnection remains visible', async () => {
  let fail = false;
  const h = harness(async action => {
    if (fail) throw new Error('Synthetic disconnected transport');
    return { run: { id: runId, thread_id: threadId, status: 'running', mode: 'work', last_seq: 1 }, events: action.startsWith('run&id=') ? [started] : [] };
  });
  await h.runs.load(runId); await settle(); const before = h.changes.length;
  for (let i = 0; i < 10; i++) { h.fire(1800); await settle(); }
  assert.equal(h.changes.length, before, 'ten empty polls do not re-render the composer or activity');
  fail = true; h.fire(1800); await settle(); assert.equal(h.runs.snapshot().connection_state, 'reconnecting'); assert.equal(h.changes.length, before + 1);
  fail = false; h.fire(3600); await settle(); assert.equal(h.runs.snapshot().connection_state, 'connected'); assert.equal(h.changes.length, before + 2); h.runs.detach();
});

test('a terminal event and its cancellation response finish only once', async () => {
  let cancelled = false;
  const receipt = event(2, 'run_cancelled', { run: { id: runId, thread_id: threadId, status: 'cancelled', last_seq: 2 }, output_text: 'Partial result.' });
  const h = harness(async action => {
    if (action === 'run_cancel') { cancelled = true; return { run: receipt.payload.run, events: [receipt] }; }
    return { run: { id: runId, thread_id: threadId, status: cancelled ? 'cancelled' : 'running', last_seq: cancelled ? 2 : 1 }, events: action.startsWith('run&id=') ? [started] : [] };
  });
  await h.runs.load(runId); await settle(); await h.runs.cancel(); await settle();
  assert.deepEqual(h.finishes, ['cancelled']); assert.equal(h.runs.snapshot().text, 'Partial result.'); assert.equal(h.runs.active(), false); h.runs.detach();
});

test('an older foreground poll cannot undo completion already received on the live stream', async () => {
  let output, release;
  const stream = new ReadableStream({ start(controller) { output = controller; output.enqueue(encode(started)); } });
  const h = harness(async action => {
    if (action === 'run_start') return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
    return new Promise(resolve => { release = () => resolve({ run: { id: runId, thread_id: threadId, status: 'running', last_seq: 1 }, events: [] }); });
  });
  const pending = h.runs.start({ thread_id: threadId, request_id: threadId, mode: 'work' }); await settle(); const refresh = h.runs.refresh(); await settle();
  output.enqueue(encode(event(2, 'run_completed', { run: { id: runId, thread_id: threadId, status: 'completed', last_seq: 2 }, output_text: 'Completed result.' }))); output.close(); await pending;
  release(); await refresh; await settle();
  assert.equal(h.runs.snapshot().status, 'completed'); assert.equal(h.runs.active(), false); assert.deepEqual(h.finishes, ['completed']);
  assert.equal(h.runs.snapshot().text, 'Completed result.'); assert.equal(h.timers.size, 0); h.runs.detach();
});
