import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import Stripe from 'stripe';
import { handleOperator } from '../lib/operator-api';
import { approve, rollback, rollbackToken } from '../lib/operator-approve';
import { verifyHook } from '../lib/operator-hook';
import { chatEvidence, readChatFile } from '../lib/operator-context';

const actor={method:'session',role:'ADMIN',actor_role:'ADMIN',owner_hash:'a'.repeat(64),impersonating:false};
const env={ADMIN_AUTH_SIGNING_SECRET:'fixture-signing-secret-with-more-than-32-characters',ADMIN_AUTH_EMAIL:'fixture@example.invalid',VENICE_INFERENCE_KEY:'fixture-inference',CRON_SECRET:'fixture-cron-secret-with-more-than-32-characters'};
function response(){return {statusCode:200,headers:{} as Record<string,string>,value:undefined as any,setHeader(k:string,v:string){this.headers[k]=v;},status(n:number){this.statusCode=n;return this;},json(value:any){this.value=value;return this;}};}
function request(body:any={},method='POST',query:any={}){return {method,body,query,headers:{'content-type':'application/json'}} as any;}
const base:any={env,db:{rpc:async()=>({data:null,error:null})},authenticate:async()=>actor};
async function api(action:any,req:any,deps:any={}){const res=response();await handleOperator(req,res as any,action,{...base,...deps});return res;}
test('request routing rejects model overrides, unknown jobs and non-owner sessions',async()=>{
  assert.equal((await api('run',request({job_id:'stock-cover',model:'chosen-by-client'}))).statusCode,400);
  assert.equal((await api('run',request({job_id:'unknown'}))).statusCode,404);
  assert.equal((await api('run',request({job_id:'stock-cover',message:'extra'}))).statusCode,400);
  for(const patch of [{role:'TEAM'},{method:'legacy'},{actor_role:'TEAM'},{impersonating:true}])assert.equal((await api('run',request({},'GET'),{authenticate:async()=>({...actor,...patch})})).statusCode,403);
});
test('POST job_id creates a server-routed queued run and schedules its worker',async()=>{
  let saved:any,scheduled:Promise<any>|undefined;const store:any={ensurePersona:async()=>({}),startRun:async(v:any)=>{saved=v;return {id:v.id,status:'queued',snapshot_json:v.snapshot,tier:v.tier,cost_usd:0};},claimRun:async()=>({claimed:false,run:{id:saved.id,status:'queued'}})};
  const res=await api('run',request({job_id:'margin-audit'}),{store,schedule:(value:Promise<any>)=>{scheduled=value;}});
  assert.equal(res.statusCode,202);assert.equal(saved.tier,'T2');assert.equal(saved.model,null);assert.equal(saved.maxWrites,1);assert.ok(scheduled);await scheduled;
});
test('Chat validates saved text attachments and keeps stable request identity',async()=>{
  const thread=randomUUID(),fileId=randomUUID(),requestId=randomUUID();let input:any;
  const file:any={id:fileId,name:'fixture.txt',mime:'text/plain',status:'ready',thread_id:randomUUID(),project_id:null,extraction:{status:'ready',truncated:false},text:'Verified fixture text.'};
  const db={rpc:async(name:string)=>({data:name==='pure_admin_studio_get_thread'?{id:thread,messages:[]}:file,error:null})};
  const store:any={ensurePersona:async()=>({}),startRun:async(v:any)=>{input=v;return {id:v.id,status:'completed',snapshot_json:v.snapshot};}};
  const res=await api('run',request({job_id:'chat',message:'Review the attachment.',thread_id:thread,request_id:requestId,attachment_ids:[fileId,fileId]}),{db,store});
  assert.equal(res.statusCode,200);assert.equal(input.id,requestId);assert.deepEqual(input.snapshot.context.attachment_ids,[fileId]);assert.equal(Object.hasOwn(input.snapshot.context,'text'),false);
  file.mime='image/png';assert.equal((await api('run',request({job_id:'chat',message:'Read image.',request_id:randomUUID(),thread_id:thread,attachment_ids:[fileId]}),{db,store})).statusCode,400);
});
test('Chat evidence contains bounded history, extracted text and conversation context',async()=>{
  const thread=randomUUID(),fileId=randomUUID();
  const db={rpc:async(name:string)=>({data:name==='pure_admin_studio_get_thread'?{id:thread,context:'Verified conversation context.',messages:Array.from({length:30},(_,i)=>({role:i%2?'assistant':'user',content:'x'.repeat(2000),created_at:new Date(i*1000).toISOString()}))}:{id:fileId,name:'fixture.txt',mime:'text/plain',status:'ready',thread_id:thread,extraction:{status:'ready',truncated:false},text:'z'.repeat(12000)},error:null})};
  const run:any={id:randomUUID(),created_at:new Date().toISOString(),snapshot_json:{context:{thread_id:thread,attachment_ids:[fileId]}}};
  const evidence:any=await chatEvidence(run,{listRuns:async()=>[]} as any,{db,actor});
  assert.ok(evidence.history.reduce((n:number,m:any)=>n+m.content.length,0)<=10000);assert.equal(evidence.history_truncated,true);
  assert.equal(evidence.attachments[0].text.length,10000);assert.equal(evidence.attachments[0].truncated,true);assert.equal(evidence.conversation_context,'Verified conversation context.');
  await assert.rejects(readChatFile(fileId,null,{db:{rpc:async()=>({data:null,error:{code:'42501'}})},actor}),{code:'FILE_UNAVAILABLE'});
});
test('Queue filters before limiting and marks generic writes blocked',async()=>{
  const thread=randomUUID();let options:any;const store:any={listRuns:async(v:any)=>{options=v;return [];},listApprovals:async()=>[{id:randomUUID(),tool:'connection_change',status:'pending'}],getQueueState:async()=>({halted:false,pending_count:1})};
  const res=await api('run',request(undefined,'GET',{thread_id:thread}),{store});assert.equal(res.statusCode,200);assert.equal(options.threadId,thread);assert.equal(res.value.approvals[0].executable,false);assert.ok(res.value.approvals[0].execution_block_reason);
});
test('Cron requires bearer authentication and stays off until activation',async()=>{
  assert.equal((await api('cron',request(undefined,'GET',{job:'stock-cover'}))).statusCode,401);
  const req=request(undefined,'GET',{job:'stock-cover'});req.headers.authorization='Bearer '+env.CRON_SECRET;
  const result=await api('cron',req);assert.equal(result.statusCode,503);assert.equal(result.value.error.code,'CRON_DISABLED');
});
test('Queue resume preserves the USD floor and separately checks inference access',async()=>{
  for(const [usd,accessPermitted,code] of [[0,true,'BALANCE_FLOOR'],[1.99,true,'BALANCE_FLOOR'],[1.99,false,'BALANCE_FLOOR'],[5,false,'INFERENCE_ACCESS_DENIED']] as const){
    let resumed=0;const store:any={getQueueState:async()=>({halted:true}),resumeQueue:async()=>{resumed++;return {halted:false};}};
    const result=await api('queue',request({action:'resume'}),{store,fetchImpl:async(url:string,init:RequestInit)=>{
      assert.equal(url,'https://api.venice.ai/api/v1/api_keys/rate_limits');assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+env.VENICE_INFERENCE_KEY);
      return Response.json({data:{accessPermitted,balances:{USD:usd,DIEM:99,BUNDLED_CREDITS:50}}});
    }});assert.equal(result.statusCode,409);assert.equal(result.value.error.code,code);assert.equal(resumed,0);
    if(code==='INFERENCE_ACCESS_DENIED')assert.doesNotMatch(result.value.error.message,/below/);
  }
});
test('Queue resume rejects unknown USD and accepts exactly $2 with an inference-only legacy key',async()=>{
  let resumed=0;const store:any={getQueueState:async()=>({halted:true}),resumeQueue:async()=>{resumed++;return {halted:false};}};
  for(const usd of [null,undefined,'5']){
    let attempts=0;const result=await api('queue',request({action:'resume'}),{store,fetchImpl:async()=>{attempts++;return Response.json({data:{accessPermitted:true,balances:{USD:usd,DIEM:99}}});}});
    assert.equal(result.statusCode,503);assert.equal(result.value.error.code,'BALANCE_UNKNOWN');assert.equal(attempts,2);assert.equal(resumed,0);
  }
  const result=await api('queue',request({action:'resume'}),{store,env:{...env,VENICE_INFERENCE_KEY:undefined,VENICE_API_KEY:'fixture-legacy-inference'},fetchImpl:async(url:string,init:RequestInit)=>{
    assert.equal(url,'https://api.venice.ai/api/v1/api_keys/rate_limits');assert.equal(new Headers(init.headers).get('authorization'),'Bearer fixture-legacy-inference');
    return Response.json({data:{accessPermitted:true,balances:{USD:2}}});
  }});assert.equal(result.statusCode,200);assert.equal(result.value.queue.halted,false);assert.equal(resumed,1);
});
test('Approval retries its atomic RPC once with the same decision and rollback identity',async()=>{
  const row:any={id:randomUUID(),run_id:randomUUID(),tool:'inventory_adjust',status:'pending',idem_key:'fixture-write'};const attempts:any[]=[];
  const store:any={getApproval:async()=>row,executeNativeApproval:async(v:any)=>{attempts.push(v);if(attempts.length===1)throw new Error('Lost response');return {approval:{...row,status:'approved'},alreadyApplied:true};}};
  const result=await approve(row.id,store,{...base,actor});assert.equal(attempts.length,2);assert.deepEqual(attempts[0],attempts[1]);assert.equal(result.replayed,true);assert.equal(result.rollback_token,rollbackToken(row,actor.owner_hash,env));
});
test('Generic writes never invoke a provider; rollback tokens bind owner plus approval',async()=>{
  const row:any={id:randomUUID(),tool:'connection_change',status:'pending',idem_key:'fixture-write'};
  await assert.rejects(approve(row.id,{getApproval:async()=>row} as any,{...base,actor}),{code:'WRITE_ADAPTER_UNVERIFIED'});
  row.tool='inventory_adjust';row.status='approved';let called=0;const store:any={getApproval:async()=>row,executeNativeRollback:async()=>{called++;return {approval:{...row,status:'rolled_back'},alreadyApplied:false};}};
  await assert.rejects(rollback(rollbackToken(row,'b'.repeat(64),env),store,{...base,actor}),{code:'INVALID_ROLLBACK'});assert.equal(called,0);
  await rollback(rollbackToken(row,actor.owner_hash,env),store,{...base,actor});assert.equal(called,1);
});
test('Reject reads the proposal; approval rejects client-supplied payloads',async()=>{
  const id=randomUUID(),seen:string[]=[];const store:any={getApproval:async()=>{seen.push('read');return {};},rejectApproval:async(v:any)=>{seen.push('reject');return v;}};
  assert.equal((await api('reject',request({id,note:'Incorrect target.'}),{store})).statusCode,200);assert.deepEqual(seen,['read','reject']);
  assert.equal((await api('approve',request({id,payload:{unapproved:true}}),{store})).statusCode,400);
});
test('Stripe webhook verifies original bytes before recording',async()=>{
  const secret='whsec_fixture_secret',raw=Buffer.from(JSON.stringify({id:'evt_fixture',type:'payment_intent.succeeded',data:{object:{}}}));
  const signature=Stripe.webhooks.generateTestHeaderString({payload:raw.toString(),secret});
  assert.equal(verifyHook(raw,{'stripe-signature':signature},{OPERATOR_STRIPE_WEBHOOK_SECRET:secret}).eventId,'evt_fixture');
  assert.throws(()=>verifyHook(Buffer.from(raw.toString()+' '),{'stripe-signature':signature},{OPERATOR_STRIPE_WEBHOOK_SECRET:secret}),{code:'INVALID_SIGNATURE'});
  let received=0;const req=request(raw);req.headers['stripe-signature']=signature;
  const res=await api('hook',req,{env:{...env,OPERATOR_STRIPE_WEBHOOK_SECRET:secret},store:{recordWebhook:async(v:any)=>{received++;return {accepted:true,event_id:v.eventId};}}});assert.equal(res.statusCode,200);assert.equal(received,1);
});
test('Shippo HMAC verifies timestamp and bytes; stale and unsigned events fail',()=>{
  const now=Date.now(),timestamp=String(Math.floor(now/1000)),secret='fixture-shippo-hmac',raw=Buffer.from(JSON.stringify({event:'track_updated',test:true,data:{object_id:'fixture'}}));
  const signature=createHmac('sha256',secret).update(timestamp+'.').update(raw).digest('hex'),headers={'shippo-auth-signature':`t=${timestamp},v1=${signature}`};
  assert.equal(verifyHook(raw,headers,{SHIPPO_WEBHOOK_SECRET:secret},now).provider,'shippo');
  assert.throws(()=>verifyHook(raw,headers,{SHIPPO_WEBHOOK_SECRET:secret},now+301000),{code:'INVALID_SIGNATURE'});
  assert.throws(()=>verifyHook(raw,{}, {SHIPPO_WEBHOOK_SECRET:secret},now),{code:'SIGNATURE_REQUIRED'});
});
