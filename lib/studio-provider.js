'use strict';

// Shared by durable tasks and the original chat route.
// https://openrouter.ai/docs/api_reference/models
// https://openrouter.ai/docs/guides/routing/provider-selection
// https://openrouter.ai/docs/guides/features/tool-calling
const ORIGIN = 'https://openrouter.ai';
const MODEL = /^[A-Za-z0-9~][A-Za-z0-9._~:/@+\-]{0,199}$/;
const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/;
const DISABLED_PLUGINS = Object.freeze(['web', 'file-parser', 'response-healing'].map(id => ({ id, enabled: false })));

class StudioError extends Error {
  constructor(status, code, message, retryable = false) { super(message); Object.assign(this, { status, code, retryable, studioSafe: true }); }
}
function error(status, code, message, retryable) { throw new StudioError(status, code, message, retryable); }
function apiKey(env = process.env) {
  const key = typeof env.OPENROUTER_API_KEY === 'string' ? env.OPENROUTER_API_KEY.trim() : '';
  if (!key || key.length > 4096 || /\s/.test(key)) error(503, 'NOT_CONFIGURED', 'Connect OpenRouter before starting a task.');
  return key;
}
function safeText(value, maximum = 200) { return typeof value === 'string' ? [...value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')].slice(0, maximum).join('') : ''; }
function validPrice(value) {
  if (!['string', 'number'].includes(typeof value) || (typeof value === 'string' && !/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))) return null;
  const number = Number(value); return Number.isFinite(number) && number >= 0 && number <= 1000 ? number : null;
}
function normalizeModel(row) {
  if (!row || typeof row.id !== 'string' || !MODEL.test(row.id)) return null;
  const architecture = row.architecture || {}, modality = typeof architecture.modality === 'string' ? architecture.modality : 'text->text';
  const inputs = Array.isArray(architecture.input_modalities) ? architecture.input_modalities : modality.split('->')[0].split('+');
  const outputs = Array.isArray(architecture.output_modalities) ? architecture.output_modalities : modality.split('->')[1]?.split('+') || [];
  if (!inputs.includes('text') || !outputs.includes('text') || (Array.isArray(row.endpoints) && !row.endpoints.includes('/api/v1/chat/completions'))) return null;
  const pricing = {};
  for (const [key, value] of Object.entries(row.pricing || {})) if (/^[a-z][a-z0-9_]{0,80}$/.test(key)) pricing[key] = validPrice(value);
  const parameters = [...new Set((Array.isArray(row.supported_parameters) ? row.supported_parameters : []).filter(value => typeof value === 'string'))];
  const freeVariant = row.id.endsWith(':free') || row.id === 'openrouter/free';
  const free = freeVariant && pricing.prompt === 0 && pricing.completion === 0 && Object.values(pricing).every(value => value === 0);
  return { id: row.id, name: safeText(row.name || row.id), context_length: Number.isSafeInteger(row.context_length) ? row.context_length : null,
    architecture: { input_modalities: inputs.filter(value => typeof value === 'string'), output_modalities: outputs.filter(value => typeof value === 'string') },
    supported_parameters: parameters, pricing, free, dynamic: Number(row.pricing?.prompt) === -1 || Number(row.pricing?.completion) === -1,
    top_provider: { max_completion_tokens: Number.isSafeInteger(row.top_provider?.max_completion_tokens) ? row.top_provider.max_completion_tokens : null } };
}
function normalizeRouting(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['mode', 'model_id', 'allow_paid', 'budget_usd'].includes(key))) error(400, 'INVALID_ROUTING', 'Choose a valid routing mode.');
  const mode = value.mode || 'auto_free';
  if (!['auto_free', 'fixed_free', 'fixed_paid'].includes(mode)) error(400, 'INVALID_ROUTING', 'Choose automatic free routing or a specific model.');
  const model = typeof value.model_id === 'string' ? value.model_id.trim() : '';
  if (mode !== 'auto_free' && !MODEL.test(model)) error(400, 'INVALID_ROUTING', 'Choose a model from the live catalogue.');
  if (mode === 'fixed_paid') {
    if (value.allow_paid !== true || typeof value.budget_usd !== 'number' || !Number.isFinite(value.budget_usd) || value.budget_usd < 0.000001 || value.budget_usd > 5) error(400, 'PAID_CONSENT_REQUIRED', 'Allow paid use and set a task budget of at least $0.000001 and at most $5.');
    return { mode, model_id: model, allow_paid: true, budget_usd: Math.floor(value.budget_usd * 1e6) / 1e6 };
  }
  if (value.allow_paid === true || (value.budget_usd !== undefined && value.budget_usd !== 0)) error(400, 'INVALID_ROUTING', 'Free routing does not allow paid requests.');
  return { mode, ...(mode === 'fixed_free' ? { model_id: model } : {}), allow_paid: false, budget_usd: 0 };
}
const RATE_LIMIT_SOURCES = new Set(['openrouter_free_tier_daily', 'openrouter_free_tier_per_minute', 'upstream_provider_shared_pool']);
function headerValue(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const value = typeof headers.get === 'function' ? headers.get(name) : Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
  return typeof value === 'string' && value.length <= 100 ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}
function rateLimitInfo(value, headers, now = Date.now()) {
  const declared = value?.metadata?.limit_source;
  const message = typeof value?.message === 'string' ? value.message.slice(0, 4096).toLowerCase() : '';
  // Older OpenRouter errors used these exact identifiers in the message.
  // Never retain provider messages, arbitrary metadata or header values.
  const source = RATE_LIMIT_SOURCES.has(declared) ? declared : /\bfree-models-per-day\b/.test(message) ? 'openrouter_free_tier_daily'
    : /\bfree-models-per-min\b/.test(message) ? 'openrouter_free_tier_per_minute' : 'unknown';
  const header = name => headerValue(headers, name) || headerValue(value?.metadata?.headers, name);
  const retryAfter = header('Retry-After'), reset = header('X-RateLimit-Reset');
  const validFuture = time => Number.isFinite(time) && time > now && time <= now + 7 * 86400000;
  let retryAt = /^\d+(?:\.\d+)?$/.test(retryAfter) ? now + Math.max(1, Number(retryAfter)) * 1000 : retryAfter ? Date.parse(retryAfter) : NaN;
  if (!validFuture(retryAt)) retryAt = /^\d{12,16}$/.test(reset) ? Number(reset) : NaN;
  if (!validFuture(retryAt)) retryAt = source === 'openrouter_free_tier_daily' ? (Math.floor(now / 86400000) + 1) * 86400000 : now + 60000;
  return { limit_source: source, retry_at: new Date(retryAt).toISOString() };
}
function classifyUpstreamError(status, detail, { headers, now = Date.now() } = {}) {
  const value = detail?.error && typeof detail.error === 'object' ? detail.error : detail;
  // Upstream text may contain prompts or credentials. Inspect only a bounded
  // message for known categories; return fixed text and never retain raw fields.
  const message = typeof value?.message === 'string' ? value.message.slice(0, 4096).toLowerCase() : '';
  const type = typeof value?.metadata?.error_type === 'string' ? value.metadata.error_type.slice(0, 100) : typeof value?.error_type === 'string' ? value.error_type.slice(0, 100) : typeof value?.code === 'string' ? value.code.slice(0, 100) : '';
  const statusCode = [400, 402, 403, 404, 413, 429].includes(status) ? status : 502;
  const fixed = (code, text, retryable = false) => ({ status: statusCode, code, message: text, retryable });
  if (status === 429 || type === 'rate_limit_exceeded') {
    const info = rateLimitInfo(value, headers, now);
    const categories = {
      openrouter_free_tier_daily: ['FREE_DAILY_LIMIT', 'OpenRouter’s daily free-model allowance is exhausted. Your task is saved until the allowance resets.'],
      openrouter_free_tier_per_minute: ['FREE_MINUTE_LIMIT', 'OpenRouter’s shared free-model rate limit was reached. Your task is saved until the retry time.'],
      upstream_provider_shared_pool: ['FREE_CAPACITY_UNAVAILABLE', 'This model’s provider is temporarily rate limited. Another compatible free model may be available.'],
      unknown: ['PROVIDER_RATE_LIMITED', 'OpenRouter returned a rate limit without identifying its scope. Your task is saved; wait until the retry time.']
    };
    const [code, text] = categories[info.limit_source];
    return { ...fixed(code, text, true), ...info };
  }
  if ([400, 403, 404].includes(status)) {
    if (/data[ _-]?polic|privacy|data[ _-]collection|data[ _-]retention|zero[ _-]data[ _-]retention|\bzdr\b/.test(message)) return fixed('PROVIDER_PRIVACY_POLICY', 'OpenRouter found no eligible endpoint under the account privacy or data-retention settings. Review those settings or choose a compatible model; Studio has not relaxed them.');
    if (/max[ _-]?price|price (?:cap|limit|filter)|pricing (?:constraint|filter)|matching (?:your |the )?price/.test(message)) return fixed('PROVIDER_PRICE_CAP', 'No endpoint matches the enforced price limit for this model. Studio has kept the price cap and has not started a paid fallback.');
    if (/unsupported (?:request )?parameters?|parameters?.*(?:not supported|unsupported|not available)|(?:required|requested) parameters?|parallel_tool_calls|tool_choice|(?:support|supports|supported) tool (?:use|calling)|require_parameters/.test(message)) return fixed('PROVIDER_PARAMETER_MISMATCH', 'No endpoint supports the requested model parameters or tool capability. Refresh the model catalogue or choose another compatible model.');
    if (/no (?:available )?(?:endpoints?|providers?).*(?:found|available|match)|no eligible (?:endpoints?|providers?)/.test(message)) return fixed('PROVIDER_ROUTING_FILTERS', 'OpenRouter found no eligible endpoint under the current routing or account settings. Review the provider settings or try another compatible model.');
  }
  const typed = {
    context_length_exceeded: ['CONTEXT_TOO_LARGE', 'The task context exceeds the selected model limit.', false],
    string_too_long: ['CONTEXT_TOO_LARGE', 'A task message exceeds the selected provider limit.', false],
    max_tokens_exceeded: ['OUTPUT_LIMIT', 'The model reached its output limit. Saved partial text is available.', true],
    token_limit_exceeded: ['PROVIDER_CREDITS', 'OpenRouter cannot serve this request under the account token or credit limits.', false],
    authentication: ['PROVIDER_AUTH', 'OpenRouter did not accept the configured server key.', false],
    permission_denied: ['PROVIDER_ACCESS', 'The key or provider policy does not permit this request.', false],
    payment_required: ['PROVIDER_CREDITS', 'OpenRouter cannot serve this request under the account limits. No paid fallback was started.', false],
    provider_overloaded: ['PROVIDER_UNAVAILABLE', 'The model provider is temporarily overloaded. Saved progress has been retained.', true],
    provider_unavailable: ['PROVIDER_UNAVAILABLE', 'The model provider is unavailable. Saved progress has been retained.', true],
    invalid_request: ['MODEL_REQUEST_REJECTED', 'The selected model could not process the supplied request parameters.', false],
    invalid_prompt: ['MODEL_REQUEST_REJECTED', 'The selected model could not process the task message format.', false],
    not_found: ['MODEL_UNAVAILABLE', 'The selected model or requested resource is unavailable. Refresh the catalogue.', true]
  };
  const map = {
    400: ['MODEL_REQUEST_REJECTED', 'The selected model could not process this task. Try a different compatible model.', false],
    401: ['PROVIDER_AUTH', 'OpenRouter did not accept the configured server key.', false],
    402: ['PROVIDER_CREDITS', 'OpenRouter cannot serve this request under the account limits. No paid fallback was started.', false],
    403: ['PROVIDER_ACCESS', 'The key or provider policy does not permit this request.', false],
    404: ['MODEL_UNAVAILABLE', 'The selected model is no longer available. Refresh the catalogue.', true],
    408: ['PROVIDER_TIMEOUT', 'The model timed out. Its saved progress is available.', true],
    413: ['CONTEXT_TOO_LARGE', 'The task context exceeds the selected model limit.', false]
  };
  const [code, text, retryable] = (Object.hasOwn(typed, type) ? typed[type] : null) || map[status] || ['PROVIDER_UNAVAILABLE', 'The model provider is unavailable. Saved progress has been retained.', true];
  return fixed(code, text, retryable);
}
function upstreamError(status, detail, options) {
  const failure = classifyUpstreamError(status, detail, options);
  throw Object.assign(new StudioError(failure.status, failure.code, failure.message, failure.retryable),
    failure.limit_source ? { limit_source: failure.limit_source, retry_at: failure.retry_at } : {});
}
async function responseError(response, { signal, errorTimeoutMs = 1500 } = {}) {
  let value = null, reader, timer, stop;
  try {
    if (signal?.aborted) return upstreamError(response.status, null, { headers: response.headers });
    reader = response.body?.getReader();
    if (reader) {
      const chunks = []; let bytes = 0;
      const stopped = new Promise((resolve, reject) => {
        stop = () => reject(new Error('Stopped error-body read'));
        signal?.addEventListener('abort', stop, { once: true });
        timer = setTimeout(stop, Math.max(1, Math.min(2000, errorTimeoutMs))); timer.unref?.();
      });
      for (;;) {
        const part = await Promise.race([reader.read(), stopped]); if (part.done) break;
        bytes += part.value.byteLength; if (bytes > 16384) throw new Error('Error body limit');
        chunks.push(Buffer.from(part.value));
      }
      value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
  } catch { /* Fixed status-based fallback; never expose malformed/raw bodies. */ }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); if (reader) void reader.cancel().catch(() => {}); }
  upstreamError(response.status, value, { headers: response.headers });
}
async function readJson(response, limit = 16777216) {
  if (!response.body?.getReader) error(502, 'PROVIDER_RESPONSE', 'OpenRouter returned an unreadable response.', true);
  const reader = response.body.getReader(), chunks = []; let bytes = 0;
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength;
      if (bytes > limit) error(502, 'PROVIDER_RESPONSE', 'The provider response exceeded its size limit.'); chunks.push(Buffer.from(value)); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { error(502, 'PROVIDER_RESPONSE', 'OpenRouter returned invalid data.', true); }
  } finally { await reader.cancel().catch(() => {}); }
}
async function catalog(deps = {}, signal) {
  const key = apiKey(deps.env || process.env), controller = new AbortController();
  const abort = () => controller.abort(); signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
  const timer = setTimeout(abort, Math.min(30000, deps.catalogTimeoutMs || 15000)); timer.unref?.();
  const rows = new Map(); let offset = 0;
  try {
    for (let page = 0; page < 20; page++) {
      const query = new URLSearchParams({ endpoints: '/api/v1/chat/completions', input_modalities: 'text', output_modalities: 'text', limit: '1000', offset: String(offset) });
      const response = await (deps.fetchImpl || fetch)(ORIGIN + '/api/v1/models/user?' + query, { method: 'GET', redirect: 'error', signal: controller.signal, headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } });
      if (!response.ok) await responseError(response, { signal: controller.signal, errorTimeoutMs: deps.errorTimeoutMs });
      const value = await readJson(response); if (!Array.isArray(value.data)) error(502, 'PROVIDER_RESPONSE', 'The model catalogue is unavailable.', true);
      for (const row of value.data) { const model = normalizeModel(row); if (model) rows.set(model.id, model); }
      offset += value.data.length;
      if ((Number.isSafeInteger(value.total_count) && offset >= value.total_count) || (!Number.isSafeInteger(value.total_count) && value.data.length < 1000)) return [...rows.values()];
      if (!value.data.length) break;
    }
    error(502, 'PROVIDER_RESPONSE', 'The model catalogue could not be loaded completely.', true);
  } catch (caught) {
    if (caught?.studioSafe) throw caught;
    if (signal?.aborted) error(499, 'STOPPED', 'The task was stopped.');
    error(502, controller.signal.aborted ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE', 'OpenRouter could not be reached. Try again later.', true);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
async function accountLimits(deps = {}, signal) {
  const key = apiKey(deps.env || process.env), controller = new AbortController();
  const abort = () => controller.abort(); signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
  const timer = setTimeout(abort, Math.max(1, Math.min(15000, deps.limitsTimeoutMs || 10000))); timer.unref?.();
  try {
    const response = await (deps.fetchImpl || fetch)(ORIGIN + '/api/v1/key', { method: 'GET', redirect: 'error', signal: controller.signal,
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } });
    if (!response.ok) await responseError(response, { signal: controller.signal, errorTimeoutMs: deps.errorTimeoutMs });
    const value = (await readJson(response, 65536))?.data;
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.is_management_key === true) error(502, 'PROVIDER_AUTH', 'Configure an OpenRouter inference key to read its free allowance.');
    const quota = value.free_model_daily_requests;
    const valid = quota && ['used', 'limit', 'remaining'].every(name => Number.isSafeInteger(quota[name]) && quota[name] >= 0)
      && quota.remaining <= quota.limit;
    const now = Date.now();
    return { is_free_tier: typeof value.is_free_tier === 'boolean' ? value.is_free_tier : null,
      free_model_daily_requests: valid ? { used: quota.used, limit: quota.limit, remaining: quota.remaining } : null,
      free_model_daily_resets_at: valid ? new Date((Math.floor(now / 86400000) + 1) * 86400000).toISOString() : null,
      checked_at: new Date(now).toISOString() };
  } catch (caught) {
    if (caught?.studioSafe) throw caught;
    if (signal?.aborted) error(499, 'STOPPED', 'The quota check was stopped.');
    error(502, controller.signal.aborted ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE', 'OpenRouter’s free allowance could not be checked. Try again later.', true);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
function supports(model, requirements = {}) {
  return (!requirements.tools || model.supported_parameters.includes('tools')) &&
    (!requirements.image || model.architecture.input_modalities.includes('image')) &&
    (!requirements.audio || model.architecture.input_modalities.includes('audio')) &&
    (!requirements.file || model.architecture.input_modalities.includes('file')) &&
    (!requirements.context_tokens || !model.context_length || model.context_length >= requirements.context_tokens);
}
function selectRoute({ models, routing = {}, requirements = {}, task = '' }) {
  const policy = normalizeRouting(routing), candidates = models.filter(row => supports(row, requirements));
  let selected;
  if (policy.mode !== 'auto_free') {
    selected = candidates.find(row => row.id === policy.model_id);
    if (!selected) error(400, 'MODEL_UNAVAILABLE', 'The chosen model is unavailable or does not support this task.');
    if (selected.dynamic && selected.id !== 'openrouter/free') error(400, 'UNBOUNDED_MODEL', 'Choose a specific model with published pricing for a bounded task.');
    if (policy.mode === 'fixed_free' && !selected.free) error(403, 'PAID_MODEL_BLOCKED', 'This model is not verified free. Choose a free model or explicitly allow paid use.');
  } else {
    const reasoning = /\b(plan|strategy|reason|compare|analy[sz]|debug|code|research|calculate)\b/i.test(task);
    const score = model => (reasoning && model.supported_parameters.includes('reasoning') ? 4 : 0) + (requirements.tools && model.supported_parameters.includes('tools') ? 8 : 0) + (requirements.image && model.architecture.input_modalities.includes('image') ? 8 : 0) + Math.min(3, Math.log2(Math.max(1, (model.context_length || 8192) / 8192))) - (model.id === 'openrouter/free' ? 1 : 0);
    selected = candidates.filter(row => row.free && !row.dynamic && row.architecture.output_modalities.every(modality => modality === 'text')).sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0];
    if (!selected) error(503, 'FREE_CAPACITY_UNAVAILABLE', 'No verified free model supports this task right now. Try again later or explicitly choose a paid model.', true);
  }
  const free = selected.free;
  if (!free && (validPrice(selected.pricing.prompt) === null || validPrice(selected.pricing.completion) === null)) error(400, 'UNBOUNDED_MODEL', 'This model does not publish enough pricing information for a task budget.');
  return { model_id: selected.id, model: selected, cost_kind: free ? 'free' : 'paid', policy,
    reason: policy.mode === 'auto_free' ? 'Selected a verified free model for the required capabilities and context.' : 'Selected by you.',
    max_tokens: Math.max(1, Math.min(8192, selected.top_provider.max_completion_tokens || 8192, selected.context_length ? Math.floor(selected.context_length / 2) : 8192)) };
}
function estimateCost(route, messages, tools = []) {
  if (route.cost_kind === 'free') return 0;
  const model = route.model, rates = model.pricing;
  if (!route.policy.allow_paid) error(403, 'PAID_MODEL_BLOCKED', 'Paid model use was not enabled for this task.');
  const multimedia = messages.some(message => Array.isArray(message.content) && message.content.some(part => part.type !== 'text'));
  const input = multimedia ? model.context_length : Buffer.byteLength(JSON.stringify(messages) + JSON.stringify(tools)) + messages.length * 32 + 1024;
  if (!Number.isSafeInteger(input) || input < 1) error(400, 'UNBOUNDED_MODEL', 'This input cannot be priced safely for the selected model.');
  const unsupported = Object.entries(rates).some(([name, value]) => !['prompt', 'completion', 'request', 'image', 'input_cache_read', 'input_cache_write', 'internal_reasoning'].includes(name) && value !== 0);
  if (unsupported || Object.values(rates).some(value => value === null)) error(400, 'UNBOUNDED_MODEL', 'This model has additional pricing that Studio cannot bound yet.');
  const promptRate = Math.max(rates.prompt, rates.input_cache_read || 0, rates.input_cache_write || 0);
  const outputRate = Math.max(rates.completion, rates.internal_reasoning || 0);
  const images = messages.reduce((sum, message) => sum + (Array.isArray(message.content) ? message.content.filter(part => part.type === 'image_url').length : 0), 0);
  const total = input * promptRate + route.max_tokens * outputRate + (rates.request || 0) + images * (rates.image || 0);
  return Math.ceil(total * 1e6) / 1e6;
}
function providerOptions(route) {
  const free = route.cost_kind === 'free', pricing = route.model.pricing;
  return { require_parameters: true, allow_fallbacks: true, max_price: free ? { prompt: 0, completion: 0, request: 0, image: 0 } : {
    prompt: pricing.prompt * 1e6, completion: pricing.completion * 1e6, request: pricing.request || 0, image: pricing.image || 0 } };
}
function estimateContextTokens(messages, tools = []) {
  let bytes = Buffer.byteLength(JSON.stringify(tools)), media = 0;
  for (const message of messages) {
    bytes += 64;
    if (typeof message.content === 'string') bytes += Buffer.byteLength(message.content);
    else if (Array.isArray(message.content)) for (const part of message.content) {
      if (part.type === 'text') bytes += Buffer.byteLength(part.text || '');
      else if (part.type === 'image_url') media += part.image_url?.detail === 'low' ? 256 : 8192;
      else if (part.type === 'input_audio') media += 16000;
      else if (part.type === 'file') media += 32000;
    }
    if (message.tool_calls) bytes += Buffer.byteLength(JSON.stringify(message.tool_calls));
  }
  return Math.ceil(bytes / 2) + media + 8192;
}
function usage(value) {
  const result = {};
  for (const field of ['prompt_tokens', 'completion_tokens', 'total_tokens']) if (Number.isSafeInteger(value?.[field]) && value[field] >= 0) result[field] = value[field];
  if (typeof value?.cost === 'number' && Number.isFinite(value.cost) && value.cost >= 0) result.cost = value.cost;
  return result;
}
async function consumeTurn(response, { signal, onEvent = async () => {} } = {}) {
  if (!response.body?.getReader || !/text\/event-stream/i.test(response.headers?.get('content-type') || '')) error(502, 'PROVIDER_RESPONSE', 'The model did not return a valid stream.');
  const reader = response.body.getReader(), decoder = new TextDecoder('utf8', { fatal: true });
  let buffer = '', data = [], received = 0, doneMarker = false, finishReason = null, content = '', contentBytes = 0, reasoning = '', totals = {}, generationId = null, actualModel = null;
  const calls = new Map(), details = new Map();
  async function dispatch() {
    if (!data.length) return;
    const raw = data.join('\n').trim(); data = [];
    if (raw === '[DONE]') { doneMarker = true; return; }
    let value; try { value = JSON.parse(raw); } catch { error(502, 'PROVIDER_RESPONSE', 'The model returned an invalid stream.'); }
    const choice = value.choices?.[0];
    const upstreamFailure = value.error || choice?.error;
    if (upstreamFailure || choice?.finish_reason === 'error') upstreamError(Number(upstreamFailure?.code) || 502, upstreamFailure, { headers: response.headers });
    if (typeof value.id === 'string') generationId = safeText(value.id, 200);
    if (typeof value.model === 'string' && MODEL.test(value.model)) actualModel = value.model;
    if (value.usage) totals = { ...totals, ...usage(value.usage) };
    if (typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason;
    const delta = choice?.delta || {};
    if (typeof delta.content === 'string' && delta.content) {
      const text = delta.content.replace(/\u0000/g, '\ufffd');
      if (contentBytes + Buffer.byteLength(text) > 64000) {
        let kept = '', remaining = 64000 - contentBytes;
        for (const character of text) { const size = Buffer.byteLength(character); if (size > remaining) break; kept += character; remaining -= size; }
        if (kept) { content += kept; await onEvent({ type: 'text_delta', text: kept }); }
        error(409, 'OUTPUT_LIMIT', 'The response reached its size limit. Saved partial text is available.', true);
      }
      content += text; contentBytes += Buffer.byteLength(text); await onEvent({ type: 'text_delta', text });
    }
    if (typeof delta.reasoning === 'string') reasoning += delta.reasoning;
    if (Array.isArray(delta.reasoning_details)) for (const part of delta.reasoning_details) {
      if (!part || typeof part !== 'object' || !Number.isSafeInteger(part.index) || part.index < 0 || part.index > 1023) error(502, 'PROVIDER_RESPONSE', 'The model returned invalid continuation data.');
      const previous = details.get(part.index);
      if (!previous) details.set(part.index, { ...part });
      else for (const [key, field] of Object.entries(part)) {
        if (['text', 'data', 'summary', 'signature'].includes(key) && typeof field === 'string') previous[key] = (previous[key] || '') + field;
        else if (previous[key] !== undefined && previous[key] !== field) error(502, 'PROVIDER_RESPONSE', 'The model changed its continuation data.');
        else previous[key] = field;
      }
    }
    if (Buffer.byteLength(reasoning) + Buffer.byteLength(JSON.stringify([...details.values()])) > 131072) error(409, 'OUTPUT_LIMIT', 'The model continuation exceeded its size limit.');
    if (Array.isArray(delta.tool_calls)) for (const call of delta.tool_calls) {
      if (!Number.isSafeInteger(call.index) || call.index < 0 || call.index >= 16) error(502, 'INVALID_TOOL_CALL', 'The model requested too many tools.');
      const previous = calls.get(call.index) || { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (call.type && call.type !== 'function') error(502, 'INVALID_TOOL_CALL', 'The model requested an unsupported tool type.');
      if (call.id) { if (previous.id && previous.id !== call.id) error(502, 'INVALID_TOOL_CALL', 'The model changed a tool request identifier.'); previous.id = safeText(call.id, 200); }
      if (call.function?.name) previous.function.name += call.function.name;
      if (typeof call.function?.arguments === 'string') previous.function.arguments += call.function.arguments;
      if (Buffer.byteLength(previous.function.arguments) > 32768 || previous.function.name.length > 64) error(502, 'INVALID_TOOL_CALL', 'The tool request exceeded its size limit.');
      calls.set(call.index, previous);
    }
  }
  async function line(text) {
    if (text.endsWith('\r')) text = text.slice(0, -1);
    if (!text) return dispatch(); if (text.startsWith(':')) return;
    if (text.startsWith('data:')) { data.push(text.slice(5).replace(/^ /, '')); if (data.reduce((sum, row) => sum + row.length, 0) > 1048576) error(502, 'PROVIDER_RESPONSE', 'The provider stream event was too large.'); }
  }
  const abort = () => { reader.cancel().catch(() => {}); }; signal?.addEventListener('abort', abort, { once: true });
  try {
    while (!doneMarker) {
      if (signal?.aborted) error(499, 'STOPPED', 'The task was stopped.');
      const { done, value } = await reader.read(); if (signal?.aborted) error(499, 'STOPPED', 'The task was stopped.');
      if (done) { buffer += decoder.decode(); if (buffer) await line(buffer); await dispatch(); break; }
      received += value.byteLength; if (received > 4194304) error(502, 'PROVIDER_RESPONSE', 'The provider stream exceeded its size limit.');
      buffer += decoder.decode(value, { stream: true }); let index;
      while (!doneMarker && (index = buffer.indexOf('\n')) >= 0) { await line(buffer.slice(0, index)); buffer = buffer.slice(index + 1); }
      if (buffer.length > 1048576) error(502, 'PROVIDER_RESPONSE', 'The provider stream event was too large.');
    }
    if (!doneMarker) error(502, 'STREAM_INTERRUPTED', 'The model disconnected before completing its response.', true);
    if (finishReason === 'length') error(409, 'OUTPUT_LIMIT', 'The model reached its output limit. Saved partial text is available.', true);
    if (finishReason === 'content_filter') error(400, 'RESPONSE_FILTERED', 'The provider did not complete this response under its content policy.');
    const toolCalls = [...calls.entries()].sort(([a], [b]) => a - b).map(([, call]) => call), ids = new Set();
    for (const call of toolCalls) {
      if (!call.id || ids.has(call.id) || !TOOL_NAME.test(call.function.name)) error(502, 'INVALID_TOOL_CALL', 'The model returned an invalid tool request.');
      ids.add(call.id); try { const args = JSON.parse(call.function.arguments); if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error(); } catch { error(502, 'INVALID_TOOL_CALL', 'The model returned incomplete tool arguments.'); }
    }
    if (!toolCalls.length && !content.trim()) error(502, 'EMPTY_RESPONSE', 'The model returned no answer or tool request.');
    return { assistant: { role: 'assistant', content: content || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      ...(details.size ? { reasoning_details: [...details.entries()].sort(([a], [b]) => a - b).map(([, part]) => part) } : reasoning ? { reasoning } : {}) },
      usage: totals, generation_id: generationId, actual_model: actualModel, finish_reason: finishReason };
  } catch (caught) { caught.partial_text = content; caught.usage = totals; caught.generation_id = generationId; throw caught; }
  finally { signal?.removeEventListener('abort', abort); await reader.cancel().catch(() => {}); }
}
async function streamTurn({ route, messages, tools = [], signal, onEvent }, deps = {}) {
  // A failed network request may already have been billed. Never auto-retry it.
  const key = apiKey(deps.env || process.env);
  if (route.cost_kind !== 'free' && !route.policy.allow_paid) error(403, 'PAID_MODEL_BLOCKED', 'Paid model use was not enabled.');
  const payload = { model: route.model_id, messages, stream: true, stream_options: { include_usage: true }, max_tokens: route.max_tokens,
    provider: providerOptions(route), plugins: DISABLED_PLUGINS.map(row => ({ ...row })) };
  if (tools.length) {
    if (!route.model.supported_parameters.includes('tools')) error(400, 'PROVIDER_PARAMETER_MISMATCH', 'The selected model does not advertise tool support. Choose a compatible model.');
    payload.tools = tools;
    if (route.model.supported_parameters.includes('tool_choice')) payload.tool_choice = 'auto';
    // Execution is serialized by the durable tool loop. An unnecessary
    // parallel_tool_calls hint excludes free endpoints under require_parameters.
  }
  try {
    const response = await (deps.fetchImpl || fetch)(ORIGIN + '/api/v1/chat/completions', { method: 'POST', redirect: 'error', signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'text/event-stream', 'HTTP-Referer': 'https://getpurelabs.com', 'X-Title': 'PURE Studio' }, body: JSON.stringify(payload) });
    if (!response.ok) await responseError(response, { signal, errorTimeoutMs: deps.errorTimeoutMs });
    return await consumeTurn(response, { signal, onEvent });
  } catch (caught) {
    if (caught?.studioSafe) throw caught;
    const converted = new StudioError(signal?.aborted ? 499 : 502, signal?.aborted ? 'STOPPED' : 'PROVIDER_UNAVAILABLE', signal?.aborted ? 'The task was stopped.' : 'The model connection failed. Saved progress has been retained.', true);
    Object.assign(converted, { partial_text: caught?.partial_text || '', usage: caught?.usage || {}, generation_id: caught?.generation_id || null }); throw converted;
  }
}

module.exports = { StudioError, error, safeText, validPrice, normalizeModel, normalizeRouting, catalog, accountLimits, selectRoute, estimateCost, estimateContextTokens, providerOptions, consumeTurn, streamTurn, classifyUpstreamError, DISABLED_PLUGINS };
