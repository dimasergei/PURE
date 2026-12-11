'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const {order,methods,fixedNow,enableHistoricalSale}=require('./holiday-sale-fixture.cjs');
const delivery=require('../lib/delivery-options');
const read=name=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8');
const memberSource=read('20261118180549_pure_membership_checkout.sql');
const sqlFunction=name=>{
 const start=memberSource.indexOf('create function commerce_internal.'+name+'(');
 assert.notEqual(start,-1);
 return memberSource.slice(start,memberSource.indexOf('$$;',start)+3);
};

test('PostgreSQL validates CAD holiday tiers and real partner activation against the production checkout contract',{timeout:60000},async t=>{
 enableHistoricalSale(t);
 const db=new PGlite();
 const validate=data=>db.query('select commerce_internal.validate_membership_checkout($1::jsonb)',[JSON.stringify(data)]);
 const holidayAt=(data,at)=>db.query('select commerce_internal.holiday_sale_rate($1::jsonb,$2,$3::timestamptz) as rate',[JSON.stringify(data),data.pricing.subtotal_cents,at]);
 const partnerId=randomUUID(),originalPartnerId=randomUUID();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema commerce_internal;
   create table public.commerce_payment_methods(id uuid primary key,kind text,provider_key text,native_provider text,currency text);
   create table public.commerce_memberships(invoice_id uuid,plan text);
   create table public.commerce_gateway_accounts(method_id uuid,provider text,rampex_provider text);
   create table public.commerce_delivery_options(id text primary key,kind text,label text,price_cents integer,enabled boolean,description text);
   create table public.commerce_partners(customer_id uuid primary key,code text,status text);
   create table public.commerce_partner_codes(code text primary key,partner_id uuid);
   create function commerce_internal.active_paid_membership(uuid,timestamptz) returns public.commerce_memberships language sql stable as $$select null::public.commerce_memberships$$;`);
  for(const method of Object.values(methods))await db.query('insert into public.commerce_payment_methods values($1,$2,$3,$4,$5)',[method.id,method.kind,method.provider_key,method.native_provider,method.currency]);
  for(const option of delivery.defaults)await db.query('insert into public.commerce_delivery_options values($1,$2,$3,$4,$5,$6)',[option.id,option.kind,option.label,option.price_cents,option.enabled,option.description]);
  await db.query("insert into public.commerce_partners values($1,'ACTIVEPARTNER','active'),($2,'ORIGINALPARTNER','active')",[partnerId,originalPartnerId]);
  await db.query("insert into public.commerce_partner_codes values('ACTIVEPARTNER',$1),('ACTIVEALIAS',$1),('ORIGINALPARTNER',$2)",[partnerId,originalPartnerId]);
  await db.exec(sqlFunction('checkout_discount_parts'));
  await db.exec(read('20261122001500_shipping_thresholds.sql'));
  await db.exec(sqlFunction('membership_delivery_quote'));
  await db.exec(read('20261123000100_exclusive_merchandise_offers.sql').split('-- Verify current offer totals')[0]);
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/holiday-checkout-validator-base.sql'),'utf8'));
  await db.exec(read('20261209013029_cad_free_shipping_threshold.sql'));
  await db.exec(read('20261210235000_flat_shipping_thresholds.sql'));
  // Only the private helper's clock default is injected. Its validation body,
  // the production checkout body and both migrations otherwise run unchanged.
  const migration=read('20261209015615_holiday_cad_tier_discounts.sql');
  assert.equal(migration.split('p_now timestamptz default now()').length,2);
  await db.exec(migration.replace('p_now timestamptz default now()',"p_now timestamptz default '"+new Date(fixedNow).toISOString()+"'::timestamptz"));

  await t.test('all three tiers validate for USD card, USD crypto and CAD Interac',async()=>{
   for(const route of ['card','crypto','interac'])for(const cents of [10000,19999,20000,34999,35000,50000])await validate(await order({route,cents}));
   const rounded=await order({route:'interac',cents:3333,qty:2,rate:1500000});
   assert.equal(rounded.pricing.subtotal_cents,10000);await validate(rounded);
   const afterDiscount=await order({cents:20000});
   assert.equal(afterDiscount.pricing.shipping_policy.merchandise_cents,14000);
   assert.equal(afterDiscount.shipping_cents,0);await validate(afterDiscount);
  });
  await t.test('active partner aliases activate tiers without changing original referral attribution',async()=>{
   const q=await order({cents:35000,partner:{code:'ACTIVEALIAS',partner_id:partnerId}});
   q.pricing.referral={partner_id:originalPartnerId,code:'ORIGINALPARTNER',first_order:false};
   assert.equal(q.request.checkout.affiliate_code,undefined);
   assert.equal(q.pricing.holiday_sale.activation.partner_id,partnerId);
   await validate(q);
   await db.query("update public.commerce_partners set status='paused' where customer_id=$1",[partnerId]);
   await assert.rejects(validate(q),/partner code changed/);
   await db.query("update public.commerce_partners set status='active' where customer_id=$1",[partnerId]);
   const forged=structuredClone(q);forged.customer_id=partnerId;
   await assert.rejects(validate(forged),/partner code changed/);
  });
  await t.test('generic HOLIDAY works for guest orders but partner activation still requires sign-in',async()=>{
   const guest=await order({cents:35000});guest.request.checkout.guest=true;await validate(guest);
   const partner=await order({cents:35000,partner:{code:'ACTIVEALIAS',partner_id:partnerId}});
   partner.request.checkout.guest=true;await assert.rejects(validate(partner),/partner code changed/);
  });
  await t.test('amounts, FX snapshots, tier selection and activation cannot be forged',async()=>{
   const original=await order({cents:35000});
   const cases=[
    q=>{delete q.pricing.holiday_sale;},
    q=>{q.pricing.holiday_sale.subtotal_cents++;},
    q=>{q.pricing.holiday_sale.minimum_cents=20000;},
    q=>{q.pricing.holiday_sale.discount_bps=5000;},
    q=>{q.pricing.holiday_sale.currency='USD';},
    q=>{q.pricing.holiday_sale.version='unapproved';},
    q=>{q.pricing.holiday_sale.ends_at='2099-01-01T00:00:00.000Z';},
    q=>{q.pricing.holiday_sale.extra=true;},
    q=>{q.pricing.holiday_sale.fx.fx_ppm++;},
    q=>{q.pricing.holiday_sale.activation.code='MADEUP';},
    q=>{q.request.checkout.holiday_activation={code:'UNKNOWN',partner_id:partnerId};q.pricing.holiday_sale.activation={type:'partner',...q.request.checkout.holiday_activation};},
    q=>{q.request.checkout.coupon='';q.pricing.coupon_code='';},
    q=>{q.pricing.lines[0].discount_cents--;},
    q=>{q.discount_cents--;},
    q=>{q.pricing.holiday_sale.fx.expires_at=new Date(Date.now()-1000).toISOString();q.pricing.shipping_policy.fx.expires_at=q.pricing.holiday_sale.fx.expires_at;}
   ];
   for(const mutate of cases){const forged=structuredClone(original);mutate(forged);await assert.rejects(validate(forged));}
  });
  await t.test('the actual database window includes December 18 and rejects before/after the sale',async()=>{
   const q=await order({cents:35000});
   assert.equal((await holidayAt(q,'2026-12-08T05:00:00.000Z')).rows[0].rate,4000);
   assert.equal((await holidayAt(q,'2026-12-19T04:59:59.999Z')).rows[0].rate,4000);
   await assert.rejects(holidayAt(q,'2026-12-08T04:59:59.999Z'),/not active/);
   await assert.rejects(holidayAt(q,'2026-12-19T05:00:00.000Z'),/not active/);
  });
  await t.test('legacy quotes and existing bulk tiers remain valid',async()=>{
   const legacy=await order({cents:9999,coupon:''});delete legacy.pricing.shipping_policy;await validate(legacy);
   const bulk=await order({coupon:'',bulk:true,qty:10});await validate(bulk);assert.equal(bulk.discount_cents,50000);
   const forged=structuredClone(bulk);forged.pricing.holiday_sale=(await order()).pricing.holiday_sale;
   await assert.rejects(validate(forged),/regular merchandise/);
  });
  await t.test('historic BOGO and flat shipping validate together without changing paid units or prices',async()=>{
   const campaign={ends_at:'2026-12-25T05:00:00Z',eligible_variants:['holiday-fixture:5mg']};
   for(const route of ['card','interac'])for(const cents of [9999,10000,10001,14999,15000,15001]){
    const q=await order({route,cents,coupon:'',campaign});
    assert.deepEqual(q.pricing.bogo_campaign,{ends_at:campaign.ends_at,free_units:[{id:'holiday-fixture',size:'5mg',qty:1}]});
    assert.equal(q.pricing.holiday_sale,undefined);
    assert.equal(q.pricing.lines[0].qty,1);assert.equal(q.subtotal_cents,cents);
    assert.equal(q.discount_cents,0);const minimum=route==='card'?10000:15000;assert.equal(q.pricing.shipping_policy.threshold_cents,minimum);
    assert.equal(q.shipping_cents,cents>=minimum?0:2495);
    await validate(q);
   }
  });
  await t.test('private helpers remain inaccessible and HOLIDAY cannot become a partner alias',async()=>{
   for(const role of ['anon','authenticated','service_role']){
    const r=await db.query("select has_function_privilege($1,'commerce_internal.holiday_sale_rate(jsonb,integer,timestamptz)','execute') as allowed",[role]);
    assert.equal(r.rows[0].allowed,false);
   }
   await assert.rejects(db.query("insert into public.commerce_partner_codes values('HOLIDAY',$1)",[partnerId]),/reserved/);
  });
 }finally{await db.close();}
});
