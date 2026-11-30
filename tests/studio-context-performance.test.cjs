'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const tools = require('../lib/studio-tools');
const actor = { method: 'session', role: 'ADMIN', actor_role: 'ADMIN', owner_hash: 'a'.repeat(64), impersonating: null };
const connectionId = '11111111-1111-4111-a111-111111111111';
const fileId = '22222222-2222-4222-a222-222222222222';
const projectId = '33333333-3333-4333-a333-333333333333';
function context(changes = {}) {
  return { actor, env: {}, run: { mode: 'work', connection_ids: [] }, store: {
    listProjects: async () => [], listMemories: async () => [], getSettings: async () => ({ value: {} })
  }, ...changes };
}
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }
async function within(promise, message) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), 1000); })]); }
  finally { clearTimeout(timer); }
}

test('workspace context omits the unrelated project catalogue while retaining current settings and memory checks', async () => {
  const reads = [];
  const prepared = await tools.prepareContext(context({ store: {
    listProjects: async () => assert.fail('A workspace run does not need every project.'),
    listMemories: async ({ projectId }) => { reads.push('memory'); assert.equal(projectId, null); return [{ title: 'Owner preference', content: 'Use concise reports.' }]; },
    getSettings: async () => { reads.push('settings'); return { value: { memory_enabled: false } }; }
  } }));
  assert.deepEqual(reads.sort(), ['memory', 'settings']);
  assert.match(prepared.context_text, /Memory is disabled/);
  assert.doesNotMatch(prepared.context_text, /Use concise reports/);
});

test('attachments and enabled connection reads overlap only after current project access is validated', async () => {
  const filesStarted = deferred(), connectionsStarted = deferred(), releaseFiles = deferred(), calls = [];
  const ctx = context({ project_id: projectId, attachment_ids: [fileId], run: { mode: 'work', connection_ids: [connectionId] }, store: {
    listProjects: async () => { calls.push('project'); return [{ id: projectId, name: 'Fixture', instructions: 'Compare records.' }]; },
    listMemories: async () => [], getSettings: async () => ({ value: {} }),
    recordGet: async ({ namespace, key }) => {
      assert.ok(calls.includes('project')); assert.equal(namespace, 'connection'); assert.equal(key, connectionId);
      calls.push('connection'); connectionsStarted.resolve();
      return { value: { name: 'Fixture account', state: 'connected', allow_writes: false, cost_kind: 'free', secret: 'private-envelope', endpoint: 'https://private.example.test' } };
    }
  }, files: { getContext: async args => {
    assert.equal(args.projectId, projectId); assert.deepEqual(args.ids, [fileId]);
    calls.push('files'); filesStarted.resolve(); await releaseFiles.promise;
    return { text: 'Synthetic attachment', parts: [] };
  } } });
  const pending = tools.prepareContext(ctx);
  try { await within(Promise.all([filesStarted.promise, connectionsStarted.promise]), 'Independent file and connection reads must both start.'); }
  finally { releaseFiles.resolve(); }
  const prepared = await pending;
  assert.match(prepared.context_text, /Project: Fixture/); assert.match(prepared.attachment_parts[0].text, /Synthetic attachment/);
  assert.equal(prepared.enabled_connections[0].name, 'Fixture account');
  assert.doesNotMatch(JSON.stringify(prepared), /private-envelope|private\.example/);
});

test('a missing project fails before attachment or connection reads', async () => {
  const ctx = context({ project_id: projectId, attachment_ids: [fileId], run: { mode: 'work', connection_ids: [connectionId] },
    store: { listProjects: async () => [], listMemories: async () => [], getSettings: async () => ({}), recordGet: async () => assert.fail('Project validation must precede connection reads.') },
    files: { getContext: async () => assert.fail('Project validation must precede file reads.') } });
  await assert.rejects(tools.prepareContext(ctx), { code: 'PROJECT_UNAVAILABLE' });
});

test('parallel context reads preserve errors and never return a partial attachment context', async () => {
  const failure = Object.assign(new Error('Current access revoked'), { code: 'ACCESS_DENIED', studioSafe: true });
  let fileReads = 0, connectionReads = 0;
  const ctx = context({ attachment_ids: [fileId], run: { mode: 'work', connection_ids: [connectionId] },
    store: { listProjects: async () => [], listMemories: async () => [], getSettings: async () => ({}), recordGet: async () => { connectionReads++; throw failure; } },
    files: { getContext: async () => { fileReads++; return { text: 'Synthetic source', parts: [] }; } } });
  await assert.rejects(tools.prepareContext(ctx), error => error === failure);
  assert.equal(fileReads, 1); assert.equal(connectionReads, 1);
});

test('parallel delegates share one invocation-scoped free catalogue while retaining independent model requests', async () => {
  let catalogs = 0, generations = 0;
  const models = [{ id: 'fixture/free' }], signal = new AbortController().signal;
  const provider = {
    catalog: async (ctx, receivedSignal) => { catalogs++; assert.equal(ctx.catalogProvider, 'venice'); assert.equal(receivedSignal, signal); return models; },
    selectRoute: args => { assert.equal(args.models, models); assert.deepEqual(args.routing, { mode: 'auto_free' }); return { model_id: models[0].id }; },
    streamTurn: async args => { generations++; assert.equal(args.signal, signal); assert.equal(args.tools, undefined); return { assistant: { content: args.messages[1].content }, usage: { cost: 0 } }; }
  };
  const ctx = context({ provider, signal, tool_id: 'delegate_analysis', args: { tasks: [{ task: 'First fixture' }, { task: 'Second fixture' }, { task: 'Third fixture' }] } });
  const result = await tools.execute(ctx);
  assert.equal(catalogs, 1); assert.equal(generations, 3);
  assert.deepEqual(result.content.delegates.map(item => item.text), ['First fixture', 'Second fixture', 'Third fixture']);
  await tools.execute(ctx);
  assert.equal(catalogs, 2, 'A later invocation reads a fresh catalogue.'); assert.equal(generations, 6);
});

test('a shared delegate catalogue failure does not dispatch any model and preserves per-task errors', async () => {
  let catalogs = 0;
  const ctx = context({ provider: {
    catalog: async () => { catalogs++; throw Object.assign(new Error('Synthetic catalogue unavailable'), { studioSafe: true }); },
    selectRoute: () => assert.fail('No route may be selected after discovery fails.'),
    streamTurn: () => assert.fail('No model may run after discovery fails.')
  }, tool_id: 'delegate_analysis', args: { tasks: [{ task: 'First' }, { task: 'Second' }] } });
  const result = await tools.execute(ctx);
  assert.equal(catalogs, 1);
  assert.deepEqual(result.content.delegates, [{ index: 0, error: 'Synthetic catalogue unavailable' }, { index: 1, error: 'Synthetic catalogue unavailable' }]);
});

test('shared discovery does not weaken the free-analysis provider-cost check', async () => {
  const ctx = context({ provider: {
    catalog: async () => [{ id: 'fixture/free' }], selectRoute: () => ({ model_id: 'fixture/free' }),
    streamTurn: async () => ({ assistant: { content: 'Must not be reported as a free success.' }, usage: { cost: 0.01 } })
  }, tool_id: 'delegate_analysis', args: { tasks: [{ task: 'Fixture' }] } });
  const result = await tools.execute(ctx);
  assert.match(result.content.delegates[0].error, /reported a charge/);
  assert.equal(result.content.delegates[0].text, undefined);
});
