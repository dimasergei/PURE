'use strict';
// Synthetic models/tools only; real disposable SQL with 15 ms added per RPC.
// Usage: node scripts/benchmark-studio-overhead.cjs [baseline-commit]
const repo = require('node:path').resolve(__dirname, '..');
const baseline = process.argv[2];
if (baseline && !/^[a-f0-9]{7,40}$/.test(baseline)) throw new Error('Supply a commit SHA, or omit it for the current code.');
const { fixture } = require(repo + '/tests/helpers/studio-storage-fixture.cjs');
const load = path => { if (!baseline) return require(repo + '/' + path); const Module = require('node:module'); const file = repo + '/' + path; const loaded = new Module(file, module); loaded.filename = file; loaded.paths = Module._nodeModulePaths(repo + '/lib'); loaded._compile(require('node:child_process').execFileSync('git', ['show', baseline + ':' + path], {cwd:repo,encoding:'utf8'}), file); return loaded.exports; };
const { executeSlice, storeFor } = load('lib/studio-agent.js');
const provider = require(repo + '/lib/studio-provider');
const tools = load('lib/studio-tools.js');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
 const f = await fixture();
 try {
  const runs=[];
  for (let sample=0;sample<3;sample++) {
   const t=await f.thread(), ordinary=storeFor(f.db,f.actor);
   const {run}=await ordinary.start({p_thread_id:t.id,p_expected_thread_version:t.version,p_request_id:randomUUID(),p_mode:'work',p_text:'Read one fixture record.',p_attachment_ids:[],p_routing:provider.normalizeRouting({}),p_project_id:null,p_project_version:null,p_connection_ids:[]});
   const calls=[],events=[],start=performance.now();let firstModelMs=null,turn=0;
   const db={rpc:async(name,args)=>{calls.push(name);await wait(15);return f.db.rpc(name,args);}};
   const model=({id:'fixture/free',name:'Fixture',context_length:131072,supported_parameters:['tools'],architecture:{input_modalities:['text'],output_modalities:['text']},pricing:{prompt:'0',completion:'0'}});
   const result=await executeSlice({run_id:run.id,actor:f.actor,emit:e=>events.push(e)}, {db,env:{},cancelPollMs:100000,progressIntervalMs:100000,toolRegistry:{prepareContext:async()=>{await wait(60);return {context_text:'Synthetic context'};},list:async()=>{await wait(60);return [{name:'fixture_read',id:'fixture_read',description:'Read fixture',read_only:true,cost_kind:'free',input_schema:{type:'object',properties:{}}}];},execute:async()=>{await wait(10);return {content:'Fixture read complete.'};}},provider:{catalog:async()=>{await wait(20);return [model];},selectRoute:()=>({provider:'venice',model_id:'fixture/free',model,cost_kind:'free',policy:provider.normalizeRouting({}),max_tokens:100,reason:'Fixture'}),estimateCost:()=>0,streamTurn:async({onEvent})=>{if(firstModelMs===null)firstModelMs=performance.now()-start;await wait(10);turn++;if(turn===1)return {assistant:{role:'assistant',content:null,tool_calls:[{id:'fixture-call',type:'function',function:{name:'fixture_read',arguments:'{}'}}]},usage:{cost:0}};await onEvent({type:'text_delta',text:'Fixture complete.'});return {assistant:{role:'assistant',content:'Fixture complete.'},usage:{cost:0}};}}});
   runs.push({status:result.run.status,error:result.error,first_model_ms:Math.round(firstModelMs),total_ms:Math.round(performance.now()-start),rpc_count:calls.length,checkpoints:calls.filter(x=>x.endsWith('_checkpoint')).length,models:turn,event_count:events.length,events:events.map(e=>e.type+(e.payload.phase?':'+e.payload.phase:''))});
  }
  const reads=[];
  for(let sample=0;sample<3;sample++){
   const counts={},count=name=>{counts[name]=(counts[name]||0)+1;return wait(30);};
   const start=performance.now();const ctx={actor:f.actor,env:{},run:{mode:'work',connection_ids:['11111111-1111-4111-a111-111111111111']},attachment_ids:['22222222-2222-4222-a222-222222222222'],store:{listProjects:async()=>{await count('projects');return [];},listMemories:async()=>{await count('memory');return [];},getSettings:async()=>{await count('settings');return {};},recordGet:async()=>{await count('connection');return {value:{name:'Fixture'}};}},files:{getContext:async()=>{await count('file_context');return {text:'Synthetic attachment',parts:[]};}}};
   await tools.prepareContext(ctx);reads.push({duration_ms:Math.round(performance.now()-start),calls:counts});
  }
  console.log(JSON.stringify({execute_slice:runs,prepare_context:reads},null,2));
 } finally {await f.pg.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
