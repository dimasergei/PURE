'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const config=require('../config/checkout.json');
const delivery_options=require('../config/delivery-options.json');
const shipping_zones=require('../config/shipping-zones.json');
const card={id:'card-1',native_provider:'pure_gateway',gateway_origin:'https://payments.example.test',countries:['US','CA']};
const preview={currency:'USD',total_cents:7200,pricing:{subtotal_cents:6300,delivery:{shipping_cents:900}}};
const read=file=>fs.readFileSync(file,'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});

function fixture(t,pathname,html='<main></main>'){
 const dom=new JSDOM(html,{url:'https://getpurelabs.com'+pathname,runScripts:'outside-only'}),w=dom.window;
 t.after(()=>w.close());
 w.eval(read('direct-checkout-client.js'));
 return w;
}

test('guest checkout takes an email, reprices and saves before an exact-origin card handoff',async t=>{
 const w=fixture(t,'/checkout?wallet=apple'),root=w.document.querySelector('main'),requests=[];
 const item={id:'fixture',size:'5mg',key:'fixture:5mg',name:'Catalog item',price:63,qty:1};
 w.AltaStore={cart:[item],catalog:[],product:()=>item,image:()=>'/fixture.svg'};
 w.sessionStorage.setItem('pure-checkout-membership-item-v1','{"plan":"vip","period":"monthly"}');
 w.PureMembershipCheckout={offer(){assert.fail('Guest checkout displayed a membership offer');}};
 w.fetch=async(url,init)=>{
  const body=init.body?JSON.parse(init.body):null;
  requests.push({url,init,body});
  assert.equal(init.credentials,'same-origin');
  assert.equal(init.headers.Authorization,undefined);
  if(url.endsWith('checkout=public'))return response({config,delivery_options,shipping_zones,methods:[card,{id:'crypto-1',native_provider:'polygon_usdc',countries:['CA']}],guest_methods:[card.id],balances:{points:100},membership:{}});
  if(url.endsWith('checkout=cart'))return body.coupon?response({error:'Sign in to use this code.'},403):response(preview);
  if(body.action==='quote')return response({...preview,quote:'verified'});
  if(body.action==='place')return response({id:body.id,status:'accepted'});
  assert.equal(body.action,'pay');
  return response({state:'redirected',redirect_url:'https://wrong.example.test/pay?pi=pi_fixture1234'});
 };
 w.localStorage.setItem('ap-shipping-country','CA');
 w.localStorage.setItem('ap-checkout-coupon','CARDTEST');
 w.eval(read('checkout-reference.js'));
 await w.DirectCheckout.checkout(root,null,null);await settle();
 assert.equal(root.querySelector('h1').textContent,'Guest checkout');
 assert.equal(root.querySelector('.nlx-heading a').pathname,'/account/login');
 assert.equal(root.querySelector('[name=country]').value,'CA');
 assert.equal(root.querySelector('[data-nlx-points]').hidden,true);
 assert.equal(w.localStorage.getItem('ap-checkout-coupon'),null);
 assert.match(root.querySelector('[data-nlx-coupon-status]').textContent,/Sign in to use this code/);
 const form=root.querySelector('form');
 for(const [field,value] of Object.entries({first_name:'Fixture',last_name:'Guest',phone:'4165550100',line1:'100 Main St',city:'Waterloo',region:'ON',postal_code:'N2L 3G1'}))form.elements[field].value=value;
 assert.equal(form.elements.email.required,true);
 assert.equal(form.elements.email.readOnly,false);
 root.querySelector('[data-nlx-next]').click();assert.ok(root.querySelector('.nlx-step-shipping'));
 form.elements.email.value='guest@example.test';
 root.querySelector('[data-nlx-next]').click();assert.match(root.querySelector('.nlx-address-confirm').textContent,/guest@example.test/);
 root.querySelector('[data-nlx-back-edit]').click();
 assert.equal(form.elements.email.value,'guest@example.test');assert.equal(form.elements.first_name.value,'Fixture');
 root.querySelector('[data-nlx-next]').click();root.querySelector('[data-nlx-next]').click();
 assert.deepEqual([...root.querySelectorAll('[name=payment_choice]')].map(option=>option.value),['card']);
 const submit=root.querySelector('[data-nlx-place]');assert.equal(submit.disabled,true);
 for(const name of ['ruo','responsibility']){form.elements[name].checked=true;form.elements[name].dispatchEvent(new w.Event('change'));}
 submit.click();await settle();
 const [cart,quote,placed,pay]=requests.slice(-4);
 assert.equal(cart.body.guest,true);assert.equal(cart.body.method_id,card.id);assert.equal(cart.body.country,'CA');
 assert.equal(quote.body.guest,true);assert.equal(placed.body.guest,true);assert.equal(placed.body.email,'guest@example.test');
 assert.equal(quote.body.id,placed.body.id);assert.equal(placed.body.quote,'verified');assert.equal(placed.body.membership_addon,undefined);
 assert.equal(pay.body.invoice_id,placed.body.id);assert.equal(pay.body.confirm_amount_cents,preview.total_cents);
 assert.match(root.querySelector('[data-nlx-status]').textContent,/unexpected payment destination/);
 assert.equal(root.querySelector('.nlx-view-order').getAttribute('href'),'/pay.html?invoice='+placed.body.id+'&guest=1');
 assert.equal(submit.disabled,true);
});

test('guest payment options include available Crypto and Canadian Interac',async t=>{
 for(const country of ['US','CA']){
  const w=fixture(t,'/checkout'),root=w.document.querySelector('main');
  const item={id:'fixture',size:'Single',key:'fixture:Single',name:'Catalog item',price:63,qty:1};
  const crypto={id:'crypto-1',native_provider:'polygon_usdc',countries:['US','CA']};
  const interac={id:'interac-1',kind:'interac',provider_key:'interac',currency:'CAD',countries:['CA']};
  w.AltaStore={cart:[item],catalog:[],product:()=>item,image:()=>'/fixture.svg'};
  w.localStorage.setItem('ap-shipping-country',country);
  w.fetch=async(url,init)=>{
   assert.equal(init.headers.Authorization,undefined);
   if(url.endsWith('checkout=public'))return response({config,delivery_options,shipping_zones,methods:[card,crypto,interac],guest_methods:[card.id,crypto.id,interac.id]});
   assert.ok(url.endsWith('checkout=cart'));
   const body=JSON.parse(init.body);
   assert.equal(body.guest,true);
   return response(body.method_id===interac.id?{...preview,currency:'CAD',total_cents:9700,fx_quote:'fixture-rate',pricing:{...preview.pricing,fx_ppm:1347222}}:preview);
  };
  w.eval(read('checkout-reference.js'));
  await w.DirectCheckout.checkout(root,null,null);await settle();
  const form=root.querySelector('form');
  for(const [field,value] of Object.entries({first_name:'Fixture',last_name:'Guest',email:'guest@example.test',phone:'4165550100',line1:'100 Main St',city:'Test City',region:'ON',postal_code:'N2L 3G1'}))form.elements[field].value=value;
  root.querySelector('[data-nlx-next]').click();root.querySelector('[data-nlx-next]').click();
  assert.deepEqual([...root.querySelectorAll('[name=payment_choice]')].map(option=>option.value),country==='CA'?['card','crypto','interac']:['card','crypto']);
  assert.equal(root.querySelector('#nlx-summary-title').textContent,'Order Summary · USD');
  assert.equal(root.querySelector('.nlx-grand span').textContent,'Total (USD)');
  assert.match(root.querySelector('[data-nlx-place]').textContent,/\$72\.00 USD$/);
  if(country==='CA'){
   form.querySelector('[value=interac]').click();await settle();
   assert.equal(root.querySelector('#nlx-summary-title').textContent,'Order Summary · CAD');
   assert.equal(root.querySelector('.nlx-grand span').textContent,'Total (CAD)');
   assert.match(root.querySelector('[data-nlx-place]').textContent,/\$97\.00 CAD$/);
  }
  for(const method of ['crypto','card']){
   form.querySelector('[value='+method+']').click();await settle();
   assert.equal(root.querySelector('#nlx-summary-title').textContent,'Order Summary · USD');
   assert.equal(root.querySelector('.nlx-grand span').textContent,'Total (USD)');
   assert.match(root.querySelector('[data-nlx-place]').textContent,/\$72\.00 USD$/);
  }
 }
});

test('guest card return confirms and displays the scoped order without starting an account session',async t=>{
 const id='80000000-0000-4000-8000-000000000002',w=fixture(t,'/pay.html?invoice='+id+'&payment_intent=pi_untrusted',read('pay.html'));
 const requests=[];
 w.fetch=async(url,init)=>{
  requests.push({url,init});
  assert.equal(url,'/api/checkout?native=customer&invoice='+id);
  assert.equal(init.headers.Authorization,undefined);
  assert.equal(init.credentials,'same-origin');
  if(init.method==='POST'){assert.deepEqual(JSON.parse(init.body),{action:'confirm_card',invoice_id:id});return response({});}
  return response({invoice:{guest:true,id,order_number:'P00001042',status:requests.length===1?'accepted':'paid',amount_cents:7200,currency:'USD'},gateway:{provider:'pure_gateway',origin:card.gateway_origin},attempts:[{state:'redirected',operation:'sale'}]});
 };
 w.eval(read('native-pay.js'));await settle();
 assert.deepEqual(requests.map(row=>row.init.method),['GET','POST','GET']);
 assert.equal(w.document.getElementById('native-title').textContent,'Payment confirmed');
 assert.match(w.document.getElementById('native-reference').textContent,/P00001042 · Paid/);
 assert.equal(w.document.getElementById('native-back').getAttribute('href'),'/#products');
 w.document.getElementById('native-refresh').click();await settle();
 assert.equal(requests.at(-1).init.method,'GET');
});

test('guest status without its checkout cookie does not open a payment or redirect to sign-in',async t=>{
 const id='80000000-0000-4000-8000-000000000003',w=fixture(t,'/pay.html?invoice='+id+'&guest=1',read('pay.html'));
 const methods=[];
 w.fetch=async(url,init)=>{assert.equal(url,'/api/checkout?native=customer&invoice='+id);methods.push(init.method);return response({error:'Order not found.'},404);};
 w.eval(read('native-pay.js'));await settle();
 assert.deepEqual(methods,['GET']);
 assert.match(w.document.getElementById('native-status').textContent,/browser used at checkout/);
 assert.equal(w.document.getElementById('native-refresh').hidden,true);
 assert.equal(w.document.getElementById('native-form').hidden,true);
});

test('guest pay page opens the exact saved Base or Ethereum route without requesting a transfer',async t=>{
 for(const [provider,label] of [['base_usdc','Base'],['ethereum_usdc','Ethereum']]){
  const id='80000000-0000-4000-8000-000000000004',w=fixture(t,'/pay.html?invoice='+id+'&guest=1',read('pay.html'));
  const requests=[];
  w.fetch=async(url,init)=>{
   requests.push(init.method);
   assert.equal(url,'/api/checkout?native=customer&invoice='+id);
   assert.equal(init.headers.Authorization,undefined);
   return response({invoice:{guest:true,id,status:'accepted',amount_cents:7200,currency:'USD',expires_at:'2099-01-01'},gateway:{provider,ready:true},crypto:{state:'not_started'}});
  };
  w.eval(read('polygon-usdc-pay.js'));w.eval(read('native-pay.js'));await settle();
  assert.equal(w.document.querySelector('.pure-usdc-payment h2').textContent,'Pay with native USDC on '+label);
  assert.match(w.document.getElementById('native-status').textContent,/ETH for gas/);
  assert.deepEqual(requests,['GET']);
 }
});

test('one-page guest checkout keeps contact, delivery and payment together through repricing and validation',async t=>{
 const w=fixture(t,'/checkout'),doc=w.document,root=doc.querySelector('main');
 doc.documentElement.dataset.pureFinish='sheet';
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 const item={id:'fixture',size:'5mg',key:'fixture:5mg',name:'Catalog item',price:63,qty:1};
 w.AltaStore={cart:[item],catalog:[],product:()=>item,image:()=>'/fixture.svg'};
 const orders=[],estimates=[];
 const interac={id:'interac',kind:'interac',provider_key:'interac',currency:'CAD',countries:['CA']};
 w.fetch=async(url,init)=>{
  if(url.endsWith('checkout=public'))return response({config,shipping_zones,delivery_options,methods:[card,interac],guest_methods:[card.id,interac.id]});
  const body=JSON.parse(init.body);
  if(url.endsWith('checkout=cart')){estimates.push(body);return response(preview);}
  orders.push(body);
  return response({error:'Fixture checkout stops before payment'},400);
 };
 w.eval(read('checkout-reference.js'));
 await w.DirectCheckout.checkout(root,null,null);await settle();
 const form=root.querySelector('#nlx-form'),email=form.elements.email;
 const sections=[...form.querySelectorAll(':scope > .nlx-flow-section')];
 assert.equal(sections.length,3);
 assert.equal(form.contains(form.elements.delivery_speed[0]),true);
 assert.equal(form.contains(form.elements.payment_choice),true);
 assert.equal(root.querySelector('[data-nlx-next],.nlx-progress'),null);
 assert.ok(root.querySelector('.nlx-mobile-actions [data-nlx-place]'));
 assert.equal(root.querySelectorAll('[data-nlx-place]').length,1);
 form.elements.email.value='guest@example.test';
 const agreement=form.querySelector('details.nlx-agreement');
 assert.equal(agreement.querySelector('summary').textContent,'Read full agreement');
 assert.equal(agreement.querySelector('p').textContent,'Purchaser Responsibility & Research Use Only. By purchasing, I accept full responsibility for safe, lawful, research-only use and acknowledge that PURE bears no liability for misuse. I agree to indemnify and hold harmless PURE from any claim. I also attest that I am a qualified researcher and will only use these products for their intended use. I also acknowledge and accept the Research Use Only Agreement and Terms & Conditions.');
 assert.equal(agreement.open,false);
 agreement.querySelector('summary').click();
 assert.equal(agreement.open,true);
 assert.equal(form.elements.ruo.checked,false);assert.equal(form.elements.responsibility.checked,false);
 form.elements.ruo.click();
 assert.equal(root.querySelector('[data-nlx-place]').disabled,true);
 form.elements.responsibility.click();
 root.querySelector('[data-nlx-place]').click();await settle();
 assert.equal(orders.length,0,'An incomplete shipping address cannot initiate a final quote');
 form.elements.country.value='CA';form.elements.country.dispatchEvent(new w.Event('change'));
 assert.equal(form.querySelector('.nlx-agreement').open,true);
 assert.equal(form.elements.email,email);
 assert.equal(form.elements.email.value,'guest@example.test');
 assert.ok(form.querySelector('[name=payment_choice][value=interac]'));
 assert.equal(form.elements.ruo.checked,true);
 assert.equal(form.elements.responsibility.checked,true);
 assert.equal(root.querySelectorAll('[data-nlx-place]').length,1);
 form.querySelector('[name=delivery_speed][value=express]').click();
 await new Promise(r=>setTimeout(r,240));
 const last=estimates.at(-1);
 assert.equal(last.country,'CA');assert.equal(last.delivery.shipping,'express');
 for(const [name,value] of Object.entries({first_name:'Test',last_name:'Research',phone:'4165550100',line1:'10 Example Street',city:'Toronto',region:'ON',postal_code:'M5V 1A1',note:'Fixture note'})){
  form.elements[name].value=value;
 }
 const pay=root.querySelector('[data-nlx-place]');
 const preferences=form.querySelector('.nlx-preferences');
 preferences.open=true;form.elements.billing_same.click();preferences.open=false;
 pay.click();await settle();
 assert.equal(orders.length,0);
 assert.equal(preferences.open,true);
 assert.equal(w.document.activeElement,form.elements.billing_line1);
 form.elements.billing_same.click();
 pay.click();pay.click();await settle();
 assert.equal(orders.length,1);
 assert.equal(orders[0].action,'quote');
 assert.equal(orders[0].address.line1,'10 Example Street');
 assert.equal(orders[0].note,'Fixture note');
 assert.equal(orders[0].email,'guest@example.test');
 assert.equal(orders[0].research_use,true);assert.equal(orders[0].consent,true);
});

test('empty one-page checkout offers a return to the catalog',async t=>{
 const w=fixture(t,'/checkout'),doc=w.document;
 doc.documentElement.dataset.pureFinish='direct';
 w.AltaStore={cart:[]};
 w.eval(read('checkout-reference.js'));
 const root=doc.querySelector('main');
 await w.DirectCheckout.checkout(root,null,null);
 assert.equal(root.querySelector('h1').textContent,'Your cart is empty.');
 assert.equal(root.querySelector('a').textContent,'Explore catalog');
 assert.equal(root.querySelector('a').pathname,'/');
 assert.equal(root.querySelector('a').hash,'#products');
});

for(const member of [false,true])test((member?'member':'guest')+' can pick up a US cart in Waterloo without a shipping address',async t=>{
 const w=fixture(t,'/checkout'),doc=w.document,root=doc.querySelector('main');
 doc.documentElement.dataset.pureFinish='sheet';
 const item={id:'fixture',size:'5mg',key:'fixture:5mg',name:'Catalog item',price:63,qty:1};
 w.AltaStore={cart:[item],catalog:[],product:()=>item,image:()=>'/fixture.svg'};
 w.localStorage.setItem('ap-shipping-country','US');
 const slot='2027-03-09T14:00:00.000Z',address='145 Columbia St W, Waterloo, ON';
 const available={eligible:true,slots:[{start:slot,end:'2027-03-09T15:00:00.000Z',label:'Tue, Mar 9 · 9–10 a.m. ET'}],address,timezone:'America/Toronto',unavailable:[]};
 let stock=true;
 const estimates=[],orders=[];
 const profile=member?{email:'member@example.test',user_metadata:{full_name:'Morgan Slate'}}:null;
 const auth=member?{auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}}:null;
 w.fetch=async(url,init)=>{
  if(!init.body)return response({config,shipping_zones,delivery_options,methods:[card],guest_methods:[card.id]});
  const body=JSON.parse(init.body);
  if(url.endsWith('checkout=cart')){
   estimates.push(body);
   const availability=stock?available:{...available,eligible:false,slots:[],unavailable:[{id:item.id,size:item.size}]};
   return response(body.delivery.shipping==='pickup'?{...preview,pickup_available:availability,total_cents:6300,pricing:{subtotal_cents:6300,delivery:{shipping_cents:0,extras:[]},pickup:{scheduled_at:slot}}}:{...preview,pickup_available:availability});
  }
  orders.push(body);return response({error:'Fixture stops at quote'},400);
 };
 w.eval(read('checkout-reference.js'));await w.DirectCheckout.checkout(root,auth,profile);await settle();
 const form=root.querySelector('form'),mode=value=>form.querySelector('[name=fulfillment][value='+value+']');
 assert.equal(form.elements.country.value,'US');assert.ok(mode('pickup'));
 form.elements.line1.value='123 Previous St';
 mode('pickup').click();await settle();
 assert.ok(form.querySelector('[data-nlx-address]').disabled&&form.querySelector('[data-nlx-address]').hidden);
 assert.equal(form.querySelector('[data-pickup-address]').textContent,address);
 assert.equal(form.elements.pickup_at.value,'');
 assert.equal(root.querySelector('[data-nlx-place]').disabled,true);
 assert.equal(root.querySelector('[data-nlx-extra=protection]'),null);
 form.elements.pickup_at.value=slot;form.elements.pickup_at.dispatchEvent(new w.Event('change'));await settle();
 assert.deepEqual(estimates.at(-1).delivery,{shipping:'pickup',extras:[],pickup_at:slot});assert.equal(estimates.at(-1).country,'CA');
 assert.match(root.querySelector('[data-nlx-totals]').textContent,/Pickup in WaterlooFree/);
 mode('shipping').click();await settle();
 assert.equal(form.elements.country.value,'US');assert.equal(form.elements.line1.value,'123 Previous St');
 assert.equal(form.querySelector('[data-nlx-address]').disabled,false);
 assert.ok(estimates.at(-1).delivery.extras.includes('protection'));
 mode('pickup').click();await settle();
 form.elements.first_name.value='Morgan';form.elements.last_name.value='Slate';form.elements.phone.value='5195550151';
 if(!member)form.elements.email.value='guest@example.test';
 form.elements.ruo.click();form.elements.responsibility.click();
 root.querySelector('[data-nlx-place]').click();await settle();
 assert.equal(orders.length,1);assert.equal(orders[0].action,'quote');
 assert.equal(orders[0].country,'CA');assert.equal(orders[0].address,undefined);
 assert.equal(orders[0].email,profile?.email||'guest@example.test');
 assert.equal(orders[0].delivery.pickup_at,slot);
 stock=false;mode('shipping').click();await settle();mode('pickup').click();await settle();
 assert.equal(form.elements.pickup_at.disabled,true);
 assert.match(form.querySelector('[data-pickup-status]').textContent,/Catalog item 5mg/);
 assert.equal(root.querySelector('[data-nlx-place]').disabled,true);
});
