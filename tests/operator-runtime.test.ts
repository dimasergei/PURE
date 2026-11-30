import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MODEL, registryFromCatalog, type Tier, type TierRegistry } from '../lib/tiers';
import { JOBS } from '../lib/jobs';
import { resolve, bumpIf } from '../lib/resolve';
import { call, computeCost, prepareCall } from '../lib/call';
import { PERSONA } from '../lib/persona';
import { lint } from '../lib/lint';
import { COST_CAP_USD, HOP_CAP, OperatorError, readVeniceBalance, secret } from '../lib/guard';
import { createRun, executeRun } from '../lib/operator-runner';
import type { AgentRun } from '../lib/operator-store';

const tiers:Tier[]=['T0','T1','T2','T3','T4'];
function catalog():TierRegistry{return registryFromCatalog({data:tiers.map(tier=>({id:MODEL[tier],type:'text',model_spec:{
  capabilities:{supportsFunctionCalling:true,supportsReasoningEffort:true,reasoningEffortOptions:['low','max']},availableContextTokens:131072,maxOutputTokens:8192,
  pricing:{input:{usd:tier==='T0'?0.165:2},output:{usd:tier==='T0'?0.55:10},cache_input:{usd:0.03},cache_write:{usd:2.5}}
}}))},()=>{});}
const env={VENICE_INFERENCE_KEY:'fixture-inference-key'};
const actor={owner_hash:'a'.repeat(64),role:'ADMIN',actor_role:'ADMIN',method:'session'};
const json=(value:any,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});

test('all required jobs exist; judgment has a T2 floor and only T2–T4 send max effort',async()=>{
  for(const id of ['stock-cover','reorder-point','price-watch','cart-recovery','winback','review-request','daily-brief','ad-copy','supplier-chase','stockout-risk','margin-audit','support-triage'])assert.ok(JOBS[id]);
  for(const id of ['margin-audit','ad-copy','supplier-chase'])assert.equal(JOBS[id].tier,'T2');
  for(const tier of tiers){const route=await resolve({...JOBS['stock-cover'],tier},catalog());assert.equal(route.reasoning_effort,['T2','T3','T4'].includes(tier)?'max':undefined);}
  assert.equal((await resolve({...JOBS['margin-audit'],tier:'T0'},catalog())).tier,'T2');
  await assert.rejects(resolve(JOBS['stock-cover'],{models:{},warnings:[],checkedAt:''}),{code:'MODEL_UNAVAILABLE'});
});
test('model aliases require an exact catalog entry with tools, max reasoning and usable pricing',()=>{
  const warnings:string[]=[];
  const fixture={data:[{id:'glm-5-3-flash-uncensored',type:'text',model_spec:{capabilities:{supportsFunctionCalling:true},pricing:{input:{usd:.165},output:{usd:.55}}}}]};
  const registry=registryFromCatalog(fixture,s=>warnings.push(s));
  assert.equal(registry.models.T0?.id,'glm-5-3-flash-uncensored');assert.equal(warnings.length,5);assert.equal(registry.models.T2,undefined);
  fixture.data[0].model_spec.capabilities.supportsFunctionCalling=false;
  assert.equal(registryFromCatalog(fixture,()=>{}).models.T0,undefined);
});
test('escalation moves one tier exactly once, including contested T4',()=>{
  assert.deepEqual(bumpIf({tier:'T0',job:JOBS['stock-cover'],toolError:true}),{tier:'T1',escalated_from:'T0'});
  assert.equal(bumpIf({tier:'T1',escalated_from:'T0',job:JOBS['stock-cover'],lintFail:true}),null);
  assert.deepEqual(bumpIf({tier:'T0',job:{...JOBS['margin-audit'],tier:'T0'},output:'Short judgment.'}),{tier:'T1',escalated_from:'T0'});
  assert.deepEqual(bumpIf({tier:'T4',job:{...JOBS['ad-copy'],contested:true}}),{tier:'T4',escalated_from:'T4'});
});
test('inference payload carries exact persona, bounded tools, low-tier prefill and isolated key',async()=>{
  const route=await resolve(JOBS['stock-cover'],catalog());
  const prepared=prepareCall({route,job:JOBS['stock-cover'],snapshot:{fixture:true},tools:[],remainingUsd:.35});
  assert.equal(prepared.body.messages[0].content,PERSONA);assert.equal(prepared.body.messages.at(-1)?.content,'Reading snapshot.');
  assert.equal(prepared.body.venice_parameters.include_venice_system_prompt,false);assert.equal(prepared.body.temperature,.2);
  assert.equal(Object.hasOwn(prepared.body,'reasoning_effort'),false);assert.ok(prepared.reservedUsd<=.35);
  let calls=0;
  const result=await call(prepared,route,{env:{...env,VENICE_ADMIN_KEY:'fixture-admin-key'},fetchImpl:async(url,init)=>{
    calls++;assert.equal(url,'https://api.venice.ai/api/v1/chat/completions');assert.equal((init?.headers as any).Authorization,'Bearer '+env.VENICE_INFERENCE_KEY);
    assert.equal(JSON.stringify(init).includes('fixture-admin-key'),false);
    return json({choices:[{message:{content:'Verified fixture report.'}}],usage:{prompt_tokens:100,completion_tokens:20}});
  }});
  assert.equal(calls,1);assert.equal(result.cost_usd,(100*.165+20*.55)/1e6);
  const high=prepareCall({route:await resolve(JOBS['ad-copy'],catalog()),job:JOBS['ad-copy'],snapshot:{},tools:[],remainingUsd:.35});
  assert.equal(high.body.temperature,.7);assert.equal(high.body.reasoning_effort,'max');assert.notEqual(high.body.messages.at(-1)?.content,'Reading snapshot.');
});
test('cached and written prompt tokens are billed once; unknown usage or excessive budgets stop',async()=>{
  const model=catalog().models.T2!;
  assert.equal(computeCost({prompt_tokens:1000,completion_tokens:100,prompt_tokens_details:{cached_tokens:400,cache_creation_input_tokens:100}},model),(500*2+400*.03+100*2.5+100*10)/1e6);
  assert.throws(()=>computeCost({prompt_tokens:10,completion_tokens:2,prompt_tokens_details:{cached_tokens:20}},model),{code:'USAGE_INVALID'});
  assert.throws(()=>computeCost({prompt_tokens:100,completion_tokens:2,prompt_tokens_details:{cache_creation_input_tokens:10}},{...model,rates:{...model.rates,cacheWrite:null}}),{code:'USAGE_PRICE_UNKNOWN'});
  const route=await resolve(JOBS['ad-copy'],catalog());assert.throws(()=>prepareCall({route,job:JOBS['ad-copy'],snapshot:{large:'x'.repeat(300000)},tools:[],remainingUsd:.35}),{code:'COST_CAP'});
});
test('a higher provider cost receipt is charged against the cap instead of ignored',async()=>{
  const route=await resolve(JOBS['stock-cover'],catalog()),prepared=prepareCall({route,job:JOBS['stock-cover'],snapshot:{},tools:[],remainingUsd:.35});
  const value=await call(prepared,route,{env,fetchImpl:async()=>json({choices:[{message:{content:'Fixture report.'}}],usage:{prompt_tokens:100,completion_tokens:20},cost:{usd:.4}})});
  assert.equal(value.cost_usd,.4);assert.equal(value.provider_cost_usd,.4);
});
test('inference credentials support the legacy alias, prefer the canonical key and never fall back to admin',()=>{
  assert.equal(secret({VENICE_API_KEY:'fixture-legacy-inference'},'VENICE_INFERENCE_KEY'),'fixture-legacy-inference');
  assert.equal(secret({...env,VENICE_API_KEY:'fixture-legacy-inference'},'VENICE_INFERENCE_KEY'),env.VENICE_INFERENCE_KEY);
  assert.throws(()=>secret({VENICE_INFERENCE_KEY:'',VENICE_API_KEY:'fixture-legacy-inference'},'VENICE_INFERENCE_KEY'),{code:'KEY_NOT_CONFIGURED'});
  assert.throws(()=>secret({VENICE_ADMIN_KEY:'fixture-admin-only'},'VENICE_INFERENCE_KEY'),{code:'KEY_NOT_CONFIGURED'});
  assert.throws(()=>secret({VENICE_ADMIN_KEY:'same',VENICE_INFERENCE_KEY:'same'},'VENICE_INFERENCE_KEY'),{code:'KEY_SCOPE_COLLISION'});
  assert.throws(()=>secret({VENICE_ADMIN_KEY:'same',VENICE_API_KEY:'same'},'VENICE_INFERENCE_KEY'),{code:'KEY_SCOPE_COLLISION'});
});
test('balance preflight uses an inference-only key and retries the identical failed read once',async()=>{
  let attempts=0;
  const balance=await readVeniceBalance({env,fetchImpl:async(url,init)=>{
    attempts++;assert.equal(url,'https://api.venice.ai/api/v1/api_keys/rate_limits');assert.equal(init?.method,'GET');assert.equal((init?.headers as any).Authorization,'Bearer '+env.VENICE_INFERENCE_KEY);
    return attempts===1?json({},503):json({data:{accessPermitted:true,balances:{USD:3,DIEM:99,BUNDLED_CREDITS:50}}});
  }});assert.deepEqual(balance,{usd:3,canConsume:true,consumptionCurrency:null});assert.equal(attempts,2);
  attempts=0;await assert.rejects(readVeniceBalance({env,fetchImpl:async()=>{attempts++;return json({},503);}}),{code:'BALANCE_UNAVAILABLE'});assert.equal(attempts,2);
});
test('unknown USD and malformed access flags fail closed after one retry',async()=>{
  for(const body of [
    {data:{accessPermitted:true,balances:{USD:null,DIEM:99,BUNDLED_CREDITS:50}}},
    {data:{accessPermitted:true,balances:{DIEM:99}}},
    {data:{accessPermitted:true,balances:{USD:'3'}}},
    {data:{accessPermitted:'true',balances:{USD:3}}},
    {canConsume:true,balances:{usd:3}}
  ]){
    let attempts=0;await assert.rejects(readVeniceBalance({env,fetchImpl:async()=>{attempts++;return json(body);}}),{code:'BALANCE_UNKNOWN'});assert.equal(attempts,2);
  }
  for(const usd of [0,1.99,2])assert.deepEqual(await readVeniceBalance({env,fetchImpl:async()=>json({data:{accessPermitted:true,balances:{USD:usd,DIEM:99}}})}),{usd,canConsume:true,consumptionCurrency:null});
  assert.deepEqual(await readVeniceBalance({env,fetchImpl:async()=>json({data:{accessPermitted:false,balances:{USD:5}}})}),{usd:5,canConsume:false,consumptionCurrency:null});
});
test('voice lint catches exact phrases, curly apostrophes and report length without limiting assets',()=>{
  assert.ok(lint('It’s worth noting that stock is unknown.').some(value=>value.toLowerCase()==="it's worth noting"));
  assert.equal(lint('Verified stock remains unknown.').length,0);
  assert.ok(lint('word '.repeat(180)).includes('180-word limit'));assert.equal(lint('word '.repeat(180),{writtenAsset:true}).length,0);
});

function harness(jobId='stock-cover'){
  let run:any;const reserved=new Map<string,number>(),steps:any[]=[];const queue:any={halted:false,reason:null};let personas=0;
  const clone=()=>structuredClone(run);
  const store:any={
    ensurePersona:async(v:any)=>{personas++;return {...v,id:randomUUID(),active:true};},
    startRun:async(v:any)=>{assert.ok(personas>0,'Persona must exist before its FK is written');run={id:v.id,job_id:v.jobId,tier:v.tier,model:v.model,status:'queued',hops:0,cost_usd:0,reserved_usd:0,lint_fails:0,escalated_from:null,snapshot_json:v.snapshot,max_writes:v.maxWrites,cancel_requested:false,created_at:new Date().toISOString(),output:''};return clone();},
    claimRun:async()=>{run.status='running';return {run:clone(),claimed:true,leaseToken:randomUUID()};},getRun:async()=>clone(),
    getQueueState:async()=>({...queue}),haltQueue:async(reason:string)=>{queue.halted=true;queue.reason=reason;return queue;},
    snapshot:async()=>({fixture:{source:'test',data:{on_hand:null},coverage_days:5,insufficient_history:true}}),
    checkpointRun:async(v:any)=>{Object.assign(run,{status:v.status,...(v.snapshot?{snapshot_json:v.snapshot}:{}),...(v.tier?{tier:v.tier}:{}),...(v.model?{model:v.model}:{}),...(v.escalatedFrom?{escalated_from:v.escalatedFrom}:{}),...(v.lintFails!==undefined?{lint_fails:v.lintFails}:{}),...(v.output!==undefined?{output:v.output}:{}),...(v.reason!==undefined?{reason:v.reason}:{})});return clone();},
    reserveHop:async(v:any)=>{assert.ok(run.snapshot_json.data,'Snapshot must be durable before inference');if(run.hops>=HOP_CAP||run.cost_usd+run.reserved_usd+v.maxCostUsd>COST_CAP_USD)throw new OperatorError('COST_CAP','Cap',409,'capped');const stepId=randomUUID();reserved.set(stepId,v.maxCostUsd);run.hops++;run.reserved_usd+=v.maxCostUsd;return {stepId,reservedCostUsd:v.maxCostUsd,remainingCostUsd:.35-run.cost_usd-run.reserved_usd};},
    finishHop:async(v:any)=>{run.reserved_usd-=reserved.get(v.stepId)||0;reserved.delete(v.stepId);run.cost_usd+=v.actualCostUsd;if(v.costUncertain)run.cost_basis='reservation';steps.push(v);return clone();},
    recordStep:async(v:any)=>{const row={...v,id:randomUUID()};steps.push(row);return row;},listApprovals:async()=>[]
  };
  const deps:any={store,db:{rpc:async()=>({data:[],error:null})},actor,env,catalog:catalog(),checkBalance:async()=>({usd:5,canConsume:true,consumptionCurrency:null})};
  return {store,deps,get run(){return run as AgentRun;},queue,steps,start:()=>createRun(JOBS[jobId],{},deps)};
}
function turn(content:string,tools?:any[]){return {assistant:{role:'assistant' as const,content,...(tools?{tool_calls:tools}:{})},usage:{prompt_tokens:100,completion_tokens:20},cost_usd:.00003,provider_cost_usd:null};}
class NoTools{failed=new Set();definitions():any[]{return [];}remember(){}async execute():Promise<any>{throw new Error('No tool expected');}}
test('balance floor halts queue before inference and records a zero-cost capped run',async()=>{
  for(const [usd,canConsume] of [[0,true],[1.99,true],[1.99,false]] as const){
    const h=harness();h.deps.checkBalance=async()=>({usd,canConsume});h.deps.callModel=()=>{throw new Error('Must not call model');};
    const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'capped');assert.equal(result.cost_usd,0);assert.equal(result.hops,0);assert.equal(h.queue.halted,true);assert.match(result.reason!,/below the \$2\.00 operating floor/);
  }
});
test('denied inference access halts a funded queue without misreporting its USD balance',async()=>{
  const h=harness();h.deps.checkBalance=async()=>({usd:5,canConsume:false});h.deps.callModel=()=>{throw new Error('Must not call model');};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'capped');assert.equal(result.cost_usd,0);assert.equal(result.hops,0);assert.equal(h.queue.halted,true);assert.match(result.reason!,/denied access for the configured inference key/);assert.doesNotMatch(result.reason!,/below/);assert.equal(h.queue.reason,result.reason);
});
test('a clean run records verified snapshot and usage, with no write executor available',async()=>{
  const h=harness();h.deps.toolFactory=NoTools;h.deps.callModel=async()=>turn('Stock counts remain unknown. Read the missing demand links next. Cost is recorded with this run.');
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'completed');assert.equal(result.cost_usd,.00003);assert.equal(result.hops,1);assert.ok(result.snapshot_json.data);assert.ok(h.steps.some(row=>row.usage?.prompt_tokens===100));
});
test('two consecutive lint failures stop after the same-tier correction and queue human review',async()=>{
  const h=harness();h.deps.toolFactory=NoTools;h.deps.callModel=async()=>turn('As an AI, I cannot verify that figure.');
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'lint_dead');assert.equal(result.lint_fails,2);assert.equal(result.hops,2);assert.equal(result.tier,'T0');assert.equal(result.escalated_from,null);
});
test('lint correction runs first; a passing correction gets only one escalation',async()=>{
  const h=harness(),models:string[]=[];h.deps.toolFactory=NoTools;h.deps.callModel=async(p:any)=>{models.push(p.body.model);return turn(models.length===1?'Great question.':'Verified stock remains unknown. Read its missing demand links next.');};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'completed');assert.deepEqual(models,[MODEL.T0,MODEL.T0,MODEL.T1]);assert.equal(result.lint_fails,1);assert.equal(result.escalated_from,'T0');
});
test('a failed tool gets one identical retry, then only a failure report at the next tier',async()=>{
  const h=harness();let attempts=0,models=0;
  class BrokenTools extends NoTools{definitions(){return [{type:'function',function:{name:'fixture_read',description:'Read fixture',parameters:{type:'object',properties:{}}}}];}async execute(){attempts++;throw new OperatorError('FIXTURE_DOWN','Fixture connection failed.',502);}}
  h.deps.toolFactory=BrokenTools;h.deps.callModel=async(prepared:any)=>{models++;if(models===1)return turn('',[{id:'fixture-call',type:'function',function:{name:'fixture_read',arguments:'{}'}}]);assert.equal(prepared.body.tools.length,0);return turn('The connection failed twice. No change executed. Restore the connection before another run.');};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(attempts,2);assert.equal(models,2);assert.equal(result.status,'failed');assert.equal(result.escalated_from,'T0');
});
test('two unconfirmed model calls stop and retain both cost reservations',async()=>{
  const h=harness();let attempts=0;h.deps.toolFactory=NoTools;h.deps.callModel=async()=>{attempts++;throw new OperatorError('NETWORK_FAILURE','The model response is unconfirmed.',502);};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(attempts,2);assert.equal(result.status,'failed');assert.ok(result.cost_usd>0);assert.equal(result.cost_basis,'reservation');assert.equal(result.reserved_usd,0);
});
test('8 model hops cap a looping read-only run',async()=>{
  const h=harness();let calls=0;
  class LoopTools extends NoTools{definitions(){return [{type:'function',function:{name:'fixture_read',description:'Read fixture',parameters:{type:'object',properties:{}}}}];}async execute(){return {value:{count:1}};}}
  h.deps.toolFactory=LoopTools;h.deps.callModel=async()=>{calls++;return turn('',[{id:'call-'+calls,type:'function',function:{name:'fixture_read',arguments:'{}'}}]);};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'capped');assert.equal(result.hops,8);assert.equal(calls,8);
});
test('a write-cap breach stops immediately without retrying or escalating',async()=>{
  const h=harness();let attempts=0,calls=0;
  class CappedTools extends NoTools{definitions(){return [{type:'function',function:{name:'propose',description:'Fixture proposal',parameters:{type:'object',properties:{}}}}];}async execute(){attempts++;throw Object.assign(new Error('Write cap'),{code:'CAPPED'});}}
  h.deps.toolFactory=CappedTools;h.deps.callModel=async()=>{calls++;return turn('',[{id:'cap-call',type:'function',function:{name:'propose',arguments:'{}'}}]);};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'capped');assert.equal(attempts,1);assert.equal(calls,1);assert.equal(result.escalated_from,null);
});
test('a signal aborted before work starts causes no balance or inference request',async()=>{
  const h=harness(),controller=new AbortController();controller.abort();h.deps.signal=controller.signal;
  h.deps.checkBalance=async()=>{throw new Error('Balance must not be called');};h.deps.callModel=async()=>{throw new Error('Inference must not be called');};
  const result=await executeRun((await h.start()).id,h.deps);assert.equal(result.status,'cancelled');assert.equal(result.hops,0);assert.equal(result.cost_usd,0);
});
