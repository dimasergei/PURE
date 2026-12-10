'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=fs.readFileSync(require.resolve('../direct-checkout-client.js'),'utf8');
async function setup(cancellation=null,card=false,unconfirmed=false){
 const dom=new JSDOM('<main></main>',{url:'https://getpurelabs.com/account/purchases',runScripts:'outside-only'}),w=dom.window,calls=[];
 const order={id:'10000000-0000-4000-8000-000000000001',status:'accepted',checkout_version:'checkout-2026-11-v6',currency:'USD',total_cents:950,created_at:'2026-11-17T22:00:00Z',payable:true,payment_snapshot:{payment_url:'/pay.html?invoice=fixture'},cancellation_status:cancellation,card_cancellation_pending:card,card_payment_unconfirmed:unconfirmed};
 w.confirm=()=>true;w.fetch=async(url,options)=>{const body=options.body&&JSON.parse(options.body);calls.push(body||{get:url});if(body){order.cancellation_status='pending';return{ok:true,json:async()=>({status:'accepted',cancellation_status:'pending'})};}return{ok:true,json:async()=>({invoices:[order]})};};
 w.eval(source);const root=w.document.querySelector('main'),auth={auth:{getSession:async()=>({data:{session:{access_token:'fixture-token'}}})}};
 await w.DirectCheckout.orders(root,auth,{id:'fixture'});return{dom,w,root,calls,close:()=>w.close()};
}
test('customer accepts cancellation pending and replaces payment links with its hold notice',async()=>{const d=await setup();try{
 assert.ok([...d.root.querySelectorAll('a')].some(x=>x.textContent==='Pay securely'));
 await [...d.root.querySelectorAll('button')].find(x=>x.textContent==='Cancel order').onclick();
 assert.match(d.root.textContent,/Cancellation pending/);assert.match(d.root.textContent,/Do not send payment/);assert.doesNotMatch(d.root.textContent,/Cancellation not confirmed/);
 assert.equal(d.root.querySelectorAll('a').length,0);assert.ok([...d.root.querySelectorAll('button')].some(x=>x.textContent==='Check cancellation'));
 assert.equal(d.calls.filter(x=>x.action==='cancel').length,1);
}finally{d.close();}});
test('customer review state holds the order and directs payment reconciliation to support',async()=>{const d=await setup('review');try{
 assert.match(d.root.textContent,/Cancellation needs payment review/);assert.match(d.root.textContent,/support@getpurelabs.com/);
 assert.equal(d.root.querySelectorAll('a,button').length,0);
}finally{d.close();}});

test('a pending card check removes payment links and explains the card hold',async()=>{
 const d=await setup('pending',true);
 try{
  assert.match(d.root.textContent,/Cancellation pending/);
  assert.match(d.root.textContent,/check the card payment/);
  assert.doesNotMatch(d.root.textContent,/wallet authorization|Pay securely|order was canceled/);
  assert.equal(d.root.querySelectorAll('a').length,0);
 }finally{d.close();}
});

test('an unresolved card sale suppresses even a stale payment link and still permits cancellation',async()=>{
 const d=await setup(null,true,true);
 try{
  assert.match(d.root.textContent,/Card payment unconfirmed/);
  assert.match(d.root.textContent,/Do not pay again/);
  assert.match(d.root.textContent,/support@getpurelabs\.com/);
  assert.doesNotMatch(d.root.textContent,/Awaiting payment|Payment required|Pay securely|Payment unavailable/);
  assert.equal(d.root.querySelectorAll('a').length,0);
  const cancel=d.root.querySelector('button');
  assert.equal(cancel.textContent,'Cancel order');
  await cancel.onclick();
  assert.equal(d.calls.filter(x=>x.action==='cancel'&&x.no_payment_sent).length,1);
  assert.match(d.root.textContent,/Cancellation pending/);
  assert.match(d.root.textContent,/Check cancellation/);
  assert.doesNotMatch(d.root.textContent,/Card payment unconfirmed|Pay securely|wallet authorization/);
 }finally{d.close();}
});

test('a failed guest card handoff points to the saved order and cancellation without encouraging another payment',async()=>{
 const d=await setup();
 try{
  d.w.fetch=async()=>({ok:true,json:async()=>({state:'unknown'})});
  await assert.rejects(d.w.DirectCheckout.openHostedPayment(null,'fixture',950,'USD',{native_provider:'pure_gateway'},{},true),
   /Do not pay again.*saved order.*request cancellation.*support@getpurelabs\.com/);
 }finally{d.close();}
});
