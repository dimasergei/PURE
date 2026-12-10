'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {handle}=require('../lib/manual-commerce');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(500);
const invoice=(n,extra={})=>({id:id(n),customer_id:owner,method_id:'card',kind:'goods',status:'accepted',
 currency:'CAD',expires_at:'2099-01-01',payment_snapshot:{kind:'hosted_link',payment_url:'/pay.html?invoice='+id(n)},...extra});
const sale=(n,state='unknown',extra={})=>({invoice_id:id(n),provider:'pure_gateway',operation:'sale',state,
 provider_session_id:'private-session',error_code:'private-code',...extra});

async function orders(invoices,attempts,{only,fail=false}={}){
 const tables={commerce_invoices:invoices,commerce_gateway_attempts:attempts,
  commerce_payment_methods:[{id:'card',native_provider:'pure_gateway',active:true},{id:'wallet',native_provider:'base_usdc',active:true},
   {id:'bank',kind:'interac',active:true}],commerce_memberships:[],commerce_fulfillment_items:[]};
 const queries=[];
 const db={auth:{getUser:async()=>({data:{user:{id:owner,email:'owner@example.test',email_confirmed_at:'2026-01-01'}}})},
  from(table){
   let rows=tables[table],fields;
   const query={
    select(value){fields=value;return this;},
    eq(key,value){rows=rows.filter(row=>row[key]===value);return this;},
    in(key,values){if(table==='commerce_gateway_attempts'&&key==='invoice_id')queries.push({fields,ids:values});
     rows=rows.filter(row=>values.includes(row[key]));return this;},
    order(){return this;},limit(n){rows=rows.slice(0,n);return this;},
    is(){return this;},lte(){return this;},gt(){return this;},
    then(resolve){
     if(fail&&table==='commerce_gateway_attempts')return resolve({error:{code:'unavailable'}});
     resolve({data:rows.map(row=>Object.fromEntries(fields.split(',').map(field=>[field,row[field]])))});
    }
   };return query;
  }};
 const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=JSON.parse(JSON.stringify(value));}};
 const params=new URLSearchParams({commerce:'customer',...(only?{id:only}:{})});
 await handle({method:'GET',headers:{authorization:'Bearer '+'a'.repeat(24)}},res,params,{db,env:{}});
 return {...res,queries};
}

test('only unresolved card sales on the authenticated customer’s accepted goods invoices suppress payment',async()=>{
 const rows=[invoice(1),invoice(2,{currency:'USD'}),invoice(3),invoice(4),invoice(5),invoice(6),invoice(7),invoice(8),
  invoice(9,{method_id:'wallet'}),invoice(10,{method_id:'bank',payment_snapshot:{kind:'interac'}}),
  invoice(11,{status:'paid'}),invoice(12,{status:'void'}),invoice(13,{customer_id:id(501)}),
  invoice(14,{cancellation_status:'pending',cancellation_requested_at:'2026-12-10'}),invoice(15,{kind:'membership'})];
 const attempts=[sale(1),sale(2,'started'),sale(3,'review'),sale(4,'redirected'),sale(5,'declined'),
  sale(6,'unknown',{operation:'refund'}),sale(7,'unknown',{provider:'rampex'}),sale(9),sale(10),sale(11),sale(12),sale(13),sale(14),sale(15)];
 const {code,body,queries}=await orders(rows,attempts);
 assert.equal(code,200);
 assert.deepEqual(queries,[{fields:'invoice_id',ids:[1,2,3,4,5,6,7,8].map(id)}]);
 const find=n=>body.invoices.find(r=>r.id===id(n));
 for(const n of [1,2,3]){
  assert.equal(find(n).card_payment_unconfirmed,true);
  assert.equal(find(n).payable,false);
  assert.ok(!('payment_snapshot' in find(n)));
 }
 for(const n of [4,5,6,7,8,9,10]){
  assert.equal(find(n).payable,true);
  assert.deepEqual(find(n).payment_snapshot,rows[n-1].payment_snapshot);
  assert.equal(find(n).card_payment_unconfirmed,undefined);
 }
 assert.equal(find(13),undefined);
 assert.equal(find(14).card_cancellation_pending,true);
 for(const n of [11,12,14,15]){
  assert.equal(find(n).card_payment_unconfirmed,undefined);
  assert.equal(find(n).payable,false);
  assert.equal(find(n).payment_snapshot,null);
 }
 assert.doesNotMatch(JSON.stringify(body),/private-session|private-code|provider_session_id|error_code/);
});

test('an order lookup cannot fetch attempts from a different invoice or another customer',async()=>{
 const invoices=[invoice(1),invoice(2),invoice(3,{customer_id:id(501)})],attempts=[sale(1),sale(3)];
 const scoped=await orders(invoices,attempts,{only:id(2)});
 assert.equal(scoped.code,200);
 assert.deepEqual(scoped.queries,[{fields:'invoice_id',ids:[id(2)]}]);
 assert.equal(scoped.body.invoices[0].payable,true);
 const foreign=await orders(invoices,attempts,{only:id(3)});
 assert.equal(foreign.code,200);
 assert.deepEqual(foreign.body.invoices,[]);
 assert.deepEqual(foreign.queries,[]);
});

test('a failed attempt lookup never exposes a payment URL',async()=>{
 const {code,body}=await orders([invoice(1)],[sale(1)],{fail:true});
 assert.equal(code,503);
 assert.doesNotMatch(JSON.stringify(body),/payment_url|pay\.html/);
});
