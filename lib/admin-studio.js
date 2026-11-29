'use strict';

const { assertAdmin, ownerHash } = require('./admin-auth');
const provider = require('./studio-provider');
const ORIGIN = 'https://openrouter.ai';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MODEL = /^[A-Za-z0-9~][A-Za-z0-9._~:/@+\-]{0,199}$/;
const FOCUSES = new Set(['general', 'suppliers', 'logistics', 'fulfillment', 'strategy']);
const SAFE_ERROR = Symbol('studio-error');
const FAILURE_CODES = new Set(['STOPPED', 'PROVIDER_TIMEOUT', 'OUTPUT_LIMIT', 'MODEL_REQUEST_REJECTED', 'PROVIDER_AUTH',
  'PROVIDER_CREDITS', 'PROVIDER_ACCESS', 'MODEL_UNAVAILABLE', 'CONTEXT_TOO_LARGE', 'PROVIDER_RATE_LIMIT',
  'PROVIDER_UNAVAILABLE', 'PROVIDER_RESPONSE', 'STREAM_INTERRUPTED', 'RESPONSE_FILTERED', 'UNSUPPORTED_OUTPUT',
  'EMPTY_RESPONSE', 'STORAGE_UNAVAILABLE', 'LEASE_EXPIRED']);
const LIMITS = Object.freeze({ title: 120, focus: 32, context: 12000, message: 16000,
  assistant: 64000, assistant_bytes: 64000, model: 200, threads: 100, messages: 200, history_bytes: 262144 });
const SYSTEM = 'You are PURE Studio, a private planning assistant for the business owner. Help with brainstorming, strategy, suppliers, logistics, and fulfillment. Use only the conversation and saved context supplied by the owner. You have no access to live business records and no ability to send messages, modify orders or inventory, make payments, or perform external actions. Give useful analysis and editable drafts. State assumptions and ask for missing information; never claim an action has been performed.';

function fail(status, code, message, retryable = false) {
  const error = new Error(message); Object.assign(error, { status, code, retryable, [SAFE_ERROR]: true }); throw error;
}
function clean(value, maximum = 200) { return typeof value === 'string' ? [...value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')].slice(0, maximum).join('') : ''; }
function integer(value, maximum = 1e9) { return Number.isSafeInteger(value) && value >= 0 && value <= maximum ? value : null; }
function apiKey(env) {
  const key = typeof env.OPENROUTER_API_KEY === 'string' ? env.OPENROUTER_API_KEY.trim() : '';
  return key && key.length <= 4096 && !/\s/.test(key) ? key : '';
}
function publicError(error) {
  return error?.[SAFE_ERROR] || error?.studioSafe ? { code: error.code, message: error.message, retryable: error.retryable === true }
    : { code: 'UNAVAILABLE', message: 'Studio is temporarily unavailable. Please try again.', retryable: true };
}
function upstreamError(status) {
  const errors = {
    400: ['MODEL_REQUEST_REJECTED', 'This model rejected the request. Choose another model, shorten the saved context, or start a new conversation.', false],
    401: ['PROVIDER_AUTH', 'OpenRouter did not accept the server API key. Update the configured key and try again.', false],
    402: ['PROVIDER_CREDITS', 'OpenRouter needs available credit or a higher key spending limit before it can generate a reply.', false],
    403: ['PROVIDER_ACCESS', 'This request is not permitted by the OpenRouter key or provider policy. Choose another available model.', false],
    404: ['MODEL_UNAVAILABLE', 'This model is no longer available. Refresh the model list and choose another model.', false],
    408: ['PROVIDER_TIMEOUT', 'The model timed out. Retry with a new request or choose another model.', true],
    413: ['CONTEXT_TOO_LARGE', 'This conversation is too large for the selected model. Choose a larger context window or start a new conversation.', false],
    422: ['MODEL_REQUEST_REJECTED', 'The model could not process this request. Choose another model or shorten the conversation.', false],
    429: ['PROVIDER_RATE_LIMIT', 'OpenRouter or the selected model is busy or rate limited. Wait briefly, then retry.', true]
  };
  const [code, message, retryable] = errors[status] || ['PROVIDER_UNAVAILABLE', 'OpenRouter could not complete the request. Please try again or choose another model.', true];
  fail([400, 402, 403, 404, 413, 422, 429].includes(status) ? status : 502, code, message, retryable);
}
async function storage(db, name, args) {
  const result = await db.rpc('pure_admin_studio_' + name, args);
  if (result.error) {
    if (result.error.code === '54000' && result.error.message === 'Conversation limit reached') fail(409, 'CONVERSATION_LIMIT', 'Studio has reached its conversation limit. Save any notes you need, then delete an old conversation before creating another.');
    const errors = {
      '42501': [403, 'ACCESS_DENIED', 'Only the signed-in ADMIN owner can use Studio.'],
      P0002: [404, 'THREAD_NOT_FOUND', 'This conversation is unavailable. Refresh the conversation list.'],
      '40001': [409, 'CONFLICT', 'This conversation changed or has a reply in progress. Refresh it before trying again.'],
      '23505': [409, 'REQUEST_CONFLICT', 'This request ID was already used. Refresh the conversation before retrying.'],
      '22023': [400, 'INVALID_REQUEST', 'Check the conversation details and try again.'],
      '22P02': [400, 'INVALID_REQUEST', 'Choose a valid conversation.'],
      '54000': [409, 'THREAD_LIMIT', 'This conversation has reached its history limit. Start a new conversation and copy over the context you need.']
    };
    const [status, code, message] = errors[result.error.code] || [503, 'STORAGE_UNAVAILABLE', 'Conversation storage is temporarily unavailable. Refresh before retrying.'];
    fail(status, code, message, status === 503);
  }
  return result.data;
}
function usage(value) {
  const result = {};
  for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens']) if (integer(value?.[key]) !== null) result[key] = value[key];
  if (typeof value?.cost === 'number' && Number.isFinite(value.cost) && value.cost >= 0 && value.cost <= 1e6) result.cost = value.cost;
  return result;
}
function publicThread(value, includeMessages = true) {
  if (!value || !UUID.test(value.id) || !Number.isSafeInteger(value.version) || value.version < 1) fail(503, 'STORAGE_UNAVAILABLE', 'Conversation storage is temporarily unavailable.', true);
  const result = { id: value.id, title: clean(value.title, LIMITS.title), focus: FOCUSES.has(value.focus) ? value.focus : 'general',
    model: clean(value.model, LIMITS.model), context: clean(value.context, LIMITS.context), version: value.version,
    active_request: UUID.test(value.active_request || '') ? value.active_request : null,
    active_run_id: UUID.test(value.active_run_id || '') ? value.active_run_id : null,
    project_id: UUID.test(value.project_id || '') ? value.project_id : null,
    history_version: value.history_version === 2 ? 2 : 1,
    lease_expires_at: typeof value.lease_expires_at === 'string' ? value.lease_expires_at : null,
    created_at: typeof value.created_at === 'string' ? value.created_at : null,
    updated_at: typeof value.updated_at === 'string' ? value.updated_at : null };
  if (includeMessages) result.messages = (Array.isArray(value.messages) ? value.messages : []).filter(row => ['user', 'assistant'].includes(row?.role)).map(row => ({
    ...(UUID.test(row.id || '') ? { id: row.id } : {}), role: row.role, content: clean(row.content, 64000),
    request_id: UUID.test(row.request_id || '') ? row.request_id : null,
    model: clean(row.model, LIMITS.model), status: ['completed', 'failed', 'stopped', 'pending'].includes(row.status) ? row.status : 'completed',
    created_at: typeof row.created_at === 'string' ? row.created_at : null, usage: usage(row.usage),
    ...(row.reason === 'lease_expired' ? { reason: 'lease_expired' } : FAILURE_CODES.has(row.usage?.studio_error) ? { reason: row.usage.studio_error } : {})
  }));
  return result;
}
function bodyFor(req, allowed) {
  if (String(req.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') fail(415, 'JSON_REQUIRED', 'Send a JSON request.');
  const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  if (Buffer.byteLength(raw) > 131072) fail(413, 'REQUEST_TOO_LARGE', 'This Studio request is too large.');
  let body; try { body = JSON.parse(raw); } catch { fail(400, 'INVALID_REQUEST', 'This Studio request is invalid.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) fail(400, 'INVALID_REQUEST', 'This Studio request contains unsupported fields.');
  return body;
}
function textField(value, maximum, label, allowEmpty = true) {
  if (typeof value !== 'string' || [...value].length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) || (!allowEmpty && !value.trim())) fail(400, 'INVALID_REQUEST', 'Check the ' + label + ' and its length.');
  return value.trim();
}
function threadIdentity(body, allowNew = false) {
  if (allowNew && body.thread_id === null && body.version === null) return;
  if (!UUID.test(body.thread_id || '') || !Number.isSafeInteger(body.version) || body.version < 1) fail(400, 'INVALID_REQUEST', 'Choose a conversation and refresh its version.');
}
async function readJson(response, maximum) {
  if (!response.body?.getReader) fail(502, 'PROVIDER_RESPONSE', 'OpenRouter returned an unreadable response.', true);
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > maximum) fail(502, 'PROVIDER_RESPONSE', 'OpenRouter returned a response that is too large.', true);
      chunks.push(Buffer.from(value));
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { fail(502, 'PROVIDER_RESPONSE', 'OpenRouter returned an invalid response.', true); }
  } finally { await reader.cancel().catch(() => {}); }
}
async function providerJson(path, deps, parentSignal, maximum = 16777216) {
  const env = deps.env || process.env, key = apiKey(env), controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, deps.providerTimeoutMs || 15000); timer.unref?.();
  parentSignal?.addEventListener('abort', abort, { once: true });
  if (parentSignal?.aborted) controller.abort();
  try {
    const response = await (deps.fetchImpl || fetch)(ORIGIN + path, {
      method: 'GET', redirect: 'error', signal: controller.signal,
      headers: { Accept: 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) }
    });
    if (!response.ok) { await response.body?.cancel().catch(() => {}); upstreamError(response.status); }
    return await readJson(response, maximum);
  } catch (error) {
    if (error?.[SAFE_ERROR]) throw error;
    fail(502, controller.signal.aborted ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE',
      controller.signal.aborted ? 'OpenRouter took too long to respond. Please try again.' : 'OpenRouter could not be reached. Please try again.', true);
  } finally { clearTimeout(timer); parentSignal?.removeEventListener('abort', abort); }
}
function price(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? String(value).slice(0, 40) : null;
}
function modelRecord(row) {
  if (!row || typeof row.id !== 'string' || !MODEL.test(row.id)) return null;
  const architecture = row.architecture || {};
  const inputs = Array.isArray(architecture.input_modalities) ? architecture.input_modalities : typeof architecture.modality === 'string' ? architecture.modality.split('->')[0].split('+') : [];
  const outputs = Array.isArray(architecture.output_modalities) ? architecture.output_modalities : typeof architecture.modality === 'string' ? (architecture.modality.split('->')[1] || '').split('+') : [];
  if ((inputs.length && !inputs.includes('text')) || (outputs.length && !outputs.includes('text')) ||
      (Array.isArray(row.endpoints) && !row.endpoints.includes('/api/v1/chat/completions'))) return null;
  const normalized = provider.normalizeModel(row);
  return { id: row.id, name: clean(row.name || row.id, 200), description: clean(row.description, 1600), provider: clean(row.id.split('/')[0], 100),
    free_eligible: normalized?.free === true, cost_kind: normalized?.free === true ? 'free' : 'paid',
    context_length: integer(row.context_length, 1e8),
    architecture: { input_modalities: inputs.filter(value => typeof value === 'string').map(value => clean(value, 32)).slice(0, 16),
      output_modalities: outputs.filter(value => typeof value === 'string').map(value => clean(value, 32)).slice(0, 16) },
    pricing: { prompt: price(row.pricing?.prompt), completion: price(row.pricing?.completion),
      request: price(row.pricing?.request), input_cache_read: price(row.pricing?.input_cache_read),
      dynamic: Number(row.pricing?.prompt) === -1 || Number(row.pricing?.completion) === -1 },
    top_provider: { context_length: integer(row.top_provider?.context_length, 1e8), max_completion_tokens: integer(row.top_provider?.max_completion_tokens, 1e8),
      is_moderated: typeof row.top_provider?.is_moderated === 'boolean' ? row.top_provider.is_moderated : null },
    supported_parameters: [...new Set((Array.isArray(row.supported_parameters) ? row.supported_parameters : []).filter(value => typeof value === 'string' && /^[a-z][a-z0-9_]{0,80}$/.test(value)))].slice(0, 100) };
}
// Official contracts: https://openrouter.ai/docs/api_reference/models and
// https://openrouter.ai/docs/api_reference/streaming. No vendor/model shortlist.
async function modelCatalog(deps, signal) {
  const configured = Boolean(apiKey(deps.env || process.env)), records = new Map(); let offset = 0;
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ output_modalities: 'text', input_modalities: 'text', endpoints: '/api/v1/chat/completions', limit: '1000', offset: String(offset) });
    const result = await providerJson('/api/v1/models' + (configured ? '/user' : '') + '?' + query, deps, signal);
    if (!Array.isArray(result?.data)) fail(502, 'PROVIDER_RESPONSE', 'OpenRouter returned an invalid model catalog.', true);
    const previous = records.size;
    for (const row of result.data) { const model = modelRecord(row); if (model) records.set(model.id, model); }
    offset += result.data.length;
    const total = integer(result.total_count, 20000);
    if ((total !== null && offset >= total) || (total === null && result.data.length < 1000)) {
      return { models: [...records.values()].sort((a, b) => a.name.localeCompare(b.name)), configured,
        catalog: configured ? 'account' : 'public', updated_at: new Date((deps.now || Date.now)()).toISOString() };
    }
    if (records.size === previous) fail(502, 'PROVIDER_RESPONSE', 'OpenRouter model pagination could not be completed. Please refresh.', true);
  }
  fail(502, 'PROVIDER_RESPONSE', 'The OpenRouter catalog exceeded its display limit. Please try again later.', true);
}
async function consumeStream(response, { signal, onText, onUsage }) {
  if (!response.body?.getReader || !/text\/event-stream/i.test(response.headers?.get('content-type') || '')) fail(502, 'PROVIDER_RESPONSE', 'The model did not return a text stream. Choose another model.', true);
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '', data = [], dataSize = 0, finished = false, finishReason = null, received = 0;
  function dispatch() {
    if (!data.length) return;
    const payload = data.join('\n').trim(); data = []; dataSize = 0;
    if (payload === '[DONE]') { finished = true; return; }
    let event; try { event = JSON.parse(payload); } catch { fail(502, 'PROVIDER_RESPONSE', 'The model returned an invalid stream. Retry with a new request.', true); }
    const choice = Array.isArray(event?.choices) ? event.choices[0] : null;
    if (event?.error || choice?.finish_reason === 'error') upstreamError(Number(event?.error?.code) || 502);
    if (typeof choice?.delta?.content === 'string' && choice.delta.content) onText(choice.delta.content);
    if (event?.usage) onUsage(usage(event.usage));
    if (typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason;
  }
  function line(value) {
    if (value.endsWith('\r')) value = value.slice(0, -1);
    if (!value) return dispatch();
    if (value.startsWith(':')) return;
    if (value.startsWith('data:')) {
      const part = value.slice(5).replace(/^ /, ''); dataSize += part.length;
      if (dataSize > 1048576) fail(502, 'PROVIDER_RESPONSE', 'The model stream contained an oversized event.', true);
      data.push(part);
    }
  }
  const abort = () => { reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    while (!finished) {
      if (signal.aborted) throw new Error('Aborted');
      const { done, value } = await reader.read();
      if (signal.aborted) throw new Error('Aborted');
      if (done) { buffer += decoder.decode(); if (buffer) line(buffer); dispatch(); break; }
      received += value.byteLength;
      if (received > 4194304) fail(502, 'PROVIDER_RESPONSE', 'The model stream exceeded its response limit.', true);
      buffer += decoder.decode(value, { stream: true });
      let index;
      while (!finished && (index = buffer.indexOf('\n')) !== -1) {
        if (signal.aborted) throw new Error('Aborted');
        line(buffer.slice(0, index)); buffer = buffer.slice(index + 1);
      }
      if (buffer.length > 1048576) fail(502, 'PROVIDER_RESPONSE', 'The model stream contained an oversized event.', true);
    }
    if (!finished) fail(502, 'STREAM_INTERRUPTED', 'The model disconnected before completing its reply. The partial reply has been saved.', true);
    if (finishReason === 'length') fail(409, 'OUTPUT_LIMIT', 'The reply reached the model output limit. Its partial answer has been saved; you can ask it to continue.', true);
    if (finishReason === 'content_filter') fail(400, 'RESPONSE_FILTERED', 'The selected provider did not complete this reply under its content policy. Try rephrasing the request.', false);
    if (finishReason === 'tool_calls' || finishReason === 'function_call') fail(502, 'UNSUPPORTED_OUTPUT', 'The model requested an external tool. Studio supports text planning only; choose another model.', false);
  } finally { signal.removeEventListener('abort', abort); await reader.cancel().catch(() => {}); }
}
function promptMessages(thread, requestId) {
  const answered = new Set(thread.messages.filter(row => row.role === 'assistant' && row.content).map(row => row.request_id));
  const history = thread.messages.filter(row => row.content && (row.role === 'assistant' || row.request_id === requestId || !row.request_id || answered.has(row.request_id)))
    .map(row => ({ role: row.role, content: row.content }));
  return [{ role: 'system', content: SYSTEM + '\nCurrent focus: ' + thread.focus + '\nSaved business context supplied by the owner:\n' + (thread.context || '(No saved context.)') }, ...history];
}
function eventStream(res) {
  res.status(200); res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, no-transform'); res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  return (name, data) => {
    if (res.writableEnded || res.destroyed) return false;
    try { res.write('event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n'); return true; } catch { return false; }
  };
}
async function chat(req, res, body, actor, db, deps) {
  threadIdentity(body);
  if (!UUID.test(body.request_id || '')) fail(400, 'INVALID_REQUEST', 'Use a unique request ID for this message.');
  const message = textField(body.message, LIMITS.message, 'message', false), modelId = textField(body.model, LIMITS.model, 'model', false);
  if (!MODEL.test(modelId)) fail(400, 'INVALID_REQUEST', 'Choose a model from the catalog.');
  const env = deps.env || process.env, key = apiKey(env);
  if (!key) fail(503, 'NOT_CONFIGURED', 'Add the server OpenRouter API key to connect Studio. Saved conversations and context are available now.');
  const threadId = body.thread_id.toLowerCase(), requestId = body.request_id.toLowerCase(), controller = new AbortController();
  let abortReason = null, started = false, emit = null, thread = null, content = '', bytes = 0, totals = {}, heartbeat;
  const abort = reason => { if (!controller.signal.aborted) { abortReason = reason; controller.abort(); } };
  const disconnected = () => { if (!res.writableEnded) abort('client'); };
  const requestAborted = () => abort('client');
  req.on?.('aborted', requestAborted); res.on?.('close', disconnected);
  deps.signal?.addEventListener('abort', requestAborted, { once: true });
  if (req.aborted || deps.signal?.aborted) abort('client');
  const timer = setTimeout(() => abort('timeout'), Math.max(1, Math.min(250000, deps.timeoutMs || 250000))); timer.unref?.();
  const finish = async status => {
    const saved = publicThread(await storage(db, 'finish_turn', { p_actor_owner_hash: actor.owner_hash, p_thread_id: threadId,
      p_request_id: requestId, p_content: content, p_model: modelId, p_status: status, p_usage: totals }));
    const answer = saved.messages.find(row => row.request_id === requestId && row.role === 'assistant');
    if (!answer || answer.status !== status) fail(409, 'LEASE_EXPIRED', 'The reply lease expired or its conversation changed. Refresh the saved history before retrying.');
    return saved;
  };
  try {
    if (controller.signal.aborted) fail(499, 'STOPPED', 'The reply was stopped.', true);
    const begin = await storage(db, 'begin_turn', { p_actor_owner_hash: actor.owner_hash, p_thread_id: threadId,
      p_expected_version: body.version, p_request_id: requestId, p_user_text: message, p_model: modelId });
    thread = publicThread(begin?.thread);
    if (begin.started !== true) {
      if (begin.status === 'running') fail(409, 'THREAD_BUSY', 'This request already has a reply in progress. Refresh the conversation to check its status.');
      emit = eventStream(res); emit('start', { thread_id: threadId, request_id: requestId, version: thread.version, replayed: true });
      if (begin.status === 'completed') emit('done', { thread, request_id: requestId, replayed: true,
        usage: thread.messages.find(row => row.request_id === requestId && row.role === 'assistant')?.usage || {} });
      else emit('error', { code: 'REQUEST_FINISHED', message: 'This request already ended. Review its saved reply, then retry with a new request.', retryable: true, request_id: requestId, thread });
      return res.end();
    }
    started = true; emit = eventStream(res);
    if (!emit('start', { thread_id: threadId, request_id: requestId, version: thread.version })) abort('client');
    heartbeat = setInterval(() => {
      if (res.writableEnded || res.destroyed) return abort('client');
      try { res.write(': heartbeat\n\n'); } catch { abort('client'); }
    }, 15000); heartbeat.unref?.();
    if (controller.signal.aborted) throw new Error('Aborted');
    const models = await provider.catalog(deps, controller.signal);
    const route = provider.selectRoute({ models, routing: { mode: body.allow_paid === true ? 'fixed_paid' : 'fixed_free',
      model_id: modelId, ...(body.allow_paid !== undefined ? { allow_paid: body.allow_paid } : {}), ...(body.budget_usd !== undefined ? { budget_usd: body.budget_usd } : {}) } });
    if (provider.estimateCost(route, promptMessages(thread, requestId)) > route.policy.budget_usd) fail(409, 'BUDGET_EXCEEDED', 'The maximum cost of this reply exceeds the budget you approved.');
    if (controller.signal.aborted) throw new Error('Aborted');
    const maximum = route.max_tokens;
    const response = await (deps.fetchImpl || fetch)(ORIGIN + '/api/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: controller.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'text/event-stream',
        'HTTP-Referer': 'https://getpurelabs.com', 'X-Title': 'PURE Studio' },
      body: JSON.stringify({ model: modelId, messages: promptMessages(thread, requestId), stream: true,
        stream_options: { include_usage: true }, max_tokens: maximum, provider: provider.providerOptions(route), plugins: provider.DISABLED_PLUGINS })
    });
    if (!response.ok) { await response.body?.cancel().catch(() => {}); upstreamError(response.status); }
    await consumeStream(response, { signal: controller.signal,
      onUsage: value => { totals = { ...totals, ...value }; },
      onText: value => {
        let text = value.replace(/\u0000/g, '\ufffd'), exceeded = false;
        if (bytes + Buffer.byteLength(text) > LIMITS.assistant_bytes) {
          exceeded = true; let kept = '', remaining = LIMITS.assistant_bytes - bytes;
          for (const character of text) { const size = Buffer.byteLength(character); if (size > remaining) break; kept += character; remaining -= size; }
          text = kept;
        }
        content += text; bytes += Buffer.byteLength(text);
        if (text && !emit('delta', { text })) abort('client');
        if (exceeded) fail(409, 'OUTPUT_LIMIT', 'The reply reached the Studio response limit. Its partial answer has been saved; you can ask it to continue.', true);
      }
    });
    if (controller.signal.aborted) throw new Error('Aborted');
    if (!content.trim()) fail(502, 'EMPTY_RESPONSE', 'The model returned no text. Try another model or a more specific request.', true);
    clearTimeout(timer);
    thread = await finish('completed');
    emit('done', { thread, request_id: requestId, replayed: false, usage: totals });
  } catch (caught) {
    if (!started) throw caught;
    let error = caught?.[SAFE_ERROR] || caught?.studioSafe ? publicError(caught) : { code: 'PROVIDER_UNAVAILABLE', message: 'The model connection failed. Any partial reply has been saved; please try again.', retryable: true };
    if (abortReason) error = abortReason === 'timeout'
      ? { code: 'PROVIDER_TIMEOUT', message: 'The reply reached the time limit. Any partial answer has been saved; you can retry or choose another model.', retryable: true }
      : { code: 'STOPPED', message: 'The reply was stopped. Any partial answer has been saved.', retryable: true };
    const status = ['STOPPED', 'PROVIDER_TIMEOUT', 'OUTPUT_LIMIT'].includes(error.code) ? 'stopped' : 'failed';
    totals = { ...totals, studio_error: error.code };
    try { thread = await finish(status); }
    catch { error = { code: 'STORAGE_UNAVAILABLE', message: 'The reply could not be confirmed in saved history. Refresh this conversation before retrying.', retryable: false }; }
    emit?.('error', { ...error, request_id: requestId, ...(thread ? { thread } : {}) });
  } finally {
    clearTimeout(timer); clearInterval(heartbeat); controller.abort();
    req.removeListener?.('aborted', requestAborted); res.removeListener?.('close', disconnected);
    deps.signal?.removeEventListener('abort', requestAborted);
    if (emit && !res.writableEnded && !res.destroyed) res.end();
  }
}

async function handle(req, res, params, deps = {}) {
  const env = deps.env || process.env;
  res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Vary', 'Cookie');
  params ||= new URL(req.url || '/', 'https://studio.internal').searchParams;
  const publicAction = params.get('studio');
  if (require('./studio-connections').PUBLIC_ACTIONS.has(publicAction)) return require('./studio-connections').handle(req,res,params,deps);
  if (require('./studio-devices').PUBLIC_ACTIONS.has(publicAction)) return require('./studio-devices').handle(req,res,params,deps);
  if (publicAction === 'worker') return require('./studio-scheduler').worker(req,res,deps);
  try {
    const actor = await assertAdmin(req, deps);
    if (actor.method !== 'session') fail(401, 'SESSION_REQUIRED', 'Sign in to your ADMIN account to use Studio.');
    if (actor.role !== 'ADMIN' || actor.actor_role !== 'ADMIN' || actor.owner_hash !== ownerHash(env) || actor.impersonating) fail(403, 'ACCESS_DENIED', 'Studio is available only in your ADMIN workspace.');
    if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); fail(405, 'METHOD_NOT_ALLOWED', 'Use GET or POST for Studio.'); }
    params ||= new URL(req.url || '/', 'https://studio.internal').searchParams;
    const action = params.get('studio');
    if (req.method === 'GET' && action === 'provider_limits') return res.status(200).json(await provider.accountLimits(deps));
    if (req.method === 'GET' && action === 'status') {
      const configured = Boolean(apiKey(env)); let connected = false, error = null;
      if (configured) {
        try {
          const value = await providerJson('/api/v1/key', deps, undefined, 65536);
          if (!value?.data || typeof value.data !== 'object' || value.data.is_management_key === true) fail(502, 'PROVIDER_AUTH', 'Configure an OpenRouter inference key to connect Studio.');
          connected = true;
        } catch (caught) { error = publicError(caught); }
      } else error = { code: 'NOT_CONFIGURED', message: 'Add the server OpenRouter API key to connect Studio. You can prepare conversations and context now.', retryable: false };
      return res.status(200).json({ configured, connected, error, limits: LIMITS, default_routing: { mode: 'auto_free' }, execution: { background: require('./studio-scheduler').configured(env) }, capabilities: {
        agent: { state: connected ? 'ready' : 'needs_connection', actions: connected ? ['run_start'] : ['connect_openrouter'] },
        free_routing: { state: connected ? 'ready' : 'needs_connection', actions: ['choose_model'], default: 'auto_free' },
        files: { state: 'ready', actions: ['upload_init'], reason: 'Private uploads, document extraction, images and downloadable artifacts.' },
        projects: { state: 'ready', actions: ['project_save','memory_save'] },
        voice: { state: 'ready', reason: 'Browser dictation and spoken replies where supported; microphone permission is required.' },
        public_web: { state: 'ready', reason: 'Public page reading and reference search. General web search uses a connected search tool or paired browser.' },
        account_connections: { state: 'needs_connection', actions: ['connection_save'], reason: 'Connect accounts with their own MCP endpoint and authorization.' },
        computer: { state: 'needs_connection', actions: ['device_pair_start'], reason: 'Install and pair the companion on your computer.' },
        scheduled_tasks: { state: require('./studio-scheduler').configured(env) ? 'ready' : 'needs_connection', actions: ['schedule_save'] },
        image_generation: { state: connected ? 'ready' : 'needs_connection', reason: 'Free image models when available; paid images require explicit task permission and a budget.' }
      } });
    }
    if (req.method === 'GET' && action === 'models') return res.status(200).json(await modelCatalog(deps));
    const db = deps.db || require('./inventory-db').inventoryDb(), base = { p_actor_owner_hash: actor.owner_hash };
    if (require('./studio-workspace').ACTIONS.has(action)) return require('./studio-workspace').handle(req,res,params,{...deps,actor,db});
    if (require('./studio-connections').ACTIONS.has(action)) return require('./studio-connections').handle(req,res,params,{...deps,actor,db});
    if (require('./studio-devices').ACTIONS.has(action)) return require('./studio-devices').handle(req,res,params,{...deps,actor,db});
    if (require('./studio-scheduler').ACTIONS.has(action)) return require('./studio-scheduler').handle(req,res,params,{...deps,actor,db});
    if (require('./studio-agent').ACTIONS.has(action)) {
      return await require('./studio-agent').handle(req, res, params, { ...deps, actor, db });
    }
    if (req.method === 'GET' && action === 'threads') {
      const rows = await storage(db, 'list_threads', base);
      if (!Array.isArray(rows)) fail(503, 'STORAGE_UNAVAILABLE', 'Conversation storage is temporarily unavailable.', true);
      return res.status(200).json({ threads: rows.map(row => ({ ...publicThread(row, false), message_count: integer(row.message_count, 200) || 0 })) });
    }
    if (req.method === 'GET' && action === 'thread') {
      if (!UUID.test(params.get('id') || '')) fail(400, 'INVALID_REQUEST', 'Choose a valid conversation.');
      return res.status(200).json({ thread: publicThread(await storage(db, 'get_thread', { ...base, p_thread_id: params.get('id').toLowerCase() })) });
    }
    if (req.method === 'POST' && action === 'thread_save') {
      const body = bodyFor(req, ['thread_id', 'version', 'title', 'focus', 'model', 'context']);
      threadIdentity(body, true);
      const title = textField(body.title, LIMITS.title, 'title', false), context = textField(body.context, LIMITS.context, 'saved context');
      const model = textField(body.model, LIMITS.model, 'model');
      if (!FOCUSES.has(body.focus) || (model && !MODEL.test(model))) fail(400, 'INVALID_REQUEST', 'Choose a valid focus and model.');
      return res.status(200).json({ thread: publicThread(await storage(db, 'save_thread', { ...base,
        p_thread_id: body.thread_id?.toLowerCase() || null, p_expected_version: body.version,
        p_title: title, p_focus: body.focus, p_model: model, p_context: context })) });
    }
    if (req.method === 'POST' && action === 'thread_delete') {
      const body = bodyFor(req, ['thread_id', 'version']); threadIdentity(body);
      const deleted = await storage(db, 'delete_thread', { ...base, p_thread_id: body.thread_id.toLowerCase(), p_expected_version: body.version });
      if (deleted !== true) fail(409, 'CONFLICT', 'The conversation could not be deleted. Refresh before trying again.');
      return res.status(200).json({ deleted: true });
    }
    if (req.method === 'POST' && action === 'chat') return await chat(req, res,
      bodyFor(req, ['thread_id', 'version', 'request_id', 'message', 'model', 'allow_paid', 'budget_usd']), actor, db, deps);
    fail(404, 'UNKNOWN_ACTION', 'Choose a supported Studio action.');
  } catch (caught) {
    if (res.headersSent || res.writableEnded || res.destroyed) { if (!res.writableEnded && !res.destroyed) res.end(); return; }
    const authFailure = !caught?.[SAFE_ERROR] && !caught?.studioSafe && [401, 403].includes(caught?.status);
    const error = authFailure ? { code: 'ACCESS_DENIED', message: 'Sign in to the ADMIN workspace to use Studio.', retryable: false } : publicError(caught);
    return res.status(caught?.[SAFE_ERROR] || caught?.studioSafe || authFailure ? caught.status : 503).json({ error: error.message, code: error.code, retryable: error.retryable });
  }
}

module.exports = { handle, LIMITS, modelRecord, consumeStream };
