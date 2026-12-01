'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const tools = require('../lib/studio-tools'), cloud = require('../lib/studio-cloud-browser'), transfer = require('../lib/studio-cloud-browser-transfer');
const KEY = Buffer.alloc(32, 23).toString('base64url');
const actor = { method: 'session', owner_hash: 'a'.repeat(64), role: 'ADMIN', actor_role: 'ADMIN', impersonating: false };
const CF = { STUDIO_ENCRYPTION_KEY: KEY, CLOUDFLARE_ACCOUNT_ID: '1234567890abcdef1234567890abcdef', CLOUDFLARE_BROWSER_API_TOKEN: 'synthetic-cloudflare-token' };
const BB = { STUDIO_ENCRYPTION_KEY: KEY, STUDIO_CLOUD_BROWSER_PROVIDER: 'browserbase', BROWSERBASE_API_KEY: 'synthetic-browserbase-key', BROWSERBASE_PROJECT_ID: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' };
const definition = env => tools.list({ actor, env }).then(rows => rows.find(row => row.name === 'browser_action'));

test('Cloudflare advertises verified uploads separately from unavailable website downloads and saved profiles', async () => {
  const row = await definition(CF), descriptor = cloud.descriptor(CF);
  assert.ok(row); assert.equal(typeof transfer.uploadFile, 'function');
  assert.deepEqual(row.input_schema.properties.operation.enum, cloud.OPERATIONS.filter(operation => !['browser_downloads', 'browser_download'].includes(operation)));
  assert.equal(descriptor.file_upload, true); assert.equal(descriptor.file_download, false); assert.equal(descriptor.persistent_profile, false);
  assert.match(row.description, /Uploads accept existing private Studio file IDs/);
  assert.match(row.description, /Sign-ins persist only while this live browser survives/);
  assert.match(row.description, /ten browser minutes per UTC day/); assert.match(row.description, /no paid provider fallback/);
  assert.doesNotMatch(row.description, /downloads become saved Studio attachments/i);
  assert.match(row.input_schema.properties.args.description, /upload: ref,file_id/);
  assert.doesNotMatch(row.input_schema.properties.args.description, /downloads:|download: download_id/);
  assert.equal(row.read_only, false); assert.equal(row.idempotent, true);
});

test('a missing Cloudflare upload hook removes upload capability and model instructions', async () => {
  const original = transfer.uploadFile;
  try {
    transfer.uploadFile = undefined;
    const row = await definition(CF), descriptor = cloud.descriptor(CF);
    assert.equal(descriptor.file_upload, false); assert.equal(descriptor.file_download, false); assert.equal(descriptor.file_transfer, false);
    assert.equal(row.input_schema.properties.operation.enum.includes('browser_upload'), false);
    assert.doesNotMatch(row.description, /Uploads accept/); assert.doesNotMatch(row.input_schema.properties.args.description, /upload: ref,file_id/);
  } finally { transfer.uploadFile = original; }
});

test('explicit Browserbase retains all supported operations and its persistent context without Cloudflare claims', async () => {
  const row = await definition(BB), descriptor = cloud.descriptor(BB);
  assert.deepEqual(row.input_schema.properties.operation.enum, cloud.OPERATIONS);
  assert.equal(descriptor.file_upload, true); assert.equal(descriptor.file_download, true); assert.equal(descriptor.persistent_profile, true);
  assert.match(row.description, /Uploads accept existing private Studio file IDs/); assert.match(row.description, /Downloads become saved Studio attachments/);
  assert.match(row.input_schema.properties.args.description, /downloads: offset; download: download_id/);
  assert.doesNotMatch(row.description, /ten browser minutes|Sign-ins persist only|Cloudflare/);
});

test('unconfigured, invalid and implicitly paid providers do not advertise a browser tool', async () => {
  for (const env of [{}, { STUDIO_ENCRYPTION_KEY: KEY }, { ...BB, STUDIO_CLOUD_BROWSER_PROVIDER: undefined }, { ...CF, STUDIO_CLOUD_BROWSER_PROVIDER: 'unknown' }, { ...CF, CLOUDFLARE_ACCOUNT_ID: 'invalid' }]) assert.equal(await definition(env), undefined);
});

test('provider catalogue filtering and returned schema edits never mutate shared operation definitions', async () => {
  const source = tools.DEFINITIONS.find(row => row.name === 'browser_action'), original = structuredClone(source);
  const first = await definition(CF);
  assert.notEqual(first.input_schema, source.input_schema);
  assert.notEqual(first.input_schema.properties.operation, source.input_schema.properties.operation);
  assert.notEqual(first.input_schema.properties.args, source.input_schema.properties.args);
  first.input_schema.properties.operation.enum.length = 0;
  first.input_schema.properties.args.description = 'changed by one consumer';
  assert.deepEqual((await definition(BB)).input_schema.properties.operation.enum, cloud.OPERATIONS);
  const second = await definition(CF);
  assert.equal(second.input_schema.properties.operation.enum.includes('browser_upload'), true);
  assert.equal(second.input_schema.properties.operation.enum.includes('browser_download'), false);
  assert.notEqual(second.input_schema.properties.args.description, 'changed by one consumer');
  assert.deepEqual(source, original);
});
