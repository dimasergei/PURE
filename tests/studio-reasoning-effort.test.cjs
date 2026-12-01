'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const provider = require('../lib/studio-provider');
const openai = require('../lib/studio-openai');
const studio = require('../lib/admin-studio');
const { modelCatalog } = require('./helpers/studio-model-catalog-fixture.cjs');
const raw = (capabilities = {}) => ({
  id: 'fixture-reasoning', type: 'text',
  model_spec: { name: 'Reasoning fixture', availableContextTokens: 131072, capabilities: { supportsFunctionCalling: true, ...capabilities }, pricing: { input: { usd: 0, diem: 0 }, output: { usd: 0, diem: 0 } } }
});
const model = () => provider.normalizeModel(raw({ supportsReasoning: true, supportsReasoningEffort: true, reasoningEffortOptions: ['low', 'medium', 'high'] }));
const fixed = (entry, extra = {}) => ({ mode: entry.free ? 'fixed_free' : 'fixed_paid', model_id: entry.id, ...(entry.free ? {} : { allow_paid: true }), ...extra });
const route = (entry, extra = {}) => provider.selectRoute({ models: [entry], routing: fixed(entry, extra) });
const messages = [{ role: 'user', content: 'Compare the supplied records.' }];
const sse = events => new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''), { headers: { 'Content-Type': 'text/event-stream' } });

test('Think harder eligibility comes from advertised effort options, not a reasoning model name or a generic capability', () => {
  assert.equal(provider.normalizeModel(raw({ supportsReasoning: true })).reasoning_effort_options, undefined);
  assert.equal(provider.normalizeModel(raw({ supportsReasoningEffort: true })).reasoning_effort_options, undefined);
  assert.equal(provider.normalizeModel(raw({ reasoningEffortOptions: ['high'] })).reasoning_effort_options, undefined);
  assert.deepEqual(provider.normalizeModel(raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['low', 'high', 'high', 'invented', {}, null, 10] })).reasoning_effort_options, ['low', 'high']);
  assert.deepEqual(provider.normalizeModel(raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['low'] })).reasoning_effort_options, ['low']);
});

test('public model records retain validated effort options for raw Venice and normalized provider records', () => {
  const advertised = raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['low', 'high', 'invented', 'high'] });
  for (const entry of [advertised, provider.normalizeModel(advertised)]) {
    const record = studio.modelRecord(entry);
    assert.deepEqual(record.reasoning_effort_options, ['low', 'high']);
    assert.equal(record.provider, 'Venice AI'); assert.equal(record.free_eligible, true);
    assert.equal(Object.hasOwn(record, 'model_spec'), false);
  }
  assert.deepEqual(studio.modelRecord({ ...model(), reasoning_effort_options: ['high', 'invented', null] }).reasoning_effort_options, ['high']);
  assert.deepEqual(studio.modelRecord(openai.modelRecord('gpt-6-luna')).reasoning_effort_options, ['none', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(studio.modelRecord(openai.modelRecord('gpt-4.1-mini')).reasoning_effort_options, undefined);
});

test('the actual Venice models endpoint preserves high eligibility without inferring it from a reasoning capability', async () => {
  const rows = [
    { ...raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['low', 'high'] }), id: 'test/high' },
    { ...raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['low', 'medium'] }), id: 'test/medium' },
    { ...raw({ supportsReasoning: true, supportsReasoningEffort: true }), id: 'test/unadvertised' },
    { ...raw({ reasoningEffortOptions: ['high'] }), id: 'test/unsupported' }
  ];
  const result = await modelCatalog({ veniceModels: rows });
  const records = new Map(result.body.models.map(row => [row.id, row]));
  assert.equal(result.body.configured, true); assert.equal(result.body.provider.id, 'venice'); assert.equal(records.size, 4);
  assert.deepEqual(records.get('test/high').reasoning_effort_options, ['low', 'high']);
  assert.deepEqual(records.get('test/medium').reasoning_effort_options, ['low', 'medium']);
  assert.equal(Object.hasOwn(records.get('test/unadvertised'), 'reasoning_effort_options'), false);
  assert.equal(Object.hasOwn(records.get('test/unsupported'), 'reasoning_effort_options'), false);
  assert.deepEqual(result.body.models.filter(row => row.reasoning_effort_options?.includes('high')).map(row => row.id), ['test/high']);
  assert.deepEqual(result.network, ['https://api.venice.ai/api/v1/models?type=text']);
  assert.deepEqual(result.rpcs, ['pure_admin_resolve_workspace_session']);
});

test('the actual combined models endpoint keeps OpenAI and Venice effort capabilities through public serialization', async () => {
  const result = await modelCatalog({ veniceModels: [raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['high'] })], openaiModels: ['gpt-6-luna', 'gpt-4.1-mini', 'unknown-unreviewed-model'] });
  const records = new Map(result.body.models.map(row => [row.id, row]));
  assert.equal(result.body.provider.id, 'multi'); assert.equal(records.size, 3);
  assert.deepEqual(records.get('openai/gpt-6-luna').reasoning_effort_options, ['none', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(records.get('openai/gpt-6-luna').provider, 'OpenAI'); assert.equal(records.get('openai/gpt-6-luna').free_eligible, false);
  assert.equal(Object.hasOwn(records.get('openai/gpt-4.1-mini'), 'reasoning_effort_options'), false);
  assert.deepEqual(records.get('fixture-reasoning').reasoning_effort_options, ['high']);
  assert.deepEqual(result.body.providers.map(row => [row.id, row.connected]), [['venice', true], ['openai', true]]);
  assert.deepEqual(result.network.slice().sort(), ['https://api.openai.com/v1/models', 'https://api.venice.ai/api/v1/api_keys/rate_limits', 'https://api.venice.ai/api/v1/models?type=text'].sort());
  assert.deepEqual(result.rpcs, ['pure_admin_resolve_workspace_session']);
});

test('only an explicit fixed model can request a known effort and default routing has no override', () => {
  const entry = model();
  assert.equal(Object.hasOwn(provider.normalizeRouting({}), 'reasoning_effort'), false);
  assert.equal(Object.hasOwn(provider.normalizeRouting(fixed(entry)), 'reasoning_effort'), false);
  assert.equal(provider.normalizeRouting(fixed(entry, { reasoning_effort: 'high' })).reasoning_effort, 'high');
  for (const reasoning_effort of ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']) assert.equal(provider.normalizeRouting(fixed(entry, { reasoning_effort })).reasoning_effort, reasoning_effort);
  const paid = openai.modelRecord('gpt-6-luna');
  const policy = provider.normalizeRouting(fixed(paid, { reasoning_effort: 'high' }));
  assert.equal(policy.reasoning_effort, 'high'); assert.equal(policy.allow_paid, true); assert.equal(policy.budget_usd, null);
  for (const routing of [
    { mode: 'auto_free', reasoning_effort: 'high' },
    { mode: 'auto_paid', allow_paid: true, reasoning_effort: 'high' },
    ...['ultra', 'maximum', '', null, true, 3, {}].map(reasoning_effort => fixed(entry, { reasoning_effort }))
  ]) assert.throws(() => provider.normalizeRouting(routing), { code: 'INVALID_ROUTING' });
  assert.throws(() => provider.normalizeRouting({ mode: 'fixed_paid', model_id: paid.id, reasoning_effort: 'high' }), { code: 'PAID_CONSENT_REQUIRED' });
});

test('the live Venice catalog preserves sparse effort levels in intensity order without inventing missing stops', async () => {
  const row = raw({ supportsReasoningEffort: true, reasoningEffortOptions: ['max', 'none', 'high', 'low', 'max', 'unknown'], optimizedForCode: true });
  const result = await modelCatalog({ veniceModels: [row] }), entry = result.body.models[0];
  assert.deepEqual(entry.reasoning_effort_options, ['none', 'low', 'high', 'max']);
  assert.equal(entry.optimized_for_code, true);
  const normalized = provider.normalizeModel(row);
  for (const reasoning_effort of entry.reasoning_effort_options) assert.equal(provider.requestBody({ route: route(normalized, { reasoning_effort }), messages }).reasoning_effort, reasoning_effort);
  for (const reasoning_effort of ['minimal', 'medium', 'xhigh']) assert.throws(() => route(normalized, { reasoning_effort }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
});

test('reviewed OpenAI profiles expose their real effort sets and the transport sends the chosen level unchanged', () => {
  const sets = {
    'gpt-6.2-astra': ['low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-6.2-sol': ['low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-6.1-terra': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-6-luna': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-5.5': ['none', 'low', 'medium', 'high', 'xhigh'],
    'gpt-5-mini': ['low', 'medium', 'high']
  };
  for (const [id, options] of Object.entries(sets)) {
    const entry = openai.modelRecord(id);
    assert.deepEqual(entry.reasoning_effort_options, options);
    for (const reasoning_effort of options) {
      const request = openai.requestBody({ route: route(entry, { reasoning_effort }), messages });
      assert.deepEqual(request.reasoning, { effort: reasoning_effort });
      assert.equal(Object.hasOwn(request, 'reasoning_effort'), false);
    }
    for (const unsupported of provider.REASONING_EFFORTS.filter(value => !options.includes(value))) {
      assert.throws(() => route(entry, { reasoning_effort: unsupported }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
      const ordinary = route(entry);
      assert.throws(() => openai.requestBody({ route: { ...ordinary, policy: { ...ordinary.policy, reasoning_effort: unsupported } }, messages }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
    }
  }
});

test('live route validation rejects unsupported or removed effort settings before inference', () => {
  const entry = model(); assert.equal(route(entry, { reasoning_effort: 'high' }).policy.reasoning_effort, 'high');
  for (const reasoning_effort_options of [undefined, [], ['low', 'medium']]) {
    const current = { ...entry, reasoning_effort_options };
    assert.throws(() => route(current, { reasoning_effort: 'high' }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
    const defaultRoute = route(current);
    assert.throws(() => provider.requestBody({ route: { ...defaultRoute, policy: { ...defaultRoute.policy, reasoning_effort: 'high' } }, messages }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
  }
});

test('Venice transport sends high only for an enabled request and preserves its ordinary request otherwise', async () => {
  const entry = model(), requests = [];
  for (const settings of [{}, { reasoning_effort: 'high' }]) {
    const result = await provider.streamTurn({ route: route(entry, settings), messages }, {
      env: { VENICE_API_KEY: 'synthetic-reasoning-test-key' },
      fetchImpl: async (url, options) => {
        assert.equal(url, 'https://api.venice.ai/api/v1/chat/completions');
        requests.push(JSON.parse(options.body));
        const response = sse([{ id: 'fixture-turn', model: entry.id, choices: [{ delta: { content: 'Compared.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 5, completion_tokens: 2 }, cost: { usd: 0, diem: 0 } }]);
        const text = await response.text(); return new Response(text + 'data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
      }
    });
    assert.equal(result.assistant.content, 'Compared.');
  }
  assert.equal(Object.hasOwn(requests[0], 'reasoning_effort'), false);
  assert.equal(requests[1].reasoning_effort, 'high');
  const { reasoning_effort, ...withoutOverride } = requests[1]; assert.deepEqual(withoutOverride, requests[0]);
  assert.equal(requests[1].venice_parameters.include_venice_system_prompt, false);
});

test('OpenAI transport uses native high reasoning only when enabled and otherwise keeps the low default', async () => {
  const entry = openai.modelRecord('gpt-6-luna'), requests = [];
  assert.ok(entry.reasoning_effort_options.includes('high'));
  for (const settings of [{}, { reasoning_effort: 'high' }]) {
    const result = await provider.streamTurn({ route: route(entry, settings), messages }, {
      env: { OPENAI_API_KEY: 'synthetic-openai-reasoning-test-key' },
      fetchImpl: async (url, options) => {
        assert.equal(url, 'https://api.openai.com/v1/responses'); requests.push(JSON.parse(options.body));
        return sse([{ type: 'response.completed', response: { id: 'resp_fixture', status: 'completed', output: [{ type: 'message', role: 'assistant', id: 'msg_fixture', content: [{ type: 'output_text', text: 'Compared.' }] }], usage: { input_tokens: 5, output_tokens: 2, total_tokens: 7 } } }]);
      }
    });
    assert.equal(result.assistant.content, 'Compared.');
  }
  assert.deepEqual(requests[0].reasoning, { effort: 'low' }); assert.deepEqual(requests[1].reasoning, { effort: 'high' });
  assert.equal(Object.hasOwn(requests[1], 'reasoning_effort'), false); assert.equal(Object.hasOwn(requests[1], 'venice_parameters'), false);
  const { reasoning, ...withoutOverride } = requests[1]; assert.deepEqual({ ...withoutOverride, reasoning: { effort: 'low' } }, requests[0]);
});

test('a non-reasoning OpenAI model keeps ordinary requests and rejects a forced Think harder setting', () => {
  const entry = openai.modelRecord('gpt-4.1-mini'), ordinary = route(entry);
  assert.equal(entry.reasoning_effort_options, undefined);
  assert.equal(Object.hasOwn(openai.requestBody({ route: ordinary, messages }), 'reasoning'), false);
  assert.throws(() => route(entry, { reasoning_effort: 'high' }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
  assert.throws(() => openai.requestBody({ route: { ...ordinary, policy: { ...ordinary.policy, reasoning_effort: 'high' } }, messages }), { code: 'PROVIDER_PARAMETER_MISMATCH' });
});
