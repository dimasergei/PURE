'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const {coaStaticContent}=require('../lib/coa-static-content.cjs');
const {validReport,selectReports}=require('../supplier-coas.js');
const catalog=require('../lib/catalog.json');
const reports=require('../data/supplier-coas.json');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));

function fixture(search='',fail=false){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM('<!doctype html><html><head><title>Testing reports | PURE</title><link rel="canonical" href="https://getpurelabs.com/coas"></head><body><main id="ap-main">'+coaStaticContent(catalog,reports)+'</main></body></html>',{url:'https://getpurelabs.com/coas'+search,runScripts:'outside-only',virtualConsole:vc});
 const w=dom.window,d=w.document,scrolled=[];
 w.HTMLElement.prototype.scrollIntoView=function(){scrolled.push(this.id);};
 w.fetch=async()=>{if(fail)throw Error('offline');return {ok:true,json:async()=>reports};};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.eval(fs.readFileSync('supplier-coas.js','utf8'));
 w.AltaStore={catalog,$:(q,scope=d)=>scope.querySelector(q),$$:(q,scope=d)=>[...scope.querySelectorAll(q)],esc:String,t:(_key,fallback)=>fallback,money:String,product:id=>catalog.find(p=>p.id===id),image:()=>'',heading:()=>'',read:(_key,fallback)=>fallback,normalizeLines:lines=>lines,route:()=>'/coas'};
 w.eval(fs.readFileSync('workspace-v2.js','utf8'));
 return {w,d,dom,errors,scrolled,close(){assert.deepEqual(errors,[]);dom.window.close();}};
}

test('all valid report records and original document links exist before JavaScript',()=>{
 const dom=new JSDOM(coaStaticContent(catalog,reports));
 try{
  const d=dom.window.document,valid=reports.reports.filter(validReport);
  assert.equal(d.querySelectorAll('[data-coa-report-id]').length,valid.length);
  for(const report of valid){
   const row=d.getElementById('report-'+report.id);
   assert.ok(row,report.id);
   assert.match(row.textContent,/Fulfilled-lot matchNot confirmed/);
   if(report.verification_status==='supplier_original_inspected_lab_confirmation_unavailable')assert.match(row.textContent,/Laboratory verificationNot independently confirmed/);
   assert.ok(row.querySelector('a.ap-coa-original-link').href.startsWith('https://'));
  }
  assert.equal(d.querySelectorAll('h1').length,1);
 }finally{dom.window.close();}
});

test('report hydration keeps the published grid and its working viewer',async()=>{
 const f=fixture();
 try{
  const container=f.d.getElementById('ap-supplier-references'),first=container.querySelector('article');
  await settle();
  assert.equal(container.querySelector('article'),first);
  assert.equal(f.d.title,'Testing reports | PURE');
  const button=first.querySelector('[data-coa-report-id]');
  button.click();await settle();
  assert.equal(f.d.querySelector('dialog').open,true);
  assert.equal(button.disabled,false);
  const product=f.d.getElementById('ap-coa-product');product.value='bpc-157';product.dispatchEvent(new f.w.Event('change',{bubbles:true}));await settle();
  const size=f.d.getElementById('ap-coa-size');size.value='10mg';size.dispatchEvent(new f.w.Event('change',{bubbles:true}));await settle();
  const expected=selectReports(reports.reports,{product:'bpc-157',size:'10mg'});
  assert.equal(container.querySelectorAll('article').length,expected.length);
  assert.ok([...container.querySelectorAll('h2')].every(node=>node.textContent==='BPC-157 · 10mg'));
 }finally{f.close();}
});

test('a product-strength deep link filters the initially published report set',async()=>{
 const f=fixture('?product=bpc-157&size=10mg');
 try{
  await settle();
  assert.equal(f.d.getElementById('ap-coa-product').value,'bpc-157');
  assert.equal(f.d.getElementById('ap-coa-size').value,'10mg');
  assert.equal(f.d.querySelectorAll('article.ap-coa-card').length,selectReports(reports.reports,{product:'bpc-157',size:'10mg'}).length);
 }finally{f.close();}
});

test('supplier-hosted image reports retain their source limitation after filtering',async()=>{
 const f=fixture('?product=tirzepatide&size=30mg');
 try{
  await settle();
  const report=selectReports(reports.reports,{product:'tirzepatide',size:'30mg'}).find(r=>r.supplier_id==='wbspeptide');
  assert.ok(report);
  const row=f.d.getElementById('report-'+report.id);
  assert.match(row.textContent,/Laboratory verificationNot independently confirmed/);
  assert.match(row.textContent,/Fulfilled-lot matchNot confirmed/);
  assert.equal(row.querySelector('a.ap-coa-original-link').href,report.source_library_url);
  assert.equal(row.querySelector('.pure-coa-verify-arrow'),null);
  row.querySelector('button').click();await settle();
  const image=f.d.querySelector('dialog .ap-coa-image-pages img');
  assert.ok(image);
  assert.equal(image.src,report.document_url);
 }finally{f.close();}
});

test('a report fragment remains a real target after strength filtering and scrolls once',async()=>{
 const record=selectReports(reports.reports,{product:'bpc-157',size:'10mg'})[0],id='report-'+record.id;
 const f=fixture('?product=bpc-157&size=10mg#'+encodeURIComponent(id));
 try{
  await settle();
  const row=f.d.getElementById(id);
  assert.ok(row?.matches('article.ap-coa-card'));
  assert.match(row.textContent,/BPC-157 · 10mg/);
  assert.deepEqual(f.scrolled,[id]);
  const query=f.d.getElementById('ap-coa-query');query.value=record.report_id;query.dispatchEvent(new f.w.Event('input',{bubbles:true}));await settle();
  assert.ok(f.d.getElementById(id));assert.deepEqual(f.scrolled,[id],'manual filter changes do not steal the scroll position');
  f.d.getElementById('ap-coa-reset').click();await settle();
  assert.ok(f.d.getElementById(id));assert.deepEqual(f.scrolled,[id]);
 }finally{f.close();}
});

test('an unavailable report fetch preserves published original links',async()=>{
 const f=fixture('',true);
 try{
  const first=f.d.querySelector('article.ap-coa-card');await settle();
  assert.equal(f.d.querySelector('article.ap-coa-card'),first);
  assert.match(f.d.getElementById('ap-coa-count').textContent,/original report links still work/);
  assert.equal(f.d.getElementById('ap-supplier-references').getAttribute('aria-busy'),'false');
 }finally{f.close();}
});
