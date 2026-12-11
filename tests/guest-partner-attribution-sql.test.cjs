'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const {order,methods}=require('./holiday-sale-fixture.cjs');
const delivery=require('../lib/delivery-options');
const read=name=>readFileSync(join(__dirname,'../supabase/migrations',name),'utf8');
const migration=read('20261209042510_guest_partner_attribution.sql');
const memberSource=read('20261118180549_pure_membership_checkout.sql');
function memberFunction(name){
 const start=memberSource.indexOf('create function commerce_internal.'+name+'(');
 assert.notEqual(start,-1);return memberSource.slice(start,memberSource.indexOf('$$;',start)+3);
}

test('guest referrals preserve private ownership and the established commission lifecycle in PostgreSQL',{timeout:60000},async t=>{
 const db=new PGlite(),a=randomUUID(),b=randomUUID(),suspended=randomUUID();
 const candidate=(partner=a,code='CANADALAB')=>({version:'guest-referral-2026-12-v1',partner_id:partner,code});
 const auth=async(id,email,confirmed=true)=>db.query('insert into auth.users values($1,$2,$3)',[id,email,confirmed?new Date().toISOString():null]);
 const commissions=async(id)=>(await db.query('select * from commerce_partner_commissions where invoice_id=$1',[id])).rows;
 const pay=async(id)=>db.query("update commerce_invoices set status='paid',paid_at=now() where id=$1 and status='accepted'",[id]);
 const identity=async(id,email)=>(await db.query('select commerce_internal.referral_identity($1,$2) as data',[id,email])).rows[0].data;
 const context=async(id,email)=>(await db.query('select commerce_referral_email_context($1,$2) as data',[id,email])).rows[0].data;
 const add=async({email='guest-'+randomUUID()+'@example.test',owner=randomUUID(),ref=candidate(),guest=true,status='accepted',currency='USD',pricing={},paid=false}={})=>{
  const id=randomUUID(),snapshot={...pricing};
  if(ref)snapshot[guest?'guest_referral':'referral']=guest?ref:{partner_id:ref.partner_id,code:ref.code,first_order:true};
  await db.query(`insert into commerce_invoices(id,customer_id,customer_email,kind,status,checkout_version,currency,
   subtotal_cents,discount_cents,points_redeemed,credit_redeemed_cents,pricing,request_data,paid_at)
   values($1,$2,$3,'goods',$4,$5,$6,10000,0,0,0,$7,$8,$9)`,
   [id,owner,email,status,currency==='CAD'?'checkout-interac-cad-2026-11-v2':'checkout-2026-11-v8',currency,JSON.stringify(snapshot),JSON.stringify({checkout:{guest}}),paid?new Date().toISOString():null]);
  return {id,owner,email};
 };
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema commerce_internal;create schema auth;
   create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
   create table public.commerce_invoices(id uuid primary key,customer_id uuid,customer_email text,kind text,status text,
    checkout_version text,currency text,subtotal_cents int,discount_cents int,points_redeemed int,credit_redeemed_cents int,
    pricing jsonb,request_data jsonb,paid_at timestamptz,created_at timestamptz default now());
   create table public.commerce_partners(customer_id uuid primary key,code text unique,status text,terms_version text);
   create table public.commerce_partner_codes(code text primary key,partner_id uuid references commerce_partners(customer_id));
   create table public.commerce_referrals(customer_id uuid primary key,partner_id uuid references commerce_partners(customer_id),
    first_invoice_id uuid references commerce_invoices(id),created_at timestamptz default now(),check(customer_id<>partner_id));
   create table public.commerce_partner_commissions(id uuid primary key default gen_random_uuid(),invoice_id uuid unique references commerce_invoices(id),
    partner_id uuid references commerce_partners(customer_id),basis_cents int,rate_bps int check(rate_bps in (1000,2000,4000)),
    amount_cents int,status text default 'pending',eligible_at timestamptz,payout_reference text,created_at timestamptz default now());
   create table public.store_orders(id uuid primary key,customer_email text,payment_status text);
   create table public.commerce_payment_methods(id uuid primary key,kind text,provider_key text,native_provider text,currency text);
   create table public.commerce_memberships(invoice_id uuid,plan text);
   create table public.commerce_gateway_accounts(method_id uuid,provider text,rampex_provider text);
   create table public.commerce_delivery_options(id text primary key,kind text,label text,price_cents integer,enabled boolean,description text);
   create function commerce_internal.active_paid_membership(uuid,timestamptz) returns public.commerce_memberships language sql stable as $$select null::public.commerce_memberships$$;`);
  for(const method of Object.values(methods))await db.query('insert into commerce_payment_methods values($1,$2,$3,$4,$5)',[method.id,method.kind,method.provider_key,method.native_provider,method.currency]);
  for(const option of delivery.defaults)await db.query('insert into commerce_delivery_options values($1,$2,$3,$4,$5,$6)',[option.id,option.kind,option.label,option.price_cents,option.enabled,option.description]);
  await auth(a,'owner-a@example.test');await auth(b,'owner-b@example.test');await auth(suspended,'owner-s@example.test');
  await db.query("insert into commerce_partners values($1,'CANADALAB','active','partner-2026-11-v1'),($2,'OTHERLAB','active','partner-2026-12-v2'),($3,'SUSPENDED','suspended','partner-2026-11-v1')",[a,b,suspended]);
  await db.query("insert into commerce_partner_codes values('CANADALAB',$1),('OTHERLAB',$2),('SUSPENDED',$3)",[a,b,suspended]);
  await db.exec(memberFunction('checkout_discount_parts'));
  await db.exec(read('20261122001500_shipping_thresholds.sql'));
  await db.exec(memberFunction('membership_delivery_quote'));
  await db.exec(read('20261123000100_exclusive_merchandise_offers.sql').split('-- Verify current offer totals')[0]);
  await db.exec(readFileSync(join(__dirname,'fixtures/holiday-checkout-validator-base.sql'),'utf8'));
  await db.exec(read('20261209013029_cad_free_shipping_threshold.sql'));
  await db.exec(read('20261210235000_flat_shipping_thresholds.sql'));
  await db.exec(read('20261209015615_holiday_cad_tier_discounts.sql'));
  const before=(await db.query("select pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure) as definition")).rows[0].definition;
  const transitionSource=read('20261122001000_partner_first_order_discount.sql');
  const oldTransition=transitionSource.slice(transitionSource.indexOf('CREATE OR REPLACE FUNCTION commerce_internal.partner_order_transition()'));
  await db.exec(oldTransition);
  await db.exec('create trigger commerce_partner_order_transition after update of status on commerce_invoices for each row execute function commerce_internal.partner_order_transition()');
  await db.exec(migration);
  await db.exec(read('20261122001800_partner_performance.sql'));

  await t.test('the installed validator retains every existing rule and validates attribution with historical BOGO and CAD shipping',async()=>{
   const after=(await db.query("select pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure) as definition")).rows[0].definition;
   assert.equal(after.replace('  perform commerce_internal.validate_guest_partner_attribution(p_data);\n',''),before);
   const campaign={ends_at:'2026-12-25T05:00:00Z',eligible_variants:['holiday-fixture:5mg']};
   for(const route of ['card','crypto','interac']){
    const q=await order({route,cents:14900,coupon:'',campaign});q.request.checkout.guest=true;q.pricing.guest_referral=candidate();
    await db.query('select commerce_internal.validate_membership_checkout($1)',[JSON.stringify(q)]);
    for(const mutate of [
     x=>{x.request.checkout.guest=false;},x=>{x.pricing.guest_referral.version='forged';},
     x=>{x.pricing.guest_referral.first_order=true;},x=>{x.pricing.guest_referral.email='private@example.test';},
     x=>{x.pricing.guest_referral.partner_id='bad';},x=>{x.pricing.guest_referral.code='OTHERLAB';},
     x=>{x.pricing.guest_referral=null;},x=>{x.pricing.referral={partner_id:a,code:'CANADALAB',first_order:true};},
     x=>{x.request.checkout.affiliate_code='CANADALAB';},x=>{x.total_cents--;}
    ]){const bad=structuredClone(q);mutate(bad);await assert.rejects(db.query('select commerce_internal.validate_membership_checkout($1)',[JSON.stringify(bad)]));}
   }
  });

  await t.test('first guest pays 40%, repeats without cookies and verified signup pay 10% to the original partner',async()=>{
   const first=await add({email:' Repeat@Example.test '});
   assert.deepEqual(await commissions(first.id),[]);assert.equal(await identity(first.owner,first.email),null);
   await pay(first.id);assert.equal((await commissions(first.id))[0].rate_bps,4000);
   const repeat=await add({email:'repeat@example.test',ref:null});await pay(repeat.id);
   assert.notEqual(first.owner,repeat.owner);assert.equal((await commissions(repeat.id))[0].rate_bps,1000);
   const account=randomUUID();await auth(account,'repeat@example.test');
   assert.deepEqual(await context(account,' REPEAT@example.test '),{has_paid_history:true,partner:{customer_id:a,code:'CANADALAB',status:'active'}});
   const signedIn=await add({email:'repeat@example.test',owner:account,guest:false,ref:null});await pay(signedIn.id);
   assert.equal((await commissions(signedIn.id))[0].rate_bps,1000);
   const changed=await add({email:'repeat@example.test',ref:candidate(b,'OTHERLAB')});await pay(changed.id);
   assert.equal((await commissions(changed.id))[0].partner_id,a);
   assert.equal((await identity(changed.owner,changed.email)).first_invoice_id,first.id);
   await assert.rejects(db.query('select commerce_internal.validate_referral($1,$2,$3)',[account,'repeat@example.test',JSON.stringify({partner_id:a,code:'CANADALAB',first_order:true})]),/already used/);
   await assert.rejects(db.query('select commerce_internal.validate_referral($1,$2,$3)',[account,'repeat@example.test',JSON.stringify({partner_id:b,code:'OTHERLAB',first_order:false})]),/differs/);
   const report=(await db.query('select commerce_partner_performance($1::uuid[]) as data',[[a]])).rows[0].data[a];
   assert.equal(report.first_orders,1);assert.equal(report.repeat_orders,3);
   assert.doesNotMatch(JSON.stringify(report),/repeat@example|customer_email|customer_id/);
  });

  await t.test('two queued payments with different guest owners establish only one first commission',async()=>{
   const one=await add({email:'parallel@example.test'}),two=await add({email:' PARALLEL@example.test ',ref:candidate(b,'OTHERLAB')});
   await Promise.all([pay(one.id),pay(two.id)]);
   const entries=[...(await commissions(one.id)),...(await commissions(two.id))];
   assert.deepEqual(entries.map(x=>x.rate_bps).sort((x,y)=>x-y),[1000,4000]);
   assert.equal(entries[0].partner_id,entries[1].partner_id);
   await Promise.all([pay(one.id),pay(two.id)]);
   assert.equal((await commissions(one.id)).length,1);assert.equal((await commissions(two.id)).length,1);
  });

  await t.test('unpaid attempts do not enroll a buyer and suspended, unknown and self-referrals never earn',async()=>{
   const unpaid=await add({email:'pending@example.test'});
   const real=await add({email:unpaid.email,ref:candidate(b,'OTHERLAB')});await pay(real.id);await pay(unpaid.id);
   assert.equal((await commissions(real.id))[0].partner_id,b);assert.equal((await commissions(real.id))[0].rate_bps,4000);
   assert.equal((await commissions(unpaid.id))[0].partner_id,b);assert.equal((await commissions(unpaid.id))[0].rate_bps,1000);
   for(const options of [{email:' OWNER-A@example.test '},{ref:candidate(suspended,'SUSPENDED')},{ref:candidate(randomUUID(),'UNKNOWN')}]){
    const invoice=await add(options);await pay(invoice.id);assert.deepEqual(await commissions(invoice.id),[]);
    assert.equal(await identity(invoice.owner,invoice.email),null);
   }
   const cancelled=await add({email:'cancelled@example.test'});
   await db.query("update commerce_invoices set status='void' where id=$1",[cancelled.id]);
   const fresh=await add({email:cancelled.email});await pay(fresh.id);assert.equal((await commissions(fresh.id))[0].rate_bps,4000);
  });

  await t.test('organic and refunded history cannot be relabelled as a new referral',async()=>{
   const organic=await add({email:'organic@example.test',ref:null});await pay(organic.id);
   await db.query("update commerce_invoices set status='refunded' where id=$1",[organic.id]);
   const referred=await add({email:organic.email});await pay(referred.id);assert.deepEqual(await commissions(referred.id),[]);
   await db.query("insert into store_orders values($1,' LEGACY@example.test ','refunded')",[randomUUID()]);
   const legacy=await add({email:'legacy@example.test'});await pay(legacy.id);assert.deepEqual(await commissions(legacy.id),[]);
   const account=randomUUID();await auth(account,organic.email);
   assert.deepEqual(await context(account,organic.email),{has_paid_history:true,partner:null});
  });

  await t.test('CAD uses the existing validated USD basis; delivery and refund timing remain unchanged',async()=>{
   const first=await add({email:'cad@example.test',currency:'CAD',pricing:{usd_basis:{currency:'USD',merchandise_cents:8000}}});await pay(first.id);
   let entry=(await commissions(first.id))[0];assert.equal(entry.basis_cents,8000);assert.equal(entry.amount_cents,3200);assert.equal(entry.status,'pending');
   await db.query("update commerce_invoices set status='delivered' where id=$1",[first.id]);
   entry=(await commissions(first.id))[0];
   const eligible=(await db.query("select (date_trunc('month',now() at time zone 'UTC')+interval '1 month') at time zone 'UTC' as at")).rows[0].at;
   assert.deepEqual(entry.eligible_at,eligible);
   await db.query("update commerce_partner_commissions set status='paid',payout_reference='fixture-paid' where invoice_id=$1",[first.id]);
   await db.query("update commerce_invoices set status='refunded' where id=$1",[first.id]);
   assert.equal((await commissions(first.id))[0].status,'reversed');
   const repeat=await add({email:first.email,ref:null});await pay(repeat.id);assert.equal((await commissions(repeat.id))[0].rate_bps,1000);
   const invalid=await add({currency:'CAD'});await assert.rejects(pay(invalid.id),/USD commission basis/);assert.deepEqual(await commissions(invalid.id),[]);
  });

  await t.test('existing attribution survives code changes and a paused partner cannot be replaced',async()=>{
   const first=await add({email:'code-change@example.test',ref:candidate(b,'OTHERLAB')});await pay(first.id);
   await db.query("update commerce_partners set code='NEWALIAS' where customer_id=$1",[b]);
   await db.query("update commerce_partner_codes set code='NEWALIAS' where partner_id=$1",[b]);
   const repeat=await add({email:first.email,ref:candidate(b,'OTHERLAB')});await pay(repeat.id);
   assert.equal((await commissions(repeat.id))[0].partner_id,b);assert.equal((await commissions(repeat.id))[0].rate_bps,1000);
   await db.query("update commerce_partners set status='suspended' where customer_id=$1",[b]);
   const paused=await add({email:first.email});await pay(paused.id);assert.deepEqual(await commissions(paused.id),[]);
   await db.query("update commerce_partners set status='active' where customer_id=$1",[b]);
  });

  await t.test('pending first-order discounts and private history cannot be bypassed through another owner',async()=>{
   const pending=await add({email:'discount-pending@example.test',guest:false});
   await assert.rejects(db.query('select commerce_internal.validate_referral($1,$2,$3)',[randomUUID(),' DISCOUNT-PENDING@example.test ',JSON.stringify({partner_id:a,code:'CANADALAB',first_order:true})]),/pending referred order/);
   await db.query("update commerce_invoices set status='void' where id=$1",[pending.id]);
   await db.query('select commerce_internal.validate_referral($1,$2,$3)',[randomUUID(),pending.email,JSON.stringify({partner_id:a,code:'CANADALAB',first_order:true})]);
   const account=randomUUID();await auth(account,'verified@example.test');
   await assert.rejects(context(account,'someone-else@example.test'),/Verified account required/);
   const unverified=randomUUID();await auth(unverified,'unverified@example.test',false);
   await assert.rejects(context(unverified,'unverified@example.test'),/Verified account required/);
   for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);await assert.rejects(context(account,'verified@example.test'),/permission denied/);await db.exec('reset role');
   }
   await db.exec('set role service_role');assert.equal((await context(account,'verified@example.test')).has_paid_history,false);await db.exec('reset role');
   for(const role of ['anon','authenticated','service_role'])for(const fn of [
    'commerce_internal.referral_identity(uuid,text)','commerce_internal.referral_has_paid_history(uuid,text,uuid)',
    'commerce_internal.validate_guest_partner_attribution(jsonb)','commerce_internal.record_paid_referral(commerce_invoices)']){
    assert.equal((await db.query('select has_function_privilege($1,$2,\'execute\') as allowed',[role,fn])).rows[0].allowed,false);
   }
   const volatility=(await db.query("select p.proname,p.provolatile from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='commerce_internal' and p.proname in ('referral_identity','referral_has_paid_history','record_paid_referral')")).rows;
   assert.equal(volatility.length,3);assert.ok(volatility.every(row=>row.provolatile==='v'));
  });
 }finally{await db.close();}
});
