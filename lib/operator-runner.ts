import { randomUUID } from 'node:crypto';
import { BALANCE_FLOOR_USD, COST_CAP_USD, OperatorError, assertBudget, readVeniceBalance, safeError, digest } from './guard';
import { PERSONA, PERSONA_VERSION } from './persona';
import { getJob, type Job } from './jobs';
import { validateTierRegistry, type TierRegistry, type Tier } from './tiers';
import { resolve, bumpIf, type Resolution } from './resolve';
import { call, prepareCall, type Message } from './call';
import { lint, correction } from './lint';
import { OperatorTools, sanitize, type ToolEnvironment } from './operator-tools';
import { chatEvidence } from './operator-context';
import type { AgentRun, Json, JsonObject, OperatorStore, RunStatus } from './operator-store';

export interface RunnerDependencies extends ToolEnvironment {
  store: OperatorStore; catalog?: TierRegistry; callModel?: typeof call;
  checkBalance?: typeof readVeniceBalance; toolFactory?: typeof OperatorTools; timeoutMs?: number;
}
export async function createRun(job:Job,context:JsonObject,deps:RunnerDependencies,id:string=randomUUID()):Promise<AgentRun>{
  await deps.store.ensurePersona({version:PERSONA_VERSION,rules:PERSONA});
  return deps.store.startRun({id,jobId:job.id,tier:job.tier,model:null,personaVersion:PERSONA_VERSION,maxWrites:job.maxWrites,
    snapshot:{context,job:{id:job.id,tier:job.tier,max_writes:job.maxWrites},data:null}});
}
/** A worker performs reads and proposals only. It never receives the approve/rollback executor. */
export async function executeRun(id:string,deps:RunnerDependencies):Promise<AgentRun>{
  const store=deps.store,claim=await store.claimRun({id,workerId:randomUUID()});
  if(!claim.claimed||!claim.leaseToken)return claim.run;
  let run=claim.run;
  const leaseToken=claim.leaseToken,job=getJob(run.job_id);
  if(!job)throw new OperatorError('JOB_NOT_FOUND','This job is not registered.',404);
  const controller=new AbortController(),signal=controller.signal;
  const timer=setTimeout(()=>controller.abort(new OperatorError('WORKER_DEADLINE','The worker reached its time limit.',409,'capped')),Math.min(250000,deps.timeoutMs||250000));
  timer.unref?.();
  const abort=()=>controller.abort(deps.signal?.reason);
  if(deps.signal?.aborted)abort();else deps.signal?.addEventListener('abort',abort,{once:true});
  let activeReservation:{stepId:string;reservedCostUsd:number;started:number}|null=null;
  let history:Message[]=[],snapshot:JsonObject=run.snapshot_json,route:Resolution,registry:TierRegistry;
  let lintFails=run.lint_fails||0,consecutiveLintFails=0,escalatedFrom:Tier|null=run.escalated_from;
  let toolsStopped=false,toolFailure=false,correcting=false,modelFailures=0;
  let correctionUsed=false,lintNeedsBump=false;
  const checkpoint=async(status:RunStatus,extra:Record<string,unknown>={})=>{
    run=await store.checkpointRun({id,leaseToken,status,...extra} as any);return run;
  };
  const check=async()=>{
    signal.throwIfAborted();
    run=await store.getRun(id);
    if(run.cancel_requested||run.status==='cancelled')throw new OperatorError('CANCELLED','The owner cancelled this run.',409,'cancelled');
    if(['capped','failed','lint_dead'].includes(run.status))throw new OperatorError('RUN_TERMINAL','This run has stopped.',409,run.status as any);
  };
  try{
    await check();
    const queue=await store.getQueueState();
    const balance=await (deps.checkBalance||readVeniceBalance)({env:deps.env,fetchImpl:deps.fetchImpl,signal});
    if(!balance.canConsume||balance.usd<BALANCE_FLOOR_USD){
      const lowBalance=balance.usd<BALANCE_FLOOR_USD;
      const reason=lowBalance?`Venice USD balance $${balance.usd.toFixed(2)} is below the $2.00 operating floor.`
        :'Venice denied access for the configured inference key. Check its consumption limits and credits.';
      await store.haltQueue(reason);
      throw new OperatorError(lowBalance?'BALANCE_FLOOR':'INFERENCE_ACCESS_DENIED',reason,409,'capped');
    }
    if(queue.halted)throw new OperatorError('QUEUE_HALTED',queue.reason||'The queue is halted.',409,'capped');
    registry=deps.catalog||await validateTierRegistry({env:deps.env,fetchImpl:deps.fetchImpl,signal});
    route=await resolve(job,registry);
    const persona=await store.ensurePersona({version:PERSONA_VERSION,rules:PERSONA});
    if(persona.rules!==PERSONA||persona.version!==PERSONA_VERSION)throw new OperatorError('PERSONA_DRIFT','The versioned persona does not match the release.',503);
    const data=await store.snapshot([...job.snapshot]);
    snapshot={...snapshot,data:sanitize(data),...(job.id==='chat'?{conversation:await chatEvidence(run,store,{...deps,signal})}:{}),balance:{usd:balance.usd,checked_at:new Date().toISOString()},catalog_checked_at:registry.checkedAt};
    await checkpoint('running',{tier:route.tier,model:route.model,snapshot});
    await store.recordStep({id,leaseToken,tool:'snapshot',args:{names:[...job.snapshot]},result:snapshot,ok:true,ms:0});
    const tools=new (deps.toolFactory||OperatorTools)(job,run,leaseToken,store,{...deps,signal});
    const escalate=async(flags:{lintFail?:boolean;toolError?:boolean;output?:string})=>{
      const next=bumpIf({tier:route.tier,escalated_from:escalatedFrom,job,...flags});
      if(!next)return false;
      route=await resolve(job,registry,next.tier);escalatedFrom=next.escalated_from;
      await checkpoint('running',{tier:route.tier,model:route.model,escalatedFrom});
      return true;
    };
    while(true){
      await check();assertBudget(run);
      const definitions=toolsStopped||correcting?[]:tools.definitions();
      const prepared=prepareCall({route,job,snapshot,history,tools:definitions,remainingUsd:COST_CAP_USD-run.cost_usd-run.reserved_usd,persona:persona.rules,personaVersion:persona.version});
      const reservation=await store.reserveHop({id,leaseToken,tool:'venice.chat.completions',kind:'model',args:{model:route.model,tier:route.tier,persona_version:persona.version,tool_names:definitions.map(d=>d.function.name)},maxCostUsd:prepared.reservedUsd});
      activeReservation={...reservation,started:Date.now()};
      let turn:Awaited<ReturnType<typeof call>>;
      try{turn=await (deps.callModel||call)(prepared,route,{env:deps.env,fetchImpl:deps.fetchImpl,signal});}
      catch(error){
        run=await store.finishHop({id,leaseToken,stepId:reservation.stepId,ok:false,result:safeError(error),actualCostUsd:reservation.reservedCostUsd,costUncertain:true,ms:Date.now()-activeReservation.started});
        activeReservation=null;modelFailures++;
        if(signal.aborted)throw error;
        if(modelFailures>=2||error instanceof OperatorError&&error.terminal==='capped')throw error;
        continue;
      }
      modelFailures=0;
      run=await store.finishHop({id,leaseToken,stepId:reservation.stepId,ok:true,result:{model:route.model,finish:turn.assistant.tool_calls?.length?'tools':'text',provider_cost_usd:turn.provider_cost_usd},
        actualCostUsd:turn.cost_usd,usage:turn.usage as unknown as Json,ms:Date.now()-activeReservation.started});
      activeReservation=null;
      if(turn.cost_usd>reservation.reservedCostUsd+1e-8||run.cost_usd>COST_CAP_USD+1e-8){
        await store.haltQueue('Venice reported a charge above its reserved maximum. Reconcile pricing before resuming.');
        throw new OperatorError('PROVIDER_COST_CHANGED','The model charge exceeded its verified reservation.',409,'capped');
      }
      await check();
      if(turn.assistant.tool_calls?.length){
        if(!definitions.length)throw new OperatorError('TOOLS_STOPPED','The model attempted tools after tool execution stopped.',409);
        history.push(turn.assistant);
        for(const toolCall of turn.assistant.tool_calls){
          if(toolsStopped){history.push({role:'tool',tool_call_id:toolCall.id,content:JSON.stringify({error:'Tool execution stopped after two failures.'})});continue;}
          await check();
          let args:JsonObject;try{args=JSON.parse(toolCall.function.arguments);}catch{throw new OperatorError('TOOL_ARGUMENTS_INVALID','The tool arguments are invalid.',400);}
          if(!args||typeof args!=='object'||Array.isArray(args))throw new OperatorError('TOOL_ARGUMENTS_INVALID','The tool arguments are invalid.',400);
          const key=digest({name:toolCall.function.name,args});
          if(tools.failed.has(key))throw new OperatorError('TOOL_RETRY_EXHAUSTED','This tool already failed twice.',409);
          let succeeded=false,lastError:unknown;
          for(let attempt=0;attempt<2;attempt++){
            const started=Date.now();
            try{
              const result=await tools.execute(toolCall.function.name,args);
              const step=await store.recordStep({id,leaseToken,tool:toolCall.function.name,args,result:result.value,ok:true,ms:Date.now()-started,
                ...(result.observation?{readTarget:result.observation.target,readValue:result.observation.value}:{})});
              if(result.observation)tools.remember({...result.observation,stepId:step.id});
              history.push({role:'tool',tool_call_id:toolCall.id,content:JSON.stringify({step_id:step.id,data:result.value})});
              succeeded=true;break;
            }catch(error){
              lastError=error;
              if(error instanceof OperatorError&&['capped','cancelled'].includes(error.terminal)||['CAPPED','CANCELLED','CONFLICT'].includes((error as any)?.code))throw error;
              await store.recordStep({id,leaseToken,tool:toolCall.function.name,args,result:safeError(error),ok:false,ms:Date.now()-started});
              if(signal.aborted)throw error;
              await check();
            }
          }
          if(!succeeded){
            tools.failed.add(key);toolsStopped=true;toolFailure=true;
            history.push({role:'tool',tool_call_id:toolCall.id,content:JSON.stringify({error:safeError(lastError),attempts:2})});
          }
        }
        if(toolFailure){await escalate({toolError:true});history.push({role:'system',content:'A tool failed twice. Stop all tools. Report the confirmed failure and stop. Do not use another source or claim the requested operation succeeded.'});}
        continue;
      }
      const output=String(turn.assistant.content||'').trim();
      if(!output)throw new OperatorError('EMPTY_OUTPUT','The model returned no report.',502);
      const failures=lint(output,{writtenAsset:job.writtenAsset});
      if(failures.length){
        lintFails++;consecutiveLintFails++;
        await checkpoint('running',{lintFails});
        if(consecutiveLintFails>=2||correctionUsed)return await checkpoint('lint_dead',{output,lintFails,reason:consecutiveLintFails>=2?'Two consecutive lint failures. Human review required.':'The one corrective retry is exhausted. Human review required.'});
        history.push(turn.assistant,{role:'system',content:correction(failures)});correcting=true;correctionUsed=true;lintNeedsBump=true;
        continue;
      }
      consecutiveLintFails=0;
      if(lintNeedsBump){
        lintNeedsBump=false;
        if(await escalate({lintFail:true})){history.push(turn.assistant,{role:'system',content:'The corrective retry passed. Review this report once at the escalated tier. Preserve its verified facts and do not perform tools.'});continue;}
      }
      if(!correcting&&!toolFailure&&await escalate({output})){history.push(turn.assistant,{role:'system',content:'Reassess this report at the escalated tier using the same evidence. Do not repeat completed tools or proposals.'});continue;}
      const approvals=(await store.listApprovals({limit:100,statuses:['pending']})).filter(a=>a.run_id===id);
      return await checkpoint(toolFailure?'failed':approvals.length?'waiting_approval':'completed',{output,lintFails,reason:toolFailure?'Tool failed twice; no alternate tool was attempted.':null});
    }
  }catch(error){
    if(activeReservation){
      try{await store.finishHop({id,leaseToken,stepId:activeReservation.stepId,ok:false,result:{code:'INTERRUPTED',message:'Model billing is unconfirmed; the reserved ceiling remains charged to the cap.'},actualCostUsd:activeReservation.reservedCostUsd,costUncertain:true,ms:Date.now()-activeReservation.started});}catch{/* Lease expiry retains the reservation durably. */}
    }
    const failure=signal.aborted?(signal.reason instanceof OperatorError?signal.reason:new OperatorError('CANCELLED','The run was cancelled.',409,'cancelled')):error;
    const status=failure instanceof OperatorError?failure.terminal:(failure as any)?.code==='CAPPED'?'capped':(failure as any)?.code==='CANCELLED'?'cancelled':'failed';
    try{return await checkpoint(status,{reason:safeError(failure).message,lintFails});}
    catch{return await store.getRun(id);}
  }finally{clearTimeout(timer);deps.signal?.removeEventListener('abort',abort);}
}
