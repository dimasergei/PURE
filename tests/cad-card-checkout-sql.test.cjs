'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const fixture=require('./fixtures/cad-card-commerce-sql.cjs');
const checkout=require('../lib/direct-checkout'),config=require('../config/checkout.json');
const delivery=require('../lib/delivery-options'),fxModule=require('../lib/storefront-fx'),display=require('../display-pricing');
const migration='20261209234000_cad_card_checkout.sql';
const env={CHECKOUT_RATE_LIMIT_SECRET:'catalog-price-test-secret-with-32-characters'};

test('CAD card quotes persist exact published amounts, reject currency tampering and preserve previous USD invoices',{timeout:120000},async t=>{
 const db=new PGlite(),mid=randomUUID(),interac=randomUUID(),partner=randomUUID(),account='a'.repeat(64);
 const load=async id=>(await db.query('select * from commerce_invoices where id=$1',[id])).rows[0];
 const rpc=async(name,args)=>(await db.query('select '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args.map(v=>typeof v==='object'&&v!==null?JSON.stringify(v):v))).rows[0].result;
 try{
  await fixture.current(db);
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'cad-partner@example.test',now())",[partner]);
  await db.query("insert into commerce_partners(customer_id,code,terms_version) values($1,'CADPARTNER','partner-2026-11-v1')",[partner]);
  await db.query("insert into commerce_partner_codes(code,partner_id) values('CADPARTNER',$1)",[partner]);
  await db.query("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,allowed_host,acceptance_reference,active,sale_scope,native_provider) values($1,'hosted_link','custom','Fixture card','USD','Fixture business','Secure payment fixture','getpurelabs.com','Isolated fixture',true,'goods','pure_gateway')",[mid]);
  await db.query("insert into commerce_gateway_accounts(method_id,provider,mode,account_tag,countries) values($1,'pure_gateway','live',$2,array['CA','US','GB'])",[mid,account]);
  await db.query("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,acceptance_reference,active,sale_scope) values($1,'interac','interac','Fixture Interac','CAD','Fixture business','Receiving fixture instructions','Isolated fixture',true,'goods')",[interac]);
  async function make({currency='CAD',guest=false,country='CA',route='card',qty=2,bulk=false,cents=1999,secondCents=3001}={}){
   const user={id:randomUUID(),email:'cad-fixture-'+randomUUID()+'@example.test'},id=randomUUID();
   const rows=[{id:'fixture-a',name:'Fixture A',category:'injectables',variants:[{size:'5mg',price:cents/100}]},{id:'fixture-b',name:'Fixture B',category:'injectables',variants:[{size:'10mg',price:secondCents/100}]}];
   const method=(await db.query('select * from commerce_payment_methods where id=$1',[route==='card'?mid:interac])).rows[0];
   method.currency=currency;
   const b={id,kind:'goods',method_id:method.id,checkout_version:config.version,consent:true,research_use:true,name:'Fixture Researcher',items:rows.map(x=>({id:x.id,size:'5mg'===x.variants[0].size?'5mg':'10mg',qty:bulk?qty:x.id==='fixture-a'?qty:1})),bulk_order:bulk,
    address:{line1:'123 Fixture Street',city:'Fixture City',region:'ON',postal_code:'N2L 1A1',country},delivery:{shipping:bulk&&country==='US'?'express':'standard',extras:['protection']}};
   const record=await checkout.normalize({},user,b,rows);
   Object.assign(record.request.checkout,{currency,currency_country:currency==='USD'?'US':country,...(guest?{guest:true}:{})});
   delete record.digest;record.digest=createHash('sha256').update(JSON.stringify(record)).digest('hex');
   if(route==='interac'){
    record.request.checkout.input_digest=record.digest;
    record.request.preferred_payment={method_id:method.id,provider_key:'interac',label:method.label,currency:'CAD'};
    Object.assign(record.request.checkout,{payment_kind:'interac',payment_method_version:method.version});
    delete record.digest;record.digest=createHash('sha256').update(JSON.stringify(record)).digest('hex');
   }
   const fx=await fxModule.resolve({env});
   return {...record,...checkout.price(record,method,null,{points:0,credit_cents:0},null,delivery.defaults,currency==='CAD'?fx:null,null,false,null,fx),checkout_version:route==='interac'?checkout.INTERAC_VERSION:config.version};
  }
  const place=p=>rpc(p.manual_transfer?'commerce_place_interac_checkout':'commerce_place_checkout',[p]);
  // A historical bank-rate-free USD invoice must retain its immutable currency.
  const historical=await make({currency:'USD',country:'US'});
  delete historical.pricing.shipping_policy;delete historical.shipping_fx_quote;
  // Generate the old shipping semantics before the currency migration.
  const histMethod=(await db.query('select * from commerce_payment_methods where id=$1',[mid])).rows[0];
  Object.assign(historical,checkout.price(historical,histMethod,null,{points:0,credit_cents:0},null,delivery.defaults));
  await place(historical);const before=await load(historical.id);
  const routesBefore=(await db.query('select to_jsonb(m) row from commerce_payment_methods m order by id')).rows;
  await db.exec(fixture.read(migration));
  await db.exec(fixture.read('20261209182500_card_gateway_cad_currency.sql'));
  await db.exec(fixture.read('20261209234200_cad_member_stack.sql'));
  assert.deepEqual(await load(historical.id),before);
  assert.deepEqual((await db.query('select to_jsonb(m) row from commerce_payment_methods m order by id')).rows,routesBefore);
  await t.test('guest and signed-in CAD card invoices match every published unit and persist without manual transfer',async()=>{
   for(const guest of [false,true])for(const country of ['CA','GB']){
    const order=await make({guest,country});
    if(guest)order.pricing.guest_referral={version:'guest-referral-2026-12-v1',partner_id:partner,code:'CADPARTNER'};
    for(const line of order.pricing.lines)assert.equal(line.unit_price_cents,display.cadCents(line.unit_price_usd_cents));
    const placed=await place(order),saved=await load(order.id);
    assert.equal(placed.currency,'CAD');assert.equal(placed.manual_transfer,false);
    assert.equal(saved.currency,'CAD');assert.equal(saved.total_cents,order.total_cents);
    assert.equal(saved.payment_snapshot.kind,'hosted_link');assert.equal(saved.payment_snapshot.currency,'CAD');
    assert.match(saved.payment_snapshot.payment_url,/pay.html\?invoice=/);
    assert.equal((await place(order)).replayed,true);
    const attempt=await rpc('commerce_begin_gateway_attempt',[randomUUID(),order.id,order.customer_id,'sale',account]);
    assert.equal(attempt.currency,'CAD');assert.equal(attempt.amount_cents,order.total_cents);
    const pi='pi_cadFixture'+order.id.replaceAll('-','');
    await rpc('commerce_bind_pure_gateway_session',[attempt.id,pi,'https://pay.example.test/pay?pi='+pi,account]);
    const paid=await rpc('commerce_finish_gateway_attempt',[attempt.id,'cad-fixture:'+pi,'approved','ch_cadFixture'+order.id.replaceAll('-',''),order.total_cents,'CAD',null,null]);
    assert.equal(paid.state,'paid');assert.equal((await load(order.id)).status,'paid');
    const receipt=(await db.query('select currency,amount_cents from commerce_receipts where invoice_id=$1',[order.id])).rows[0];
    assert.deepEqual(receipt,{currency:'CAD',amount_cents:order.total_cents});
    if(guest){const commission=(await db.query('select basis_cents from commerce_partner_commissions where invoice_id=$1',[order.id])).rows[0];assert.equal(commission.basis_cents,order.pricing.usd_basis.merchandise_cents);assert.notEqual(commission.basis_cents,order.subtotal_cents-order.discount_cents);}
   }
  });
  await t.test('USD remains valid for US and Interac retains its CAD transfer contract',async()=>{
   const us=await make({currency:'USD',country:'US'});assert.equal((await place(us)).currency,'USD');
   const ca=await make({route:'interac'});const placed=await place(ca);assert.equal(placed.currency,'CAD');assert.equal(placed.manual_transfer,true);
  });
  await t.test('Interac prepaid membership and one-time Member Stack use the published Canadian schedule',async()=>{
   await db.query("update commerce_payment_methods set sale_scope='both' where id=$1",[interac]);
   const method=(await db.query('select * from commerce_payment_methods where id=$1',[interac])).rows[0];
   const user={id:randomUUID(),email:'membership-fixture@example.test'};
   const record=await checkout.normalize({},user,{id:randomUUID(),kind:'membership',plan:'vip',billing_period:'monthly',method_id:interac,checkout_version:config.version,consent:true,research_use:true,name:'Membership fixture',address:{line1:'123 Fixture Street',city:'Waterloo',region:'ON',postal_code:'N2L 1A1',country:'CA'}},[]);
   record.request.checkout.input_digest=record.digest;
   record.request.preferred_payment={method_id:interac,provider_key:'interac',label:method.label,currency:'CAD'};
   Object.assign(record.request.checkout,{payment_kind:'interac',payment_method_version:method.version});
   delete record.digest;record.digest=createHash('sha256').update(JSON.stringify(record)).digest('hex');
   const rate=await fxModule.resolve({env});
   const order={...record,...checkout.price(record,method,null,{points:0,credit_cents:0},null,delivery.defaults,rate),checkout_version:checkout.INTERAC_VERSION};
   await place(order);
   assert.equal(await rpc('commerce_internal.valid_prepaid_membership_invoice',[order.id]),true);
   await rpc('commerce_admin_record_bank_payment',[order.id,{method_id:interac,expected_version:1,receipt_id:randomUUID(),external_reference:'fixture-'+randomUUID(),confirm_funds_received:true}]);
   const member=(await db.query('select * from commerce_memberships where invoice_id=$1',[order.id])).rows[0];
   assert.equal(member.plan,'vip');
   const products=[1999,3001,4137,2599].map((cents,index)=>({id:'stack-'+index,name:'Stack '+index,category:'injectables',variants:[{size:'5mg',price:cents/100}]}));
   for(const currency of ['CAD','USD']){
    const stack=await checkout.normalize({},user,{id:randomUUID(),kind:'goods',method_id:mid,checkout_version:config.version,consent:true,research_use:true,name:'Member Stack fixture',research_builder_mode:'member_stack',items:products.map(p=>({id:p.id,size:'5mg',qty:1})),address:{line1:'123 Fixture Street',city:'New York',region:'NY',postal_code:'10001',country:'US'},delivery:{shipping:'standard',extras:[]}},products);
    Object.assign(stack.request.checkout,{currency,currency_country:currency==='USD'?'US':'CA'});
    delete stack.digest;stack.digest=createHash('sha256').update(JSON.stringify(stack)).digest('hex');
    const route={...(await db.query('select * from commerce_payment_methods where id=$1',[mid])).rows[0],currency};
    const priced={...stack,...checkout.price(stack,route,{plan:member.plan,invoice_id:order.id},{points:0,credit_cents:0},null,delivery.defaults,currency==='CAD'?rate:null),checkout_version:config.version};
    assert.equal(priced.currency,currency);
    if(currency==='CAD')for(const line of priced.pricing.lines)assert.equal(line.unit_price_cents,display.cadCents(line.unit_price_usd_cents));
    assert.equal((await place(priced)).currency,currency);
    const wrong=structuredClone(priced);wrong.id=randomUUID();wrong.pricing.lines[0].discount_cents++;
    await assert.rejects(place(wrong));
   }
  });
  await t.test('bulk quantities and free shipping retain independently checked arithmetic',async()=>{
   for(const qty of [10,50]){const order=await make({bulk:true,qty});await place(order);assert.equal(order.shipping_cents,Math.round(500*1.4238));}
  });
  await t.test('source, rate, currency, line totals and settlement metadata cannot be forged',async()=>{
   for(const mutate of [p=>p.request.checkout.currency_country='US',p=>p.request.checkout.currency='USD',p=>p.currency='USD',p=>p.manual_transfer=true,
    p=>p.total_cents--,p=>p.pricing.lines[0].unit_price_cents++,p=>p.pricing.fx.fx_ppm++,p=>delete p.pricing.fx.source,p=>p.pricing.fx.source='Bank of Canada',
    p=>p.pricing.fx.rate_date='2026-12-08',p=>p.pricing.fx.expires_at=new Date(Date.now()-1).toISOString(),p=>p.points_redeemed=100]){
    const order=await make();mutate(order);await assert.rejects(place(order));assert.equal(await load(order.id),undefined);
   }
  });
 }finally{await db.close();}
});
