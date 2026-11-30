import type { Tier } from './tiers';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export type RunStatus = 'queued' | 'running' | 'completed' | 'waiting_approval' | 'failed' | 'capped' | 'lint_dead' | 'cancelled';
export interface AgentRun {
  id: string;
  job_id: string;
  tier: Tier;
  model: string | null;
  escalated_from: Tier | null;
  status: RunStatus;
  cost_usd: number;
  reserved_usd: number;
  cost_basis: 'usage' | 'reservation';
  hops: number;
  lint_fails: number;
  max_writes: number;
  write_count: number;
  cancel_requested: boolean;
  snapshot_json: JsonObject;
  output: string;
  reason: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  persona_version: string | null;
}
export interface AgentStep {
  id: string;
  run_id: string;
  seq: number;
  kind: 'model' | 'tool';
  tool: string;
  args_json: Json;
  result_json: Json;
  usage_json: Json;
  ok: boolean | null;
  ms: number;
  read_target: string | null;
  read_value: Json;
}
export interface Approval {
  id: string;
  run_id: string;
  tool: string;
  target: string;
  before_json: Json;
  after_json: Json;
  payload_json: JsonObject;
  expected_effect: string;
  rollback_json: JsonObject;
  idem_key: string;
  status: 'pending' | 'executing' | 'approved' | 'rejected' | 'uncertain' | 'rolling_back' | 'rolled_back' | 'rollback_uncertain' | 'cancelled' | 'stale' | 'failed';
  result_json: Json;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  rollback_available: boolean;
  reason: string | null;
}
export interface Persona { id: string; version: string; rules: string; active: boolean; created_at: string }
export interface QueueState { halted: boolean; reason: string | null; updated_at: string | null; pending_count: number }
export interface SnapshotBlock {
  source: string | null;
  generated_at: string;
  window_days: number;
  coverage_days: number | null;
  coverage_basis?: string;
  insufficient_history: boolean;
  data: Json;
  missing_reason?: string;
  row_limit?: number;
  total_rows?: number;
  truncated?: boolean;
  rank_by?: string;
  units_basis?: string;
}
export interface RpcDb {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

export class OperatorStoreError extends Error {
  readonly status: number;
  readonly code: string;
  readonly sqlCode?: string;
  readonly operatorSafe = true;
  constructor(message: string, status = 503, code = 'STORAGE_UNAVAILABLE', sqlCode?: string) {
    super(message); this.name = 'OperatorStoreError'; this.status = status; this.code = code; this.sqlCode = sqlCode;
  }
}

const SQL_ERRORS: Record<string, [number, string, string]> = {
  '42501': [403, 'ACCESS_DENIED', 'An active ADMIN account is required.'],
  'P0002': [404, 'NOT_FOUND', 'The operator record does not exist.'],
  '40001': [409, 'CONFLICT', 'The record changed. Read its current state before acting.'],
  'PT409': [409, 'CONFLICT', 'The record changed. Read its current state before acting.'],
  '23505': [409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key belongs to a different operation.'],
  '54000': [409, 'CAPPED', 'The run reached its execution cap.'],
  '57014': [409, 'CANCELLED', 'The run was cancelled.'],
  '22023': [400, 'INVALID_REQUEST', 'The operator request is invalid.'],
  '22P02': [400, 'INVALID_REQUEST', 'The operator identifier is invalid.'],
  '23514': [400, 'INVALID_REQUEST', 'The operator request violates a required invariant.'],
  '23502': [400, 'INVALID_REQUEST', 'A required operator field is missing.'],
  '23503': [409, 'INVALID_REFERENCE', 'The linked operator record is unavailable.'],
};

/** Server-only persistence boundary. No table API, dynamic SQL, or browser key access. */
export function createOperatorStore({ db, ownerHash }: { db: RpcDb; ownerHash: string }) {
  if (!db?.rpc || !/^[a-f0-9]{64}$/.test(ownerHash || '')) {
    throw new OperatorStoreError('An active ADMIN account is required.', 403, 'ACCESS_DENIED');
  }
  async function rpc<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
    const result = await db.rpc('pure_operator_rpc', {
      p_actor_owner_hash: ownerHash, p_action: action, p_data: data,
    });
    if (result.error) {
      const [status, code, message] = SQL_ERRORS[result.error.code || ''] || [503, 'STORAGE_UNAVAILABLE', 'Operator storage is unavailable.'];
      const detail=code==='CAPPED'&&['approval_propose','native_approve'].includes(action)?'The run reached its declared write cap (MAX_WRITES).':message;
      throw new OperatorStoreError(detail, status, code, result.error.code);
    }
    const row = result.data as { capped?: boolean; reason?: string } | null;
    if (row?.capped) throw new OperatorStoreError(row.reason || 'The run reached its execution cap.', 409, 'CAPPED');
    return result.data as T;
  }
  const store = {
    ensurePersona: (p: { version: string; rules: string }) => rpc<Persona>('persona_ensure', p),
    getPersona: () => rpc<Persona | null>('persona_get'),
    startRun: (p: { id: string; jobId: string; tier: Tier; model: string | null; personaVersion?: string; maxWrites?: number; snapshot: JsonObject }) => rpc<AgentRun>('run_start', p),
    getRun: (id: string) => rpc<AgentRun>('run_get', { id }),
    listRuns: (p: { limit?: number; threadId?: string } = {}) => rpc<AgentRun[]>('run_list', p),
    claimRun: (p: { id: string; workerId: string }) => rpc<{ run: AgentRun; leaseToken: string | null; claimed: boolean }>('run_claim', p),
    checkpointRun: (p: { id: string; leaseToken: string; status: RunStatus; output?: string; tier?: Tier; model?: string | null; escalatedFrom?: Tier; lintFails?: number; reason?: string | null; snapshot?: JsonObject }) => rpc<AgentRun>('run_checkpoint', p),
    cancelRun: (id: string) => rpc<AgentRun>('run_cancel', { id }),
    reserveHop: (p: { id: string; leaseToken: string; tool?: string; kind?: 'model' | 'tool'; args?: Json; maxCostUsd: number }) => rpc<{ stepId: string; reservedCostUsd: number; remainingCostUsd: number }>('hop_reserve', p),
    finishHop: (p: { id: string; leaseToken: string; stepId: string; ok: boolean; result: Json; actualCostUsd: number; usage?: Json; ms?: number; readTarget?: string; readValue?: Json; costUncertain?: boolean }) => rpc<AgentRun>('hop_finish', p),
    recordStep: (p: { id: string; leaseToken: string; tool: string; args: Json; result: Json; ok: boolean; ms: number; readTarget?: string; readValue?: Json }) => rpc<AgentStep>('step_record', p),
    proposeApproval: (p: { runId: string; leaseToken: string; tool: string; target: string; before: Json; after: Json; payload: JsonObject; expectedEffect: string; rollback: JsonObject; idemKey: string; readStepId: string }) => rpc<Approval>('approval_propose', p),
    getApproval: (id: string) => rpc<Approval>('approval_get', { id }),
    listApprovals: (p: { limit?: number; statuses?: string[] } = {}) => rpc<Approval[]>('approval_list', p),
    claimApproval: (p: { id: string; decisionId: string }) => rpc<{ approval: Approval; claimToken: string | null; claimed: boolean }>('approval_claim', p),
    finishApproval: (p: { id: string; claimToken: string; result: Json; after: Json; rollbackTokenHash: string }) => rpc<Approval>('approval_finish', p),
    uncertainApproval: (p: { id: string; claimToken: string; reason: string }) => rpc<Approval>('approval_uncertain', p),
    markApprovalStale: (p: { id: string; claimToken: string; reason: string }) => rpc<Approval>('approval_stale', p),
    failApproval: (p: { id: string; claimToken: string; reason: string; effectNotStarted: boolean }) => rpc<Approval>('approval_fail', p),
    rejectApproval: (p: { id: string; note: string }) => rpc<Approval>('approval_reject', p),
    claimRollback: (p: { id: string; tokenHash: string }) => rpc<{ approval: Approval; claimToken: string | null; claimed: boolean }>('rollback_claim', p),
    finishRollback: (p: { id: string; claimToken: string; result: Json; after: Json }) => rpc<Approval>('rollback_finish', p),
    uncertainRollback: (p: { id: string; claimToken: string; reason: string }) => rpc<Approval>('rollback_uncertain', p),
    executeNativeApproval: (p: { id: string; decisionId: string; rollbackTokenHash: string }) => rpc<{ approval: Approval; result: Json; alreadyApplied: boolean }>('native_approve', p),
    executeNativeRollback: (p: { id: string; tokenHash: string; decisionId?: string }) => rpc<{ approval: Approval; result: Json; alreadyApplied: boolean }>('native_rollback', p),
    readInventoryItem: (id: string) => rpc<JsonObject>('inventory_item', { id }),
    listInventory: (p: { limit?: number; search?: string } = {}) => rpc<JsonObject[]>('inventory_list', p),
    snapshot: (names: string[]) => rpc<Record<string, SnapshotBlock>>('snapshot', { names }),
    recordWebhook: (p: { provider: 'stripe' | 'shippo'; eventId: string; digest: string; payload: JsonObject }) => rpc<{ received: true; duplicate: boolean; id: string }>('webhook_record', p),
    getQueueState: () => rpc<QueueState>('queue_get'),
    haltQueue: (reason: string) => rpc<QueueState>('queue_halt', { reason }),
    resumeQueue: (p: { decisionId: string; reason: string }) => rpc<QueueState>('queue_resume', p),
  };
  return store;
}
export type OperatorStore = ReturnType<typeof createOperatorStore>;
