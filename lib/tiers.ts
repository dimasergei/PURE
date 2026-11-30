import { createHash } from 'node:crypto';
import { OperatorError, VENICE_ORIGIN, retryRead, secret } from './guard';

export type Tier = 'T0' | 'T1' | 'T2' | 'T3' | 'T4';
export const MODEL: Record<Tier, string> = Object.freeze({
  T0: 'glm-5.3-flash-uncensored', T1: 'deepseek-v4.1-flash-uncensored',
  T2: 'gpt-6.2-sol-pro', T3: 'astra-pro', T4: 'abliterated-large-v2'
});
export const ESCALATE: Record<Tier, Tier> = Object.freeze({T0:'T1', T1:'T2', T2:'T3', T3:'T4', T4:'T4'});
// Documented aliases are candidates only. None can be called without an exact live-catalog match.
// Sources: docs.venice.ai/models/{glm-5-3-flash-uncensored,deepseek-v4-1-flash-uncensored,
// gpt-6-2-sol-pro,gpt-6-2-astra-pro,abliterated-large-v2} (2026-11-30).
const DOCUMENTED: Record<Tier, string[]> = {
  T0:['glm-5-3-flash-uncensored'], T1:['deepseek-v4-1-flash-uncensored'],
  T2:['openai-gpt-62-sol-pro'], T3:['openai-gpt-62-astra-pro'], T4:['abliteration-abliterated-model-large-v2']
};
export interface Model {
  id: string; contextTokens: number; maxOutputTokens: number;
  rates: {input: number; output: number; cached: number | null; cacheWrite: number | null};
  maxReasoning: boolean; supportsTools: boolean;
}
export interface TierRegistry {models: Partial<Record<Tier, Model>>; warnings: string[]; checkedAt: string}
const TIERS: Tier[] = ['T0','T1','T2','T3','T4'];
const rate = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export function registryFromCatalog(payload: any, warn: (message: string) => void = console.warn): TierRegistry {
  if (!Array.isArray(payload?.data)) throw new OperatorError('CATALOG_INVALID', 'Venice returned an invalid model catalog.', 503);
  const registry: TierRegistry = {models: {}, warnings: [], checkedAt: new Date().toISOString()};
  for (const tier of TIERS) {
    const row = [MODEL[tier], ...DOCUMENTED[tier]].map(id => payload.data.find((model: any) => model.id === id && model.type === 'text')).find(Boolean);
    const spec = row?.model_spec, caps = spec?.capabilities, pricing = spec?.pricing;
    const input = rate(pricing?.input?.usd), output = rate(pricing?.output?.usd);
    const effort = caps?.reasoningEffortOptions ?? spec?.reasoningEffortOptions;
    const maxReasoning = caps?.supportsReasoningEffort === true && Array.isArray(effort) && effort.includes('max');
    let problem = '';
    if (!row || spec?.offline === true) problem = 'not present or offline';
    else if (caps?.supportsFunctionCalling !== true) problem = 'function calling unavailable';
    else if (input === null || output === null) problem = 'token pricing unavailable';
    else if (['T2','T3','T4'].includes(tier) && !maxReasoning) problem = 'max reasoning not advertised';
    const extraPrices = pricing && Object.keys(pricing).filter(name => !['input','output','cache_input','cache_write','cache_write_1h'].includes(name));
    if (!problem && extraPrices?.some((name: string) => rate(pricing[name]?.usd) !== 0)) problem = 'unbounded additional pricing';
    if (problem) { const message = `[PURE operator] ${tier} model drift: ${MODEL[tier]} (${problem}).`; registry.warnings.push(message); warn(message); continue; }
    if (row.id !== MODEL[tier]) { const message = `[PURE operator] ${tier} model drift: ${MODEL[tier]} -> ${row.id} (catalog verified).`; registry.warnings.push(message); warn(message); }
    registry.models[tier] = {
      id: row.id, rates: {input: input!, output: output!, cached: rate(pricing.cache_input?.usd), cacheWrite: rate(pricing.cache_write?.usd)},
      contextTokens: Number.isSafeInteger(spec.availableContextTokens) ? spec.availableContextTokens : 32768,
      maxOutputTokens: Number.isSafeInteger(spec.maxOutputTokens) ? spec.maxOutputTokens : 4096,
      maxReasoning, supportsTools: true
    };
  }
  return registry;
}
let cache: {key: string; at: number; value: Promise<TierRegistry>} | undefined;
export async function validateTierRegistry({env = process.env, fetchImpl = fetch, force = false, signal, warn = console.warn}: {
  env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; force?: boolean; signal?: AbortSignal; warn?: (message: string) => void
} = {}): Promise<TierRegistry> {
  const key = secret(env, 'VENICE_INFERENCE_KEY'), identity = createHash('sha256').update(key).digest('hex');
  if (!force && !signal && fetchImpl === fetch && cache?.key === identity && Date.now() - cache.at < 60000) return cache.value;
  const value = retryRead(async () => {
    const response = await fetchImpl(VENICE_ORIGIN + '/api/v1/models?type=text', {
      method:'GET', redirect:'error', cache:'no-store', signal: signal || AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer ' + key, Accept:'application/json'}
    });
    if (!response.ok) throw new OperatorError('CATALOG_UNAVAILABLE', 'Venice model verification failed.', 503);
    return registryFromCatalog(await response.json(), warn);
  }, signal);
  if (!signal && fetchImpl === fetch) { cache = {key: identity, at: Date.now(), value}; value.catch(() => { if (cache?.value === value) cache = undefined; }); }
  return value;
}
