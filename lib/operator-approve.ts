import { createHmac, randomUUID } from 'node:crypto';
import { OperatorError, UUID, digest, equalSecret } from './guard';
import type { ToolEnvironment } from './operator-tools';
import type { Approval, OperatorStore } from './operator-store';

export function rollbackToken(approval:Pick<Approval,'id'|'idem_key'>,ownerHash:string,env:NodeJS.ProcessEnv=process.env):string{
  const key=env.ADMIN_AUTH_SIGNING_SECRET;
  if(!key||key.length<32)throw new OperatorError('ROLLBACK_KEY_MISSING','The rollback signing key is not configured.',503);
  return approval.id+'.'+createHmac('sha256',key).update('pure-operator-rollback-v1\n'+ownerHash+'\n'+approval.id+'\n'+approval.idem_key).digest('base64url');
}
function nativeOnly(approval:Approval):void{
  // Remote hints cannot prove an atomic external mutation and local audit commit.
  if(!['inventory_adjust','inventory_update','inventory_archive'].includes(approval.tool))
    throw new OperatorError('WRITE_ADAPTER_UNVERIFIED','This connected-app write requires a verified idempotency and rollback adapter before execution.',409);
}
export async function approve(id:string,store:OperatorStore,deps:ToolEnvironment){
  const current=await store.getApproval(id);nativeOnly(current);
  const token=rollbackToken(current,deps.actor.owner_hash,deps.env),tokenHash=digest(token);
  if(current.status==='approved')return {approval:current,rollback_token:token,replayed:true};
  if(current.status!=='pending')throw new OperatorError('APPROVAL_NOT_PENDING','This approval is no longer pending.',409);
  const args={id,decisionId:randomUUID(),rollbackTokenHash:tokenHash};let result;
  // Both attempts use one immutable decision ID. The RPC replays a committed result.
  try{result=await store.executeNativeApproval(args);}catch{result=await store.executeNativeApproval(args);}
  return {approval:result.approval,rollback_token:token,replayed:result.alreadyApplied};
}
export async function rollback(token:string,store:OperatorStore,deps:ToolEnvironment){
  const id=token.split('.')[0];if(!UUID.test(id))throw new OperatorError('INVALID_ROLLBACK','The rollback token is invalid.',400);
  const current=await store.getApproval(id);nativeOnly(current);
  if(!equalSecret(token,rollbackToken(current,deps.actor.owner_hash,deps.env)))throw new OperatorError('INVALID_ROLLBACK','The rollback token is invalid.',403);
  const tokenHash=digest(token);
  if(current.status==='rolled_back')return {approval:current,replayed:true};
  if(current.status!=='approved')throw new OperatorError('ROLLBACK_UNAVAILABLE','This change is not available for rollback.',409);
  const args={id,tokenHash,decisionId:randomUUID()};let result;
  try{result=await store.executeNativeRollback(args);}catch{result=await store.executeNativeRollback(args);}
  return {approval:result.approval,replayed:result.alreadyApplied};
}
