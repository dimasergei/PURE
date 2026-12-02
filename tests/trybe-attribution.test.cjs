'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHmac,randomUUID}=require('node:crypto');
const trybe=require('../lib/trybe-attribution'),worker=require('../lib/manual-commerce-integrated');
const {storeId}=require('../config/trybe.json');
const env={TRYBE_ORDERS_ENABLED:'true',TRYBE_API_KEY:'fixture-trybe-secret',VERCEL_ENV:'production'};
const id='10000000-0000-4000-8000-000000000001',claim='20000000-0000-4000-8000-000000000001';
const fixedNow=Date.parse('2026-12-02T03:00:00Z');
const row={invoice_id:id,claim_token:claim,attempts:1,vid:'fixture_visitor_123',snapshot:{
 id,currency:'CAD',total_cents:15227,paid_at:'2026-12-02T02:00:00Z',
 customer_email:'must-not-send@example.test',request_data:{address:'must-not-send'},
 pricing:{lines:[{id:'fixture',name:'Fixture product',size:'small',qty:2,unit_price_cents:6750,line_total_cents:11475}]}
}};
const scoped=value=>'ugc_vid_'+storeId+'='+value;
const reply=(status,retryAfter)=>({status,headers:{get:name=>name==='Retry-After'?retryAfter:null}});
function fixture(rows=[structuredClone(row)],finish=true){
 const calls=[],requests=[];
 const db={async rpc(name,args){calls.push({name,args});if(name==='commerce_claim_trybe_orders')return{data:rows};assert.equal(name,'commerce_finish_trybe_order');return{data:finish};}};
 return{db,calls,requests};
}
test('visitor capture validates scoped cookies, honors privacy signals, and ignores checkout fields',()=>{
 assert.equal(trybe.visitorId({cookie:'other=x; ugc_vid=generic_visitor; '+scoped('specific_visitor')}),'specific_visitor');
 assert.equal(trybe.visitorId({cookie:'ugc_vid=generic_visitor'}),'generic_visitor');
 assert.equal(trybe.visitorId({cookie:scoped('encoded%5Fvisitor')}),'encoded_visitor');
 for(const cookie of[scoped('short'),scoped('%invalid')+'; ugc_vid=generic_visitor',scoped('bad%20visitor')])assert.equal(trybe.visitorId({cookie}),null);
 for(const signal of[{dnt:'1'},{'sec-gpc':'1'}])assert.equal(trybe.visitorId({cookie:scoped(row.vid),...signal}),null);
 const record={kind:'goods',request:{checkout:{}}},req={headers:{cookie:scoped(row.vid)},body:{trybe_vid:'untrusted_visitor'}};
 assert.deepEqual(trybe.checkoutAttribution(req,record,env),{trybe_vid:row.vid});
 assert.equal(trybe.checkoutAttribution({headers:{},body:req.body},record,env),null);
 for(const disabled of[{}, {...env,TRYBE_ORDERS_ENABLED:'false'}, {...env,VERCEL_ENV:'preview'}])assert.equal(trybe.checkoutAttribution(req,record,disabled),null);
 assert.equal(trybe.checkoutAttribution(req,{...record,kind:'membership'},env),null);
 assert.equal(trybe.checkoutAttribution(req,{kind:'goods',request:{checkout:{coupon:'CARDTEST'}}},env),null);
});
test('API payload preserves immutable paid values with documented non-contact fields only',()=>{
 assert.deepEqual(trybe.orderPayload(row),{orderId:id,value:152.27,currency:'CAD',vid:row.vid,orderTime:'2026-12-02T02:00:00.000Z',items:[{productId:'fixture',productName:'Fixture product',quantity:2,price:57.375}]});
 for(const change of[{paid_at:null},{total_cents:0},{total_cents:-1},{currency:'EUR'},{pricing:{lines:[]}},{pricing:{lines:[{id:'fixture',name:'Fixture',qty:1,line_total_cents:'100'}]}}])assert.equal(trybe.orderPayload({...row,snapshot:{...row.snapshot,...change}}),null);
 assert.equal(trybe.orderPayload({...row,vid:'<invalid>'}),null);
 assert.equal(trybe.orderPayload({...row,invoice_id:randomUUID()}),null);
});
test('disabled or unconfigured orders never touch storage or transport',async()=>{
 for(const disabled of[{}, {...env,TRYBE_API_KEY:''}, {...env,VERCEL_ENV:'preview'}]){
  const out=await trybe.dispatch({},{env:disabled,fetchImpl:()=>assert.fail('Must not send')});
  assert.equal(out.configured,false);assert.equal(out.attempted,0);
 }
});
test('200 and duplicate 409 finish the stable order without leaking keys or contact data',async()=>{
 for(const status of[200,409]){
  const f=fixture(),out=await trybe.dispatch(f.db,{env,now:()=>fixedNow,fetchImpl:async(url,options)=>{
   f.requests.push({url,body:JSON.parse(options.body)});assert.equal(options.method,'POST');assert.ok(options.signal instanceof AbortSignal);return reply(status);
  }});
  assert.equal(f.requests[0].url,'https://jointrybe.com/attribution/v1/orders');
  assert.deepEqual(f.requests[0].body,{apiKey:env.TRYBE_API_KEY,...trybe.orderPayload(row)});
  assert.equal(out.accepted,1);assert.equal(out.duplicates,status===409?1:0);
  assert.equal(f.calls[1].args.p_claim,claim);assert.equal(f.calls[1].args.p_outcome,'accepted');
  assert.doesNotMatch(JSON.stringify(f.requests),/must-not-send|customer_email|request_data/);
  assert.doesNotMatch(JSON.stringify({out,calls:f.calls}),/fixture-trybe-secret/);
 }
});
test('rate limits honor seconds and HTTP dates; uncertain transport retries the same order',async()=>{
 for(const[response,expected]of[[reply(429,'120'),120000],[reply(429,'Wed, 02 Dec 2026 03:04:00 GMT'),240000],[reply(503),60000],[null,60000]]){
  const f=fixture(),out=await trybe.dispatch(f.db,{env,now:()=>fixedNow,fetchImpl:async()=>{if(!response)throw Error('secret-token-must-not-leak');return response;}});
  assert.equal(out.retry,1);assert.equal(f.calls[1].args.p_invoice,id);
  assert.equal(Date.parse(f.calls[1].args.p_next_attempt_at),fixedNow+expected);
  assert.equal(f.calls[1].args.p_error,response?'provider_http_'+response.status:'transport_uncertain');
  assert.doesNotMatch(JSON.stringify({out,calls:f.calls}),/secret-token/);
 }
 assert.equal(trybe.retryAt(null,50,fixedNow),new Date(fixedNow+3600000).toISOString());
});
test('invalid snapshots and permanent API errors stop for review; lost completion stays held',async()=>{
 const bad=fixture([{...row,snapshot:{...row.snapshot,paid_at:null}}]);
 assert.equal((await trybe.dispatch(bad.db,{env,fetchImpl:()=>assert.fail('Malformed paid order must not send')})).review,1);
 assert.equal(bad.calls[1].args.p_error,'invalid_order_snapshot');
 const rejected=fixture();
 assert.equal((await trybe.dispatch(rejected.db,{env,fetchImpl:async()=>reply(401)})).review,1);
 assert.equal(rejected.calls[1].args.p_next_attempt_at,null);
 const stale=fixture(undefined,false),out=await trybe.dispatch(stale.db,{env,fetchImpl:async()=>reply(200)});
 assert.equal(out.held,1);assert.equal(out.accepted,0);
});
test('signed worker keeps receipts, supplier work, and attribution independent',async()=>{
 const secret='worker-fixture-'.repeat(4),nonce=randomUUID(),timestamp=String(Math.floor(Date.now()/1000));
 const headers={'x-commerce-job-time':timestamp,'x-commerce-job-nonce':nonce,'x-commerce-job-signature':createHmac('sha256',secret).update('invoice-email-retry\n'+timestamp+'\n'+nonce).digest('hex')};
 const ran=[],res={setHeader(){},status(code){this.code=code;return this;},json(value){this.value=value;return this;}};
 await worker.handle({method:'POST',headers},res,new URLSearchParams({commerce:'worker'}),{
  env:{...env,LOTUS_FULFILLMENT_ENABLED:'true',COMMERCE_NOTIFICATION_JOB_SECRET:secret},
  db:{async rpc(name){assert.equal(name,'commerce_consume_notification_job');return{data:true};}},
  notificationsDispatch:async()=>{ran.push('mail');return{configured:true,accepted:1};},
  lotusRun:async()=>{ran.push('supplier');return{status:'submitted'};},
  trybeDispatch:async()=>{ran.push('trybe');throw Error('internal-storage-secret');}
 });
 assert.deepEqual(ran.sort(),['mail','supplier','trybe']);assert.equal(res.code,503);
 assert.equal(res.value.accepted,1);assert.equal(res.value.supplier.status,'submitted');
 assert.deepEqual(res.value.trybe,{status:'unavailable'});assert.doesNotMatch(JSON.stringify(res.value),/internal-storage-secret/);
});
