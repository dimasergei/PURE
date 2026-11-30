import { createHash, timingSafeEqual } from 'node:crypto';
import { OperatorStoreError } from './operator-store';

export const HOP_CAP = 8;
export const COST_CAP_USD = 0.35;
export const BALANCE_FLOOR_USD = 2.00;
export const MAX_WRITES = 1;
export const AUTO_ALLOW: readonly string[] = Object.freeze([]);
export const CLEAN_RUNS_REQUIRED = 50;
export const VENICE_ORIGIN = 'https://api.venice.ai';
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export class OperatorError extends Error {
  constructor(public code: string, message: string, public status = 409,
    public terminal: 'failed' | 'capped' | 'lint_dead' | 'cancelled' = 'failed') {
    super(message); this.name = 'OperatorError';
  }
}
export function serverOnly(): void {
  if (typeof window !== 'undefined') throw new OperatorError('SERVER_ONLY', 'Operator access requires the server.', 403);
}
export function secret(env: NodeJS.ProcessEnv, name: 'VENICE_ADMIN_KEY' | 'VENICE_INFERENCE_KEY'): string {
  serverOnly();
  // The existing production key is inference-only. Keep its server-side name
  // usable without granting it admin scope or requiring credential rotation.
  const inference = env.VENICE_INFERENCE_KEY ?? env.VENICE_API_KEY;
  const value = (name === 'VENICE_INFERENCE_KEY' ? inference : env[name])?.trim();
  if (!value || value.length > 4096 || /\s/.test(value)) throw new OperatorError('KEY_NOT_CONFIGURED', `${name} is not configured.`, 503);
  if (env.VENICE_ADMIN_KEY?.trim() && env.VENICE_ADMIN_KEY.trim() === inference?.trim())
    throw new OperatorError('KEY_SCOPE_COLLISION', 'Use separate Venice admin and inference keys.', 503);
  return value;
}
export function stable(value: unknown): string {
  return JSON.stringify(value, (_key, row) => row && typeof row === 'object' && !Array.isArray(row)
    ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row);
}
export function digest(value: unknown): string { return createHash('sha256').update(stable(value)).digest('hex'); }
export function equalSecret(left: string, right: string): boolean {
  if (!left || !right) return false;
  return timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
}
export function assertBudget({ hops, cost_usd, reserved_usd = 0 }: {hops: number; cost_usd: number; reserved_usd?: number}): void {
  if (!Number.isFinite(cost_usd) || !Number.isFinite(reserved_usd) || cost_usd < 0 || reserved_usd < 0)
    throw new OperatorError('COST_UNKNOWN', 'The run cost cannot be verified.', 409, 'capped');
  if (hops >= HOP_CAP) throw new OperatorError('HOP_CAP', 'The run reached 8 model calls.', 409, 'capped');
  if (cost_usd + reserved_usd >= COST_CAP_USD - 1e-9) throw new OperatorError('COST_CAP', 'The run reached its $0.35 cap.', 409, 'capped');
}
export function safeError(error: unknown): {code: string; message: string} {
  return error instanceof OperatorError || error instanceof OperatorStoreError ? {code: error.code, message: error.message}
    : {code: 'OPERATION_FAILED', message: 'The operation failed. Its result is unconfirmed.'};
}
/** Only reads are retried. A repeated failure ends this operation; callers cannot change its arguments. */
export async function retryRead<T>(action: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try { return await action(); } catch (error) {
      if (attempt === 1 || signal?.aborted) throw error;
    }
  }
}
export async function readVeniceBalance({env = process.env, fetchImpl = fetch, signal}: {
  env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; signal?: AbortSignal
} = {}): Promise<{usd: number; canConsume: boolean; consumptionCurrency: string | null}> {
  const key = secret(env, 'VENICE_INFERENCE_KEY');
  return retryRead(async () => {
    const response = await fetchImpl(VENICE_ORIGIN + '/api/v1/api_keys/rate_limits', {
      method: 'GET', redirect: 'error', cache: 'no-store', signal: signal || AbortSignal.timeout(20000),
      headers: {Authorization: 'Bearer ' + key, Accept: 'application/json'}
    });
    if (!response.ok) throw new OperatorError('BALANCE_UNAVAILABLE', 'Venice balance verification failed.', 503);
    const body = (await response.json())?.data;
    if (typeof body?.balances?.USD !== 'number' || !Number.isFinite(body.balances.USD) || typeof body.accessPermitted !== 'boolean')
      throw new OperatorError('BALANCE_UNKNOWN', 'Venice did not return a verified USD balance.', 503);
    return {usd: body.balances.USD, canConsume: body.accessPermitted, consumptionCurrency: null};
  }, signal);
}
