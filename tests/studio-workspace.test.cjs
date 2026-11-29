'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { fixture } = require('./helpers/studio-storage-fixture.cjs');
const workspace = require('../lib/studio-workspace');
let f;
test.before(async () => { f = await fixture(); });
test.beforeEach(async () => { await f.reset(); });
test.after(async () => { await f?.pg.close(); });
async function request(action, body, { actor = f.actor, method = body === undefined ? 'GET' : 'POST', query = {}, headers = {} } = {}) {
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } };
  await workspace.handle({ method, headers: { 'content-type': 'application/json', ...headers }, body }, res, new URLSearchParams({ studio: action, ...query }), { db: f.db, actor });
  return res;
}
test('projects, scoped memory and settings persist through the actual dispatcher with CAS', async () => {
  const created = await request('project_save', { id: null, version: null, name: 'Supplier work', instructions: 'Synthetic company context.' });
  assert.equal(created.statusCode, 200); const project = created.body.project; assert.ok(!Object.hasOwn(project, 'owner_hash'));
  assert.equal((await request('projects')).body.projects[0].id, project.id);
  const edited = await request('project_save', { id: project.id, version: project.version, name: 'Supplier review', instructions: 'Updated synthetic context.' });
  assert.equal(edited.body.project.version, 2); assert.equal((await request('project_delete', { id: project.id, version: 1 })).statusCode, 409);
  const memory = await request('memory_save', { id: null, version: null, project_id: project.id, title: 'Priorities', content: 'Prefer shorter lead times.' });
  assert.equal(memory.statusCode, 200); assert.equal((await request('memories', undefined, { query: { project_id: project.id } })).body.memories[0].id, memory.body.memory.id);
  assert.deepEqual((await request('memories')).body.memories, []);
  assert.equal((await request('settings')).body.settings.version, 0);
  const settings = await request('settings_save', { version: 0, value: { default_project_id: project.id, memory_enabled: true } });
  assert.equal(settings.body.settings.version, 1); assert.equal((await request('settings_save', { version: 0, value: {} })).statusCode, 409);
  assert.equal((await request('memory_delete', { id: memory.body.memory.id, version: 1 })).body.deleted, true);
  assert.equal((await request('project_delete', { id: project.id, version: 2 })).body.deleted, true); assert.deepEqual((await request('projects')).body.projects, []);
});
test('private upload flow exposes only file DTOs and signed URLs, never storage internals in listings', async () => {
  const text = 'Synthetic uploaded supplier comparison.', bytes = Buffer.from(text);
  const init = await request('upload_init', { request_id: randomUUID(), name: 'comparison.md', mime: 'text/markdown', size: bytes.length });
  assert.equal(init.statusCode, 200); assert.equal(init.body.upload.expires_in, 7200); f.state.objects.set(init.body.upload.path, bytes);
  const completed = await request('upload_complete', { id: init.body.file.id }); assert.equal(completed.statusCode, 200); assert.equal(completed.body.file.extraction.status, 'ready');
  const listing = await request('files'); assert.equal(listing.body.files[0].id, init.body.file.id);
  const encoded = JSON.stringify(listing.body); for (const hidden of ['owner_hash', 'object_path', 'bucket', 'sha256', 'Synthetic uploaded']) assert.ok(!encoded.includes(hidden), hidden);
  const download = await request('file_download', { id: init.body.file.id }); assert.equal(download.statusCode, 200); assert.equal(download.body.expires_in, 60);
  assert.equal((await request('file_delete', { id: completed.body.file.id, version: completed.body.file.version })).body.deleted, true);
  assert.equal((await request('files')).body.files.length, 0);
});
test('TEAM, delegated, header-only and missing identities are denied before any storage operation', async () => {
  for (const actor of [null, { ...f.actor, role: 'TEAM' }, { ...f.actor, actor_role: 'TEAM' }, { ...f.actor, impersonating: true }, { ...f.actor, method: 'header' }]) {
    const res = await request('projects', undefined, { actor }); assert.equal(res.statusCode, 403); assert.equal(res.body.code, 'ACCESS_DENIED');
  }
  await f.pg.query('update pure_admin.accounts set active=false where owner_hash=$1', [f.owner]);
  assert.equal((await request('projects')).statusCode, 403);
});
test('foreign IDs and injected owner/history/path fields cannot cross the workspace boundary', async () => {
  const foreign = { ...f.actor, owner_hash: f.other };
  const mine = (await request('project_save', { id: null, version: null, name: 'Private', instructions: '' })).body.project;
  assert.deepEqual((await request('projects', undefined, { actor: foreign })).body.projects, []);
  const foreignEdit = await request('project_save', { id: mine.id, version: mine.version, name: 'Attempt', instructions: '' }, { actor: foreign }); assert.equal(foreignEdit.statusCode, 409);
  const injections = [
    ['project_save', { id: null, version: null, name: 'Test', instructions: '', owner_hash: f.other }],
    ['memory_save', { id: null, version: null, title: 'Test', content: 'Test', history: [] }],
    ['upload_init', { name: 'test.txt', size: 1, object_path: 'other/account' }],
    ['upload_complete', { id: randomUUID(), text: 'Inject extraction' }],
    ['file_download', { id: randomUUID(), bucket: 'public' }]
  ];
  for (const [action, body] of injections) assert.equal((await request(action, body)).statusCode, 400, action);
  assert.equal((await request('upload_init', { name: '../escape.txt', size: 1 })).statusCode, 400);
  assert.equal((await request('files', undefined, { query: { project_id: 'invalid' } })).statusCode, 400);
});
test('malformed, excessive and wrong-method requests fail with safe diagnostics', async () => {
  assert.equal((await request('project_save', '{')).statusCode, 400);
  assert.equal((await request('settings_save', { version: 0, value: { large: 'a'.repeat(17000) } })).statusCode, 400);
  assert.equal((await request('project_save', {}, { headers: { 'content-type': 'text/plain' } })).statusCode, 415);
  const wrong = await request('files', {}); assert.equal(wrong.statusCode, 405); assert.equal(wrong.headers.Allow, 'GET');
  const missing = await request('file_download', { id: randomUUID() }); assert.equal(missing.statusCode, 404); assert.equal(missing.body.code, 'NOT_FOUND');
  assert.ok(!JSON.stringify(missing.body).includes('pure_admin')); assert.equal(missing.headers['Cache-Control'], 'private, no-store');
});
