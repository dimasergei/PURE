'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom'),{webcrypto}=require('node:crypto');
const catalog=require('../lib/catalog.json'),{quote}=require('../lib/research-builder-pricing');
const config=require('../config/checkout.json'),delivery=require('../config/delivery-options.json');
const products=catalog.filter(p=>p.category==='injectables').slice(0,4);
const items=products.map(p=>({id:p.id,size:p.variants.at(-1).size,qty:1}));
const checkoutUrl='/checkout?member_stack=1&source=storefront';
const auth={auth:{getSession:async()=>({data:{session:{access_token:'member-test-session-placeholder'}}})}};
function client(w,name){w.eval(fs.readFileSync(require.resolve('../'+name),'utf8'));}

test('the four selected SKU strengths enter the checkout sheet together',async()=>{
 const dom=new JSDOM(require('../obsidian/programs.cjs')(),{url:'https://pure.example/',runScripts:'outside-only'}),w=dom.window;
 try{
  const d=w.document;
  w.AltaStore={read:(key,fallback)=>fallback,write:(key,value)=>{w.localStorage.setItem(key,JSON.stringify(value));return true;},
   normalizeLines:x=>x,product:id=>catalog.find(p=>p.id===id),priceMarkup:n=>String(n)};
  w.PureQuantityPricing=require('../quantity-pricing.js');w.fetch=async()=>({ok:true,json:async()=>({available:true})});
  let route;w.addEventListener('pure:commerce',e=>{route=e.detail.url;});
  client(w,'obsidian/programs.js');await new Promise(resolve=>setImmediate(resolve));
  assert.equal(d.querySelector('[name=stack]'),null);
  items.forEach(({id,size},index)=>{
   const choice=()=>d.querySelectorAll('.pg-plan-line')[index].querySelectorAll('select');
   choice()[0].value=id;choice()[0].dispatchEvent(new w.Event('change'));
   choice()[1].value=size;choice()[1].dispatchEvent(new w.Event('change'));
  });
  assert.equal(d.querySelector('#pg-plan-continue').disabled,false);
  d.querySelector('#pg-plan').requestSubmit();
  assert.equal(route,'/subscribe-and-save/checkout');
  assert.deepEqual(JSON.parse(w.sessionStorage.getItem('pure-monthly-builder')),items);
 }finally{dom.window.close();}
});

for(const plan of [null,'vip','elite']){
 test('Member Stack checkout verifies eligibility and quotes the saved set for '+(plan||'free accounts'),async()=>{
  const dom=new JSDOM('<main></main>',{url:'https://pure.example'+checkoutUrl,runScripts:'outside-only'}),w=dom.window,root=w.document.querySelector('main');
  try{
   Object.defineProperty(w,'crypto',{value:webcrypto});
   const membership=plan?{plan,invoice_id:'member-fixture'}:null;
   const data={config,membership,balances:{points:0,credit_cents:0},capabilities:{card:false},delivery_options:delivery,
    methods:[{id:'card-fixture',native_provider:'pure_gateway',active:true,sale_scope:'goods',countries:['US']}]};
   w.AltaStore={get cart(){throw Error('This checkout must never read the regular cart.');},
    product:id=>catalog.find(p=>p.id===id),image:()=>'/fixture.webp',normalizeLines:lines=>lines.map(row=>{
     const p=products.find(p=>p.id===row.id);return {...row,name:p.name,price:p.variants.find(v=>v.size===row.size).price};
    })};
   w.localStorage.setItem('pure-member-stack-v1',JSON.stringify({lines:items}));
   w.localStorage.setItem('ap-cart-coupon','BLACKFRIDAY10');
   const calls=[];
   w.fetch=async(url,options)=>{
    calls.push(url);assert.equal(options.headers.Authorization,'Bearer member-test-session-placeholder');
    let result;
    if(url==='/api/customer-config?checkout=customer'){assert.equal(options.method,'GET');result=data;}
    else{assert.equal(url,'/api/customer-config?research_builder=1');assert.equal(options.method,'POST');
     const body=JSON.parse(options.body);assert.equal(body.action,'quote');assert.equal(body.mode,'member_stack');
     assert.deepEqual(body.items,items);result=quote(body.items,catalog,{membership});}
    return {ok:true,json:async()=>result};
   };
   for(const name of ['readiness-ui.js','direct-checkout-client.js','checkout-reference.js'])client(w,name);
   await w.DirectCheckout.checkout(root,auth,{email:'member@example.test'});
   if(!membership){
    assert.match(root.textContent,/active PURE WHITE or PURE BLACK membership/);
    assert.equal(root.querySelector('form'),null);assert.equal(calls.length,1);
   }else{
    const form=root.querySelector('[data-member-stack=true]');assert.ok(form,root.textContent);
    assert.equal(root.querySelector('h1').textContent,'Member Stack checkout');
    assert.equal(root.querySelector('.dc-topline a').getAttribute('href'),'/#subscribe');
    assert.equal(root.querySelectorAll('.dc-cart-item').length,4);
    const totals=quote(items,catalog,{membership});
    assert.match(root.querySelector('.dc-summary').textContent,new RegExp(totals.discount_bps/100+'%'));
    assert.equal(root.querySelector('.dc-totals .dc-total-row:last-child strong').textContent,new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(totals.total_cents/100));
    assert.equal(form.querySelector('[name=shipping_speed]:checked').value,totals.shipping_speed);
    assert.equal(calls.length,2);
   }
   assert.equal(w.localStorage.getItem('ap-cart-coupon'),'BLACKFRIDAY10');
  }finally{dom.window.close();}
 });
}
