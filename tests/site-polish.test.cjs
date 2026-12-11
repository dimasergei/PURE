'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {applySitePolish,archivedGeography}=require('../redesign/integration/site-polish.cjs');
const {pageFile}=require('../redesign/verify.cjs');
test('navigation cleanup preserves search/cart controls and source disclosures',()=>{
 const dom=new JSDOM('<header class="ap-header ap-header-compact"><div class="ap-header-main"><div class="ap-header-start"><button class="ap-menu-toggle">Menu</button><nav id="ap-nav"><a href="/shop">Products</a></nav></div><a class="ap-brand" href="/">PURE</a><div class="ap-header-actions"><button data-action="cart">Cart</button></div><dialog id="ap-mobile-menu" class="pure-shop-sheet"></dialog></div></header><main><h1>Shipping origin: Canada</h1></main><footer><a href="/locations">Locations</a><a href="/shipping-policy">Shipping policy</a></footer>');
 const d=dom.window.document;applySitePolish(d,'/shipping-policy');
 assert.ok(d.querySelector('.ap-header-main').firstElementChild.matches('.ap-brand'));
 assert.equal(d.querySelectorAll('#ap-nav > a').length,5);
 assert.equal(d.querySelector('.ap-menu-toggle,#ap-mobile-menu'),null);
 assert.ok(d.querySelector('[data-action="cart"]'));
 assert.match(d.querySelector('main').textContent,/Shipping origin: Canada/);
 assert.equal(d.querySelector('footer a[href="/locations"]'),null);
 assert.ok(d.querySelector('footer a[href="/shipping-policy"]'));
 dom.window.close();
});
test('all emitted release pages use the shared palette and visible navigation',()=>{
 const manifest=require('../redesign/release-manifest.json');
 const out=path.join(__dirname,'../public-build');
 let checked=0;
 for(const row of manifest.pages){
  const file=pageFile(out,row);
  const d=new JSDOM(fs.readFileSync(file,'utf8')).window;
  try{
   const doc=d.document;
   assert.equal(doc.documentElement.dataset.pureUi,'mobile-first',row.url);
   assert.equal(doc.documentElement.dataset.purePalette,'monochrome-violet',row.url);
   if(archivedGeography(row.url))assert.equal(row.indexable,false,row.url);
   const header=doc.querySelector('header[data-pure-navigation]');
   assert.ok(header,row.url);
   assert.equal(doc.querySelector('.pure-site-menu-toggle,.ap-menu-toggle,#pure-site-mobile-menu,#ap-mobile-menu'),null,row.url);
   assert.ok(header.querySelector('#pure-site-nav,#ap-nav'),row.url);
   assert.equal(header.querySelector('.pure-site-header-row,.ap-header-main').firstElementChild.matches('.pure-site-brand,.ap-brand'),true,row.url);
   checked++;
  }finally{d.close();}
 }
 assert.ok(checked>=200);
});
