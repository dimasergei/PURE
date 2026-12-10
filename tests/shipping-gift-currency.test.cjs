'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {JSDOM}=require('jsdom');
const pricing=require('../display-pricing.js');
const {bacMinimum}=require('../lib/order-thresholds.js');

test('shipping gift threshold uses the same regional price markup as its shipping rates',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pure-gift-policy-'));
 try{
  for(const name of ['shipping-policy.html','refund-policy.html'])fs.copyFileSync(path.resolve(name),path.join(dir,name));
  for(let pass=0;pass<2;pass++)execFileSync(process.execPath,[path.resolve('manual-policy-build.cjs')],{cwd:dir});
  const dom=new JSDOM(fs.readFileSync(path.join(dir,'shipping-policy.html'),'utf8'));
  try{
   const note=dom.window.document.querySelector('[data-site-fact="shipping.giftSummary"]');
   const amount=note.querySelector('[data-usd-cents]');
   assert.equal(amount.dataset.usdCents,String(bacMinimum));
   assert.equal(amount.textContent,pricing.formatUsdCents(bacMinimum,{currency:'USD'}));
   assert.equal(note.querySelectorAll('[data-usd-cents]').length,1);
   assert.equal(note.querySelector('[data-display-currency="code"]').textContent,'USD');
   assert.match(note.textContent,/undiscounted order/);
  }finally{dom.window.close();}
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
