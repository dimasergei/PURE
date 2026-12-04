// Isolated DOM fixtures; no live account, network, credentials, orders or payments.
const {JSDOM,VirtualConsole}=require('jsdom'),assert=require('node:assert/strict'),fs=require('node:fs');
const {price}=require('../lib/direct-checkout');
const base=require('node:path').resolve(__dirname,'..')+'/',config=require('../config/checkout.json'),delivery=require('../config/delivery-options.json');
const user={id:'test-user',email:'researcher@example.test',user_metadata:{full_name:'Test Researcher',alta_profile:{shipping:{name:'Test Researcher',line1:'123 Test Street',city:'Miami',region:'FL',postal_code:'33101',country:'US'}}}};
const calls=[],posts=[],auth={auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{access_token:'isolated-fixture'}}}),updateUser:async(payload,options)=>{calls.push({...payload,options});return {data:{user}};},resetPasswordForEmail:async(email,options)=>{calls.push({email,options});return{};}}};
const method={id:'11111111-1111-4111-8111-111111111111',kind:'hosted_link',label:'Card',native_provider:'rampex',rampex_provider:'hosted',currency:'USD',countries:['US'],active:true,sale_scope:'both',version:1};
const data={config,delivery_options:delivery,capabilities:{card:true},methods:[method],balances:{points:200,credit_cents:500},events:[]};
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
function setup(path){
 const dom=new JSDOM('<main id="root"></main>',{url:'https://altapurelabs.test'+path,runScripts:'outside-only',virtualConsole:new VirtualConsole()}),w=dom.window;
 if(config.promotions.paused)w.document.documentElement.setAttribute('data-promotions-paused','');
 w.TextEncoder=TextEncoder;Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle});w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.AltaStore={cart:[{id:'bpc',name:'BPC-157',size:'5mg',qty:1,price:51}],product:()=>({}),image:()=>'/image.png'};
 w.fetch=async(url,options)=>{
  if(!options?.body)return {ok:true,json:async()=>String(url).includes('commerce=customer')?{invoices:[]}:data};
  const body=JSON.parse(options.body);posts.push(body);
  if(body.action==='place')return {ok:true,json:async()=>({id:body.id,status:'accepted'})};
  if(body.action==='pay')return {ok:true,json:async()=>({state:'paid'})};
  const q=price({kind:'goods',request:{items:body.items.map(item=>({...item,name:'BPC-157',unit_price_usd_cents:5100})),address:{country:body.country||body.address?.country||'US'},checkout:{coupon:body.coupon||'',points:body.points||0,credit_cents:body.credit_cents||0,delivery:body.delivery}}},method,null,data.balances,null,delivery);
  return {ok:true,json:async()=>({...q,quote:'quote-fixture',free_shipping_remaining_cents:Math.max(0,config.free_shipping_threshold_cents-q.subtotal_cents+q.discount_cents)})};
 };
 for(const file of ['readiness-ui.js','conversion-ui.js','direct-checkout-client.js','account-experience.js'])w.eval(fs.readFileSync(base+(process.env.PURE_TEST_SOURCE==='1'?'':'public-build/')+file,'utf8'));
 return {dom,w,el:w.document.querySelector('#root')};
}
(async()=>{
 {const {dom,w,el}=setup('/account/profile');await w.AccountExperience.profile(el,auth,user);const form=el.querySelector('#ae-profile');form.elements.first_name.value='Example';form.elements.billing_same.checked=true;form.elements.billing_same.onchange();await form.onsubmit({preventDefault(){}});assert.equal(calls[0].data.first_name,'Example');assert.equal(calls[0].data.alta_profile.billing.line1,'123 Test Street');assert.match(form.textContent,/profile and addresses are saved/);const email=el.querySelector('#ae-email');email.elements.email.value='new@example.test';await email.onsubmit({preventDefault(){}});assert.equal(calls[1].email,'new@example.test');assert.equal(calls[1].options.emailRedirectTo,w.location.origin+'/account');await el.querySelector('#ae-password').onclick({currentTarget:el.querySelector('#ae-password')});assert.equal(calls[2].options.redirectTo,w.location.origin+'/account/reset-password');assert.equal(w.AccountExperience.membership,undefined);dom.window.close();}
 {const {dom,w,el}=setup('/account/purchases');await w.AccountExperience.orders(el,auth,user,async()=>({orders:[{number:'old1'}]}),()=>'<article>Old order USPS</article>');el.querySelector('#ae-order-search').value='no-match';el.querySelector('#ae-order-search').oninput();assert.equal(el.querySelector('article').hidden,true);assert.equal(el.querySelectorAll('.ae-subnav a').length,4);dom.window.close();}
 {
  const {dom,w,el}=setup('/checkout?balance=1');
  w.localStorage.setItem('ap-checkout-coupon','BLACKFRIDAY10');
  w.localStorage.setItem('ap-cart-coupon','BLACKFRIDAY10');
  await w.DirectCheckout.checkout(el,auth,user);await tick();
  const form=el.querySelector('form');
  assert.ok(form);
  assert.equal(form.elements.line1.value,'123 Test Street');
  assert.equal(form.elements.country.value,'US');
  assert.match(el.querySelector('.dc-summary').textContent,/BPC-157/);
  assert.equal(form.querySelectorAll('.dc-section:not([hidden])').length,1);
  form.querySelector('[data-step-next="0"]').click();
  assert.match(form.querySelector('.dc-section:not([hidden])').textContent,/Delivery method/);
  const protection=form.querySelector('[name=delivery_extra][value=protection]');
  assert.equal(protection.checked,true,'shipping protection starts selected');
  protection.checked=false;protection.dispatchEvent(new w.Event('change',{bubbles:true}));
  form.querySelector('[data-step-next="1"]').click();
  form.elements.research_use.checked=true;form.elements.consent.checked=true;
  assert.equal(form.querySelector('.dc-coupon'),null);
  assert.equal(w.localStorage.getItem('ap-checkout-coupon'),null);
  assert.equal(w.localStorage.getItem('ap-cart-coupon'),null);
  const deadline=Date.now()+2000;
  while(form.dataset.couponPending==='true'&&Date.now()<deadline)await tick();
  assert.equal(form.dataset.couponPending,'false','the revised delivery estimate is ready');
  assert.ok(posts.every(request=>!request.coupon),'saved promotional codes stay out of quote requests');
  form.elements.points.value='200';form.elements.credit.value='5';
  await form.onsubmit({preventDefault(){}});
  assert.equal(posts.at(-1).action,'quote');
  assert.equal(posts.at(-1).coupon,'');
  assert.equal(posts.at(-1).points,200);
  assert.equal(posts.at(-1).credit_cents,500);
  assert.equal(posts.at(-1).address.country,'US');
  assert.deepEqual(posts.at(-1).delivery,{shipping:'economy',extras:[]});
  const expectedTotal=5100+795-200-500;
  assert.match(el.querySelector('.dc-summary').textContent,/\$51\.95/);
  assert.equal(el.querySelector('.dc-summary button').textContent,'Place order & pay by card');
  form.elements.city.value='Orlando';
  form.elements.city.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(el.querySelector('.dc-summary button'),null);
  await form.onsubmit({preventDefault(){}});
  assert.equal(posts.at(-1).address.city,'Orlando');
  await el.querySelector('.dc-summary button').onclick();
  assert.equal(posts.filter(post=>post.action==='place').length,1);
  assert.equal(posts.find(post=>post.action==='place').quote,'quote-fixture');
  assert.equal(posts.at(-1).action,'pay');
  assert.equal(posts.at(-1).confirm_amount_cents,expectedTotal);
  assert.equal(posts.at(-1).confirm_currency,'USD');
  dom.window.close();
 }
 console.log('PASS: isolated profile/security, historical orders/search, existing balance redemption, expired coupon removal, quote invalidation and quoted order placement.');
})().catch(error=>{console.error(error);process.exitCode=1;});
