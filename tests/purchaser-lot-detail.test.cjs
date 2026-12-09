'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');

test('purchase reports identify the exact shipped line and separate lots from total BOGO quantity',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://getpurelabs.test/account/purchases',runScripts:'outside-only'});
 const w=dom.window, root=w.document.querySelector('main');
 const order={id:'00000000-0000-4000-8000-000000000001',status:'delivered',created_at:'2026-11-22',total_cents:1234,currency:'USD',
   shipments:[{variant_key:'tirzepatide|40mg',name:'Tirzepatide',size:'40mg',qty:2,bogo_free_qty:1},
    {variant_key:'gift-bac-3|3 mL',name:'Complimentary Reconstitution Solution',size:'3 mL',qty:1}],
   coas:[{variant_key:'tirzepatide|40mg',lot_number:'A',report_id:'REP-A',verification_url:'https://example.test/a'},
    {variant_key:'tirzepatide|40mg',lot_number:'B',report_id:'REP-B',verification_url:'https://example.test/b'},
    {variant_key:'gift-bac-3|3 mL',lot_number:'C',report_id:'REP-C',verification_url:'https://example.test/c'},
    {variant_key:'unrelated|5mg',lot_number:'D',report_id:'BLOCKED',verification_url:'javascript:alert(1)'}]};
 const auth={auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}};
 w.fetch=async()=>({ok:true,json:async()=>({invoices:[order]})});
 try{
  w.eval(fs.readFileSync(require.resolve('../direct-checkout-client.js'),'utf8'));
  await w.DirectCheckout.orders(root,auth,{});
  const groups=root.querySelectorAll('.dc-shipment-certificate-group');
  assert.equal(groups.length,2);
  assert.match(groups[0].textContent,/Tirzepatide · 40mg2 shipped \(1 free\)/);
  assert.equal(groups[0].querySelectorAll('a').length,2);
  assert.match(groups[1].textContent,/Complimentary Reconstitution Solution · 3 mL1 shipped/);
  assert.equal(groups[1].querySelector('a').href,'https://example.test/c');
  assert.doesNotMatch(root.textContent,/BLOCKED/);
  order.status='processing';
  await w.DirectCheckout.orders(root,auth,{});
  assert.equal(root.querySelector('.dc-shipment-certificates'),null);
 }finally{w.close();}
});

test('only delivered purchases offer an optional Google review without sharing order details',async t=>{
 const dom=new JSDOM('<meta name="pure-google-review-url"><main></main>',{
  url:'https://getpurelabs.test/account/purchases?id=private-order',runScripts:'outside-only'
 });
 t.after(()=>dom.window.close());
 const w=dom.window,root=w.document.querySelector('main'),meta=w.document.querySelector('meta');
 const reviewURL='https://g.page/r/test-listing/review';
 meta.content=reviewURL;
 let statuses=['requested','accepted','paid','processing','shipped','delivered','refunded','void'];
 const auth={auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}};
 w.fetch=async(url,options)=>{
  assert.match(url,/^\/api\/customer-config\?commerce=customer/);
  assert.equal(options.headers.Authorization,'Bearer fixture');
  return {ok:true,json:async()=>({invoices:statuses.map(status=>({
   id:status,public_order_number:'Order-'+status,status,created_at:'2026-12-01',currency:'USD',total_cents:1000,
   tracking_number:'private-tracking-reference'
  }))})};
 };
 w.eval(fs.readFileSync(require.resolve('../direct-checkout-client.js'),'utf8'));
 const render=()=>w.DirectCheckout.orders(root,auth,{},{view:'tracking'});
 const reviews=()=>root.querySelectorAll('a[href="'+reviewURL+'"]');
 await render();
 assert.equal(reviews().length,1);
 const review=reviews()[0];
 assert.match(review.closest('article').querySelector('h2').textContent,/Order-delivered/);
 assert.match(review.textContent,/optional Google review/i);
 assert.equal(review.target,'_blank');
 assert.ok(review.relList.contains('noreferrer'));
 assert.ok(review.relList.contains('noopener'));
 await render();
 assert.equal(reviews().length,1,'rerender never duplicates the prompt');
 w.history.replaceState(null,'','/account/purchases?review=private-feedback');
 await render();
 assert.equal(reviews().length,0,'the private rating and reward flow stays separate');
 w.history.replaceState(null,'','/account/purchases');
 statuses=['shipped'];
 await render();
 assert.equal(reviews().length,0,'an earlier delivery state clears the link');
 statuses=['delivered'];
 meta.remove();
 await render();
 assert.equal(reviews().length,0,'no configured destination means no invitation');
});
