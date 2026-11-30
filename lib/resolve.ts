import { ESCALATE, type Tier, type Model, type TierRegistry, validateTierRegistry } from './tiers';
import type { Job } from './jobs';
import { OperatorError } from './guard';
export interface Resolution {tier: Tier; model: string; reasoning_effort?: 'max'; catalogModel: Model}
export async function resolve(job: Job, registry?: TierRegistry, override?: Tier): Promise<Resolution> {
  const tier = override || (job.judgment && ['T0','T1'].includes(job.tier) ? 'T2' : job.tier);
  const catalogModel = (registry || await validateTierRegistry()).models[tier];
  if (!catalogModel) throw new OperatorError('MODEL_UNAVAILABLE', `${tier} has no verified compatible model.`, 503);
  return {tier,model:catalogModel.id,catalogModel,...(['T2','T3','T4'].includes(tier) ? {reasoning_effort:'max' as const} : {})};
}
export interface BumpState {tier: Tier; escalated_from?: Tier | null; lintFail?: boolean; toolError?: boolean; output?: string; job: Job}
export function bumpIf(run: BumpState): {tier: Tier; escalated_from: Tier} | null {
  if (run.escalated_from) return null;
  const shortJudgment = run.job.judgment && ['T0','T1'].includes(run.tier) && (run.output || '').trim().split(/\s+/).filter(Boolean).length < 40;
  if (!run.lintFail && !run.toolError && !shortJudgment && !run.job.contested) return null;
  return {tier: ESCALATE[run.tier], escalated_from: run.tier};
}
