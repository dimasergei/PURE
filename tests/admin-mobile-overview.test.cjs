'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {summarizeMobileOrders}=require('../lib/admin-mobile-overview');
test('mobile order totals keep currencies separate and exclude plan records and refunds',()=>{
  const result=summarizeMobileOrders([
    {source:'store',payment_status:'paid',total_cents:12000,currency:'USD',fulfillment_status:'unfulfilled'},
    {source:'commerce',payment_status:'paid',total_cents:15000,currency:'CAD',fulfillment_status:'delivered'},
    {source:'commerce',payment_status:'refunded',total_cents:4000,currency:'USD',fulfillment_status:'canceled'},
    {source:'research_subscription',payment_status:'paid',total_cents:9000,currency:'USD',fulfillment_status:'unfulfilled'},
    {source:'commerce',payment_status:'pending',total_cents:2000,currency:'USD',fulfillment_status:'unfulfilled'}
  ]);
  assert.deepEqual(result,{orders:4,paid_orders:2,pending_payment:1,needs_fulfillment:1,paid_order_value:[{currency:'CAD',total_cents:15000},{currency:'USD',total_cents:12000}]});
});
test('archived records remain in historical value but are not open tasks',()=>{
  const result=summarizeMobileOrders([{source:'store',payment_status:'paid',total_cents:900,currency:'USD',fulfillment_status:'unfulfilled',archived:true},{source:'commerce',payment_status:'pending',fulfillment_status:'canceled'}]);
  assert.equal(result.needs_fulfillment,0);assert.equal(result.pending_payment,0);assert.equal(result.paid_order_value[0].total_cents,900);
});
