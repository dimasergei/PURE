'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const tools = require('../lib/studio-tools');
const connectionId = '11111111-1111-4111-a111-111111111111';
const actor = { method: 'session', role: 'ADMIN', actor_role: 'ADMIN', owner_hash: 'a'.repeat(64) };
function tool(name, description, extra = {}) {
  return { name, description, input_schema: { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: false }, read_only: true, idempotent: true, ...extra };
}
function fixture(catalogue, { allowWrites = true } = {}) {
  let discoveries = 0;
  const record = { key: connectionId, version: 1, value: { name: 'Fixture catalogue', endpoint: 'https://tools.fixture.com/mcp', auth_type: 'none', state: 'connected', allow_writes: allowWrites, cost_kind: 'free', tool_count: catalogue.length } };
  const ctx = { actor, env: {}, enabled_connection_ids: [connectionId], store: { async recordGet({ namespace, key }) { assert.equal(namespace, 'connection'); assert.equal(key, connectionId); return record; } }, mcp: {
    async listTools(config) { assert.equal(config.endpoint, record.value.endpoint); discoveries++; return { tools: catalogue }; },
    async callTool() { assert.fail('Discovery must not execute a remote tool.'); }
  } };
  return { get discoveries() { return discoveries; }, async find(args = {}, override = {}) { return (await tools.execute({ ...ctx, ...override, tool_id: 'find_connection_tools', args: { connection_id: connectionId, ...args } })).content; } };
}

test('literal phrase matches keep provider order and exact tool schemas', async () => {
  const catalogue = [tool('secondary', 'Read account summaries.'), tool('get_account', 'Retrieve the current account.'), tool('primary', 'Read account details.')];
  const result = await fixture(catalogue).find({ query: '  READ ACCOUNT  ' });
  assert.deepEqual(result.tools, [catalogue[0], catalogue[2]]);
  assert.equal(result.total, 2); assert.equal(result.next_offset, null); assert.equal(result.guidance, undefined);
});

test('read account finds the real Stripe-style account tool despite noncontiguous wording and plurals', async () => {
  const target = tool('list_available_accounts_or_orgs', 'List available Stripe accounts and organizations.');
  const catalogue = [...Array.from({ length: 10 }, (_, i) => tool('read_resource_' + i, 'Read a resource detail.')), target];
  const before = structuredClone(catalogue), result = await fixture(catalogue).find({ query: 'read account' });
  assert.equal(result.tools[0].name, target.name); assert.deepEqual(result.tools[0], target);
  assert.equal(result.total, 11); assert.deepEqual(catalogue, before);
  assert.ok(result.tools.every(row => catalogue.includes(row)), 'Only actual catalogue objects are returned.');
});

test('read label and read profile find Gmail-style tools in a 25-tool catalogue', async () => {
  const labels = tool('list_labels', 'Lists the labels in the user mailbox.');
  const profile = tool('getProfile', 'Gets the current user Gmail profile.');
  const catalogue = [...Array.from({ length: 23 }, (_, i) => tool('read_record_' + i, 'Read a mailbox record.')), labels, profile];
  const f = fixture(catalogue);
  assert.deepEqual((await f.find({ query: 'read label' })).tools[0], labels);
  assert.deepEqual((await f.find({ query: 'read profile' })).tools[0], profile);
  assert.equal(f.discoveries, 2);
});

test('fallback ranks resource names above incidental descriptions and uses stable ties', async () => {
  const catalogue = [tool('describe_mailbox', 'Return profile metadata.'), tool('get_profile', 'Return user details.'), tool('fetch_profile', 'Return user details.')];
  const result = await fixture(catalogue).find({ query: 'inspect profile' });
  assert.deepEqual(result.tools.map(row => row.name), ['get_profile', 'fetch_profile', 'describe_mailbox']);
});

test('no-match guidance lists the real catalogue without inventing tools or searching schema/title data', async () => {
  const catalogue = [tool('list_messages', 'Return mailbox messages.', { title: 'quantum', input_schema: { type: 'object', properties: { astrophysics: { type: 'string' } } } })];
  const f = fixture(catalogue), result = await f.find({ query: 'quantum astrophysics' });
  assert.deepEqual(result.tools, []); assert.equal(result.total, 0); assert.equal(result.next_offset, null);
  assert.match(result.guidance, /Omit query.*offset 0/); assert.match(result.guidance, /next_offset/);
  assert.deepEqual((await f.find()).tools, catalogue);
});

test('omitted or blank query keeps normal catalogue pagination and exact schemas', async () => {
  const catalogue = Array.from({ length: 29 }, (_, i) => tool('read_' + i, 'Read record ' + i));
  const f = fixture(catalogue), first = await f.find(), blank = await f.find({ query: '   ' });
  assert.deepEqual(blank, first); assert.equal(first.tools.length, 12); assert.equal(first.next_offset, 12);
  const second = await f.find({ offset: first.next_offset }), third = await f.find({ offset: second.next_offset });
  assert.equal(second.next_offset, 24); assert.equal(third.next_offset, null);
  assert.deepEqual([...first.tools, ...second.tools, ...third.tools], catalogue);
  for (const page of [first, second, third]) assert.equal(page.total, catalogue.length);
});

test('ranked fallback pagination has stable offsets with no duplicate or missing tools', async () => {
  const catalogue = Array.from({ length: 25 }, (_, i) => tool('get_account_' + i, 'Return billing identity.'));
  const f = fixture(catalogue), seen = []; let offset = 0;
  for (let page = 0; page < 4; page++) {
    const result = await f.find({ query: 'read account', offset });
    assert.equal(result.total, 25); assert.ok(result.tools.length <= 12); seen.push(...result.tools);
    if (result.next_offset === null) break;
    assert.equal(result.next_offset, seen.length); offset = result.next_offset;
  }
  assert.deepEqual(seen, catalogue); assert.equal(new Set(seen.map(row => row.name)).size, 25);
});

test('fallback preserves the response budget without truncating input schemas', async () => {
  const catalogue = Array.from({ length: 5 }, (_, i) => tool('get_account_' + i, 'Return billing identity.', { input_schema: { type: 'object', properties: { id: { type: 'string', description: 'x'.repeat(9000) } }, required: ['id'] } }));
  const f = fixture(catalogue), first = await f.find({ query: 'read account' });
  assert.equal(first.tools.length, 2); assert.equal(first.next_offset, 2);
  assert.ok(Buffer.byteLength(JSON.stringify(first.tools)) < 24000);
  assert.deepEqual(first.tools, catalogue.slice(0, 2));
  const next = await f.find({ query: 'read account', offset: first.next_offset });
  assert.deepEqual(next.tools, catalogue.slice(2, 4)); assert.equal(next.next_offset, 4);
});

test('ranking cannot bypass enabled-connection, owner, or remote write grants', async () => {
  const f = fixture([tool('update_labels', 'Change mailbox labels.', { read_only: false }), tool('get_profile', 'Return mailbox identity.')], { allowWrites: false });
  await assert.rejects(f.find({ query: 'read label' }, { enabled_connection_ids: [] }), { code: 'CONNECTION_NOT_ENABLED' });
  await assert.rejects(f.find({ query: 'read label' }, { actor: { ...actor, role: 'TEAM' } }), { code: 'ACCESS_DENIED' });
  assert.equal(f.discoveries, 0);
  const result = await f.find({ query: 'read label' });
  assert.deepEqual(result.tools, []); assert.match(result.guidance, /Omit query/);
  assert.equal((await f.find()).tools.length, 1);
});

test('word matching handles Unicode and punctuation without interpreting query patterns', async () => {
  const target = tool('list_labels', 'Répertorie les étiquettes disponibles.');
  const f = fixture([target]);
  assert.deepEqual((await f.find({ query: 'read étiquette' })).tools, [target]);
  const punctuation = await f.find({ query: '[.*]+()?' });
  assert.deepEqual(punctuation.tools, []); assert.match(punctuation.guidance, /Omit query/);
});
