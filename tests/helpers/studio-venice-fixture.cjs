'use strict';
// Raw Venice fixtures publish both USD and DIEM per million input/output tokens.
function prices(value) { const amount = value == null ? null : Number(value) * 1e6; return { usd: amount, diem: amount }; }
function model(row) {
  const parameters = row.supported_parameters || [], inputs = row.architecture?.input_modalities || ['text'];
  const outputs = row.architecture?.output_modalities || ['text'];
  return { id: row.id, type: outputs.includes('image') ? 'image' : row.endpoints?.includes('/api/v1/embeddings') ? 'embedding' : 'text',
    model_spec: { name: row.name || row.id, availableContextTokens: row.context_length || 131072, maxCompletionTokens: row.top_provider?.max_completion_tokens || 8192, offline: row.offline === true, privacy: 'private',
      capabilities: { supportsE2EE: false, supportsFunctionCalling: parameters.includes('tools'), supportsVision: inputs.includes('image'), supportsReasoning: parameters.includes('reasoning'),
        supportsReasoningEffort: parameters.includes('reasoning'), supportsResponseSchema: parameters.includes('response_format') },
      pricing: { input: prices(row.pricing?.prompt), output: prices(row.pricing?.completion) } } };
}
function limits(extra = {}) {
  return { data: { accessPermitted: true, apiTier: { id: 'paid', isCharged: true }, balances: { USD: 10, DIEM: 0, BUNDLED_CREDITS: 1 },
    nextEpochBegins: '2026-11-30T00:00:00Z', rateLimits: [{ apiModelId: 'fixture-free', rateLimits: [{ amount: 60, type: 'RPM' }] }], ...extra } };
}
module.exports = { model, limits };
