'use strict';
const { randomUUID } = require('node:crypto');
const network = require('./studio-network');
const elicitation = require('./studio-elicitation');
const PROTOCOL = '2025-11-25';
const GOOGLE_PROTOCOL = '2026-07-28';
const SUPPORTED = new Set([PROTOCOL, '2025-06-18', '2025-03-26', '2026-07-28']);
const NAME = /^[A-Za-z0-9_.:/-]{1,160}$/;

function googleGmailEndpoint(value) {
  try { const url = new URL(value); return url.origin === 'https://gmailmcp.googleapis.com' && /^\/mcp\/v1\/?$/.test(url.pathname) && !url.search && !url.hash && !url.username && !url.password; }
  catch { return false; }
}
function googleMeta() {
  return { 'io.modelcontextprotocol/protocolVersion': GOOGLE_PROTOCOL,
    'io.modelcontextprotocol/clientInfo': { name: 'PURE Studio', version: '1.0.0' },
    'io.modelcontextprotocol/clientCapabilities': { elicitation: { form: {} } } };
}

function messages(text, type) {
  if (/text\/event-stream/i.test(type || '')) {
    return text.replace(/\r\n/g, '\n').split('\n\n').filter(Boolean).flatMap(frame => {
      const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /, '')).join('\n');
      if (!data || data === '[DONE]') return [];
      try { return [JSON.parse(data)]; } catch { return []; }
    });
  }
  try { return [JSON.parse(text)]; } catch { return []; }
}
function safeTool(row) {
  if (!row || !NAME.test(row.name || '') || !row.inputSchema || row.inputSchema.type !== 'object') return null;
  const schema = JSON.stringify(row.inputSchema);
  if (schema.length > 20000) return null;
  return { name: row.name, title: String(row.title || row.name).slice(0, 160),
    description: String(row.description || '').slice(0, 1600), input_schema: JSON.parse(schema),
    read_only: row.annotations?.readOnlyHint === true, destructive: row.annotations?.destructiveHint !== false,
    idempotent: row.annotations?.idempotentHint === true };
}
function errorFor(response) {
  if ([401, 403].includes(response.status)) {
    const error = network.problem('CONNECTION_AUTH_REQUIRED', 'Reconnect or authorize this account.', 409);
    error.authenticate = String(response.headers['www-authenticate'] || '').slice(0, 4096); throw error;
  }
  if (response.status < 200 || response.status >= 300) throw network.problem('MCP_UNAVAILABLE', 'The tool service could not complete this request.', 502);
}
async function googleSession(config, task, deps) {
  const request = deps.request || network.request;
  async function rpc(method, params = {}) {
    const id = randomUUID(), body = JSON.stringify({ jsonrpc: '2.0', id, method,
      params: method === 'server/discover' ? {} : { ...params, _meta: googleMeta() } });
    const response = await request(config.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'MCP-Protocol-Version': GOOGLE_PROTOCOL,
        ...(config.access_token ? { Authorization: 'Bearer ' + config.access_token } : {}) },
      accept: 'application/json, text/event-stream', body, signal: deps.signal,
      timeoutMs: method === 'tools/call' ? 90000 : 20000, maxBytes: 2097152,
      completeWhen: (text, headers) => messages(text, headers['content-type']).some(row => row?.id === id && (Object.hasOwn(row, 'result') || row.error))
    }, deps);
    errorFor(response);
    if (!/(?:application\/json|text\/event-stream)/i.test(response.headers['content-type'] || '')) throw network.problem('MCP_INVALID_RESPONSE', 'The tool service returned an unsupported response format.', 502);
    const value = messages(response.text, response.headers['content-type']).find(row => row?.id === id);
    if (!value || value.jsonrpc !== '2.0' || (!Object.hasOwn(value, 'result') && !value.error)) throw network.problem('MCP_INVALID_RESPONSE', 'The tool service returned an invalid response.', 502);
    if (value.error) {
      if (value.error.code === -32021) throw Object.assign(network.problem('MCP_ELICITATION_REQUIRED', 'Google requires a supported user approval for this action. No approval was submitted.', 409), { effect_not_started: true });
      throw network.problem('MCP_TOOL_ERROR', 'The tool service rejected the request. Check the tool arguments or account permissions.', 502);
    }
    return value.result;
  }
  // Google Workspace 2026-07-28 is stateless: no initialize notification,
  // session header, open approval stream, or DELETE session request.
  let serverInfo;
  try {
    const discovered = await rpc('server/discover');
    serverInfo = discovered?._meta?.['io.modelcontextprotocol/serverInfo'];
    if (!serverInfo || typeof serverInfo !== 'object' || Array.isArray(serverInfo)) throw network.problem('MCP_INVALID_RESPONSE', 'Google did not return its server information.', 502);
  } catch (error) { error.effect_not_started = true; throw error; }
  return task(rpc, { serverInfo });
}
async function session(config, task, deps = {}) {
  network.publicUrl(config.endpoint);
  if (config.access_token !== undefined && (typeof config.access_token !== 'string' || !/^[\x21-\x7e]{1,16000}$/.test(config.access_token))) throw network.problem('CONNECTION_AUTH_REQUIRED', 'Reconnect this account with a valid token.', 409);
  if (googleGmailEndpoint(config.endpoint)) return googleSession(config, task, deps);
  let sessionId = null, protocol = PROTOCOL;
  const request = deps.request || network.request;
  const headers = () => ({ 'Content-Type': 'application/json',
    ...(config.access_token ? { Authorization: 'Bearer ' + config.access_token } : {}),
    ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}), 'MCP-Protocol-Version': protocol });
  async function rpc(method, params, notification = false) {
    const id = notification ? undefined : randomUUID();
    const body = JSON.stringify({ jsonrpc: '2.0', ...(id ? { id } : {}), method, ...(params ? { params } : {}) });
    const response = await request(config.endpoint, {
      method: 'POST', headers: headers(), accept: 'application/json, text/event-stream', body,
      signal: deps.signal, timeoutMs: method === 'tools/call' ? 90000 : 20000, maxBytes: 2097152,
      completeWhen: (text, responseHeaders) => id && messages(text, responseHeaders['content-type']).some(row => row?.id === id && (Object.hasOwn(row, 'result') || row.error))
    }, deps);
    errorFor(response);
    const nextSession = response.headers['mcp-session-id'];
    if (typeof nextSession === 'string' && /^[\x21-\x7e]{1,512}$/.test(nextSession)) sessionId = nextSession;
    if (notification) return null;
    if (!/(?:application\/json|text\/event-stream)/i.test(response.headers['content-type'] || '')) throw network.problem('MCP_INVALID_RESPONSE', 'The tool service returned an unsupported response format.', 502);
    const value = messages(response.text, response.headers['content-type']).find(row => row?.id === id);
    if (!value || value.jsonrpc !== '2.0') throw network.problem('MCP_INVALID_RESPONSE', 'The tool service returned an invalid response.', 502);
    if (value.error) throw network.problem('MCP_TOOL_ERROR', 'The tool service rejected the request. Check the tool arguments or account permissions.', 502);
    return value.result;
  }
  try {
    const initialized = await rpc('initialize', { protocolVersion: PROTOCOL,
      capabilities: {}, clientInfo: { name: 'PURE Studio', version: '1.0.0' } });
    if (!SUPPORTED.has(initialized?.protocolVersion)) throw network.problem('MCP_VERSION_UNSUPPORTED', 'This service uses an unsupported MCP version.', 409);
    protocol = initialized.protocolVersion;
    await rpc('notifications/initialized', undefined, true);
    return await task(rpc, initialized);
  } finally {
    if (sessionId && !deps.signal?.aborted) {
      await request(config.endpoint, { method: 'DELETE', headers: headers(), timeoutMs: 5000, maxBytes: 65536, signal: deps.signal }, deps).catch(() => {});
    }
  }
}
async function listTools(config, deps = {}) {
  return session(config, async (rpc, initialized) => {
    const tools = [], seen = new Set(); let cursor;
    for (let page = 0; page < 10; page++) {
      const response = await rpc('tools/list', cursor ? { cursor } : {});
      if (!Array.isArray(response?.tools)) throw network.problem('MCP_INVALID_RESPONSE', 'This service did not return a tool list.', 502);
      for (const row of response.tools) { const tool = safeTool(row); if (tool && !seen.has(tool.name)) { seen.add(tool.name); tools.push(tool); } }
      if (tools.length > 500) throw network.problem('MCP_TOOL_LIMIT', 'This connection exposes more than 500 tools. Use a narrower endpoint.', 409);
      if (!response.nextCursor) return { tools, server: { name: String(initialized.serverInfo?.name || '').slice(0, 120), version: String(initialized.serverInfo?.version || '').slice(0, 80) } };
      if (typeof response.nextCursor !== 'string' || response.nextCursor === cursor) break;
      cursor = response.nextCursor;
    }
    throw network.problem('MCP_TOOL_LIMIT', 'The tool list could not be fully loaded.', 409);
  }, deps);
}
async function callTool(config, name, args, deps = {}) {
  if (!NAME.test(name || '') || !args || typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > 65536) {
    throw network.problem('INVALID_TOOL_ARGUMENTS', 'Provide a valid tool name and arguments.');
  }
  const google = googleGmailEndpoint(config.endpoint);
  if (deps.mcpContinuation !== undefined && !google) throw network.problem('MCP_ELICITATION_UNSUPPORTED', 'This connection does not support a saved form continuation.', 409);
  let continuation = null;
  try { if (deps.mcpContinuation !== undefined) continuation = elicitation.validateContinuation(deps.mcpContinuation); }
  catch (error) { error.effect_not_started = true; throw error; }
  return session(config, async rpc => {
    const result = await rpc('tools/call', { name, arguments: args,
      ...(continuation ? { requestState: continuation.requestState, inputResponses: continuation.inputResponses } : {}) });
    if (result?.resultType === 'input_required') {
      if (!google) throw network.problem('MCP_ELICITATION_UNSUPPORTED', 'This connection requested an approval protocol that Studio does not support.', 409);
      try { return elicitation.normalizeInputRequired(result); }
      catch (error) { error.effect_not_started = true; throw error; }
    }
    if (google && result?.resultType !== 'complete') throw network.problem('MCP_INVALID_RESPONSE', 'Google did not return a complete tool result or an approval request.', 502);
    if (!result || (!Array.isArray(result.content) && !Object.hasOwn(result, 'structuredContent'))) throw network.problem('MCP_INVALID_RESPONSE', 'The tool returned an invalid result.', 502);
    const content = (result.content || []).slice(0, 40).map(block => {
      if (block?.type === 'text') return { type: 'text', text: String(block.text || '').slice(0, 48000) };
      if (block?.type === 'resource_link') return { type: 'resource_link', name: String(block.name || '').slice(0, 200), uri: String(block.uri || '').slice(0, 4096), mimeType: String(block.mimeType || '').slice(0, 160) };
      // Binary content is explicitly reported, never silently sent to a text model.
      return { type: 'text', text: '[The service returned ' + String(block?.type || 'unsupported').slice(0, 40) + ' content. Use its download or text tool to inspect it.]' };
    });
    const structured = JSON.stringify(result.structuredContent ?? null);
    return { content, ...(structured.length <= 60000 ? { structuredContent: result.structuredContent ?? null } : { structured_truncated: true }), isError: result.isError === true };
  }, deps);
}
module.exports = { PROTOCOL, GOOGLE_PROTOCOL, googleGmailEndpoint, messages, safeTool, listTools, callTool, session };
