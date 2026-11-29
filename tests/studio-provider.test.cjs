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

test('free Work requests omit unsupported optional tool hints while retaining tools, parameter enforcement and zero prices', async () => {
  // Public endpoint/catalog metadata verified 2026-11-29. Neither model
  // advertises parallel_tool_calls; Flint does not advertise tool_choice.
  const fixtures = [
    free('google/gemma-4-31b-it:free', { supported_parameters: ['reasoning', 'include_reasoning', 'max_tokens', 'temperature', 'top_p', 'seed', 'response_format', 'tools', 'tool_choice'] }),
    free('recursive/flint-v1.0:free', { supported_parameters: ['include_reasoning', 'logprobs', 'max_tokens', 'reasoning', 'response_format', 'seed', 'stop', 'temperature', 'tools', 'top_logprobs', 'top_p'] })
  ];
  const tools = [{ type: 'function', function: { name: 'calculate', parameters: { type: 'object', properties: { x: { type: 'number' } }, required: ['x'] } } }];
  for (const model of fixtures) {
    const route = provider.selectRoute({ models: [model], requirements: { tools: true } }); let calls = 0;
    const result = await provider.streamTurn({ route, messages: [{ role: 'user', content: 'Use the calculator.' }], tools }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async (url, init) => {
      calls++; const body = JSON.parse(init.body);
      assert.deepEqual(body.tools, tools); assert.equal(body.provider.require_parameters, true); assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0, request: 0, image: 0 }); assert.ok(body.plugins.every(row => row.enabled === false));
      assert.equal(Object.hasOwn(body, 'parallel_tool_calls'), false); assert.equal(Object.hasOwn(body, 'tool_choice'), model.supported_parameters.includes('tool_choice'));
      for (const key of ['tools', 'tool_choice', 'parallel_tool_calls']) if (Object.hasOwn(body, key) && !model.supported_parameters.includes(key)) return new Response(JSON.stringify({ error: { code: 404, message: 'No endpoints support the requested parameters.' } }), { status: 404 });
      return textStream();
    } });
    assert.equal(result.assistant.content, 'Ready café ☀'); assert.equal(calls, 1);
  }
  let called = false;
  const unsupported = free('fixture/no-tools:free', { supported_parameters: ['max_tokens'] }), route = provider.selectRoute({ models: [unsupported] });
  await assert.rejects(provider.streamTurn({ route, messages: [], tools }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () => { called = true; return textStream(); } }), { code: 'PROVIDER_PARAMETER_MISMATCH' }); assert.equal(called, false);
});

test('pre-stream routing errors distinguish privacy, price and parameters without retaining upstream text or metadata', async () => {
  const route = provider.selectRoute({ models: [free()] }), secret = 'synthetic-secret-never-return';
  for (const [message, code] of [
    ['No endpoints found matching your data policy. Configure: https://openrouter.ai/settings/privacy', 'PROVIDER_PRIVACY_POLICY'],
    ['No endpoints match the requested max_price limit.', 'PROVIDER_PRICE_CAP'],
    ['No endpoints support the requested parameters: parallel_tool_calls', 'PROVIDER_PARAMETER_MISMATCH'],
    ['No endpoints found that support tool use.', 'PROVIDER_PARAMETER_MISMATCH'],
    ['No endpoints found matching your provider preferences.', 'PROVIDER_ROUTING_FILTERS']
  ]) {
    let requests = 0;
    await assert.rejects(provider.streamTurn({ route, messages: [] }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () => { requests++; return new Response(JSON.stringify({ error: { code: 404, message: message + ' ' + secret, metadata: { raw: secret, provider_name: secret } } }), { status: 404 }); } }), caught => {
      assert.equal(caught.code, code); assert.equal(caught.retryable, false); assert.ok(!JSON.stringify(caught).includes(secret)); assert.ok(!caught.message.includes(secret)); assert.equal(caught.raw, undefined); return true;
    });
    assert.equal(requests, 1);
  }
  assert.equal(provider.classifyUpstreamError(404, { metadata: { error_type: '__proto__' } }).code, 'MODEL_UNAVAILABLE');
});

test('typed mid-stream errors use safe categories and preserve partial text without exposing raw provider details', async () => {
  const wire = frame({ choices: [{ delta: { content: 'Saved partial.' } }] }) + frame({ error: { code: 502, message: 'private provider diagnostic', metadata: { error_type: 'context_length_exceeded', raw: 'private-secret' } }, choices: [{ delta: {}, finish_reason: 'error' }] });
  await assert.rejects(provider.consumeTurn(stream(wire)), caught => caught.code === 'CONTEXT_TOO_LARGE' && caught.partial_text === 'Saved partial.' && !JSON.stringify(caught).includes('private'));
  const choiceError = frame({ choices: [{ delta: {}, error: { code: 400, message: 'Private prompt payload', metadata: { error_type: 'invalid_prompt' } }, finish_reason: 'error' }] });
  await assert.rejects(provider.consumeTurn(stream(choiceError)), caught => caught.code === 'MODEL_REQUEST_REJECTED' && !caught.message.includes('Private'));
});

test('malformed, oversized and stalled error bodies stay bounded and fall back to fixed status diagnostics', async () => {
  const route = provider.selectRoute({ models: [free()] });
  for (const body of ['not JSON with synthetic-secret', JSON.stringify({ error: { message: 'synthetic-secret'.repeat(2000) } })]) await assert.rejects(provider.streamTurn({ route, messages: [] }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () => new Response(body, { status: 404 }) }), caught => caught.code === 'MODEL_UNAVAILABLE' && !caught.message.includes('synthetic-secret'));
  let cancelled = false; const keepAlive = setTimeout(() => {}, 1000);
  try {
    await assert.rejects(provider.streamTurn({ route, messages: [] }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, errorTimeoutMs: 10, fetchImpl: async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status: 404 }) }), { code: 'MODEL_UNAVAILABLE' });
    assert.equal(cancelled, true);
  } finally { clearTimeout(keepAlive); }
});

test('rate limits distinguish shared account quotas, upstream capacity and unknown scope without retaining secrets', () => {
  const now = Date.parse('2026-11-29T06:00:00Z'), secret = 'synthetic-secret-never-return';
  for (const [source, code] of [
    ['openrouter_free_tier_daily', 'FREE_DAILY_LIMIT'], ['openrouter_free_tier_per_minute', 'FREE_MINUTE_LIMIT'],
    ['upstream_provider_shared_pool', 'FREE_CAPACITY_UNAVAILABLE'], [secret, 'PROVIDER_RATE_LIMITED']
  ]) {
    const failure = provider.classifyUpstreamError(429, { error: { message: secret, metadata: { limit_source: source, raw: secret, provider_name: secret } } }, { now });
    assert.equal(failure.code, code); assert.equal(failure.retryable, true); assert.ok(!JSON.stringify(failure).includes(secret));
    assert.equal(failure.retry_at, source === 'openrouter_free_tier_daily' ? '2026-11-30T00:00:00.000Z' : '2026-11-29T06:01:00.000Z');
  }
  assert.equal(provider.classifyUpstreamError(429, { message: 'Rate limit exceeded: free-models-per-day.' }, { now }).code, 'FREE_DAILY_LIMIT');
  assert.equal(provider.classifyUpstreamError(429, { message: 'Rate limit exceeded: free-models-per-min.' }, { now }).code, 'FREE_MINUTE_LIMIT');
  assert.equal(provider.classifyUpstreamError(502, { metadata: { error_type: 'rate_limit_exceeded', limit_source: 'openrouter_free_tier_daily' } }, { now }).code, 'FREE_DAILY_LIMIT');
});

test('rate-limit timing honors Retry-After before millisecond resets and bounds invalid timing', () => {
  const now = Date.parse('2026-11-29T06:00:00Z');
  const detail = { metadata: { limit_source: 'openrouter_free_tier_per_minute', headers: { 'X-RateLimit-Reset': String(now + 55000) } } };
  const classify = headers => provider.classifyUpstreamError(429, detail, { now, headers });
  assert.equal(classify(new Headers({ 'Retry-After': '12' })).retry_at, '2026-11-29T06:00:12.000Z');
  assert.equal(classify({ 'retry-after': 'Sun, 29 Nov 2026 06:00:30 GMT' }).retry_at, '2026-11-29T06:00:30.000Z');
  assert.equal(classify({}).retry_at, '2026-11-29T06:00:55.000Z');
  for (const invalid of ['-1', '99999999999999999', 'private-secret', 'Sun, 29 Nov 2026 05:59:00 GMT'])
    assert.equal(classify({ 'Retry-After': invalid }).retry_at, '2026-11-29T06:00:55.000Z');
  const missing = provider.classifyUpstreamError(429, { metadata: { limit_source: 'openrouter_free_tier_daily', headers: { 'Retry-After': 'private-secret', 'X-RateLimit-Reset': String(now - 1) } } }, { now });
  assert.equal(missing.retry_at, '2026-11-30T00:00:00.000Z');
});

test('HTTP and streamed rate errors carry only sanitized cooldown metadata through the provider boundary', async () => {
  const route = provider.selectRoute({ models: [free()] }), reset = Date.now() + 45000;
  await assert.rejects(provider.streamTurn({ route, messages: [] }, { env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () =>
    new Response(JSON.stringify({ error: { code: 429, message: 'private-secret', metadata: { limit_source: 'openrouter_free_tier_per_minute', raw: 'private-secret' } } }), { status: 429, headers: { 'X-RateLimit-Reset': String(reset) } }) }), caught => {
      assert.equal(caught.code, 'FREE_MINUTE_LIMIT'); assert.equal(caught.limit_source, 'openrouter_free_tier_per_minute');
      assert.equal(caught.retry_at, new Date(reset).toISOString()); assert.ok(!JSON.stringify(caught).includes('private-secret')); return true;
    });
  const wire = frame({ error: { code: 429, metadata: { error_type: 'rate_limit_exceeded', limit_source: 'openrouter_free_tier_daily' } } });
  const streamed = stream(wire); streamed.headers.set('X-RateLimit-Reset', String(reset));
  await assert.rejects(provider.consumeTurn(streamed), caught => caught.code === 'FREE_DAILY_LIMIT' && caught.retry_at === new Date(reset).toISOString() && caught.partial_text === '');
});

test('free quota diagnostics use the server key and return only bounded counters, not credentials or monetary data', async () => {
  let calls = 0; const result = await provider.accountLimits({ env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async (url, init) => {
    calls++; assert.equal(url, 'https://openrouter.ai/api/v1/key'); assert.equal(init.method, 'GET'); assert.equal(init.redirect, 'error'); assert.equal(init.headers.Authorization, 'Bearer synthetic-key');
    return Response.json({ data: { is_free_tier: true, free_model_daily_requests: { used: 53, limit: 50, remaining: 0, secret: 'private-secret' }, label: 'private-secret', limit_remaining: 999, usage: 42, organization_id: 'private-secret' } });
  } });
  assert.equal(calls, 1); assert.deepEqual(result.free_model_daily_requests, { used: 53, limit: 50, remaining: 0 }); assert.equal(result.is_free_tier, true);
  assert.equal(new Date(result.free_model_daily_resets_at).getUTCHours(), 0); assert.ok(Date.parse(result.free_model_daily_resets_at) > Date.parse(result.checked_at));
  assert.deepEqual(Object.keys(result).sort(), ['checked_at', 'free_model_daily_requests', 'free_model_daily_resets_at', 'is_free_tier']); assert.ok(!JSON.stringify(result).includes('secret'));
  for (const quota of [undefined, { used: '50', limit: 50, remaining: 0 }, { used: -1, limit: 50, remaining: 51 }, { used: 0, limit: 50, remaining: 51 }]) {
    const absent = await provider.accountLimits({ env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () => Response.json({ data: { is_free_tier: false, free_model_daily_requests: quota } }) });
    assert.equal(absent.free_model_daily_requests, null); assert.equal(absent.free_model_daily_resets_at, null);
  }
  await assert.rejects(provider.accountLimits({ env: { OPENROUTER_API_KEY: 'synthetic-key' }, fetchImpl: async () => Response.json({ data: { is_management_key: true } }) }), { code: 'PROVIDER_AUTH' });
});
