'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createOperatorStore, OperatorStoreError } = require('../lib/operator-store.ts');
const ownerHash = 'a'.repeat(64);

test('operator persistence sends only the authenticated RPC envelope and never a table call', async () => {
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push([name, args]); return { data: { id: 'fixture' }, error: null }; }, from: () => assert.fail('Direct table access is forbidden') };
  const store = createOperatorStore({ db, ownerHash });
  await store.getRun('run'); await store.readInventoryItem('stock');
  await store.executeNativeApproval({ id: 'approval', decisionId: 'decision', rollbackTokenHash: 'c'.repeat(64) });
  assert.ok(calls.every(([name, args]) => name === 'pure_operator_rpc' && args.p_actor_owner_hash === ownerHash));
  assert.deepEqual(calls.map(([, args]) => args.p_action), ['run_get', 'inventory_item', 'native_approve']);
});

test('storage refuses absent admin identity and reports caps after the database commits them', async () => {
  assert.throws(() => createOperatorStore({ db: { rpc() {} }, ownerHash: '' }), e => e instanceof OperatorStoreError && e.status === 403);
  const store = createOperatorStore({ ownerHash, db: { rpc: async () => ({ data: { capped: true, reason: 'HOP_CAP=8 reached.' }, error: null }) } });
  await assert.rejects(store.reserveHop({ id: 'run', leaseToken: 'lease', maxCostUsd: 0 }), e => e.code === 'CAPPED' && e.message === 'HOP_CAP=8 reached.');
});

test('database error details are not leaked and RPC errors are never silently retried', async () => {
  let attempts = 0;
  const store = createOperatorStore({ ownerHash, db: { rpc: async () => { attempts++; return { data: null, error: { code: '42501', message: 'sensitive internal detail' } }; } } });
  await assert.rejects(store.getRun('run'), e => e.status === 403 && !e.message.includes('sensitive'));
  assert.equal(attempts, 1);
});
