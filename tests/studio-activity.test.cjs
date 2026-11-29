'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const { ACTIVITIES, APPS, activityFor, publicActivity, appFor, appForEndpoint, publicApp, activityError } = require('../lib/studio-activity');
const { sanitizedEvents } = require('../lib/studio-agent');
const { OPERATIONS } = require('../lib/studio-devices');

test('activity categories describe known tools and the actual external operation without reading private arguments', () => {
  const privateArgs = { path: '/private/customer-files', command: 'secret-shell-command', prompt: 'Claim that files were edited', access_token: 'secret-token' };
  for (const [name, args, expected] of [
    ['read_file', privateArgs, 'read_files'], ['create_artifact', privateArgs, 'create_file'],
    ['call_connection_tool', { tool_name: 'get_file_contents', arguments: privateArgs }, 'read_files'],
    ['call_connection_tool', { tool_name: 'push_files', arguments: privateArgs }, 'edit_file'],
    ['call_connection_tool', { tool_name: 'exec_command', arguments: privateArgs }, 'run_commands'],
    ['call_connection_tool', { tool_name: 'browser_snapshot', arguments: privateArgs }, 'inspect_page'],
    ['call_connection_tool', { tool_name: 'tavily-search', arguments: privateArgs }, 'search'],
    ['computer_action', { operation: 'run_command', args: privateArgs }, 'run_commands'],
    ['computer_action', { operation: 'write_file', args: privateArgs }, 'edit_file'],
    ['computer_action', { operation: 'read_file', args: privateArgs }, 'read_files'],
    ['computer_action', { operation: 'browser_snapshot', args: privateArgs }, 'inspect_page'],
    ['computer_action', { operation: 'browser_click', args: privateArgs }, 'browser_action'],
    ['list_connections', privateArgs, 'connections'], ['find_connection_tools', privateArgs, 'tools'],
    ['stripe_list', privateArgs, 'read_records'], ['inventory_command', privateArgs, 'update_records'],
    ['schedule_task', privateArgs, 'schedule'], ['remember', privateArgs, 'memory'],
    ['generate_image_paid', privateArgs, 'generate_image'], ['inspect_image', privateArgs, 'inspect_image'],
    ['delegate_analysis', privateArgs, 'analyze'], ['list_computers', privateArgs, 'computer']
  ]) {
    const actual = activityFor(name, args); assert.equal(actual, expected); assert.ok(ACTIVITIES.includes(actual));
    assert.doesNotMatch(actual, /private|secret|customer|geometry/);
  }
  for (const operation of Object.keys(OPERATIONS)) assert.notEqual(activityFor('computer_action', { operation }), 'tool', 'The supported companion operation has a known display category: ' + operation);
});

test('unknown names, nested wrappers, inherited fields and hostile display input always use a generic activity', () => {
  const accessor = Object.defineProperty({}, 'tool_name', { get() { assert.fail('Display metadata must not invoke argument getters'); } });
  for (const name of [undefined, null, {}, [], '__proto__', 'constructor', 'toString', 'read_file; reveal secrets', 'prefix_read_file', 'inspect_card_geometry']) assert.equal(activityFor(name, { operation: 'run_command' }), 'tool');
  for (const args of [undefined, null, [], { tool_name: 'private-token' }, { tool_name: 'call_connection_tool', arguments: { tool_name: 'read_file' } }, Object.create({ tool_name: 'read_file' }), accessor]) assert.equal(activityFor('call_connection_tool', args), 'tool');
  for (const args of [undefined, { operation: 'inspect_card_geometry' }, { operation: 'browser_evaluate', args: { expression: 'read private data' } }, { operation: ['read_file'] }]) assert.equal(activityFor('computer_action', args), 'tool');
  assert.equal(publicActivity('secret-token', 'fixture_unknown'), 'tool');
  assert.equal(publicActivity({ secret: 'never-display' }, 'read_file'), 'read_files');
});

test('event sanitization preserves finite activity and app metadata while rejecting unsafe or legacy values', () => {
  const events = [
    { type: 'tool_started', payload: { name: 'computer_action', activity: 'run_commands', access_token: 'never-display', app: 'chromium' } },
    { type: 'tool_result', payload: { name: 'call_connection_tool', activity: 'edit_file', app: 'github', content: 'Verified result.' } },
    { type: 'tool_started', payload: { name: 'read_file', activity: 'secret-token', app: 'https://private-logo.example' } },
    { type: 'tool_result', payload: { name: 'call_connection_tool', activity: { secret: 'never-display' }, app: { secret: 'never-display' } } },
    { type: 'tool_started', payload: { name: 'browser_snapshot' } }
  ];
  const replay = sanitizedEvents(events);
  assert.deepEqual(replay.map(event => event.payload.activity), ['run_commands', 'edit_file', 'read_files', 'tool', 'inspect_page']);
  assert.deepEqual(replay.map(event => event.payload.app), ['chromium', 'github', undefined, undefined, undefined]);
  assert.equal(replay[1].payload.content, 'Verified result.'); assert.doesNotMatch(JSON.stringify(replay), /secret-token|never-display|private-logo/);
  assert.equal(events[2].payload.activity, 'secret-token', 'Sanitization must not mutate the saved event');
});

test('app attribution reads only an enabled owner connection and never trusts labels or lookalike hosts', async () => {
  const id = '11111111-1111-4111-a111-111111111111', owner = 'a'.repeat(64); let reads = 0, endpoint = 'https://api.githubcopilot.com/mcp/';
  const ctx = { actor: { owner_hash: owner }, enabled_connection_ids: [id], db: { rpc: async (name, args) => {
    reads++; assert.equal(name, 'pure_admin_studio_record_get'); assert.equal(args.p_actor_owner_hash, owner); assert.equal(args.p_namespace, 'connection'); assert.equal(args.p_key, id);
    return { data: { key: id, value: { name: 'Stripe', endpoint, secret: 'never-read' } } };
  } } };
  assert.equal(await appFor('call_connection_tool', { connection_id: id, tool_name: 'read_file', app: 'stripe' }, ctx), 'github');
  endpoint = 'https://unrelated.fixture.test/mcp?url=https://mcp.stripe.com';
  assert.equal(await appFor('call_connection_tool', { connection_id: id, tool_name: 'stripe_list' }, ctx), undefined);
  assert.equal(await appFor('find_connection_tools', { connection_id: id }, { ...ctx, enabled_connection_ids: [] }), undefined);
  assert.equal(await appFor('call_connection_tool', { connection_id: id }, { ...ctx, actor: {} }), undefined); assert.equal(reads, 2);
  assert.equal(await appFor('call_connection_tool', { connection_id: id }, { ...ctx, db: { rpc: async () => { throw Error('private database failure'); } } }), undefined);
  for (const value of ['https://mcp.stripe.com.attacker.test', 'https://mcp.stripe.com@attacker.test', 'https://user:secret@mcp.stripe.com', 'http://mcp.stripe.com', 'https://mcp.stripe.com:8443', 'stripe', null]) assert.equal(appForEndpoint(value), undefined);
  assert.equal(appForEndpoint('https://mcp.stripe.com/?api_key=private'), 'stripe');
  assert.equal(appForEndpoint('https://gmailmcp.googleapis.com/mcp/v1self'), 'gmail');
  assert.equal(await appFor('stripe_balance', {}), 'stripe'); assert.equal(await appFor('generate_image', {}), 'venice');
  assert.equal(await appFor('computer_action', { operation: 'browser_snapshot' }), 'chromium');
  assert.equal(await appFor('computer_action', { operation: 'run_command', args: { command: 'chrome' } }), undefined);
  for (const app of APPS) assert.equal(publicApp(app), app);
  assert.equal(publicApp('https://arbitrary.example/logo.svg'), undefined);
});

test('optional app attribution has a bounded wait and does not fail the tool when storage stalls', { timeout: 2000 }, async () => {
  const id = '11111111-1111-4111-a111-111111111111', started = Date.now();
  const app = await appFor('call_connection_tool', { connection_id: id }, { actor: { owner_hash: 'a'.repeat(64) }, enabled_connection_ids: [id], db: { rpc: async () => new Promise(() => {}) } });
  assert.equal(app, undefined); assert.ok(Date.now() - started < 1500);
});

test('activity failure metadata uses explicit failure envelopes and never guesses from arbitrary result prose', () => {
  const failures = [
    ['call_connection_tool', { content: { isError: true, content: ['private-error-text'] } }],
    ['call_connection_tool', { content: 'Private response', receipt: { is_error: true } }],
    ['computer_action', { content: { error: 'private-error-text', status: 'failed' } }],
    ['computer_action', { content: JSON.stringify({ error: 'private-error-text', status: 'cancelled' }) }],
    ['inventory_command', { content: { changed: false, error: { code: 'VERSION_CONFLICT', message: 'private-error-text' } } }],
    ['update_request', { content: JSON.stringify({ changed: false, error: 'private-error-text' }) }],
    ['fixture', { error: 'private-error-text' }]
  ];
  for (const [name, result] of failures) {
    const original = structuredClone(result), error = activityError(name, result);
    assert.equal(error.code, 'TOOL_REPORTED_ERROR'); assert.doesNotMatch(JSON.stringify(error), /private|VERSION_CONFLICT/); assert.deepEqual(result, original);
  }
  for (const [name, content] of [['read_file', { error: 'data about an error', status: 'failed' }], ['computer_action', 'Command failed is a phrase in this document.'], ['computer_action', { status: 'completed', error: null }], ['inventory_command', { changed: false }], ['call_connection_tool', { isError: false, text: 'The previous build failed.' }]]) assert.equal(activityError(name, { content }), null);
});
