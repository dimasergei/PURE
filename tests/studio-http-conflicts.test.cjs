'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), { randomUUID } = require('node:crypto');
const { fixture } = require('./helpers/studio-storage-fixture.cjs');
const directory = path.join(__dirname, '../supabase/migrations');
const migration = fs.readFileSync(path.join(directory, '20261130111635_studio_http_conflict_codes.sql'), 'utf8');
const functionQuery = `select p.oid,p.proname,n.nspname,p.proowner,p.proacl,p.prosecdef,p.proconfig,pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f'
  and ((n.nspname='public' and p.proname like 'pure_admin_studio_%')
    or (n.nspname='pure_admin' and p.proname in ('work_run_lock','work_thread_guard'))) order by p.oid`;
let f, before;
test.before(async () => {
  f = await fixture(); await f.pg.exec('reset role');
  for (const suffix of ['_pure_studio_optional_budget.sql', '_studio_no_model_call_cap.sql', '_studio_reply_branches.sql', '_studio_conversation_organize.sql', '_studio_remove_computer_job_record_cap.sql', '_studio_steering_wake.sql']) {
    const names = fs.readdirSync(directory).filter(name => name.endsWith(suffix)); assert.equal(names.length, 1);
    await f.pg.exec(fs.readFileSync(path.join(directory, names[0]), 'utf8'));
  }
  before = (await f.pg.query(functionQuery)).rows;
  await f.pg.exec(migration);
});
test.beforeEach(async () => { await f.reset(); });
test.after(async () => { await f?.pg.close(); });

test('migration changes only intentional Studio conflict SQLSTATEs and preserves definitions, ACLs and owners', async () => {
  const after = (await f.pg.query(functionQuery)).rows;
  assert.equal(after.length, before.length);
  const changed = [];
  for (let index = 0; index < before.length; index++) {
    const { definition: original, ...oldMetadata } = before[index];
    const { definition: updated, ...newMetadata } = after[index];
    assert.deepEqual(newMetadata, oldMetadata);
    const expected = original.replace(/(errcode\s*=\s*|raise\s+sqlstate\s+)'40001'/gi, "$1'PT409'");
    assert.equal(updated, expected, oldMetadata.proname);
    if (original !== updated) changed.push(oldMetadata.nspname + '.' + oldMetadata.proname);
    assert.doesNotMatch(updated, /(?:errcode\s*=\s*|raise\s+sqlstate\s+)'40001'/i);
  }
  assert.equal(changed.length, 19);
  assert.ok(changed.includes('pure_admin.work_run_lock'));
  assert.ok(changed.includes('pure_admin.work_thread_guard'));
  await f.pg.exec('reset role'); await f.pg.exec(migration);
  assert.deepEqual((await f.pg.query(functionQuery)).rows, after, 'Applying the correction twice is harmless');
});

test('stale settings and record updates return HTTP conflict codes instead of retryable serialization errors', async () => {
  await f.store.saveSettings({ version: 0, value: {} });
  await assert.rejects(f.store.saveSettings({ version: 0, value: {} }), { status: 409, code: 'CONFLICT', sqlCode: 'PT409' });
  const record = await f.store.recordPut({ namespace: 'job', key: 'fixture', value: { status: 'queued' } });
  await assert.rejects(f.store.recordPut({ namespace: 'job', key: record.key, value: { status: 'queued' } }), { status: 409, code: 'CONFLICT', sqlCode: 'PT409' });
  assert.equal((await f.store.recordGet({ namespace: 'job', key: record.key })).version, record.version);
});

test('Stop fences the old worker with PT409 and preserves its partial answer exactly once', async () => {
  const thread = await f.thread(), { run } = await f.store.startRun({ threadId: thread.id, expectedThreadVersion: thread.version, requestId: randomUUID(), mode: 'chat', text: 'Synthetic cancellation', routing: { mode: 'auto_free' } });
  const claim = await f.store.claimRun({ runId: run.id, workerId: randomUUID() });
  const lease = { runId: run.id, leaseToken: claim.lease_token, leaseEpoch: claim.lease_epoch };
  await f.store.beginStep({ ...lease, stepKey: 'model:0', kind: 'model', name: 'fixture', request: {}, effectMode: 'read_only' });
  await f.store.checkpointRun({ ...lease, state: 'running', checkpoint: { ...claim.checkpoint, partial_text: 'Saved partial response.' } });
  await assert.rejects(f.pg.query('update pure_admin.studio_threads set title=$1 where id=$2', ['Changed mid-run', thread.id]), { code: 'PT409' });
  const stopped = await f.store.cancelRun({ runId: run.id, requestId: randomUUID() });
  assert.equal(stopped.status, 'cancelled');
  await assert.rejects(f.store.checkpointRun({ ...lease, state: 'running' }), { status: 409, code: 'CONFLICT', sqlCode: 'PT409' });
  await assert.rejects(f.store.finishStep({ ...lease, stepKey: 'model:0', state: 'completed' }), { status: 409, code: 'CONFLICT', sqlCode: 'PT409' });
  assert.equal((await f.store.claimRun({ runId: run.id, workerId: randomUUID() })).claimed, false);
  const saved = await f.store.getRun({ runId: run.id });
  assert.equal(saved.run.last_event_seq, stopped.last_event_seq);
  assert.deepEqual(saved.messages.filter(message => message.role === 'assistant').map(message => message.content), ['Saved partial response.']);
});
