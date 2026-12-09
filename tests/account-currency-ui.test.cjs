'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const source=name=>fs.readFileSync(name,'utf8');
const user={user_metadata:{first_name:'Example'},app_metadata:{alta_commerce:{store_credit:{balance_cents:5000},rewards:{points:200}}}};
const data={balances:{points:200,credit_cents:5000},events:[{asset:'credit',delta:500,created_at:'2026-12-09',reason:'Existing account credit'}]};

function setup(t,{country='CA',path='/account'}={}){
 const dom=new JSDOM('<main id="root"></main>',{url:'https://pure.example'+path,runScripts:'outside-only'}),w=dom.window;
 t.after(()=>w.close());
 w.AltaLocale={country};
 return {w,root:w.document.getElementById('root')};
}

test('account overview formats each native invoice without converting it or adding Canadian labels',async t=>{
 const {w,root}=setup(t);
 const invoices=[
  {id:'new-canadian',currency:'CAD',total_cents:12345,status:'paid',created_at:'2026-12-09'},
  {id:'earlier-us',currency:'USD',total_cents:1099,status:'paid',created_at:'2026-11-01'},
  {id:'pending-canadian',currency:'CAD',total_cents:null,status:'requested',created_at:'2026-12-09',request_data:{preferred_payment:{provider_key:'interac'}}}
 ];
 w.DirectCheckout={api:async(_auth,_body,mode)=>mode==='orders'?{invoices}:data};
 w.eval(source('readiness-ui.js'));
 await w.ReadinessUI.overview(root,{},user);
 const totals=[...root.querySelectorAll('tbody tr')].map(row=>row.lastElementChild.textContent);
 assert.deepEqual(totals,['$123.45','$10.99 USD','Order total pending']);
 assert.doesNotMatch(root.textContent,/CAD|CA\$/);
 assert.match(root.querySelector('.rd-balance-pair').textContent,/\$50\.00 USD/);
 assert.match(root.querySelector('.rd-balance-note').textContent,/unavailable for checkout in your location/);
});

test('current purchase rows and line amounts identify historical US records while keeping native Canadian dollars plain',async t=>{
 const {w,root}=setup(t,{path:'/account/purchases'});
 const invoices=['CAD','USD'].map((currency,index)=>({id:'record-'+index,currency,total_cents:12345,status:'paid',created_at:'2026-12-09',pricing:{lines:[{name:'Fixture product',size:'5 mg',qty:1,line_total_cents:11500}]}}));
 const original=JSON.stringify(invoices);
 w.fetch=async()=>({ok:true,json:async()=>({invoices})});
 w.eval(source('direct-checkout-client.js'));
 await w.DirectCheckout.orders(root,{auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}},user);
 const cards=[...root.querySelectorAll('article')];
 assert.equal(cards[0].querySelector('.dc-clean-order-right strong').textContent,'$123.45');
 assert.equal(cards[0].querySelector('.dc-clean-items strong').textContent,'$115.00');
 assert.doesNotMatch(cards[0].textContent,/CAD|USD|CA\$/);
 assert.equal(cards[1].querySelector('.dc-clean-order-right strong').textContent,'$123.45 USD');
 assert.equal(cards[1].querySelector('.dc-clean-items strong').textContent,'$115.00 USD');
 assert.equal(JSON.stringify(invoices),original);
});

test('earlier order cards preserve invoice currency and never convert stored cents',async t=>{
 const {root}=setup(t);
 const account=source('account.js');
 const declarations=account.split('\n').find(line=>line.startsWith('const esc='));
 const renderers=account.slice(account.indexOf('function lines('),account.indexOf('async function orders()'));
 assert.ok(declarations&&renderers.includes('function card('));
 const context={};
 vm.runInNewContext(declarations+'\n'+renderers+'\nglobalThis.renderCard=card;',context);
 for(const [currency,expected] of [['CAD','$123.45'],['USD','$123.45 USD'],['cad','$123.45'],[undefined,'$123.45 USD']]){
  const record={order_number:'OLD-123',total_cents:12345,currency,created_at:'2026-11-01',payment_status:'paid',fulfillment_status:'delivered'};
  root.innerHTML=context.renderCard(record);
  assert.equal(root.querySelector('.account-total').textContent,expected);
  assert.equal(record.total_cents,12345);
  assert.doesNotMatch(root.textContent,/CAD|CA\$/);
 }
});

test('legacy balances retain their native amounts and only US visitors receive redemption instructions',async t=>{
 for(const country of ['CA','GB','US'])await t.test(country,async sub=>{
  const {w,root}=setup(sub,{country});
  w.DirectCheckout={api:async()=>data};
  w.eval(source('readiness-ui.js'));
  await w.ReadinessUI.balance(root,{},'/account/store-credit');
  assert.equal(root.querySelector('.rd-balance h2').textContent,'$50.00 USD');
  assert.equal(root.querySelector('tbody tr').lastElementChild.textContent,'+$5.00 USD');
  assert.doesNotMatch(root.textContent,/CAD|CA\$|\$71\.19/);
  assert.match(root.querySelector('.rd-balance p').textContent,country==='US'?/eligible checkouts/:/unavailable for checkout in your location/);
  await w.ReadinessUI.balance(root,{},'/account/points');
  assert.equal(root.querySelector('.rd-balance h2').textContent,'200 points');
  if(country==='US')assert.match(root.textContent,/Redeem 100 points for \$1/);
  else{assert.doesNotMatch(root.textContent,/Redeem 100 points|\$1/);assert.match(root.textContent,/unavailable for checkout/);}
 });
});

test('workspace balance fallback preserves the existing ledger currency and current eligibility',async t=>{
 for(const country of ['CA','US'])await t.test(country,async sub=>{
  const {w,root}=setup(sub,{country});
  w.AltaStore={catalog:[],normalizeLines:()=>[],read:(_key,fallback)=>fallback,
   $:selector=>w.document.querySelector(selector),$$:selector=>[...w.document.querySelectorAll(selector)],esc:value=>String(value??''),route:()=>'/account'};
  w.eval(source('workspace-v2.js'));
  await w.AltaWorkspace.renderAccountPanel('/account/store-credit',root,{auth:{getUser:async()=>({data:{user}})}},user);
  assert.equal(root.querySelector('.ap-plan-price').textContent,'$50.00 USD');
  assert.match(root.textContent,country==='US'?/eligible checkouts/:/unavailable for checkout in your location/);
  assert.doesNotMatch(root.textContent,/CAD|CA\$|\$71\.19/);
 });
});

test('Canadian review-credit flow does not advertise a legacy dollar amount as a Canadian reward',async t=>{
 const {w,root}=setup(t,{path:'/account/purchases?review=11111111-1111-4111-8111-111111111111'});
 const calls=[];
 const auth={auth:{getSession:async()=>({data:{session:{access_token:'fixture-member-token'}}})}};
 w.DirectCheckout={orders:async()=>{}};
 w.fetch=async(_url,options)=>{const body=JSON.parse(options.body);calls.push(body);return {ok:true,json:async()=>body.action==='submit'?{code:'existing-credit-entitlement'}:{redeemed:true}};};
 w.eval(source('account-experience.js'));
 await w.AccountExperience.orders(root,auth,user,async()=>({orders:[]}),()=>{throw Error('No earlier orders expected');});
 assert.doesNotMatch(root.textContent,/USD|US\$|CAD|\$50/);
 assert.equal(root.querySelector('a[href="/rewards"]').textContent,'Read reward eligibility and redemption terms.');
 const form=root.querySelector('form');form.elements.rating.value='5';
 await form.onsubmit({preventDefault(){}});
 const claim=[...root.querySelectorAll('button')].find(button=>button.textContent==='Claim account credit');
 assert.ok(claim);await claim.onclick();
 assert.deepEqual(calls.map(call=>call.action),['submit','redeem']);
 assert.match(root.textContent,/Account credit added.*unavailable for checkout in your location/);
 assert.doesNotMatch(root.textContent,/USD|US\$|CAD|\$50/);
});
