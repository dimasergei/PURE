'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const {renderShopCatalog}=require('../storefront-v2.js');
const {productIntro}=require('../lib/product-static-content.cjs');
const {publicPriceMarkup}=require('../lib/public-price-markup.cjs');
const catalog=require('../lib/catalog.json');
const views=require('../reference-ui-functions.cjs').store;
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const priceMarkup=(amount,options)=>publicPriceMarkup(Math.round(amount*100),options);
const photo=(p,size)=>'/assets/'+p.id+'-'+size+'.webp';
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const source=read('storefront-v2.js').replace(' window.AltaStore=',
 Object.entries(views).map(([name,fn])=>'\n '+name+' = '+fn.toString()+';\n').join('')+' window.AltaStore=');

function fixture(route,content){
 const errors=[];
 const vc=new VirtualConsole();vc.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM('<!doctype html><html><body class="ap-site"><main id="ap-main">'+content+'</main><div id="ap-toast" hidden></div></body></html>',{
  url:'https://getpurelabs.com'+route,runScripts:'outside-only',virtualConsole:vc
 });
 const w=dom.window,d=w.document;
 let releaseReports;
 const reportResponse=new Promise(resolve=>{releaseReports=resolve;});
 w.fetch=async()=>({ok:true,json:()=>reportResponse});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 const dependencies=read('display-pricing.js')+'\n'+read('products.js')+'\n'+read('product-images.js')+'\n'+read('quantity-pricing.js');
 return {w,d,dom,errors,start(){w.eval(dependencies+'\n'+source);},async reports(data=[]){releaseReports(data);await settle();},close(){assert.deepEqual(errors,[]);dom.window.close();}};
}

test('the prerendered catalogue is retained, with all product links and a prioritized first photo',async()=>{
 const f=fixture('/shop',renderShopCatalog(catalog,photo,priceMarkup));
 try{
  const main=f.d.querySelector('#ap-main'),grid=f.d.querySelector('#ap-catalog-grid'),first=grid.firstElementChild,input=f.d.querySelector('#ap-catalog-query');
  assert.equal(grid.children.length,catalog.length);
  assert.deepEqual([...grid.children].map(n=>n.dataset.product),catalog.map(p=>p.id));
  assert.equal(first.querySelector('img').getAttribute('loading'),'eager');
  assert.equal(first.querySelector('img').getAttribute('fetchpriority'),'high');
  for(const image of grid.querySelectorAll('img')){
   assert.equal(image.getAttribute('width'),'1081');assert.equal(image.getAttribute('height'),'1455');
  }
  f.start();
  assert.equal(f.d.querySelector('#ap-main'),main);
  assert.equal(f.d.querySelector('#ap-catalog-grid'),grid);
  assert.equal(grid.firstElementChild,first,'hydration retains the actual first card');
  assert.equal(f.d.querySelector('#ap-catalog-query'),input);
  assert.equal(grid.children.length,catalog.length);
  assert.equal(f.d.querySelector('#ap-load-more').hidden,true);
  assert.match(f.d.querySelector('h1').textContent,/Research Peptides in Canada/);
  assert.ok(f.d.querySelector('.nl-shop-context a[href="/collections/peptide-blends"]'));
  f.w.dispatchEvent(new f.w.CustomEvent('pure:campaign'));
  assert.equal(grid.firstElementChild,first,'an inactive campaign event does not rebuild the grid');
  input.focus();input.value='retatrutide';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  assert.deepEqual([...grid.querySelectorAll('[data-product]')].map(n=>n.dataset.product),['retatrutide']);
  const result=grid.firstElementChild;
  await f.reports();
  assert.equal(f.d.activeElement,input,'late reports preserve search focus');
  assert.equal(input.value,'retatrutide');
  assert.equal(grid.firstElementChild,result,'late reports preserve filtered results');
  input.value='';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  f.d.querySelector('[data-filter-group="Supplies"]').click();
  assert.deepEqual([...grid.querySelectorAll('[data-product]')].map(n=>n.dataset.product),catalog.filter(p=>p.category==='supplies').map(p=>p.id));
 }finally{f.close();}
});

test('substantive product content and open FAQs survive hydration, report loading and strength selection',async()=>{
 const p=catalog.find(p=>p.id==='bpc-157');
 const f=fixture('/product/bpc-157?size=5mg',productIntro(p,{image:photo(p,p.variants[0].size)}));
 try{
  const reference=f.d.querySelector('[data-product-reference]');
  assert.ok(reference,'the product build exposes the reference-content preservation contract');
  const originalText=reference.textContent;
  const reportSummary=reference.querySelector('[data-product-report-summary]');
  assert.ok(reportSummary);assert.equal(reportSummary.querySelectorAll('[data-product-report-id]').length,2);
  const faq=reference.querySelector('details');faq.open=true;
  f.start();
  assert.equal(f.d.querySelector('[data-product-reference]'),reference);
  assert.equal(reference.previousElementSibling,f.d.querySelector('.nl-detail'));
  assert.equal(reference.textContent,originalText);
  assert.equal(f.d.querySelectorAll('h1').length,1);
  const quantity=f.d.querySelector('#ap-detail-quantity');quantity.value='3';quantity.focus();
  await f.reports();
  assert.equal(f.d.querySelector('#ap-detail-quantity'),quantity);
  assert.equal(f.d.activeElement,quantity);
  f.d.querySelector('.ap-size-options [data-size="10mg"]').click();
  assert.equal(f.w.location.search,'?size=10mg');
  assert.equal(f.d.querySelector('[data-product-reference]'),reference);
  assert.equal(reference.textContent,originalText);
  assert.equal(f.d.querySelector('[data-product-report-summary]'),reportSummary,'strength changes retain the exact supplier-report summary');
  assert.equal(faq.open,true,'the expanded question stays expanded');
  assert.equal(f.d.querySelector('#ap-detail-quantity').value,'3');
  assert.equal(f.d.querySelector('.nl-purchase [data-action="detail-add"]').dataset.size,'10mg');
  assert.equal(f.d.querySelectorAll('[data-product-reference]').length,1);
  assert.equal(f.d.querySelectorAll('h1').length,1);
  const reportLink=new URL(f.d.querySelector('.nl-document-link').href);
  assert.equal(reportLink.searchParams.get('size'),'10mg');
 }finally{f.close();}
});

test('verified-report delivery updates the public report state without another storefront render',async()=>{
 const f=fixture('/shop',renderShopCatalog(catalog,photo,priceMarkup));
 try{
  let renders=0,delivered=null;
  f.w.addEventListener('pure:storefront-view',()=>renders++);
  f.w.addEventListener('pure:reports-ready',event=>{delivered=event.detail.reports;});
  f.start();
  const record={product_id:'bpc-157',status:'verified',publication_approved:true,lot:'fixture-lot',report_id:'fixture-report',lab_name:'Fixture Laboratory',reviewer:'Fixture reviewer',evidence_reference:'Fixture evidence',document_url:'https://getpurelabs.com/reports/fixture.pdf'};
  await f.reports([record,{...record,publication_approved:false}]);
  assert.equal(renders,1);
  assert.equal(f.w.AltaStore.reports.length,1);
  assert.equal(delivered.length,1);
  assert.equal(delivered[0].report_id,'fixture-report');
 }finally{f.close();}
});

test('catalogue cards recover when a pending offer becomes available again',async()=>{
 const f=fixture('/shop',renderShopCatalog(catalog,photo,priceMarkup));
 try{
  f.start();
  f.w.PureCampaign={status:'active',discountPercent:25,eligible:id=>id==='bpc-157'};
  f.w.dispatchEvent(new f.w.CustomEvent('pure:campaign'));
  f.d.querySelector('[data-filter-group="Offers"]').click();
  const grid=f.d.querySelector('#ap-catalog-grid');
  assert.equal(grid.querySelector('[data-product]').dataset.product,'bpc-157');
  f.w.PureCampaign.status='loading';
  f.w.dispatchEvent(new f.w.CustomEvent('pure:campaign'));
  assert.match(grid.textContent,/Loading offers/);
  f.w.PureCampaign.status='active';
  f.w.dispatchEvent(new f.w.CustomEvent('pure:campaign'));
  assert.equal(grid.querySelector('[data-product]').dataset.product,'bpc-157');
  assert.doesNotMatch(grid.textContent,/Loading offers/);
  await f.reports();
 }finally{f.close();}
});
