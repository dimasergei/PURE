'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const mcp = require('../lib/studio-mcp'), forms = require('../lib/studio-elicitation');
const endpoint = 'https://gmailmcp.googleapis.com/mcp/v1', config = { endpoint, access_token: 'synthetic-google-token' };
const args = { subject: 'Synthetic fixture only', body: 'No mail is sent by this test.', to: ['fixture@example.test'] };
function inputRequired(state = 'opaque-request-binding') {
  return { resultType: 'input_required', requestState: state, inputRequests: { approval_choice: { method: 'elicitation/create', params: { mode: 'form', message: 'Review the synthetic action.', requestedSchema: { type: 'object', properties: { approval_choice: { type: 'string', enum: ['ALLOW_ONCE', 'ALLOW_TOOL_ALWAYS', 'DENY_ONCE'], enumNames: ['Allow once', 'Always allow tool', 'Do not allow'] } }, required: ['approval_choice'] } } } } };
}
const complete = { resultType: 'complete', content: [{ type: 'text', text: 'Synthetic completion.' }], structuredContent: { id: 'fixture-result' }, isError: false };
function fixture({ result = complete, error, sse = false, wrongId = false, listPages, httpStatus = 200, discover } = {}) {
  const calls = []; let callNumber = 0, listNumber = 0;
  return { calls, async request(url, options) {
    assert.equal(url, endpoint); assert.equal(options.method, 'POST');
    const body = JSON.parse(options.body); calls.push({ body, options });
    assert.equal(body.jsonrpc, '2.0'); assert.equal(options.headers.Authorization, 'Bearer synthetic-google-token');
    assert.equal(options.headers['MCP-Protocol-Version'], '2026-07-28'); assert.equal(options.headers['Mcp-Session-Id'], undefined);
    let value;
    if (body.method === 'server/discover') { assert.deepEqual(body.params, {}); value = discover ?? { _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'Gmail', version: 'fixture' } } }; }
    else if (body.method === 'tools/list') value = listPages?.[listNumber++] || { tools: [{ name: 'list_labels', description: 'List labels.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }, { name: 'send_message', description: 'Send a message.', inputSchema: { type: 'object', properties: { subject: { type: 'string' } } } }] };
    else { assert.equal(body.method, 'tools/call'); value = typeof result === 'function' ? result(body.params, callNumber++) : result; }
    if (body.method !== 'server/discover') assert.deepEqual(body.params._meta, { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'PURE Studio', version: '1.0.0' }, 'io.modelcontextprotocol/clientCapabilities': { elicitation: { form: {} } } });
    const payload = { jsonrpc: '2.0', id: wrongId ? 'wrong-id' : body.id, ...(error && body.method === 'tools/call' ? { error } : { result: value }) };
    return { status: httpStatus, headers: { 'content-type': sse ? 'text/event-stream' : 'application/json', 'mcp-session-id': 'ignored-stateless-session', 'www-authenticate': 'Bearer resource_metadata="https://gmailmcp.googleapis.com/.well-known/oauth-protected-resource"' }, text: sse ? 'event: message\ndata: ' + JSON.stringify(payload) + '\n\n' : JSON.stringify(payload) };
  } };
}

test('Gmail full endpoint uses stateless discovery and per-request form capability for JSON and SSE', async () => {
  for (const sse of [false, true]) {
    const transport = fixture({ sse }), listed = await mcp.listTools(config, transport);
    assert.deepEqual(listed.server, { name: 'Gmail', version: 'fixture' }); assert.equal(listed.tools.length, 2);
    assert.equal(listed.tools[0].read_only, true); assert.equal(listed.tools[1].read_only, false);
    assert.deepEqual(transport.calls.map(call => call.body.method), ['server/discover', 'tools/list']);
    const result = await mcp.callTool(config, 'send_message', args, transport);
    assert.deepEqual(result, { content: complete.content, structuredContent: complete.structuredContent, isError: false });
    assert.deepEqual(transport.calls.map(call => call.body.method), ['server/discover', 'tools/list', 'server/discover', 'tools/call']);
  }
});

test('input_required suspends immediately without sending an acceptance or retry', async () => {
  const transport = fixture({ result: inputRequired() }), result = await mcp.callTool(config, 'send_message', args, transport);
  assert.equal(result.resultType, 'input_required'); assert.equal(result.requestState, 'opaque-request-binding');
  assert.deepEqual(transport.calls.map(call => call.body.method), ['server/discover', 'tools/call']);
  const request = transport.calls[1].body.params;
  assert.deepEqual(request.arguments, args); assert.equal(request.name, 'send_message');
  assert.equal(Object.hasOwn(request, 'inputResponses'), false); assert.equal(Object.hasOwn(request, 'requestState'), false);
});

test('an explicit validated decision resumes identical arguments with top-level opaque request state', async () => {
  const challenge = forms.normalizeInputRequired(inputRequired(' {"binding":"keep exact whitespace"} '));
  const inputResponses = { approval_choice: { action: 'accept', content: { approval_choice: 'ALLOW_ONCE' } } };
  const transport = fixture(), mcpContinuation = { ...challenge, inputResponses };
  await mcp.callTool(config, 'send_message', args, { ...transport, mcpContinuation });
  const request = transport.calls[1].body.params;
  assert.equal(request.name, 'send_message'); assert.deepEqual(request.arguments, args);
  assert.equal(request.requestState, challenge.requestState); assert.deepEqual(request.inputResponses, inputResponses);
  assert.equal(request._meta.inputResponses, undefined); assert.equal(request._meta.requestState, undefined);
  assert.equal(request.inputRequests, undefined); assert.equal(request.resultType, undefined);
});

test('decline, cancel and an explicit negative enum choice preserve provider error results', async () => {
  for (const decision of [{ action: 'decline' }, { action: 'cancel' }, { action: 'accept', content: { approval_choice: 'DENY_ONCE' } }]) {
    const transport = fixture({ result: { resultType: 'complete', isError: true, content: [{ type: 'text', text: 'Action canceled by the user.' }], _meta: { 'google.com/error': { reason: 'UserDeniedAction' } } } });
    const result = await mcp.callTool(config, 'send_message', args, { ...transport, mcpContinuation: forms.continuation(inputRequired(), { approval_choice: decision }) });
    assert.equal(result.isError, true); assert.match(result.content[0].text, /canceled/);
    assert.deepEqual(transport.calls[1].body.params.inputResponses.approval_choice, decision);
    assert.equal(transport.calls.filter(call => call.body.method === 'tools/call').length, 1);
  }
});

test('a subsequent provider challenge becomes a new pause rather than reusing a past approval', async () => {
  const transport = fixture({ result: inputRequired('second-binding') });
  const result = await mcp.callTool(config, 'send_message', args, { ...transport, mcpContinuation: forms.continuation(inputRequired('first-binding'), { approval_choice: { action: 'accept', content: { approval_choice: 'ALLOW_ONCE' } } }) });
  assert.equal(result.requestState, 'second-binding'); assert.equal(result.resultType, 'input_required');
  assert.equal(transport.calls[1].body.params.requestState, 'first-binding'); assert.equal(transport.calls.length, 2);
});

test('a later distinct-ID challenge retains previous explicit answers and uses the latest opaque state', async () => {
  const first = inputRequired('first-stage-state'), second = inputRequired('second-stage-state');
  second.inputRequests.send_confirmation = second.inputRequests.approval_choice;
  delete second.inputRequests.approval_choice;
  const transport = fixture({ result: (_, stage) => stage === 0 ? first : stage === 1 ? second : complete });
  const initial = await mcp.callTool(config, 'send_message', args, transport);
  const firstAnswer = { approval_choice: { action: 'accept', content: { approval_choice: 'ALLOW_ONCE' } } };
  const previous = forms.continuation(initial, firstAnswer);
  const next = await mcp.callTool(config, 'send_message', args, { ...transport, mcpContinuation: previous });
  assert.deepEqual(Object.keys(next.inputRequests), ['send_confirmation']);
  assert.equal(transport.calls.filter(call => call.body.method === 'tools/call').length, 2, 'A second challenge still requires a fresh owner decision');
  const currentAnswer = forms.validateResponses(next, { send_confirmation: { action: 'accept', content: { approval_choice: 'DENY_ONCE' } } });
  const merged = forms.validateContinuation({ requestState: next.requestState, inputRequests: { ...previous.inputRequests, ...next.inputRequests }, inputResponses: { ...previous.inputResponses, ...currentAnswer } });
  await mcp.callTool(config, 'send_message', args, { ...transport, mcpContinuation: merged });
  const request = transport.calls.filter(call => call.body.method === 'tools/call').at(-1).body.params;
  assert.equal(request.requestState, 'second-stage-state');
  assert.deepEqual(request.inputResponses, { ...firstAnswer, ...currentAnswer });
  assert.deepEqual(request.arguments, args); assert.equal(request.name, 'send_message');
  assert.equal(request.inputRequests, undefined, 'Private validation schemas never become tool parameters');
});

test('invalid or absent user responses never reach the provider and model arguments are not continuations', async () => {
  for (const mcpContinuation of [{ requestState: 'opaque', inputResponses: {} }, { ...inputRequired(), inputResponses: {} }, { ...inputRequired(), inputResponses: { approval_choice: { action: 'accept', content: { approval_choice: 'UNKNOWN_CHOICE' } } } }]) {
    const transport = fixture(); await assert.rejects(mcp.callTool(config, 'send_message', args, { ...transport, mcpContinuation }), error => error.effect_not_started === true); assert.equal(transport.calls.length, 0);
  }
  const transport = fixture({ result: inputRequired() }), supplied = { ...args, requestState: 'model-supplied', inputResponses: { approval_choice: { action: 'accept' } } };
  await mcp.callTool(config, 'send_message', supplied, transport);
  assert.deepEqual(transport.calls[1].body.params.arguments, supplied);
  assert.equal(transport.calls[1].body.params.requestState, undefined); assert.equal(transport.calls[1].body.params.inputResponses, undefined);
});

test('unsupported challenge modes or schemas fail closed without a second tool call', async () => {
  for (const mutate of [value => { value.inputRequests.approval_choice.params.mode = 'url'; }, value => { value.inputRequests.approval_choice.params.requestedSchema.properties.approval_choice.pattern = '.*'; }, value => { value.requestState = null; }]) {
    const challenge = inputRequired(); mutate(challenge); const transport = fixture({ result: challenge });
    await assert.rejects(mcp.callTool(config, 'send_message', args, transport), error => error.code === 'MCP_ELICITATION_UNSUPPORTED' && error.effect_not_started === true);
    assert.equal(transport.calls.filter(call => call.body.method === 'tools/call').length, 1);
  }
});

test('Google completion and RPC failures remain truthful, bounded and never retry a write', async () => {
  const missing = fixture({ error: { code: -32021, message: 'private raw capability message', data: { requiredCapabilities: { elicitation: { form: {} } } } } });
  await assert.rejects(mcp.callTool(config, 'send_message', args, missing), error => error.code === 'MCP_ELICITATION_REQUIRED' && error.effect_not_started === true && !error.message.includes('private raw'));
  assert.equal(missing.calls.filter(call => call.body.method === 'tools/call').length, 1);
  for (const options of [{ wrongId: true }, { discover: {} }, { result: { content: [] } }, { result: { resultType: 'unknown', content: [] } }]) await assert.rejects(mcp.callTool(config, 'send_message', args, fixture(options)), { code: 'MCP_INVALID_RESPONSE' });
  for (const httpStatus of [401, 403]) await assert.rejects(mcp.listTools(config, fixture({ httpStatus })), error => error.code === 'CONNECTION_AUTH_REQUIRED' && error.authenticate.includes('resource_metadata'));
  const blocked = fixture({ result: { resultType: 'complete', isError: true, content: [{ type: 'text', text: 'Administrator policy blocks this action.' }] } });
  assert.equal((await mcp.callTool(config, 'send_message', args, blocked)).isError, true);
});

test('Google tool discovery retains paging, schema sanitization and the existing tool cap', async () => {
  const read = name => ({ name, inputSchema: { type: 'object', properties: { id: { type: 'string' } } }, annotations: { readOnlyHint: true } });
  const transport = fixture({ listPages: [{ tools: [read('first')], nextCursor: 'page-2' }, { tools: [read('first'), read('second')] }] });
  const result = await mcp.listTools(config, transport); assert.deepEqual(result.tools.map(row => row.name), ['first', 'second']);
  assert.equal(transport.calls[2].body.params.cursor, 'page-2');
  const tooMany = fixture({ listPages: [{ tools: Array.from({ length: 501 }, (_, i) => read('read_' + i)) }] });
  await assert.rejects(mcp.listTools(config, tooMany), { code: 'MCP_TOOL_LIMIT' });
});

test('new protocol and continuations are restricted to the exact Google Gmail full endpoint', async () => {
  assert.equal(mcp.googleGmailEndpoint(endpoint), true); assert.equal(mcp.googleGmailEndpoint(endpoint + '/'), true);
  for (const url of ['https://gmailmcp.googleapis.com/mcp/v1self', 'https://gmailmcp.googleapis.com/mcp/v1?token=value', 'https://gmailmcp.googleapis.com.evil.example.com/mcp/v1', 'https://user:password@gmailmcp.googleapis.com/mcp/v1', 'http://gmailmcp.googleapis.com/mcp/v1', 'https://mcp.stripe.com/']) assert.equal(mcp.googleGmailEndpoint(url), false);
  let calls = 0;
  await assert.rejects(mcp.callTool({ endpoint: 'https://mcp.stripe.com/' }, 'read', {}, { request: async () => { calls++; }, mcpContinuation: forms.continuation(inputRequired(), { approval_choice: { action: 'cancel' } }) }), { code: 'MCP_ELICITATION_UNSUPPORTED' });
  assert.equal(calls, 0);
});
