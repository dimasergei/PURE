'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const forms = require('../lib/studio-elicitation');
function challenge(properties = { approval_choice: { type: 'string', title: 'Allow this action?', enum: ['ALLOW_ONCE', 'ALLOW_TOOL_ALWAYS', 'DENY_ONCE'], enumNames: ['Allow once', 'Always allow this tool', 'Do not allow'], default: 'ALLOW_TOOL_ALWAYS' } }) {
  return { resultType: 'input_required', requestState: '{"elicitationId":"fixture-private-id","requestBinding":"opaque-bound-value"}', inputRequests: { approval_choice: { method: 'elicitation/create', params: { mode: 'form', message: 'A provider-generated preview for review.', requestedSchema: { type: 'object', properties, required: Object.keys(properties) } } } } };
}
const accepted = content => ({ approval_choice: { action: 'accept', content } });

test('normalization preserves provider choices and opaque state but never preaccepts a default', () => {
  const input = challenge(), before = structuredClone(input), value = forms.normalizeInputRequired(input);
  assert.equal(value.requestState, input.requestState);
  const schema = value.inputRequests.approval_choice.params.requestedSchema;
  assert.deepEqual(schema.properties.approval_choice.enum, input.inputRequests.approval_choice.params.requestedSchema.properties.approval_choice.enum);
  assert.deepEqual(schema.properties.approval_choice.enumNames, ['Allow once', 'Always allow this tool', 'Do not allow']);
  assert.equal(schema.properties.approval_choice.default, undefined); assert.equal(schema.additionalProperties, false);
  assert.deepEqual(input, before); assert.deepEqual(forms.normalizeInputRequired(value), value);
});

test('public forms contain only bounded message/schema data and never private continuation fields', () => {
  const input = challenge(); input._meta = { token: 'private-metadata', icons: [{ src: 'https://untrusted.fixture.com/pixel' }] };
  const result = forms.publicForms(input);
  assert.equal(result[0].id, 'approval_choice'); assert.equal(result[0].message, input.inputRequests.approval_choice.params.message);
  assert.deepEqual(Object.keys(result[0]), ['id', 'message', 'schema']);
  assert.doesNotMatch(JSON.stringify(result), /requestState|opaque-bound-value|fixture-private-id|private-metadata|untrusted.fixture/);
});

test('accept, decline and cancel require an explicit valid decision for the exact form', () => {
  const input = challenge(), choices = ['ALLOW_ONCE', 'ALLOW_TOOL_ALWAYS', 'DENY_ONCE'];
  for (const choice of choices) assert.deepEqual(forms.validateResponses(input, accepted({ approval_choice: choice })), accepted({ approval_choice: choice }));
  for (const action of ['decline', 'cancel']) assert.deepEqual(forms.validateResponses(input, { approval_choice: { action } }), { approval_choice: { action } });
  for (const response of [undefined, {}, { unknown: { action: 'accept' } }, accepted({}), accepted({ approval_choice: 'ALLOW_EVERYTHING' }), accepted({ approval_choice: 'ALLOW_ONCE', extra: true }), { approval_choice: { action: 'approve' } }, { approval_choice: { action: 'decline', content: {} } }, { approval_choice: { action: 'accept', content: { approval_choice: 'ALLOW_ONCE' }, extra: true } }]) {
    assert.throws(() => forms.validateResponses(input, response), { code: 'INVALID_ELICITATION_RESPONSE' });
  }
});

test('all requested forms must receive a decision; partial or extra form IDs fail', () => {
  const input = challenge(); input.inputRequests.second = structuredClone(input.inputRequests.approval_choice);
  assert.throws(() => forms.validateResponses(input, accepted({ approval_choice: 'ALLOW_ONCE' })), { code: 'INVALID_ELICITATION_RESPONSE' });
  const response = { approval_choice: { action: 'decline' }, second: { action: 'cancel' } };
  assert.deepEqual(forms.validateResponses(input, response), response);
  assert.throws(() => forms.validateResponses(input, { ...response, third: { action: 'cancel' } }), { code: 'INVALID_ELICITATION_RESPONSE' });
});

test('flat scalar and enum-array fields validate bounds, values and formats', () => {
  const input = challenge({ name: { type: 'string', minLength: 2, maxLength: 8 }, count: { type: 'integer', minimum: 0, maximum: 5 }, amount: { type: 'number', minimum: 0 }, notify: { type: 'boolean' }, recipients: { type: 'array', minItems: 1, maxItems: 2, items: { type: 'string', enum: ['one', 'two'] } }, email: { type: 'string', format: 'email' }, date: { type: 'string', format: 'date' }, time: { type: 'string', format: 'date-time' }, link: { type: 'string', format: 'uri' } });
  const content = { name: 'Owner', count: 0, amount: 1.5, notify: false, recipients: ['one'], email: 'owner@example.test', date: '2026-11-29', time: '2026-11-29T13:00:00Z', link: 'https://example.test/info' };
  assert.deepEqual(forms.validateResponses(input, accepted(content)), accepted(content));
  for (const changed of [{ name: 'x' }, { name: 'x'.repeat(9) }, { count: 1.1 }, { count: -1 }, { count: 6 }, { amount: Infinity }, { notify: 'false' }, { recipients: [] }, { recipients: ['one', 'one'] }, { recipients: ['other'] }, { email: 'not-email' }, { date: '2026-02-30' }, { time: 'not-time' }, { link: 'javascript:alert(1)' }]) {
    assert.throws(() => forms.validateResponses(input, accepted({ ...content, ...changed })), { code: 'INVALID_ELICITATION_RESPONSE' });
  }
});

test('titled oneOf/anyOf enum choices become the canonical UI schema', () => {
  const input = challenge({ color: { type: 'string', oneOf: [{ const: 'r', title: 'Red' }, { const: 'b', title: 'Blue' }] }, groups: { type: 'array', items: { anyOf: [{ const: 'a', title: 'A' }, { const: 'b', title: 'B' }] } } });
  const schema = forms.publicForms(input)[0].schema;
  assert.deepEqual(schema.properties.color.enum, ['r', 'b']); assert.deepEqual(schema.properties.color.enumNames, ['Red', 'Blue']);
  assert.deepEqual(schema.properties.groups.items.enumNames, ['A', 'B']);
  assert.deepEqual(forms.validateResponses(input, accepted({ color: 'r', groups: ['a', 'b'] })), accepted({ color: 'r', groups: ['a', 'b'] }));
});

test('unsupported schemas, credential fields and unsafe object keys fail closed', () => {
  for (const properties of [{ password: { type: 'string' } }, { apiKey: { type: 'string' } }, { data: { type: 'object', properties: {} } }, { code: { type: 'string', pattern: '.*' } }, { value: { $ref: 'https://untrusted.fixture.com/schema' } }, { values: { type: 'array', items: { type: 'string' } } }, { choice: { type: 'string', enum: ['a', 'a'] } }, { choice: { type: 'string', enum: ['a'], enumNames: ['A', 'B'] } }, JSON.parse('{"__proto__":{"type":"string"}}')]) {
    assert.throws(() => forms.normalizeInputRequired(challenge(properties)), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  }
  const poisoned = challenge(); poisoned.inputRequests = JSON.parse('{"__proto__":{}}');
  assert.throws(() => forms.normalizeInputRequired(poisoned), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  const response = JSON.parse('{"approval_choice":{"action":"accept","content":{"__proto__":"pollute","approval_choice":"ALLOW_ONCE"}}}');
  assert.throws(() => forms.validateResponses(challenge(), response), { code: 'INVALID_ELICITATION_RESPONSE' });
  assert.equal({}.pollute, undefined);
});

test('only explicit input_required form challenges are accepted; optional mode defaults to form', () => {
  for (const update of [value => { value.resultType = 'complete'; }, value => { value.inputRequests.approval_choice.method = 'sampling/createMessage'; }, value => { value.inputRequests.approval_choice.params.mode = 'url'; }, value => { value.requestState = {}; }, value => { value.inputRequests = {}; }]) {
    const value = challenge(); update(value); assert.throws(() => forms.normalizeInputRequired(value), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  }
  const value = challenge(); delete value.inputRequests.approval_choice.params.mode;
  assert.equal(forms.normalizeInputRequired(value).inputRequests.approval_choice.params.mode, 'form');
});

test('challenge and response bounds count UTF-8 bytes and reject excess rather than truncate consent', () => {
  const message = challenge(); message.inputRequests.approval_choice.params.message = '界'.repeat(4001);
  assert.throws(() => forms.normalizeInputRequired(message), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  const state = challenge(); state.requestState = 's'.repeat(forms.LIMITS.stateBytes + 1);
  assert.throws(() => forms.normalizeInputRequired(state), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  const combined = challenge(); combined.requestState = 's'.repeat(16000); combined.inputRequests.approval_choice.params.message = 'm'.repeat(10000);
  assert.throws(() => forms.normalizeInputRequired(combined), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  const input = challenge({ first: { type: 'string' }, second: { type: 'string' } });
  assert.throws(() => forms.validateResponses(input, accepted({ first: '界'.repeat(3000), second: '界'.repeat(3000) })), { code: 'INVALID_ELICITATION_RESPONSE' });
});

test('private continuation includes validated schema and responses without altering opaque state', () => {
  const input = challenge(), response = accepted({ approval_choice: 'ALLOW_ONCE' }), result = forms.continuation(input, response);
  assert.equal(result.requestState, input.requestState); assert.deepEqual(result.inputResponses, response);
  assert.deepEqual(forms.validateContinuation(result), result);
  assert.deepEqual(forms.validateContinuation({ ...forms.normalizeInputRequired(input), inputResponses: response }), result);
  assert.throws(() => forms.validateContinuation({ requestState: input.requestState, inputResponses: response }), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  assert.throws(() => forms.validateContinuation({ ...result, arbitrary: 'field' }), { code: 'INVALID_ELICITATION_RESPONSE' });
  assert.throws(() => forms.validateContinuation({ ...result, resultType: 'complete' }), { code: 'INVALID_ELICITATION_RESPONSE' });
});

test('private continuation validates accumulated explicit answers without expanding current public forms', () => {
  const request = { method: 'elicitation/create', params: { mode: 'form', message: 'Review.', requestedSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] } } };
  const value = { requestState: 'newest-opaque-state', inputRequests: {}, inputResponses: {} };
  for (let index = 0; index < forms.LIMITS.continuationForms; index++) {
    value.inputRequests['form_' + index] = structuredClone(request);
    value.inputResponses['form_' + index] = { action: 'accept', content: { approved: index % 2 === 0 } };
  }
  const checked = forms.validateContinuation(value);
  assert.equal(Object.keys(checked.inputRequests).length, 64);
  assert.deepEqual(checked.inputResponses, value.inputResponses);
  assert.equal(checked.requestState, value.requestState);
  assert.throws(() => forms.normalizeInputRequired({ resultType: 'input_required', ...value }), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  assert.throws(() => forms.publicForms({ resultType: 'input_required', ...value }), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  const missing = structuredClone(value); delete missing.inputResponses.form_0;
  assert.throws(() => forms.validateContinuation(missing), { code: 'INVALID_ELICITATION_RESPONSE' });
  const invalid = structuredClone(value); invalid.inputResponses.form_0.content.approved = 'true';
  assert.throws(() => forms.validateContinuation(invalid), { code: 'INVALID_ELICITATION_RESPONSE' });
  const excess = structuredClone(value); excess.inputRequests.form_64 = request; excess.inputResponses.form_64 = { action: 'cancel' };
  assert.throws(() => forms.validateContinuation(excess), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  const oversized = structuredClone(value); oversized.requestState = 's'.repeat(16000);
  assert.throws(() => forms.validateContinuation(oversized), { code: 'MCP_ELICITATION_UNSUPPORTED' });
});
