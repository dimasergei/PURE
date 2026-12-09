'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const fixture=require('./fixtures/cad-card-commerce-sql.cjs');

test('card currency migration verifies exact CAD/USD reversal evidence without changing existing routes',{timeout:120000},async()=>{
 const db=new PGlite(),method=randomUUID(),accountTag='a'.repeat(64);
 try{
  await fixture.current(db);
  const before=(await db.query('select to_jsonb(m) row from commerce_payment_methods m order by id')).rows;
  await db.exec(fixture.read('20261209182500_card_gateway_cad_currency.sql'));
  assert.deepEqual((await db.query('select to_jsonb(m) row from commerce_payment_methods m order by id')).rows,before);
  const setup={id:method,version:0,provider:'pure_gateway',mode:'live',currency:'CAD',sale_scope:'goods',confirmed:true,active:true,
   account_tag:accountTag,countries:['CA','US'],label:'Card',payee:'Fixture seller',approval_reference:'Isolated currency test'};
  const configure=async data=>(await db.query('select commerce_configure_pure_gateway($1::jsonb,$2) result',[JSON.stringify(data),'admin-native:currency-fixture'])).rows[0].result;
  assert.deepEqual(await configure(setup),{id:method,saved:true});
  assert.equal((await db.query('select currency from commerce_payment_methods where id=$1',[method])).rows[0].currency,'CAD');
  await assert.rejects(configure({...setup,version:1,currency:'USD'}),/different gateway account/);
  for(const currency of ['CAD','USD']){
   const id=randomUUID(),invoice={id,checkout_version:'checkout-2026-11-v8',kind:'goods',currency,total_cents:14900,method_id:method};
   const attempt={id:randomUUID(),invoice_id:id,method_id:method,provider:'pure_gateway',operation:'sale',mode:'live',
    amount_cents:14900,currency,account_tag:accountTag,provider_session_id:'pi_cadCurrencyFixture123'};
   const evidence={paymentIntentId:attempt.provider_session_id,metadata:{orderId:id},amount:14900,currency:currency.toLowerCase(),livemode:true};
   const verify=(patch={},attemptPatch={},invoicePatch={})=>db.query('select commerce_internal.validate_pure_gateway_reversal(jsonb_populate_record(null::commerce_invoices,$1::jsonb),jsonb_populate_record(null::commerce_gateway_attempts,$2::jsonb),$3,$4::jsonb)',
    [JSON.stringify({...invoice,...invoicePatch}),JSON.stringify({...attempt,...attemptPatch}),accountTag,JSON.stringify({...evidence,...patch})]);
   await verify();
   for(const patch of [{currency:currency==='CAD'?'usd':'cad'},{currency:null},{amount:14901},{livemode:false},{paymentIntentId:'pi_otherCurrencyFixture123'}])await assert.rejects(verify(patch),/does not match/);
   await assert.rejects(verify({}, {currency:currency==='CAD'?'USD':'CAD'}),/does not match/);
   await assert.rejects(verify({}, {}, {currency:null}),/does not match/);
  }
  assert.equal((await db.query("select has_function_privilege('anon','commerce_internal.validate_pure_gateway_reversal(commerce_invoices,commerce_gateway_attempts,text,jsonb)','execute') allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});
