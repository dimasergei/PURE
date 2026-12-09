'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const checkout=require('../lib/direct-checkout'),config=require('../config/checkout.json');
const display=require('../display-pricing'),fx=require('../lib/storefront-fx');
const user={id:randomUUID(),email:'cad-checkout@example.test',email_confirmed_at:'2026-01-01'};
const env={SITE_URL:'https://getpurelabs.com',CHECKOUT_RATE_LIMIT_SECRET:'catalog-api-fixture-secret-with-32-characters',PURE_GATEWAY_URL:'https://pay.example.test',PURE_GATEWAY_API_SECRET:'a'.repeat(40),PURE_GATEWAY_WEBHOOK_SECRET:'b'.repeat(40),PURE_GATEWAY_CURRENCIES:'USD,CAD',PURE_GATEWAY_ENABLED:'true',POLYGON_USDC_ENABLED:'true',POLYGON_USDC_RECIPIENT:'0x'+'1'.repeat(40),POLYGON_USDC_RPC_URL:'https://rpc-a.fixture.test',POLYGON_USDC_SECONDARY_RPC_URL:'https://rpc-b.fixture.test'};
const card={id:randomUUID(),active:true,kind:'hosted_link',native_provider:'pure_gateway',version:1,currency:'USD',sale_scope:'goods',label:'Card',countries:['US','CA','GB']};
const interac={id:randomUUID(),active:true,kind:'interac',provider_key:'interac',version:1,currency:'CAD',sale_scope:'both',label:'Interac',countries:['CA']};
const crypto={...card,id:randomUUID(),native_provider:'polygon_usdc',label:'Crypto'};
const catalog=[{id:'fixture',name:'Fixture',variants:[{size:'5mg',price:19.99}]}];
const body=()=>({id:randomUUID(),kind:'goods',method_id:card.id,checkout_version:config.version,consent:true,research_use:true,name:'Fixture Buyer',items:[{id:'fixture',size:'5mg',qty:3}],address:{line1:'123 Fixture Street',city:'Waterloo',region:'ON',postal_code:'N2L 1A1',country:'CA'},delivery:{shipping:'standard',extras:[]}});
function database(){
 const calls=[],saved=new Map(),methods=[card,interac,crypto];
 return {calls,saved,auth:{getUser:async()=>({data:{user}})},from(table){
  let id;const q={select(){return q},eq(k,v){if(k==='id')id=v;return q},in(){return q},ilike(){return q},is(){return q},lte(){return q},gt(){return q},order(){return q},limit(){return q},maybeSingle(){return q},then(resolve,reject){
   const value=table==='commerce_payment_methods'?methods:table==='commerce_gateway_accounts'?methods.filter(m=>m.native_provider).map(m=>({method_id:m.id,provider:m.native_provider,mode:'live',account_tag:require('../lib/gateway-config').configuration(m.native_provider,env).account_tag,countries:m.countries})):table==='commerce_delivery_options'?require('../config/delivery-options.json'):table==='commerce_invoices'?saved.get(id)||null:table==='commerce_balance_accounts'?{points:0,credit_cents:0}:table==='commerce_memberships'?[]:null;
   return Promise.resolve({data:value}).then(resolve,reject);
  }};return q;
 },async rpc(name,args){if(name==='commerce_referral_email_context')return {data:{has_paid_history:false,partner:null}};if(name.startsWith('commerce_place_')){calls.push({name,args});const p=args.p_data;saved.set(p.id,{...p,request_data:p.request,request_digest:p.digest,status:'accepted'});return {data:{id:p.id,status:'accepted',currency:p.currency,total_cents:p.total_cents,manual_transfer:p.manual_transfer===true}};}return{data:[]};}};
}
function response(){return{code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(value){this.body=value;return this}};}
async function call(b,{country,db=database(),params='',guest=false,headers={},now=Date.now()}={}){
 const req={method:b?'POST':'GET',headers:{origin:env.SITE_URL,'content-type':'application/json',...(guest?{}:{authorization:'Bearer fixture-authorization-token-valid'}),...(country?{'x-vercel-ip-country':country}:{}),...headers},body:b};
 const res=response();await checkout.handle(req,res,new URLSearchParams(params),{db,env,catalog,rateLimit:async()=>{},now});return{res,db};
}

test('default and every non-US ingress advertise CAD card checkout and hide USD-only providers',async()=>{
 for(const country of [undefined,'CA','GB','DE','ZZ','us,ca']){
  const {res}=await call(null,{country,params:'checkout=public'});assert.equal(res.code,200);
  assert.equal(res.body.config.currency,'CAD');assert.equal(res.body.methods.find(m=>m.id===card.id).currency,'CAD');
  assert.equal(res.body.methods.some(m=>m.id===crypto.id),false);
 }
 const {res}=await call(null,{country:'US',params:'checkout=public'});assert.equal(res.body.config.currency,'USD');assert.equal(res.body.methods.find(m=>m.id===card.id).currency,'USD');assert.equal(res.body.methods.some(m=>m.id===crypto.id),true);
});

test('homepage units, Canadian card cart, quote and saved invoice use the exact published CAD schedule',async()=>{
 const b=body(),db=database(),now=Date.now();
 const {res:cart}=await call({...b,country:'CA'},{country:'CA',db,params:'checkout=cart',now});assert.equal(cart.code,200);
 assert.equal(cart.body.currency,'CAD');assert.equal(cart.body.pricing.lines[0].unit_price_cents,display.cadCents(1999));
 const locked={...b,fx_quote:cart.body.fx_quote};
 const {res:quote}=await call({...locked,action:'quote'},{country:'CA',db,now});assert.equal(quote.code,200);
 assert.equal(quote.body.total_cents,cart.body.total_cents);assert.deepEqual(quote.body.pricing.lines,cart.body.pricing.lines);assert.equal(quote.body.manual_transfer,false);assert.match(quote.body.fx_quote,/^cfx1\./);
 const {res:placed}=await call({...locked,action:'place',quote:quote.body.quote},{country:'CA',db,now});assert.equal(placed.code,201);assert.equal(placed.body.currency,'CAD');assert.equal(placed.body.total_cents,quote.body.total_cents);
 assert.equal(db.calls[0].args.p_data.request.checkout.currency_country,'CA');assert.equal(db.calls[0].args.p_data.currency,'CAD');
 const {res:replayed}=await call({...locked,action:'place',quote:quote.body.quote},{country:'US',db,now});assert.equal(replayed.code,200);assert.equal(db.calls.length,1);
});

test('shipping address and browser request fields cannot turn a Canadian or unknown visitor into USD',async()=>{
 for(const country of [undefined,'CA','GB']){
  const b={...body(),action:'quote',currency:'USD',country:'US',locale:'en-US',address:{...body().address,country:'US'}};
  const {res}=await call(b,{country});assert.equal(res.code,200);assert.equal(res.body.currency,'CAD');
 }
 const {res}=await call({...body(),action:'quote',currency:'CAD'},{country:'US'});assert.equal(res.code,200);assert.equal(res.body.currency,'USD');
});

test('a USD quote cannot be placed after ingress changes to Canada; expired or forged CAD quotes do not write',async()=>{
 const b=body(),db=database(),now=Date.now();
 const {res:us}=await call({...b,action:'quote'},{country:'US',db,now});assert.equal(us.code,200);
 const {res:changed}=await call({...b,action:'place',quote:us.body.quote,shipping_fx_quote:us.body.shipping_fx_quote},{country:'CA',db,now});assert.equal(changed.code,409);assert.equal(db.calls.length,0);
 const {res:ca}=await call({...b,action:'quote'},{country:'CA',db,now});assert.equal(ca.code,200);
 for(const token of [undefined,'forged',ca.body.fx_quote.slice(0,-1)+'!']){
  const {res}=await call({...b,action:'place',quote:ca.body.quote,fx_quote:token},{country:'CA',db,now});assert.equal(res.code,409);assert.equal(db.calls.length,0);
 }
 const {res:expired}=await call({...b,action:'place',quote:ca.body.quote,fx_quote:ca.body.fx_quote},{country:'CA',db,now:now+fx.QUOTE_TTL_MS});assert.equal(expired.code,409);assert.equal(db.calls.length,0);
});

test('signed catalog rates remain catalog prices across days but each payment quote expires after thirty minutes',async()=>{
 const now=Date.parse('2026-12-20T18:00:00Z'),q=await fx.resolve({env,now});
 assert.equal(q.source,'PURE published catalog');assert.equal(q.fx_ppm,1423800);assert.equal(q.rate_date,display.reference.rateDate);
 assert.deepEqual(await fx.resolve({env,now:now+1,token:q.token,strict:true}),q);
 await assert.rejects(fx.resolve({env,now:now+fx.QUOTE_TTL_MS,token:q.token,strict:true}),/refreshed/);
});
