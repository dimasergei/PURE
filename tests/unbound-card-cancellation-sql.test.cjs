'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const fixture=require('./fixtures/cad-card-commerce-sql.cjs');
const checkout=require('../lib/direct-checkout'),config=require('../config/checkout.json');
const delivery=require('../lib/delivery-options'),fxModule=require('../lib/storefront-fx');
const migration=require('node:fs').readdirSync(require('node:path').join(__dirname,'../supabase/migrations'))
 .find(file=>/^\d{14}_unbound_card_cancellation_hold\.sql$/.test(file));

test('unbound card cancellation places a hold without treating an unknown payment as unpaid',{timeout:120000},async t=>{
 const db=new PGlite(),mid=randomUUID(),tag='e'.repeat(64);
 const row=async(sql,args=[])=>(await db.query(sql,args)).rows[0];
 const rpc=async(name,...args)=>(await row('select '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).result;
 const invoice=id=>row('select * from commerce_invoices where id=$1',[id]);
 const attempt=id=>row('select * from commerce_gateway_attempts where id=$1',[id]);
 const request=({id,aid,uid},actor='customer:'+uid)=>rpc('commerce_request_unbound_card_cancellation',id,aid,uid,actor);
 const create=async(currency='CAD')=>{
  const id=randomUUID(),uid=randomUUID(),aid=randomUUID(),country=currency==='CAD'?'CA':'US';
  const method=await row('select * from commerce_payment_methods where id=$1',[mid]);
  const products=[{id:'fixture-a',name:'Fixture A',category:'injectables',variants:[{size:'5mg',price:19.99}]}];
  const data=await checkout.normalize({},{id:uid,email:uid+'@example.test'},{id,kind:'goods',method_id:mid,
   checkout_version:config.version,consent:true,research_use:true,name:'Test fixture',items:[{id:'fixture-a',size:'5mg',qty:2}],
   address:{line1:'123 Fixture Street',city:'Fixture City',region:'ON',postal_code:'N2L 1A1',country},delivery:{shipping:'standard',extras:[]}},products);
  Object.assign(data.request.checkout,{currency,currency_country:country});
  delete data.digest;data.digest=createHash('sha256').update(JSON.stringify(data)).digest('hex');
  const fx=await fxModule.resolve({env:{CHECKOUT_RATE_LIMIT_SECRET:'isolated-card-hold-test-secret-long-enough'}});
  const pricing=checkout.price(data,{...method,currency},null,{points:0,credit_cents:0},null,delivery.defaults,currency==='CAD'?fx:null,null,false,null,fx);
  await rpc('commerce_place_checkout',JSON.stringify({...data,...pricing,checkout_version:config.version}));
  await rpc('commerce_begin_gateway_attempt',aid,id,uid,'sale',tag);
  await rpc('commerce_finish_gateway_attempt',aid,'pure-gateway-create:'+aid,'unknown',null,null,null,null,'pure_gateway_session_uncertain');
  return {id,uid,aid};
 };
 try{
  await fixture.current(db);
  for(const file of ['20261130003000_checkout_reminders.sql','20261117221540_pure_admin_shipping_labels.sql','20261208200627_verified_card_cancellation_recovery.sql',
   '20261209182500_card_gateway_cad_currency.sql','20261209234000_cad_card_checkout.sql','20261209234200_cad_member_stack.sql'])await db.exec(fixture.read(file));
  await db.query("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,allowed_host,acceptance_reference,active,sale_scope,native_provider) values($1,'hosted_link','custom','Fixture card','USD','Fixture business','Secure payment fixture','getpurelabs.com','Isolated fixture',true,'goods','pure_gateway')",[mid]);
  await db.query("insert into commerce_gateway_accounts(method_id,provider,mode,account_tag,countries) values($1,'pure_gateway','live',$2,array['CA','US'])",[mid,tag]);
  const before=await create(),old=await invoice(before.id);
  await db.exec(fixture.read(migration));
  assert.deepEqual(await invoice(before.id),old);
  await t.test('only server roles can request the hold, without new ledger grants',async()=>{
   const sig='public.commerce_request_unbound_card_cancellation(uuid,uuid,uuid,text)';
   assert.deepEqual(await row("select prosecdef, has_function_privilege('anon',oid,'EXECUTE') anon, has_function_privilege('authenticated',oid,'EXECUTE') auth, has_function_privilege('service_role',oid,'EXECUTE') service, has_table_privilege('service_role','commerce_invoices','UPDATE') editable from pg_proc where oid=$1::regprocedure",[sig]),
    {prosecdef:false,anon:false,auth:false,service:true,editable:false});
   for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    try{await assert.rejects(request(before),{code:'42501'});}finally{await db.exec('reset role');}
   }
   await assert.rejects(request({...before,uid:randomUUID()}),{code:'P0002'});
   await assert.rejects(request({...before,aid:randomUUID()}),{code:'PT409'});
   for(const actor of ['customer:'+randomUUID(),'admin:override',null])await assert.rejects(request(before,actor),{code:'22023'});
   assert.deepEqual(await invoice(before.id),old);
  });
  await t.test('customer and admin establish one durable request, including retries, in both currencies',async()=>{
   for(const [ref,admin] of [[before,false],[await create('USD'),true]]){
    const {id,aid,uid}=ref,prior=await invoice(id),a=await attempt(aid);
    const owner='customer:'+uid,operator='admin:unpaid-cancellation';
    const expected={id,status:'accepted',cancellation_status:'pending'};
    await db.exec('set role service_role');
    try{
     assert.deepEqual(await request(ref,admin?operator:owner),expected);
     assert.deepEqual(await request(ref,admin?owner:operator),expected);
    }finally{await db.exec('reset role');}
    const held=await invoice(id);
    assert.ok(held.cancellation_requested_at);
    assert.deepEqual(held,{...prior,cancellation_requested_at:held.cancellation_requested_at,cancellation_status:'pending',version:prior.version+1,updated_at:held.updated_at});
    assert.deepEqual(await attempt(aid),a);
    assert.deepEqual((await db.query("select actor,details from commerce_events where invoice_id=$1 and action='unbound_card_cancellation_requested'",[id])).rows,
     [{actor:admin?operator:owner,details:{attempt_id:aid,cancellation_status:'pending',payment_verified:false}}]);
    assert.equal((await row('select count(*)::int n from commerce_receipts where invoice_id=$1',[id])).n,0);
    const replay=await rpc('commerce_begin_gateway_attempt',randomUUID(),id,uid,'sale',tag);
    assert.equal(replay.claimed,false);assert.equal(replay.state,'unknown');assert.equal(replay.redirect_url,null);
    await assert.rejects(rpc('commerce_bind_pure_gateway_session',aid,'pi_lateBinding123','https://pay.example.test/pay?pi=pi_lateBinding123',tag),{code:'PT409'});
    await assert.rejects(rpc('commerce_cancel_checkout',id,uid),/verify before canceling/);
    await assert.rejects(db.query("update commerce_invoices set status='paid' where id=$1",[id]));
    await assert.rejects(db.query("update commerce_invoices set status='shipped' where id=$1",[id]));
    await assert.rejects(db.query("update commerce_invoices set cancellation_status=null,cancellation_requested_at=null where id=$1",[id]));
    assert.deepEqual(await attempt(aid),a);assert.deepEqual(await invoice(id),held);
   }
  });
  await t.test('held orders cannot queue or claim payment reminders, while open orders can',async()=>{
   const queued=await create(),held=await create(),open=await create();
   const age=ref=>db.query("update commerce_invoices set created_at=now()-interval '2 hours' where id=$1",[ref.id]);
   const reminder=ref=>row("select * from commerce_notifications where invoice_id=$1 and event_action='checkout_reminder'",[ref.id]);
   const claim=n=>rpc('commerce_claim_notification',n.id,JSON.stringify({to:[n.snapshot.customer_email],from:'test@example.test',text:'Test reminder only'}));
   await age(queued);
   assert.equal(await rpc('commerce_internal.queue_checkout_reminders'),1);
   const message=await reminder(queued);
   await request(queued);
   assert.deepEqual(await claim(message),{claimed:false,state:'skipped'});
   assert.equal((await reminder(queued)).state,'skipped');
   await request(held);await age(held);await age(open);
   assert.equal(await rpc('commerce_internal.queue_checkout_reminders'),1);
   assert.equal(await reminder(held),undefined);
   assert.equal((await claim(await reminder(open))).claimed,true);
   await db.query("update commerce_invoices set expires_at=now()+interval '2 hours' where id=$1",[queued.id]);
   assert.equal(await rpc('commerce_internal.queue_checkout_reminders'),0);
  });
  await t.test('extra payment or fulfillment evidence refuses the hold without an audit write',async()=>{
   const ref=await create();
   const cases=[
    "update commerce_gateway_attempts set provider_session_id='pi_bound00001' where id=$1",
    "update commerce_gateway_attempts set redirect_url='https://example.test' where id=$1",
    "update commerce_gateway_attempts set provider_transaction_id='ch_tx00001' where id=$1",
    "update commerce_gateway_attempts set error_code='different' where id=$1",
    "update commerce_gateway_attempts set account_tag=repeat('b',64) where id=$1",
    "update commerce_gateway_attempts set state='review' where id=$1",
    "update commerce_gateway_attempts set mode='sandbox' where id=$1",
    "update commerce_gateway_attempts set amount_cents=amount_cents+1 where id=$1",
    "update commerce_gateway_attempts set currency='USD' where id=$1",
    "update commerce_gateway_attempts set settlement_address='0x'||repeat('a',40) where id=$1",
    "update commerce_gateway_events set amount_cents=1 where attempt_id=$1",
    "delete from commerce_gateway_events where attempt_id=$1",
    "insert into commerce_gateway_events(provider,event_key,attempt_id,outcome) values('pure_gateway','extra-event',$1,'review')",
    "insert into commerce_gateway_attempts(id,invoice_id,method_id,provider,mode,account_tag,operation,amount_cents,currency,state) select gen_random_uuid(),invoice_id,method_id,provider,mode,account_tag,operation,amount_cents,currency,'declined' from commerce_gateway_attempts where id=$1",
    "insert into commerce_receipts(id,invoice_id,kind,method_id,external_reference,amount_cents,currency,actor) select gen_random_uuid(),invoice_id,'payment',method_id,'fixture-receipt',amount_cents,currency,'fixture' from commerce_gateway_attempts where id=$1",
    "insert into commerce_supplier_jobs(invoice_id,reference) select invoice_id,'fixture-job' from commerce_gateway_attempts where id=$1",
    "insert into commerce_fulfillment_items(invoice_id,variant_key,item,route) select invoice_id,'fixture-a|5mg','{}','manual' from commerce_gateway_attempts where id=$1",
    "insert into admin_shipping_labels(source,order_id,status,test_mode,order_snapshot,shipment_id,sender,recipient,parcel,rate_options,expires_at) select 'commerce',invoice_id,'quoted',false,'{}','fixture','{}','{}','{}','[]',now() from commerce_gateway_attempts where id=$1"
   ];
   for(const sql of cases){
    await db.exec('begin');
    try{await db.query(sql,[ref.aid]);await assert.rejects(request(ref),{code:'PT409'},sql);}
    finally{await db.exec('rollback');}
   }
   assert.equal((await invoice(ref.id)).cancellation_status,null);
   const pi='pi_normalBinding123';
   assert.equal((await rpc('commerce_bind_pure_gateway_session',ref.aid,pi,'https://pay.example.test/pay?pi='+pi,tag)).state,'redirected');
   await assert.rejects(request(ref),{code:'PT409'});
  });
 }finally{await db.close();}
});
