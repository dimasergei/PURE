'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const builderSource=fs.readFileSync('research-builder-client.js','utf8');
const localeSource=fs.readFileSync('locale.js','utf8');
const displayLocaleResponse=require('./display-locale-fixture.cjs');
const pricing=require('../lib/research-builder-pricing');
const displayPricing=require('../display-pricing');
const draftKey='pure-member-stack-v1';
const token='fixture_verified_member_session_1234';
const catalog=Array.from({length:5},(_,index)=>({
  id:'compound-'+index,name:'Compound '+index,category:'injectables',group:index%2?'Category B':'Category A',
  variants:[{size:'5 mg',price:100.03+index},{size:'10 mg',price:180.02+index}]
})).concat({id:'bac-3',name:'Reconstitution Solution',category:'supplies',group:'Supplies',variants:[{size:'3 mL',price:14.95}]});
const items=catalog.slice(0,4).map(product=>({id:product.id,size:product.variants[0].size,qty:1}));
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const nativeMoney=(cents,currency='CAD')=>new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(cents/100);
const fx={source:'PURE published catalog',series:'PURE_CAD_CATALOG_V1',fx_ppm:Math.round(displayPricing.reference.usdToCad*1000000),rate_date:displayPricing.reference.rateDate,token:'fixture-published-price'};

function setup(t,{draft,respond,withLocale=false,plan='vip',signedIn=true,country='CA'}={}){
  const dom=new JSDOM('<main id="root"></main>',{url:'https://pure.example/fixture',runScripts:'outside-only'});
  const w=dom.window,root=w.document.getElementById('root'),calls=[],navigated=[];
  t.after(()=>w.close());
  if(draft)w.localStorage.setItem(draftKey,JSON.stringify(draft));
  const membership={plan,invoice_id:'fixture-member-invoice'};
  const auth={auth:{getSession:async()=>({data:{session:signedIn?{access_token:token}:null}})}};
  const currency=country==='US'?'USD':'CAD';
  const quote=selection=>pricing.quote(selection,catalog,{membership,currency,fx});
  w.fetch=async(url,options)=>{
    const display=displayLocaleResponse(url);
    if(display){
      if(String(url).includes('display_locale=country'))return {ok:true,status:200,json:async()=>({...await display.json(),country,suggested_currency:currency})};
      return display;
    }
    const body=options?.body?JSON.parse(options.body):null;
    const call={url,body,options};
    calls.push(call);
    const result=respond&&await respond(call);
    if(result)return result;
    return {ok:true,json:async()=>body?quote(body.items):{catalog,member_plan:plan,terms:{...pricing.terms,currency}}};
  };
  w.AltaStore={catalog,product:id=>catalog.find(product=>product.id===id),image:()=>'/assets/fixture.webp'};
  displayLocaleResponse.install(w);
  w.AltaLocale={country};
  if(withLocale)w.eval(localeSource);
  w.eval(builderSource);
  const find=selector=>root.querySelector(selector);
  return {w,root,find,calls,navigated,quote,auth,mount:(options={})=>
    w.PureResearchBuilder.mount(root,{auth,navigate:href=>navigated.push(href),...options})};
}

test('member builder accepts four different compounds and gates the dedicated checkout on a server quote',async t=>{
  const env=setup(t),{w,root,find,calls,navigated}=env;
  await env.mount();
  assert.equal(w.document.title,'Member Stack | PURE');
  assert.equal(find('.nl-builder-hero h1').textContent,'MEMBER STACK');
  assert.match(find('.nl-builder-hero p').textContent,/Choose four different compounds and strengths/);
  assert.equal(find('.nl-builder-summary h2').textContent,'Your Member Stack');
  assert.equal(root.querySelectorAll('[data-product]').length,5);
  assert.equal(find('[data-product="bac-3"]'),null);
  assert.equal(find('[data-checkout]').disabled,true);
  for(const item of items)find('[data-add="'+item.id+'"]').click();
  assert.equal(find('[data-checkout]').disabled,true,'The server quote is still pending.');
  await settle();
  assert.deepEqual(calls.find(call=>call.body).body,{action:'quote',mode:'member_stack',items});
  assert.equal(find('[data-add="compound-4"]').disabled,true);
  assert.equal(root.querySelectorAll('.nl-builder-slot.is-selected').length,4);
  assert.equal(find('.nl-price-total strong').textContent,nativeMoney(env.quote(items).total_cents));
  find('[data-checkout]').click();
  assert.deepEqual(navigated,['/checkout?member_stack=1']);
  assert.ok(calls.filter(call=>call.body).every(call=>call.body.action==='quote'));
});

test('a BLACK stack presents the verified 40% and included shipping for one purchase',async t=>{
  const env=setup(t,{draft:{lines:items},plan:'elite'}),{find,root,navigated,calls}=env;
  await env.mount();
  assert.match(find('.nl-builder-hero').textContent,/PURE BLACK.*40% off/);
  assert.match(find('.nl-builder-benefits').textContent,/ExpressUS shipping included/);
  assert.match(find('.nl-builder-terms').textContent,/individual purchase/);
  assert.doesNotMatch(root.textContent,/minimum delivery|paid month|automatic renewal|cancel anytime/i);
  assert.equal(find('.nl-price-total strong').textContent,nativeMoney(env.quote(items).total_cents));
  assert.match(find('.nl-price-list').textContent,/Reconstitution Solution 3mLIncluded/);
  find('[data-checkout]').click();
  assert.deepEqual(navigated,['/checkout?member_stack=1']);
  assert.ok(calls.every(call=>!call.body||call.body.action==='quote'));
});

test('invalid stored selections are removed and an exact strength change updates the quote',async t=>{
  const env=setup(t,{draft:{lines:[items[0],items[0],{id:'bac-3',size:'3 mL'},items[1]]}}),{w,root,find}=env;
  await env.mount();
  assert.equal(root.querySelectorAll('.nl-builder-slot.is-selected').length,2);
  find('[data-id="compound-0"][data-size="10 mg"]').click();
  find('[data-add="compound-2"]').click();
  find('[data-add="compound-3"]').click();
  await settle();
  const stored=JSON.parse(w.localStorage.getItem(draftKey));
  assert.equal(stored.lines[0].size,'10 mg');
  assert.equal(stored.lines.length,4);
  assert.equal(env.calls.filter(call=>call.body).at(-1).body.items[0].size,'10 mg');
  const search=find('#pure-member-stack-search');
  search.value='Compound 4';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(root.querySelectorAll('[data-product]').length,1);
  assert.equal(root.querySelectorAll('.nl-builder-slot.is-selected').length,4);
});

test('a failed quote keeps checkout disabled without discarding the selected compounds',async t=>{
  const env=setup(t,{draft:{lines:items},respond:call=>call.body?{ok:false,json:async()=>({error:'One selected size is unavailable.'})}:null});
  await env.mount();
  assert.equal(env.find('[data-checkout]').disabled,true);
  assert.match(env.find('[role="alert"]').textContent,/unavailable/);
  assert.deepEqual(JSON.parse(env.w.localStorage.getItem(draftKey)).lines,items);
  assert.deepEqual(env.navigated,[]);
});

test('a late quote for an earlier strength cannot overwrite current pricing',async t=>{
  let resolveFirst;
  const first=new Promise(resolve=>{resolveFirst=resolve;});
  let count=0;
  const env=setup(t,{respond:call=>call.body&&++count===1?first:null});
  await env.mount();
  for(const item of items)env.find('[data-add="'+item.id+'"]').click();
  env.find('[data-id="compound-0"][data-size="10 mg"]').click();
  await settle();
  const updated=items.map((item,index)=>index===0?{...item,size:'10 mg'}:item);
  assert.equal(env.find('.nl-price-total strong').textContent,nativeMoney(env.quote(updated).total_cents));
  resolveFirst({ok:true,json:async()=>env.quote(items)});
  await settle();
  assert.equal(env.find('.nl-price-total strong').textContent,nativeMoney(env.quote(updated).total_cents));
  assert.equal(env.find('[data-checkout]').disabled,false);
});

test('an inconsistent server quote fails closed for mode, price, tier, or delivery',async t=>{
  for(const badQuote of [
    {mode:'subscription'},{total_cents:0},{member_plan:'elite'},{shipping_speed:'express'},{currency:'USD'},{currency:'EUR'},{discount_cents:-1},{subtotal_cents:1}
  ]){
    const env=setup(t,{draft:{lines:items},respond:call=>call.body?{ok:true,json:async()=>({...env.quote(call.body.items),...badQuote})}:null});
    await env.mount();
    assert.equal(env.find('[data-checkout]').disabled,true);
    assert.match(env.find('[role="alert"]').textContent,/could not be confirmed/);
    assert.deepEqual(env.navigated,[]);
  }
});

test('clearing a quoted stack discards its selection and prevents checkout with the stale quote',async t=>{
  const env=setup(t,{draft:{lines:items}});
  await env.mount();
  assert.equal(env.find('[data-checkout]').disabled,false);
  env.find('[data-clear]').click();
  assert.deepEqual(JSON.parse(env.w.localStorage.getItem(draftKey)).lines,[]);
  assert.equal(env.root.querySelectorAll('.nl-builder-slot.is-selected').length,0);
  assert.equal(env.find('[data-checkout]').disabled,true);
  env.find('[data-checkout]').click();
  assert.deepEqual(env.navigated,[]);
});

test('the active session supplies authorization for both the member catalog and the quote',async t=>{
  const env=setup(t,{draft:{lines:items}});
  env.w.AltaWorkspace={authClient:async()=>env.auth};
  await env.mount({auth:undefined});
  assert.equal(env.calls.length,2);
  assert.equal(env.calls[0].options.method,'GET');
  assert.equal(env.calls[1].options.method,'POST');
  assert.ok(env.calls.every(call=>call.options.headers.Authorization==='Bearer '+token&&call.options.cache==='no-store'));
  assert.equal(env.find('.nl-price-total strong').textContent,nativeMoney(env.quote(items).total_cents));
});

test('missing and expired sessions do not expose member products or retry without authorization',async t=>{
  const unsigned=setup(t,{signedIn:false,draft:{lines:items}});
  await unsigned.mount();
  assert.match(unsigned.find('[role="alert"]').textContent,/Sign in/);
  assert.equal(unsigned.calls.length,0);
  assert.equal(unsigned.find('[data-checkout]'),null);
  const denied=setup(t,{draft:{lines:items},respond:()=>({ok:false,status:401,json:async()=>({error:'Expired session'})})});
  await denied.mount();
  assert.match(denied.find('[role="alert"]').textContent,/Expired session/);
  assert.equal(denied.calls.length,1);
  assert.equal(denied.calls[0].options.headers.Authorization,'Bearer '+token);
  assert.equal(denied.find('[data-product]'),null);
});

test('saved currency overrides cannot change native Canadian quotes or member selections and focus',async t=>{
  const env=setup(t,{draft:{lines:items},withLocale:true}),{w,find,calls}=env;
  await env.mount();
  find('[data-id="compound-0"][data-size="10 mg"]').click();
  await settle();
  find('[data-group="Category A"]').click();
  const search=find('#pure-member-stack-search');
  search.value='Compound';
  search.dispatchEvent(new w.Event('input'));
  search.focus();
  const selected=find('[data-id="compound-0"][data-size="10 mg"]');
  const draft=w.localStorage.getItem(draftKey);
  const quoteCount=calls.filter(call=>call.body).length;
  const total=find('.nl-price-total strong');
  const updated=items.map((item,index)=>index===0?{...item,size:'10 mg'}:item);
  const expected=nativeMoney(env.quote(updated).total_cents);
  assert.equal(total.textContent,expected);
  assert.equal(total.querySelector('[data-usd-cents]'),null);
  await w.AltaLocale.setCurrency('CAD');
  assert.equal(find('#pure-member-stack-search'),search);
  assert.equal(w.document.activeElement,search);
  assert.equal(search.value,'Compound');
  assert.equal(find('[data-group="Category A"]').getAttribute('aria-pressed'),'true');
  assert.equal(find('[data-id="compound-0"][data-size="10 mg"]'),selected);
  assert.equal(selected.getAttribute('aria-pressed'),'true');
  assert.equal(find('.nl-price-total strong'),total);
  assert.equal(total.textContent,expected);
  await w.AltaLocale.setCurrency('USD');
  assert.equal(w.AltaLocale.effectiveCurrency,'USD');
  assert.equal(find('.nl-price-total strong'),total);
  assert.equal(total.textContent,expected);
  assert.equal(find('.nl-price-total').textContent,'Stack subtotal (CAD)'+expected);
  assert.equal(w.document.activeElement,search);
  assert.equal(w.localStorage.getItem(draftKey),draft);
  assert.equal(calls.filter(call=>call.body).length,quoteCount);
  assert.equal(find('[data-checkout]').disabled,false);
});

test('standalone review formats verified native totals once without Canadian currency labels',async t=>{
 for(const [country,currency] of [['CA','CAD'],['GB','CAD'],['US','USD'],[null,'CAD']])await t.test(country||'missing geo helper',async()=>{
  const {window:w}=new JSDOM('<section id="review"></section>',{url:'https://pure.example/research-checkout',runScripts:'outside-only'});
  try{
   if(country)w.AltaLocale={country};
   w.localStorage.setItem('ap-research-builder-v2',JSON.stringify({mode:'one_time',lines:items}));
   const requests=[];
   w.fetch=async(url,options)=>{
    requests.push(JSON.parse(options.body));
    return {ok:true,json:async()=>({currency,subtotal_cents:4000,discount_cents:0,total_cents:4000,one_time_available:true,
     lines:items.map((item,index)=>({...item,name:'Compound '+index,unit_price_cents:1000,line_total_cents:1000}))})};
   };
   w.eval(fs.readFileSync('research-checkout-client.js','utf8'));
   const review=w.document.getElementById('review');
   await w.ResearchCheckout.render(review,null,{store:{addItems(){}}});
   assert.ok(review.querySelector('.rc-due').textContent.includes(nativeMoney(4000,currency)));
   assert.doesNotMatch(review.textContent,/CAD|CA\$|C\$/);
   if(currency==='CAD')assert.doesNotMatch(review.textContent,/USD/);
   else assert.match(review.querySelector('.rc-due').textContent,/USD/);
   assert.equal(requests.length,1);assert.deepEqual(requests[0],{action:'quote',items,mode:'one_time'});
  }finally{w.close();}
 });
});

test('US Member Stack quotes remain native US amounts only for detected US visitors',async t=>{
 const env=setup(t,{draft:{lines:items},country:'US',withLocale:true});
 await env.mount();
 assert.equal(env.find('.nl-price-total strong').textContent,nativeMoney(env.quote(items).total_cents,'USD'));
 assert.equal(env.find('[data-checkout]').disabled,false);
 assert.equal(env.w.AltaLocale.country,'US');
});

test('a stale dollar quote cannot become a payable Canadian research review',async()=>{
 const {window:w}=new JSDOM('<section id="review"></section>',{url:'https://pure.example/research-checkout',runScripts:'outside-only'});
 try{
  w.localStorage.setItem('ap-research-builder-v2',JSON.stringify({mode:'one_time',lines:items}));
  w.AltaLocale={country:'CA'};
  w.fetch=async()=>({ok:true,json:async()=>({currency:'USD',subtotal_cents:4000,discount_cents:0,total_cents:4000,one_time_available:true,lines:items})});
  w.eval(fs.readFileSync('research-checkout-client.js','utf8'));
  const review=w.document.getElementById('review');
  await w.ResearchCheckout.render(review,null,{store:{addItems(){throw Error('must not add stale quote');}}});
  assert.equal(review.querySelector('.rc-due'),null);
  assert.equal(review.querySelector('[data-rc-checkout]'),null);
  assert.match(review.querySelector('[role="alert"]').textContent,/review this selection/);
  assert.doesNotMatch(review.textContent,/CAD|USD|CA\$/);
 }finally{w.close();}
});
