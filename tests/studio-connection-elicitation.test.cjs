'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { fixture } = require('./helpers/studio-storage-fixture.cjs');
const { createStudioStore } = require('../lib/studio-store');
const auth = require('../lib/admin-auth');
const connections = require('../lib/studio-connections');
const vault = require('../lib/studio-crypto');
const elicitation = require('../lib/studio-elicitation');

const env = { SITE_URL: 'https://getpurelabs.com', ADMIN_AUTH_EMAIL: 'approval-fixture@example.test',
  ADMIN_AUTH_SIGNING_SECRET: 'synthetic-approval-signing-'.repeat(3), ADMIN_ORDERS_PASSWORD: 'synthetic-approval-password-'.repeat(3),
  STUDIO_ENCRYPTION_KEY: Buffer.alloc(32, 61).toString('base64url') };
const owner = auth.ownerHash(env), actor = { method: 'session', role: 'ADMIN', actor_role: 'ADMIN', owner_hash: owner, impersonating: false };
const endpoint = 'https://gmailmcp.googleapis.com/mcp/v1';
const tool = { name: 'update_record', input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false }, read_only: false, idempotent: false };
const challenge = () => ({ resultType: 'input_required', requestState: 'private-fixture-continuation', inputRequests: {
  confirm: { method: 'elicitation/create', params: { mode: 'form', message: 'Confirm the selected record change.', requestedSchema: {
    type: 'object', properties: { confirmed: { type: 'boolean' } }, required: ['confirmed'], additionalProperties: false
  } } }
} });
const responses = { confirm: { action: 'accept', content: { confirmed: true } } };
let f, store, calls, toolDefinition, execute, refreshes;
const aad = id => owner + ':connection:' + id;
const cipher = (id, value) => vault.seal(value, aad(id), env);
const mcp = {
  listTools: async () => ({ tools: [structuredClone(toolDefinition)] }),
  callTool: async (config, name, args, deps) => {
    calls.push({ config, name, args, continuation: deps.mcpContinuation });
    if (deps.mcpContinuation) elicitation.validateContinuation(deps.mcpContinuation);
    return execute(config, name, args, deps);
  }
};
const ctx = () => ({ env, actor, db: f.db, store, mcp,
  json: async () => { refreshes++; return { status: 200, data: { access_token: 'synthetic-refreshed-token', refresh_token: 'synthetic-rotated-refresh', expires_in: 3600, token_type: 'Bearer' } }; } });
async function connection(changes = {}) {
  const id = randomUUID();
  await store.recordPut({ namespace: 'connection', key: id, value: { name: 'Gmail fixture', endpoint, auth_type: 'oauth', state: 'connected', allow_writes: true, cost_kind: 'free',
    authorization_id: randomUUID(), secret: cipher(id, { access_token: 'synthetic-current-token', refresh_token: 'synthetic-refresh-token', expires_at: new Date(Date.now() + 3600000).toISOString(), client_id: 'synthetic-client', token_endpoint: 'https://oauth2.googleapis.com/token' }), ...changes } });
  return id;
}
async function update(id, transform) {
  const record = await store.recordGet({ namespace: 'connection', key: id });
  await store.recordPut({ namespace: 'connection', key: id, version: record.version, value: transform(record.value, record) });
}
function continuation(result) { return { ...result.challenge, inputResponses: responses, connection_binding: result.connection_binding }; }
test.before(async () => { f = await fixture(); store = createStudioStore({ db: f.db, ownerHash: owner }); });
test.beforeEach(async () => {
  await f.reset(); await f.pg.query("insert into pure_admin.accounts(owner_hash,username,role,email) values($1,'approval_owner','ADMIN',null)", [owner]);
  calls = []; refreshes = 0; toolDefinition = structuredClone(tool);
  execute = async (_config, _name, _args, deps) => deps.mcpContinuation ? { content: [{ type: 'text', text: 'The explicitly confirmed action completed.' }], isError: false } : challenge();
});
test.after(async () => { await f?.pg.close(); });

test('connection invocation returns an internal form challenge and strips its private binding before transport resume', async () => {
  const id = await connection(), args = { id: 'record-one' };
  const pending = await connections.invoke(id, tool.name, args, ctx());
  assert.equal(pending.input_required, true); assert.equal(pending.provider, 'gmail');
  assert.match(pending.connection_binding, /^[a-f0-9]{64}$/); assert.equal(pending.content, undefined);
  assert.equal(calls.length, 1); assert.equal(calls[0].continuation, undefined);
  const result = await connections.invoke(id, tool.name, args, { ...ctx(), mcpContinuation: continuation(pending) });
  assert.equal(calls.length, 2); assert.equal(calls[1].continuation.requestState, pending.challenge.requestState);
  assert.deepEqual(calls[1].continuation.inputResponses, responses); assert.equal(calls[1].continuation.connection_binding, undefined);
  assert.deepEqual(calls[1].args, calls[0].args); assert.equal(result.receipt.connection_id, id); assert.equal(result.side_effect, true);
  assert.ok(!JSON.stringify(result).includes('private-fixture-continuation'));
});

test('a normal OAuth token refresh preserves the exact grant binding for a pending form', async () => {
  const id = await connection(), pending = await connections.invoke(id, tool.name, { id: 'one' }, ctx());
  await update(id, value => { const secret = vault.open(value.secret, aad(id), env); return { ...value, secret: cipher(id, { ...secret, expires_at: new Date(Date.now() - 1000).toISOString() }) }; });
  const result = await connections.invoke(id, tool.name, { id: 'one' }, { ...ctx(), mcpContinuation: continuation(pending) });
  assert.equal(refreshes, 1); assert.equal(calls.length, 2); assert.equal(calls[1].config.access_token, 'synthetic-refreshed-token');
  assert.equal(result.receipt.is_error, false);
});

test('a changed account, endpoint, write grant, schema, cost policy or connection state blocks form resume before another call', async () => {
  const cases = [
    ['account grant', value => ({ ...value, authorization_id: randomUUID() })],
    ['endpoint', value => ({ ...value, endpoint: 'https://gmailmcp.googleapis.com/mcp/v1self' })],
    ['write grant', value => ({ ...value, allow_writes: false })],
    ['cost policy', value => ({ ...value, cost_kind: 'unknown' })],
    ['state', value => ({ ...value, state: 'needs_authorization' })],
    ['missing legacy grant', value => { const changed = { ...value }; delete changed.authorization_id; return changed; }]
  ];
  for (const [label, change] of cases) {
    const id = await connection(), pending = await connections.invoke(id, tool.name, { id: 'one' }, ctx()), count = calls.length;
    await update(id, change);
    await assert.rejects(connections.invoke(id, tool.name, { id: 'one' }, { ...ctx(), mcpContinuation: continuation(pending) }), caught => {
      assert.notEqual(caught.effect_not_started, true, label + ' must not erase the already suspended invocation');
      assert.equal(caught.response_not_submitted, true); assert.match(caught.message, /No approval response was submitted\./); return true;
    });
    assert.equal(calls.length, count, label);
  }
  const id = await connection(), pending = await connections.invoke(id, tool.name, { id: 'one' }, ctx()), count = calls.length;
  toolDefinition.input_schema.properties.id.maxLength = 100;
  await assert.rejects(connections.invoke(id, tool.name, { id: 'one' }, { ...ctx(), mcpContinuation: continuation(pending) }), { code: 'CONFLICT' });
  assert.equal(calls.length, count);
});

test('a response cannot be transferred to a different connection or changed bearer credential', async () => {
  const first = await connection(), second = await connection();
  const original = await store.recordGet({ namespace: 'connection', key: first });
  await update(second, value => ({ ...value, authorization_id: original.value.authorization_id }));
  const pending = await connections.invoke(first, tool.name, { id: 'one' }, ctx());
  await assert.rejects(connections.invoke(second, tool.name, { id: 'one' }, { ...ctx(), mcpContinuation: continuation(pending) }), { code: 'CONFLICT' });
  assert.equal(calls.length, 1);
  const bearer = await connection({ auth_type: 'bearer' }), bearerPending = await connections.invoke(bearer, tool.name, { id: 'one' }, ctx());
  await update(bearer, value => ({ ...value, secret: cipher(bearer, { access_token: 'synthetic-other-account-token' }) }));
  await assert.rejects(connections.invoke(bearer, tool.name, { id: 'one' }, { ...ctx(), mcpContinuation: continuation(bearerPending) }), { code: 'CONFLICT' });
  assert.equal(calls.length, 2);
});

test('invalid form responses and model-supplied continuation arguments never reach the execution transport', async () => {
  const id = await connection(), pending = await connections.invoke(id, tool.name, { id: 'one' }, ctx());
  await assert.rejects(connections.invoke(id, tool.name, { id: 'one' }, { ...ctx(), mcpContinuation: { ...continuation(pending), inputResponses: { confirm: { action: 'accept', content: { confirmed: 'true' } } } } }), { code: 'INVALID_ELICITATION_RESPONSE' });
  await assert.rejects(connections.invoke(id, tool.name, { id: 'one', mcpContinuation: continuation(pending) }, ctx()), caught => caught.code === 'INVALID_TOOL_ARGUMENTS' && caught.effect_not_started === true);
  assert.equal(calls.length, 1);
});

test('ordinary results remain usable for a legacy OAuth grant but form continuation requires a stable grant ID', async () => {
  const id = await connection({ authorization_id: undefined });
  execute = async () => ({ content: [{ type: 'text', text: 'Existing account response.' }] });
  assert.ok((await connections.invoke(id, tool.name, { id: 'one' }, ctx())).content);
  execute = async () => challenge();
  await assert.rejects(connections.invoke(id, tool.name, { id: 'one' }, ctx()), { code: 'CONNECTION_AUTH_REQUIRED' });
  assert.equal(calls.length, 2);
});
