'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {transformSync}=require('esbuild');
const source=fs.readFileSync(path.resolve(__dirname,'../nextzy-app/lib/checkout.ts'),'utf8');
const compiled=transformSync(source,{loader:'ts',format:'cjs'}).code;

function checkout(reply){
 const mod={exports:{}};
 const calls=[];
 const fetch=async(url,options)=>{
  calls.push({url,body:JSON.parse(options.body)});
  return Response.json(reply);
 };
 new Function('module','fetch',compiled)(mod,fetch);
 return {...mod.exports,calls};
}

const id='00000000-0000-4000-8000-000000000001';
const method={id:'card',currency:'CAD',payment_kind:'card',native_provider:'pure_gateway',gateway_origin:'https://payment.example'};
const request={id,consent:true,method_id:method.id,address:{country:'CA'}};
const order={id,status:'accepted',method_id:'card',total_cents:3600,currency:'CAD'};
const quote={quote:'signed',method_id:'card',currency:'CAD',fx_quote:'cad',total_cents:3600,shipping_cents:600,subtotal_cents:3000,discount_cents:0,tax_cents:0};

test('only an exact quote and a matching accepted invoice can open a new payment',()=>{
 const {validQuote,matchesOrder}=checkout();
 assert.equal(validQuote(quote,method),true);
 for(const change of [{currency:'USD'},{method_id:'another'},{fx_quote:null},{quote:''},{total_cents:3601},{shipping_cents:-1}]){
  assert.equal(validQuote({...quote,...change},method),false);
 }
 assert.equal(matchesOrder(order,id,quote,method),true);
 for(const change of [{id:'another'},{currency:'USD'},{total_cents:3700},{method_id:'cash'},{cancellation_requested_at:'pending'},{status:'void'},{request_only:true}]){
  assert.equal(matchesOrder({...order,...change},id,quote,method),false);
 }
});

test('guest USDC preserves signed shipping conversion and opens the wallet page without initiating a transfer',async()=>{
 const {validQuote,placeGuestOrder,guestPaymentPath,calls}=checkout({id,status:'accepted'});
 const crypto={id:'base',payment_kind:'crypto',currency:'USD'};
 const usd={...quote,method_id:'base',currency:'USD',fx_quote:null,shipping_fx_quote:'shipping'};
 assert.equal(validQuote(usd,crypto),true);
 assert.equal(validQuote({...usd,shipping_fx_quote:null},crypto),false);
 await placeGuestOrder({...request,method_id:'base'},usd);
 assert.equal(calls.length,1);
 assert.equal(calls[0].body.shipping_fx_quote,'shipping');
 assert.equal(calls[0].body.action,'place');
 assert.equal(guestPaymentPath(id,crypto),'/pay.html?invoice='+id+'&guest=1');
});

test('card and Interac preserve the signed CAD quote and use separate destinations',async()=>{
 const url='https://payment.example/pay?pi=pi_mock123';
 const {placeGuestOrder,guestPaymentPath,cardPaymentUrl,calls}=checkout({state:'redirected',redirect_url:url});
 await placeGuestOrder(request,quote);
 assert.equal(calls[0].body.fx_quote,'cad');
 assert.equal(await cardPaymentUrl(request,quote,method),url);
 assert.equal(calls[1].body.confirm_amount_cents,quote.total_cents);
 assert.equal(calls[1].body.confirm_currency,'CAD');
 assert.equal(guestPaymentPath(id,{payment_kind:'interac'}),'/guest-interac-pay.html?invoice='+id);
});

test('reject a different merchant, altered link, or unverified payment state',async()=>{
 for(const redirect_url of ['https://elsewhere.example/pay?pi=pi_example1','https://payment.example/pay?pi=pi_example1&other=value','https://payment.example/not-pay?pi=pi_example1']){
  const {cardPaymentUrl}=checkout({state:'redirected',redirect_url});
  await assert.rejects(cardPaymentUrl(request,quote,method),/Unexpected payment destination/);
 }
 await assert.rejects(checkout({state:'unknown'}).cardPaymentUrl(request,quote,method),/saved order/);
});
