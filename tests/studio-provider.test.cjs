'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const provider = require('../lib/studio-provider');
const free = (id = 'fixture/general:free', extra = {}) => provider.normalizeModel({ id, context_length: 131072, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, supported_parameters: ['tools'], ...extra });
const paid = free('fixture/paid', { pricing: { prompt: '0.000001', completion: '0.000002' } });
const frame = value => 'data: ' + JSON.stringify(value) + '\r\n\r\n';
function stream(text, size = 5) { const bytes = Buffer.from(text); return new Response(new ReadableStream({ start(controller) { for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.subarray(i, i + size)); controller.close(); } }), { headers: { 'content-type': 'text/event-stream' } }); }
const textStream = () => stream(frame({ model: 'fixture/general:free', id: 'gen-fixture', choices: [{ delta: { content: 'Ready café ☀' } }] }) + frame({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 4, cost: 0 } }) + 'data: [DONE]\r\n\r\n');

test('free policy rejects dynamic, unknown and auxiliary pricing', () => {
  assert.deepEqual(provider.normalizeRouting(), { mode: 'auto_free', allow_paid: false, budget_usd: 0 });
  for (const pricing of [{ prompt: '-1', completion: '-1' }, { prompt: null, completion: '0' }, { prompt: '', completion: '0' }, { prompt: '0', completion: '0', request: '0.001' }, { prompt: '0', completion: '0', image: '0.01' }, { prompt: '0', completion: '0', web_search: 'unknown' }]) {
    const model = free('fixture/not-really:free', { pricing }); assert.equal(model.free, false);
    assert.throws(() => provider.selectRoute({ models: [model], routing: { mode: 'fixed_free', model_id: model.id } }), value => ['PAID_MODEL_BLOCKED', 'UNBOUNDED_MODEL'].includes(value.code));
  }
  assert.throws(() => provider.selectRoute({ models: [paid] }), { code: 'FREE_CAPACITY_UNAVAILABLE' });
  const unpricedMusic = free('google/lyria-preview', { architecture: { input_modalities: ['text'], output_modalities: ['text', 'audio'] } });
  assert.equal(unpricedMusic.free, false);
  const mediaVariant = free('fixture/music:free', { architecture: { input_modalities: ['text'], output_modalities: ['text', 'audio'] } });
  assert.throws(() => provider.selectRoute({ models: [unpricedMusic, mediaVariant] }), { code: 'FREE_CAPACITY_UNAVAILABLE' });
  assert.equal(free('openrouter/free').free, true);
});
test('automatic routing uses free capability matches; paid routing needs explicit budget', () => {
  const text = free(), vision = free('fixture/vision:free', { architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, supported_parameters: ['tools', 'reasoning'] });
  assert.equal(provider.selectRoute({ models: [paid, text, vision], requirements: { image: true, tools: true }, task: 'Analyze this document' }).model_id, vision.id);
  for (const budget of [undefined, 0, 0.0000001, -1, 5.01]) assert.throws(() => provider.normalizeRouting({ mode: 'fixed_paid', model_id: paid.id, allow_paid: true, budget_usd: budget }), { code: 'PAID_CONSENT_REQUIRED' });
  assert.throws(() => provider.normalizeRouting({ mode: 'auto_free', allow_paid: true, budget_usd: 5 }), { code: 'INVALID_ROUTING' });
  const route = provider.selectRoute({ models: [paid], routing: { mode: 'fixed_paid', model_id: paid.id, allow_paid: true, budget_usd: 1 } });
  assert.ok(provider.estimateCost(route, [{ role: 'user', content: 'Hi' }]) > 0); assert.deepEqual(provider.providerOptions(route).max_price, { prompt: 1, completion: 2, request: 0, image: 0 });
});
test('split UTF-8/CRLF tool streams preserve complete arguments and terminal usage', async () => {
  const events = [], text = ': heartbeat\r\n\r\n' + frame({ id: 'gen-tools', model: 'fixture/general:free', choices: [{ delta: { content: 'Café ', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{"id":' } }] } }] }) + frame({ choices: [{ delta: { content: '☀', tool_calls: [{ index: 0, function: { arguments: '"abc"}' } }] }, finish_reason: 'tool_calls' }] }) + frame({ choices: [], usage: { prompt_tokens: 20, completion_tokens: 10, cost: 0 } }) + 'data: [DONE]\r\n\r\n';
  const value = await provider.consumeTurn(stream(text, 1), { onEvent: event => events.push(event) });
  assert.equal(value.assistant.content, 'Café ☀'); assert.equal(value.assistant.tool_calls[0].function.arguments, '{"id":"abc"}'); assert.equal(value.usage.cost, 0); assert.equal(events.map(row => row.text).join(''), 'Café ☀');
});
test('reasoning is retained privately; EOF or incomplete tool JSON never completes a call', async () => {
  const frames = frame({ choices: [{ delta: { reasoning_details: [{ index: 0, type: 'reasoning.text', text: 'private ' }] } }] }) + frame({ choices: [{ delta: { reasoning_details: [{ index: 0, type: 'reasoning.text', text: 'continuation' }], tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'lookup', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] });
  const events = []; await assert.rejects(provider.consumeTurn(stream(frames), { onEvent: event => events.push(event) }), { code: 'STREAM_INTERRUPTED' }); assert.deepEqual(events, []);
  assert.equal((await provider.consumeTurn(stream(frames + 'data: [DONE]\n\n'))).assistant.reasoning_details[0].text, 'private continuation');
  for (const args of ['{"unfinished":', '"not an object"', JSON.stringify({ payload: 'x'.repeat(33000) })]) await assert.rejects(provider.consumeTurn(stream(frame({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'lookup', arguments: args } }] }, finish_reason: 'tool_calls' }] }) + 'data: [DONE]\n\n', 4096)), { code: 'INVALID_TOOL_CALL' });
});
test('requests cap all supported prices at zero, disable plugins and add no model fallback', async () => {
  const route = provider.selectRoute({ models: [free()] }); let body;
  const result = await provider.streamTurn({ route, messages: [{ role: 'user', content: 'Hi' }] }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async (url, init) => { assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions'); assert.equal(init.redirect, 'error'); body = JSON.parse(init.body); return textStream(); } });
  assert.equal(result.assistant.content, 'Ready café ☀'); assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0, request: 0, image: 0 }); assert.equal(body.provider.require_parameters, true); assert.equal(body.models, undefined); assert.ok(body.plugins.every(row => row.enabled === false));
});
test('potentially billed paid connection failures never retry automatically', async () => {
  const route = provider.selectRoute({ models: [paid], routing: { mode: 'fixed_paid', model_id: paid.id, allow_paid: true, budget_usd: 1 } }); let calls = 0;
  await assert.rejects(provider.streamTurn({ route, messages: [] }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () => { calls++; throw new Error('private upstream error'); } }), value => value.code === 'PROVIDER_UNAVAILABLE' && !value.message.includes('private')); assert.equal(calls, 1);
});
test('vision context estimation counts image content rather than base64 transport size', () => {
  const make = count => [{ role: 'user', content: [{ type: 'text', text: 'Describe this image' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + 'a'.repeat(count) } }] }];
  assert.equal(provider.estimateContextTokens(make(100)), provider.estimateContextTokens(make(2000000))); assert.ok(provider.estimateContextTokens(make(2000000)) < 20000);
});
