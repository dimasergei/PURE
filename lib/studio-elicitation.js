'use strict';

// Stateless MCP form challenges are private continuations, never model
// instructions or automatically approved tool results.
const { problem } = require('./studio-network');
const LIMITS = Object.freeze({ forms: 4, continuationForms: 64, fields: 16, choices: 32, messageBytes: 12000, schemaBytes: 12000, stateBytes: 16384, challengeBytes: 24576, responseBytes: 16384, stringLength: 4000 });
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const RESERVED = new Set(['__proto__', 'prototype', 'constructor']);
const SECRET_FIELD = /^(?:password|passwd|api_?key|access_?token|refresh_?token|client_?secret|secret|card_?number|credit_?card|cvv|cvc|pin)$/i;
const own = (value, key) => Object.hasOwn(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
function unsupported() { throw problem('MCP_ELICITATION_UNSUPPORTED', 'This service requested an unsupported or oversized approval form. No approval was submitted.', 409); }
function invalid() { throw problem('INVALID_ELICITATION_RESPONSE', 'Review the current approval form and submit one valid response for each request.', 400); }
function bytes(value) { try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Infinity; } }
function text(value, limit, nonempty = false) { if (typeof value !== 'string' || Buffer.byteLength(value) > limit || (nonempty && !value.trim())) unsupported(); return value; }
function keys(value, allowed) { if (!object(value) || Object.keys(value).some(key => RESERVED.has(key) || !allowed.includes(key))) unsupported(); }
function identity(value) { if (typeof value !== 'string' || !ID.test(value) || RESERVED.has(value)) unsupported(); return value; }
function presentation(input, output) {
  for (const key of ['title', 'description']) if (own(input, key)) output[key] = text(input[key], key === 'title' ? 400 : 2000);
}
function bound(input, key, maximum = LIMITS.stringLength) {
  if (!own(input, key)) return undefined;
  const value = input[key]; if (!Number.isSafeInteger(value) || value < 0 || value > maximum) unsupported(); return value;
}
function choices(input, branch) {
  let values, labels;
  if (own(input, 'enum')) {
    if (own(input, branch)) unsupported();
    values = input.enum; labels = input.enumNames;
  } else if (own(input, branch)) {
    if (!Array.isArray(input[branch])) unsupported();
    values = input[branch].map(row => { keys(row, ['const', 'title']); return row.const; });
    labels = input[branch].map(row => own(row, 'title') ? row.title : row.const);
  } else return null;
  if (!Array.isArray(values) || !values.length || values.length > LIMITS.choices || new Set(values).size !== values.length) unsupported();
  values = values.map(value => text(value, 512));
  if (labels !== undefined && (!Array.isArray(labels) || labels.length !== values.length)) unsupported();
  return { enum: values, ...(labels !== undefined ? { enumNames: labels.map(value => text(value, 512)) } : {}) };
}
function field(input) {
  if (!object(input)) unsupported();
  const type = input.type, result = { type };
  const common = ['type', 'title', 'description', 'default'];
  if (type === 'string') {
    keys(input, [...common, 'minLength', 'maxLength', 'format', 'enum', 'enumNames', 'oneOf']);
    const options = choices(input, 'oneOf');
    if (own(input, 'enumNames') && !own(input, 'enum')) unsupported();
    if (options) Object.assign(result, options);
    const minimum = bound(input, 'minLength'), maximum = bound(input, 'maxLength');
    if (minimum !== undefined) result.minLength = minimum;
    result.maxLength = maximum ?? LIMITS.stringLength;
    if (minimum > result.maxLength) unsupported();
    if (own(input, 'format')) {
      if (!['email', 'uri', 'date', 'date-time'].includes(input.format)) unsupported();
      result.format = input.format;
    }
  } else if (type === 'number' || type === 'integer') {
    keys(input, [...common, 'minimum', 'maximum']);
    for (const key of ['minimum', 'maximum']) if (own(input, key)) {
      if (typeof input[key] !== 'number' || !Number.isFinite(input[key])) unsupported();
      result[key] = input[key];
    }
    if (result.minimum > result.maximum) unsupported();
  } else if (type === 'boolean') keys(input, common);
  else if (type === 'array') {
    keys(input, [...common, 'minItems', 'maxItems', 'items', 'uniqueItems']);
    keys(input.items, ['type', 'enum', 'enumNames', 'anyOf']);
    if (input.items.type !== undefined && input.items.type !== 'string') unsupported();
    const options = choices(input.items, 'anyOf');
    if (!options || (own(input.items, 'enumNames') && !own(input.items, 'enum'))) unsupported();
    result.items = { type: 'string', ...options };
    result.minItems = bound(input, 'minItems', LIMITS.choices) ?? 0;
    result.maxItems = bound(input, 'maxItems', LIMITS.choices) ?? options.enum.length;
    if (result.minItems > result.maxItems || result.minItems > options.enum.length || (own(input, 'uniqueItems') && input.uniqueItems !== true)) unsupported();
    result.uniqueItems = true;
  } else unsupported();
  presentation(input, result);
  // Provider defaults, including persistent approvals, are never preaccepted.
  return result;
}
function normalizeSchema(input) {
  if (bytes(input) > LIMITS.schemaBytes) unsupported();
  keys(input, ['type', 'title', 'description', 'properties', 'required', 'additionalProperties', '$schema']);
  if (input.type !== 'object' || !object(input.properties)) unsupported();
  const entries = Object.entries(input.properties);
  if (!entries.length || entries.length > LIMITS.fields) unsupported();
  const result = { type: 'object', properties: {}, required: [], additionalProperties: false };
  presentation(input, result);
  for (const [name, value] of entries) {
    identity(name); if (SECRET_FIELD.test(name.replace(/[-.]/g, '_'))) unsupported();
    result.properties[name] = field(value);
  }
  if (own(input, 'required')) {
    if (!Array.isArray(input.required) || input.required.length > LIMITS.fields || new Set(input.required).size !== input.required.length || input.required.some(name => typeof name !== 'string' || !own(result.properties, name))) unsupported();
    result.required = [...input.required];
  }
  if (own(input, 'additionalProperties') && input.additionalProperties !== false) unsupported();
  if (own(input, '$schema')) text(input.$schema, 400);
  return result;
}
function normalizeChallenge(input, maximumForms) {
  if (!object(input) || input.resultType !== 'input_required' || bytes(input) > LIMITS.challengeBytes || !object(input.inputRequests)) unsupported();
  const requestState = text(input.requestState, LIMITS.stateBytes, true), entries = Object.entries(input.inputRequests);
  if (!entries.length || entries.length > maximumForms) unsupported();
  const inputRequests = {};
  for (const [id, request] of entries) {
    identity(id);
    if (!object(request) || request.method !== 'elicitation/create' || !object(request.params) || ![undefined, 'form'].includes(request.params.mode)) unsupported();
    inputRequests[id] = { method: 'elicitation/create', params: { mode: 'form', message: text(request.params.message, LIMITS.messageBytes, true), requestedSchema: normalizeSchema(request.params.requestedSchema) } };
  }
  const normalized = { resultType: 'input_required', requestState, inputRequests };
  if (bytes(normalized) > LIMITS.challengeBytes) unsupported();
  return normalized;
}
function normalizeInputRequired(input) { return normalizeChallenge(input, LIMITS.forms); }
function publicForms(input) {
  const challenge = normalizeInputRequired(input);
  return Object.entries(challenge.inputRequests).map(([id, request]) => ({ id, message: request.params.message, schema: request.params.requestedSchema }));
}
function validValue(value, schema) {
  if (schema.type === 'string') {
    if (typeof value !== 'string' || [...value].length < (schema.minLength ?? 0) || [...value].length > schema.maxLength || (schema.enum && !schema.enum.includes(value))) return false;
    if (schema.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
    if (schema.format === 'uri') { try { const url = new URL(value); if (/\s/.test(value) || ['javascript:', 'data:', 'vbscript:'].includes(url.protocol)) return false; } catch { return false; } }
    if (schema.format === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value)) return false;
    if (schema.format === 'date-time' && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) || !Number.isFinite(Date.parse(value)) || !validValue(value.slice(0, 10), { type: 'string', maxLength: 10, format: 'date' }))) return false;
    return true;
  }
  if (schema.type === 'number' || schema.type === 'integer') return typeof value === 'number' && Number.isFinite(value) && (schema.type !== 'integer' || Number.isSafeInteger(value)) && (schema.minimum === undefined || value >= schema.minimum) && (schema.maximum === undefined || value <= schema.maximum);
  if (schema.type === 'boolean') return typeof value === 'boolean';
  return Array.isArray(value) && value.length >= schema.minItems && value.length <= schema.maxItems && new Set(value).size === value.length && value.every(item => typeof item === 'string' && schema.items.enum.includes(item));
}
function responsesFor(challenge, responses) {
  const ids = Object.keys(challenge.inputRequests);
  if (!object(responses) || bytes(responses) > LIMITS.responseBytes || Object.keys(responses).length !== ids.length || Object.keys(responses).some(id => !own(challenge.inputRequests, id))) invalid();
  const result = {};
  for (const id of ids) {
    const response = responses[id];
    if (!object(response) || !['accept', 'decline', 'cancel'].includes(response.action) || Object.keys(response).some(key => !['action', 'content'].includes(key))) invalid();
    if (response.action !== 'accept') {
      if (own(response, 'content')) invalid();
      result[id] = { action: response.action }; continue;
    }
    const schema = challenge.inputRequests[id].params.requestedSchema, content = response.content;
    if (!object(content) || Object.keys(content).some(key => !own(schema.properties, key)) || schema.required.some(key => !own(content, key))) invalid();
    const value = {};
    for (const [key, item] of Object.entries(content)) { if (!validValue(item, schema.properties[key])) invalid(); value[key] = Array.isArray(item) ? [...item] : item; }
    result[id] = { action: 'accept', content: value };
  }
  return result;
}
function validateResponses(input, responses) { return responsesFor(normalizeInputRequired(input), responses); }
function continuation(input, responses) {
  const challenge = normalizeInputRequired(input);
  return { requestState: challenge.requestState, inputRequests: challenge.inputRequests, inputResponses: validateResponses(challenge, responses) };
}
function validateContinuation(value) {
  if (!object(value) || (value.resultType !== undefined && value.resultType !== 'input_required') || Object.keys(value).some(key => !['resultType', 'requestState', 'inputRequests', 'inputResponses'].includes(key))) invalid();
  // The lifecycle retains only previously dispatched, explicitly answered
  // requests. Google requires those answers on later rounds too. This private
  // envelope may therefore exceed the four forms shown in a current pause;
  // every historical answer still has to match its saved schema and byte caps.
  const challenge = normalizeChallenge({ resultType: 'input_required', requestState: value.requestState, inputRequests: value.inputRequests }, LIMITS.continuationForms);
  return { requestState: challenge.requestState, inputRequests: challenge.inputRequests, inputResponses: responsesFor(challenge, value.inputResponses) };
}
module.exports = { LIMITS, normalizeSchema, normalizeInputRequired, publicForms, validateResponses, continuation, validateContinuation };
