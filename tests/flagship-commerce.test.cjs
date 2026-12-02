'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const {checkoutPage}=require('../flagship/checkout.cjs');
const fixtureMethod={id:'card-test',native_provider:'pure_gateway',currency:'USD',countries:['US']};
const settings={config:{version:'fixture',shipping_countries:['US']},methods:[fixtureMethod],guest_methods:[fixtureMethod.id],shipping_zones:{US:{economy:795}},delivery_options:[{id:'economy',kind:'shipping',enabled:true,label:'Economy'}]};
const quote={currency:'USD',subtotal_cents:3000,total_cents:3795,discount_cents:0,tax_cents:0,shipping_cents:795,method_id:fixtureMethod.id,pricing:{subtotal_cents:3000,delivery:{shipping_cents:795,extras:[]}}};
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
async function fixture(t,actions={}){
 const dom=new JSDOM(checkoutPage(),{url:'https://example.com/checkout',runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,doc=w.document;
 let cart=[{id:'p',name:'Material',size:'5mg',qty:1,price:30,key:'p:5mg'}];const calls=[];
 w.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.Flagship={lines:()=>cart.map(x=>({...x})),product:()=>({}),image:()=>'/vial.webp',money:v=>'$'+v.toFixed(2)};
 w.fetch=async (url,opts={})=>{
  if(url.includes('checkout=public'))return {ok:true,json:async()=>settings};
  assert.ok(url.includes('checkout=cart'));const body=JSON.parse(opts.body);const q=actions.preview?await actions.preview(body):quote;return {ok:true,json:async()=>q};
 };
 for(const f of ['direct-checkout-client.js','flagship/cart.js'])w.eval(readFileSync(f,'utf8'));
 w.DirectCheckout.api=async(auth,body,mode)=>{calls.push(body);assert.equal(mode,'guest');if(actions[body.action])return actions[body.action](body);throw Error('unexpected '+body.action);};
 w.eval(readFileSync('flagship/checkout.js','utf8'));await wait();await wait();
 const form=doc.querySelector('#fx-form');
 for(const [k,v] of Object.entries({first:'Fixture',last:'Guest',email:'qa@example.com',phone:'2025550100',line1:'Test Road',city:'Town',region:'NY',postal:'10001'}))form.elements[k].value=v;
 form.elements.ruo.checked=true;form.elements.responsibility.checked=true;
 return {doc,w,form,calls,submit:()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})),mutate:()=>{cart=[{...cart[0],qty:2}];w.dispatchEvent(new w.Event('flagship:cart'));}};
}
test('changed final price is refreshed and never placed before another explicit submit',async t=>{
 const f=await fixture(t,{quote:()=>({...quote,total_cents:5695,quote:'signature'})});
 f.submit();await wait();await wait();assert.deepEqual(f.calls.map(b=>b.action),['quote']);assert.match(f.doc.querySelector('[data-fx-status]').textContent,/changed/);assert.equal(f.w.sessionStorage.getItem('pure-checkout-pending-order-v2'),null);
});
test('a cross-tab cart change during a signed quote stops placement',async t=>{
 let finish;const f=await fixture(t,{quote:()=>new Promise(resolve=>{finish=resolve;})});
 f.submit();f.mutate();finish({...quote,quote:'signature'});await wait();await wait();assert.deepEqual(f.calls.map(b=>b.action),['quote']);
});
test('overlapping submits and an ambiguous placement create one recoverable order reference',async t=>{
 let finish;const f=await fixture(t,{quote:()=>new Promise(resolve=>{finish=resolve;}),place:()=>{throw Error('Connection interrupted');}});
 f.submit();f.submit();assert.equal(f.calls.length,1);finish({...quote,quote:'signature'});await wait();await wait();
 assert.deepEqual(f.calls.map(b=>b.action),['quote','place']);assert.equal(f.calls[1].id,f.calls[0].id);assert.equal(f.calls[1].quote,'signature');assert.match(f.doc.querySelector('[data-fx-host]').textContent,/Check your order/);
 const rescue=JSON.parse(f.w.sessionStorage.getItem('pure-checkout-pending-order-v2'));assert.equal(rescue.id,f.calls[0].id);assert.ok(f.doc.querySelector('[data-fx-host] a').href.includes(rescue.id));
});
