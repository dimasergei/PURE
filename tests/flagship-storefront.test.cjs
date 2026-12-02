'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const out=path.join(__dirname,'../public-build');
const read=name=>fs.readFileSync(path.join(out,name),'utf8');
const catalog=require('../lib/catalog.json');
function page(file){const dom=new JSDOM(read(file));return dom.window.document;}
test('the mobile homepage has one complete hero, authenticated proof link and three independent films',()=>{
 const doc=page('index.html'),hero=doc.querySelector('.fh-cover');assert.ok(hero);
 assert.ok(hero.querySelector('h1'));assert.equal(hero.querySelector('.fh-buy').getAttribute('href'),'/shop');
 assert.equal(hero.querySelector('.fh-proof').getAttribute('href'),'/coas');
 assert.ok(hero.querySelector('picture source[media][srcset*="hero-mobile.webp"]'));
 const films=[...doc.querySelectorAll('main video')];assert.equal(films.length,3);
 for(const film of films){for(const key of ['autoplay','muted','loop','playsinline'])assert.ok(film.hasAttribute(key));for(const attr of ['data-wide','data-phone']){const src=film.getAttribute(attr);if(src)assert.ok(fs.existsSync(path.join(out,src)));}}
 assert.ok(doc.querySelector('.fs-dock button[data-fs-open="fs-cart"]'));doc.defaultView.close();
});
test('each public route uses the flagship shell, its own readable page and local published assets',()=>{
 for(const file of fs.readdirSync(out,{recursive:true}).filter(f=>f.endsWith('.html')&&!/(?:^|\/)(admin-|studio-|team-)/.test(f))){
  const doc=page(file);assert.ok(doc.body.hasAttribute('data-fs-view'),file);
  assert.equal(doc.querySelectorAll('main').length,1,file);
  assert.equal(doc.querySelectorAll('link[href*="pure-art"],link[href*="pure-cinema"],link[href*="storefront-v2.css"]').length,0,file);
  for(const x of doc.querySelectorAll('link[rel=stylesheet][href^="/"],script[src^="/"],img[src^="/assets/flagship/"]')){
   const src=(x.getAttribute('href')||x.getAttribute('src')).split('?')[0];
   assert.ok(fs.existsSync(path.join(out,src)),file+' includes missing '+src);
  }
  doc.defaultView.close();
 }
});
test('all product forms have actual variant prices, offer modes, documentation and a sticky action',()=>{
 for(const p of catalog){
  const doc=page('product/'+p.id+'.html');
  assert.deepEqual([...doc.querySelectorAll('[name="fd-strength"]')].map(n=>n.value),p.variants.map(v=>v.size));
  assert.ok(doc.querySelector('[data-fd-submit]'));assert.ok(doc.querySelector('.fd-dock button'));assert.ok(doc.querySelector('[data-fd-coa]'));assert.ok(doc.querySelector('main details'));
  doc.defaultView.close();
 }
});
test('the cart shares priced SKU storage, read-through updates, positive-delta events, and spend limits',()=>{
 const dom=new JSDOM('<dialog id="fs-cart"></dialog><span data-fs-count></span>',{url:'https://getpurelabs.com/shop',runScripts:'outside-only'});
 const w=dom.window;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.localStorage.setItem('pp-cart',JSON.stringify([{id:'bpc-157',size:'10mg',qty:2,price:.01}]));
 w.eval(read('flagship/catalog-data.js'));w.eval(read('flagship/core.js'));const f=w.Flagship,v=catalog.find(p=>p.id==='bpc-157').variants.find(v=>v.size==='10mg');
 assert.equal(f.searchable('Reconstitution 3 mL'),f.searchable('Reconstitution 3mL'));assert.equal(f.searchable('20 mg'),f.searchable('20mg'));assert.ok(f.searchIndex(f.product('bpc-157')).includes('bpc157'));assert.ok(f.searchIndex(f.product('ghk-cu')).includes('ghkcu'));
 const events=[];w.addEventListener('pure:cart-added',e=>events.push(e.detail[0]));
 assert.equal(f.lines()[0].price,v.price);f.add({id:'bpc-157',size:'10mg',qty:3},{open:true});
 assert.ok(w.document.querySelector('dialog').open);assert.equal(f.lines()[0].qty,5);assert.equal(events[0].qty,3);
 assert.throws(()=>f.add({id:'bpc-157',size:'10mg',qty:99}));assert.equal(f.lines()[0].qty,5);
 assert.throws(()=>f.addItems([{id:'bpc-157',size:'10mg',qty:1},{id:'bpc-157',size:'invalid',qty:1}]));assert.equal(f.lines()[0].qty,5);
 f.setQuantity('bpc-157:10mg',1);assert.equal(f.lines()[0].qty,1);assert.equal(events.length,1);f.setQuantity('bpc-157:10mg',0);assert.equal(f.lines().length,0);
 dom.window.close();
});
test('guest checkout resolves separately while membership, balance and bulk keep their existing handlers',()=>{
 const {rewrites}=require('../vercel.json');
 const entries=rewrites.filter(r=>r.source==='/checkout');assert.equal(entries.at(-1).destination,'/flagship-checkout.html');
 for(const name of ['plan','period','bulk','balance','member_stack'])assert.ok(entries.some(r=>r.has?.some(c=>c.key===name)&&r.destination==='/account.html'));
 const checkout=page('flagship-checkout.html');assert.equal(checkout.body.dataset.fsView,'checkout');assert.equal(checkout.querySelector('script#pure-meta-pixel,script#pure-trybe'),null);checkout.defaultView.close();
 const pay=page('pay.html');assert.ok([...pay.head.querySelectorAll('script')].some(s=>s.textContent.includes("location.hash.startsWith('#wallet=')")));pay.defaultView.close();
});
