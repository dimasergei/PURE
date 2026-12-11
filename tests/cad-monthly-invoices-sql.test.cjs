'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const fixture=require('./fixtures/cad-card-commerce-sql.cjs');
const {pricedBasket}=require('../lib/repeat-orders'),delivery=require('../lib/delivery-options');
const catalog=[{id:'fixture',name:'Fixture',category:'injectables',variants:[{size:'small',price:11.13}]}];
const items=[{id:'fixture',size:'small',qty:4}];

test('real monthly invoices keep CAD through renewals, card settlement and Interac while historical USD stays immutable',{timeout:120000},async t=>{
 const db=new PGlite(),owner=randomUUID(),partner=randomUUID(),mid=randomUUID(),interac=randomUUID(),account='a'.repeat(64);
 const run=(sql,args=[])=>db.query(sql,args);
 const scalar=async(sql,args)=>(await run(sql,args)).rows[0].v;
 const invoice=async id=>(await run('select * from commerce_invoices where id=$1',[id])).rows[0];
 const snapshot=(currency='CAD',kind='builder')=>{const q=pricedBasket(kind,items,catalog,'CA',delivery.defaults,true,currency);return {kind,terms:currency==='CAD'&&kind==='builder'?'pure-monthly-invoice-v2':'pure-monthly-invoice-v1',payment_choice:'per_invoice',currency_country:currency==='CAD'?'CA':'US',request:{name:'Monthly fixture',address:{country:'CA'},items:q.items},pricing:q.pricing,total_cents:q.total_cents};};
 const save=(data,id=randomUUID(),version=null)=>scalar('select pure_repeat_save($1,$2,$3,$4,$5,$6) v',[id,owner,'monthly@example.test',JSON.stringify(data),'b'.repeat(64),version]);
 const choose=(id,method,total,fx=null)=>run('select pure_repeat_choose_payment($1,$2,$3,1,$4,$5)',[owner,id,method,total,fx?JSON.stringify(fx):null]);
 try{
  await fixture.current(db,{flatShipping:false});
  await db.exec("alter table cron.job add column active boolean default true;create or replace function cron.schedule(text,text,text) returns bigint language plpgsql as $$begin insert into cron.job(jobname,schedule,command) values($1,$2,$3) on conflict(jobname) do update set schedule=$2,command=$3;return 1;end$$;");
  for(const file of ['20261126180000_monthly_order_invoices.sql','20261126185640_monthly_invoice_payment_choice.sql','20261126192352_subscribe_three_delivery_term.sql','20261204095149_monthly_regular_price.sql'])await db.exec(fixture.read(file));
  const processor=await scalar("select pg_get_functiondef('commerce_internal.process_repeat_invoices()'::regprocedure) v");
  assert.match(processor,/cycle<3/);assert.match(processor,/pure-monthly-invoice-v2.*not coalesce/);
  await run("insert into auth.users values($1,'monthly@example.test',now())",[owner]);
  await run("insert into auth.users values($1,'monthly-partner@example.test',now())",[partner]);
  await run("insert into commerce_partners(customer_id,code,terms_version) values($1,'MONTHLYPARTNER','partner-2026-11-v1')",[partner]);
  await run("insert into commerce_partner_codes(code,partner_id) values('MONTHLYPARTNER',$1)",[partner]);
  await run("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,allowed_host,acceptance_reference,active,sale_scope,native_provider) values($1,'hosted_link','custom','Fixture Card','USD','Fixture business','Fixture instructions','getpurelabs.com','Isolated fixture',true,'goods','pure_gateway')",[mid]);
  await run("insert into commerce_gateway_accounts(method_id,provider,mode,account_tag,countries) values($1,'pure_gateway','live',$2,array['CA','US','GB'])",[mid,account]);
  await run("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,acceptance_reference,active,sale_scope) values($1,'interac','interac','Fixture Interac','CAD','Fixture business','Fixture instructions','Isolated fixture',true,'goods')",[interac]);
  const prior=await save(snapshot('USD'));
  await run("update commerce_invoices set status='paid',paid_at=now() where id=$1",[prior.invoice_id]);
  await run('insert into commerce_referrals(customer_id,partner_id,first_invoice_id) values($1,$2,$3)',[owner,partner,prior.invoice_id]);
  const legacyId=randomUUID(),legacy=await save(snapshot('USD'),legacyId),originalInvoice=await invoice(legacy.invoice_id);
  const originalPlan=(await run('select * from pure_repeat_plans where id=$1',[legacyId])).rows[0];
  const routes=(await run('select to_jsonb(m) v from commerce_payment_methods m order by id')).rows;
  // Apply the three new migrations in release order after the existing FX,
  // invoice and cancellation safeguards. Check the shared claim function too.
  for(const file of [
   '20261130003000_checkout_reminders.sql','20261117221540_pure_admin_shipping_labels.sql',
   '20261208200627_verified_card_cancellation_recovery.sql','20261209182500_card_gateway_cad_currency.sql',
   '20261209234000_cad_card_checkout.sql','20261209234200_cad_member_stack.sql','20261209234400_cad_monthly_invoices.sql',
   '20261210083651_unbound_card_cancellation_hold.sql','20261210130000_verified_product_reviews.sql',
   '20261210193000_review_invitations.sql','20261210235000_flat_shipping_thresholds.sql','20261210235001_monthly_flat_shipping.sql'
  ])await db.exec(fixture.read(file));
  const claims=await scalar("select pg_get_functiondef('public.commerce_claim_notification(uuid,jsonb)'::regprocedure) v");
  assert.match(claims,/cancellation_requested_at is not null/);
  assert.match(claims,/review_no_longer_due/);
  assert.deepEqual(await invoice(legacy.invoice_id),originalInvoice);
  assert.deepEqual((await run('select * from pure_repeat_plans where id=$1',[legacyId])).rows[0],originalPlan);
  assert.deepEqual((await run('select to_jsonb(m) v from commerce_payment_methods m order by id')).rows,routes);
  await assert.rejects(save({...snapshot('CAD'),terms:'pure-monthly-invoice-v1'},legacyId,originalPlan.version),{code:'PT409'});

  await t.test('the SQL validator enforces discounted USD and CAD shipping at either side of each threshold',async()=>{
   for(const [currency,unit,net,free] of [['USD',11110,9999,false],['USD',11111,10000,true],['CAD',11705,14999,false],['CAD',11706,15000,true]]){
    const product={...catalog[0],variants:[{size:'small',price:unit/100}]};
    const q=pricedBasket('product',[{...items[0],qty:1}],[product],'CA',delivery.defaults,false,currency);
    const plan=snapshot(currency,'product');
    plan.request.items=q.items;plan.pricing=q.pricing;plan.total_cents=q.total_cents;
    assert.equal(plan.pricing.subtotal_cents-plan.pricing.discount_cents,net);
    assert.equal(plan.pricing.delivery.shipping_cents===0,free);
    const saved=await save(plan);
    assert.equal((await invoice(saved.invoice_id)).total_cents,q.total_cents);
    const fee=free?1:0;
    plan.pricing.delivery.shipping_cents=plan.pricing.delivery.total_cents=fee;
    plan.total_cents=net+fee;
    await assert.rejects(save(plan),{code:'22023'});
   }
  });
  await t.test('published Canadian rounding and totals are verified inside PostgreSQL',async()=>{
   for(const change of [
    s=>{s.pricing.fx_ppm=1500000;},s=>{s.pricing.price_schedule.source='Bank of Canada';},
    s=>{s.pricing.lines[0].unit_price_cents++;},s=>{s.pricing.lines[0].gross_cents++;},
    s=>{s.pricing.delivery.extras_cents=500;},s=>{s.total_cents++;},s=>{s.currency_country='US';},
    s=>{delete s.pricing.usd_basis;},s=>{s.pricing.usd_basis.merchandise_cents++;},s=>{s.pricing.usd_basis.subtotal_cents++;}
   ]){const bad=snapshot();change(bad);await assert.rejects(save(bad),{code:'22023'});}
  });
  const native=snapshot(),cadId=randomUUID(),cad=await save(native,cadId),saved=await invoice(cad.invoice_id);
  assert.equal(saved.currency,'CAD');assert.equal(saved.total_cents,4516);assert.equal(saved.method_id,null);
  assert.equal(saved.request_data.repeat_terms,'pure-monthly-invoice-v2');
  assert.equal(saved.request_data.checkout.currency,'CAD');assert.equal(saved.request_data.checkout.currency_country,'CA');
  await t.test('existing dual-currency card route charges CAD and rejects a mismatched settlement',async()=>{
   await choose(cad.invoice_id,mid,4516);
   assert.equal((await invoice(cad.invoice_id)).payment_snapshot.currency,'CAD');
   const attempt=await scalar("select commerce_begin_gateway_attempt($1,$2,$3,'sale',$4) v",[randomUUID(),cad.invoice_id,owner,account]);
   assert.equal(attempt.currency,'CAD');assert.equal(attempt.amount_cents,4516);
   await run('select commerce_bind_pure_gateway_session($1,$2,$3,$4)',[attempt.id,'pi_monthlyCadFixture123','https://pay.example.test/pay?pi=pi_monthlyCadFixture123',account]);
   const wrong=await scalar("select commerce_finish_gateway_attempt($1,'monthly-wrong-currency','approved','ch_monthlyCadFixture123',4516,'USD',null,null) v",[attempt.id]);
   assert.equal(wrong.state,'review');assert.equal((await invoice(cad.invoice_id)).status,'accepted');
   assert.equal(await scalar('select count(*)::int v from commerce_receipts where invoice_id=$1',[cad.invoice_id]),0);
   await run("select commerce_finish_gateway_attempt($1,'monthly-cad-paid','approved','ch_monthlyCadFixture123',4516,'CAD',null,null)",[attempt.id]);
   assert.deepEqual((await run('select currency,amount_cents from commerce_receipts where invoice_id=$1',[cad.invoice_id])).rows,[{currency:'CAD',amount_cents:4516}]);
   assert.equal(await scalar('select basis_cents v from commerce_partner_commissions where invoice_id=$1',[cad.invoice_id]),2672);
   assert.equal(await scalar('select rate_bps v from commerce_partner_commissions where invoice_id=$1',[cad.invoice_id]),1000);
  });
  await t.test('a renewal retains its native amount and Interac requires no second conversion',async()=>{
   await run("update pure_repeat_plans set next_due_at=now()-interval '1 second' where id=$1",[cadId]);
   await db.exec('select commerce_internal.process_repeat_invoices()');
   const renewal=await scalar('select latest_invoice_id v from pure_repeat_plans where id=$1',[cadId]);
   assert.notEqual(renewal,cad.invoice_id);assert.equal((await invoice(renewal)).currency,'CAD');assert.equal((await invoice(renewal)).total_cents,4516);
   await assert.rejects(choose(renewal,interac,4516,{fx_ppm:1423800}),{code:'22023'});
   await choose(renewal,interac,4516);
   const bank=await invoice(renewal);assert.equal(bank.payment_snapshot.settlement_cents,4516);assert.equal(bank.payment_snapshot.fx,null);
   await run('select commerce_admin_record_bank_payment($1,$2)',[renewal,JSON.stringify({receipt_id:randomUUID(),method_id:interac,expected_version:bank.version,confirm_funds_received:true,external_reference:'MONTHLY-CAD-FIXTURE-001'})]);
   assert.deepEqual((await run('select currency,amount_cents from commerce_receipts where invoice_id=$1',[renewal])).rows,[{currency:'CAD',amount_cents:4516}]);
   assert.equal(await scalar('select basis_cents v from commerce_partner_commissions where invoice_id=$1',[renewal]),2672);
   assert.equal((await invoice(renewal)).currency,'CAD');
  });
  await t.test('historical USD invoices retain their original Interac conversion contract',async()=>{
   const fx={series:'FXUSDCAD',source:'Bank of Canada',fx_ppm:1350100,expires_at:new Date(Date.now()+60000).toISOString()};
   await choose(legacy.invoice_id,interac,originalInvoice.total_cents,fx);
   const bank=await invoice(legacy.invoice_id);assert.equal(bank.currency,'USD');assert.equal(bank.total_cents,originalInvoice.total_cents);
   assert.equal(bank.payment_snapshot.settlement_cents,Math.round(originalInvoice.total_cents*fx.fx_ppm/1000000));
   const updated=snapshot('USD');updated.request.name='Edited legacy plan';
   await save(updated,legacyId,originalPlan.version);
   assert.equal((await invoice(legacy.invoice_id)).customer_name,originalInvoice.customer_name);
  });
  assert.equal(await scalar("select has_function_privilege('anon','public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer)','execute') v"),false);
 }finally{await db.close();}
});
