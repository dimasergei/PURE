'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {handle} = require('../lib/repeat-orders');
const catalog = require('../lib/catalog.json');
const product = catalog.find(row=>row.id==='bpc-157');
const variant = product.variants[0];

async function request(view, body) {
  const reply = {code:200,setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;return this;}};
  await handle({method:body?'POST':'GET',url:'/api/customer-config?repeat_orders='+view,body,headers:{'content-type':'application/json'}},reply,{env:{VERCEL_ENV:'preview'},catalog});
  return reply;
}

test('unconfigured preview exposes only a read-only plan estimate and never advertises enrollment',async()=>{
  assert.deepEqual((await request('status')).data,{available:false,preview_read_only:true});
  const selections=[{id:product.id,size:variant.size,qty:4}];
  for(const country of ['US','CA']){
    const estimate=await request('estimate',{country,items:selections});
    assert.equal(estimate.code,200);
    assert.equal(estimate.data.preview_read_only,true);
    assert.equal(estimate.data.total_cents,Math.round(Math.round(variant.price*100)*.6)*4);
    assert.equal(estimate.data.pricing.delivery.shipping_cents,0);
    assert.equal(estimate.data.pricing.bundled_items[0].qty,1);
  }
  assert.equal((await request('estimate',{country:'US',items:[{...selections[0],qty:3}]})).code,400);
  assert.equal((await request('1',{action:'enroll',items:selections})).code,503);
});
