'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const preview = require('../lib/story-preview-quote.cjs');
const config = require('../config/checkout.json');
const delivery = require('../config/delivery-options.json');
const zones = require('../config/shipping-zones.json');

const canonical = 'https://getpurelabs.com';
const host = 'pure-qa.vercel.app';
const card = {id:'4032ca28-a7e7-4af5-af58-a656640d1cd8', kind:'hosted_link', native_provider:'pure_gateway', sale_scope:'goods', currency:'USD', label:'Card', countries:['US', 'CA']};
const interac = {...card, id:'f2813c81-dfa6-4d4d-8875-160b7c58ba49', kind:'interac', native_provider:null, currency:'CAD'};
const settings = {config, delivery_options:delivery, shipping_zones:zones, methods:[card, interac], guest_methods:[card.id, interac.id]};
const items = [{id:'bpc-157', size:'10mg', qty:1}];
const selected = {shipping:'economy', extras:['protection']};
const selection = {items, country:'CA', delivery:selected, coupon:'', guest:true, method_id:card.id};
const quote = {estimate:true, currency:'USD', total_cents:8790, method_id:card.id, pricing:{lines:items, delivery:{country:'CA'}}};
const response = (data, status=200) => ({ok:status===200, status, json:async()=>data});
const post = (body, headers={}) => ({method:'POST', headers:{host, origin:'https://'+host, 'content-type':'application/json', ...headers}, body});
const get = {method:'GET', headers:{host}};
async function run(req, mode, request) {
  const res = {setHeader(){}, status(code){this.code=code;return this;}, json(data){this.body=data;return this;}};
  return preview.handle(req, res, mode, request);
}

test('preview keeps only eligible guest card and forwards an unsigned anonymous estimate', async () => {
  const requests = [];
  const upstream = async (url, options) => {
    requests.push({url, options});
    return response(url.endsWith('=public') ? settings : quote);
  };
  const publicConfig = await run(get, 'public', upstream);
  assert.deepEqual(publicConfig.body.guest_methods, [card.id]);
  assert.equal(publicConfig.body.preview_read_only, true);
  const result = await run(post(selection, {cookie:'private=test', 'x-forwarded-for':'127.0.0.1', referer:'https://example.test/?private=1'}), 'cart', upstream);
  assert.equal(result.code, 200);
  assert.equal(result.body.total_cents, 8790);
  assert.equal(result.body.preview_read_only, true);
  const {url, options} = requests.at(-1);
  assert.equal(url, canonical + '/api/customer-config?checkout=cart');
  assert.equal(options.redirect, 'error');
  assert.equal(options.credentials, 'omit');
  assert.deepEqual(options.headers, {Origin:canonical, 'Content-Type':'application/json'});
  assert.deepEqual(JSON.parse(options.body), selection);
  for (const {url, options} of requests.slice(0,-1)) {
    assert.equal(url, canonical + '/api/customer-config?checkout=public');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers, undefined);
  }
});

test('anonymous bulk accepts only a merchandise estimate with no payment or customer data', async () => {
  const bulk = {items:[{id:'bpc-157',size:'10mg',qty:10}],country:'CA',delivery:selected,coupon:'',bulk_order:true};
  let calls = 0;
  const upstream = async (url, options) => {
    calls++;
    assert.equal(url, canonical + '/api/customer-config?checkout=cart');
    assert.deepEqual(JSON.parse(options.body),bulk);
    return response({...quote,method_id:null,pricing:{...quote.pricing,lines:bulk.items}});
  };
  const result=await run(post(bulk),'cart',upstream);
  assert.equal(result.code,200);
  assert.equal(result.body.preview_read_only,true);
  for(const extra of [{guest:true},{method_id:card.id},{coupon:'BLACKFRIDAY10'},{address:{line1:'Private'}},{action:'place'}]){
    assert.equal((await run(post({...bulk,...extra}),'cart',upstream)).code,400);
  }
  assert.equal(calls,1);
});

test('sensitive, invalid and unknown inputs fail before a request can leave the preview', async () => {
  const refuseNetwork = () => { throw Error('Attempted upstream request'); };
  for (const field of ['address','billing_address','email','token','fx_quote','name','invoice','action','points','membership_addon','phone','quote','customer_id']) {
    assert.equal((await run(post({...selection,[field]:'private'}),'cart',refuseNetwork)).code, 400, field);
  }
  for (const invalid of [
    {items:[{...items[0],address:'private'}]}, {items:[{...items[0],qty:'1'}]}, {items:[{...items[0],qty:101}]}, {items:[...items,...items]},
    {items:[{...items[0],size:'unlisted'}]}, {country:'ZZ'}, {delivery:{...selected, address:'private'}},
    {delivery:{shipping:'drone', extras:[]}}, {delivery:{...selected,extras:['private']}}, {coupon:'PRIVATEPARTNER'},
    {coupon:'CARDTEST'}, {method_id:'private'}, {guest:false},
  ]) assert.equal((await run(post({...selection,...invalid}),'cart',refuseNetwork)).code, 400);
  for (const headers of [{origin:'https://other.test'}, {origin:''}, {authorization:'Bearer private'}])
    assert.equal((await run(post(selection,headers),'cart',refuseNetwork)).code, 403);
  assert.equal((await run(post(selection,{'content-type':'text/plain'}),'cart',refuseNetwork)).code, 415);
  assert.equal((await run(post(selection),'customer',refuseNetwork)).code, 405);
});

test('Interac, unsupported countries for card and invalid upstream results fail closed', async () => {
  let posts = 0;
  const upstream = async (url) => url.endsWith('=public') ? response(settings) : (posts++, response({...quote,fx_quote:'signed'}));
  for (const denied of [{method_id:interac.id},{country:'FR'}]) {
    assert.equal((await run(post({...selection,...denied}),'cart',upstream)).code, 409);
  }
  assert.equal(posts, 0);
  assert.equal((await run(post(selection),'cart',upstream)).code, 503);
  assert.equal(posts, 1);
});

test('production and previews with matching database credentials use the native handler', async t => {
  const qa = 'https://sjkctzhxytraaxeyfsea.supabase.co';
  const live = 'https://production.example.test';
  assert.equal(preview.enabled({VERCEL_ENV:'preview',SUPABASE_URL:qa,SUPABASE_SERVICE_ROLE_KEY:'non-QA-key'}),true);
  assert.equal(preview.enabled({VERCEL_ENV:'development'}),false);
  const native = require('../lib/direct-checkout');
  let calls=0;
  t.mock.method(native,'handle',()=>{calls++;});
  const dispatch = require('../api/customer-config');
  const original = {VERCEL_ENV:process.env.VERCEL_ENV,SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_SERVICE_ROLE_KEY,QA_SUPABASE_SERVICE_ROLE_KEY:process.env.QA_SUPABASE_SERVICE_ROLE_KEY};
  t.after(()=>{for(const [k,v] of Object.entries(original)) if(v===undefined)delete process.env[k];else process.env[k]=v;});
  for (const [environment,url,service,qaKey] of [['production',live,'',''],['preview',qa,'','qa-key'],['preview',live,'service-key','']]) {
    Object.assign(process.env,{VERCEL_ENV:environment,SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:service,QA_SUPABASE_SERVICE_ROLE_KEY:qaKey});
    for (const mode of ['public','cart','customer']) await dispatch({...get,url:'/api/customer-config?checkout='+mode},{setHeader(){}});
  }
  assert.equal(calls, 9);
});

test('read-only guest checkout displays a labelled status and cannot submit or transmit contact information', async t => {
  const dom = new JSDOM('<main></main>',{url:'https://'+host+'/checkout',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window, root=w.document.querySelector('main'), requests=[];
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  w.AltaStore={cart:[{...items[0],key:'bpc-157:10mg',name:'BPC-157',price:67.95}],catalog:[],product:()=>items[0],image:()=>'/fixture.webp'};
  w.localStorage.setItem('ap-shipping-country','CA');
  w.fetch=async (url,options)=>{
    const body=options.body ? JSON.parse(options.body) : null;
    requests.push({url,body});
    if(url.endsWith('checkout=public'))return response({...settings,methods:[card],guest_methods:[card.id],preview_read_only:true});
    assert.equal(url,'/api/customer-config?checkout=cart');
    return response({...quote,preview_read_only:true});
  };
  w.eval(fs.readFileSync('direct-checkout-client.js','utf8'));
  w.eval(fs.readFileSync('checkout-reference.js','utf8'));
  await w.DirectCheckout.checkout(root,null,null);await settle();
  assert.match(root.querySelector('.nlx-heading [role=status]').textContent,/Preview · payments disabled/);
  const form=root.querySelector('form');
  for(const [key,value] of Object.entries({first_name:'Example',last_name:'Preview',phone:'4165550102',email:'guest@example.test',line1:'123 Example Rd',city:'Waterloo',region:'ON',postal_code:'N2L 3G1'}))form.elements[key].value=value;
  root.querySelector('[data-nlx-next]').click();root.querySelector('[data-nlx-next]').click();await settle();
  for(const name of ['ruo','responsibility']){form.elements[name].checked=true;form.elements[name].dispatchEvent(new w.Event('change'));}
  const button=root.querySelector('[data-nlx-place]');
  assert.equal(button.disabled,true);
  assert.match(button.textContent,/PAYMENTS DISABLED/);
  button.dispatchEvent(new w.Event('click'));await settle();
  for(const {body} of requests.filter(request=>request.body)){
    assert.equal(body.country,'CA');
    assert.deepEqual(Object.keys(body).sort(),['country','coupon','delivery','guest','items','method_id']);
  }
});

test('public source returns an unsigned live cart estimate for the selected country', {skip:process.env.PURE_LIVE_PREVIEW_TEST!=='1'}, async () => {
  const res=await run(post({items,country:'CA',delivery:selected,coupon:config.promotions.coupon}),'cart',fetch);
  assert.equal(res.code,200);
  assert.equal(res.body.estimate,true);
  assert.equal(res.body.quote,undefined);
  const q=res.body, p=q.pricing, line=p.lines.find(item=>item.id===items[0].id&&item.size===items[0].size);
  assert.equal(line.qty,1);
  assert.equal(p.delivery.country,'CA');
  assert.deepEqual(p.delivery.selection,selected);
  assert.equal(q.total_cents,q.subtotal_cents-q.discount_cents+q.shipping_cents+q.tax_cents);
  console.log(JSON.stringify({country:p.delivery.country,sku:line.id,size:line.size,currency:q.currency,subtotal:q.subtotal_cents,discount:q.discount_cents,shipping:q.shipping_cents,total:q.total_cents,free_units:p.bogo_campaign?.free_units}));
});
