'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {applySitePolish,archivedGeography,mobileLinks,footerGroups,footerPolish}=require('../redesign/integration/site-polish.cjs');
const {pageFile}=require('../redesign/verify.cjs');
test('navigation cleanup preserves search/cart controls and source disclosures',()=>{
 const dom=new JSDOM('<header class="ap-header ap-header-compact"><div class="ap-header-main"><div class="ap-header-start"><button class="ap-menu-toggle">Menu</button><nav id="ap-nav"><a href="/shop">Products</a></nav></div><a class="ap-brand" href="/">PURE</a><div class="ap-header-actions"><button data-action="cart">Cart</button></div><dialog id="ap-mobile-menu" class="pure-shop-sheet"></dialog></div></header><main><h1>Shipping origin: Canada</h1></main><footer><a href="/locations">Locations</a><a href="/shipping-policy">Shipping policy</a></footer>');
 const d=dom.window.document;applySitePolish(d,'/shipping-policy');
 assert.ok(d.querySelector('.ap-header-main').firstElementChild.matches('.ap-brand'));
 assert.equal(d.querySelectorAll('#ap-nav > a').length,5);
 assert.ok(d.querySelector('.ap-menu-toggle'));
 assert.deepEqual([...d.querySelectorAll('#ap-mobile-menu nav a')].map(a=>[a.getAttribute('href'),a.textContent]),mobileLinks);
 assert.ok(d.querySelector('[data-action="cart"]'));
 assert.match(d.querySelector('main').textContent,/Shipping origin: Canada/);
 assert.equal(d.querySelector('footer a[href="/locations"]'),null);
 assert.ok(d.querySelector('footer a[href="/shipping-policy"]'));
 dom.window.close();
});
test('all emitted release pages use the shared palette and compact mobile navigation',()=>{
 const manifest=require('../redesign/release-manifest.json');
 const out=path.join(__dirname,'../public-build');
 let checked=0;
 for(const row of manifest.pages){
  const file=pageFile(out,row);
  const d=new JSDOM(fs.readFileSync(file,'utf8')).window;
  try{
   const doc=d.document;
   assert.equal(doc.documentElement.dataset.pureUi,'mobile-first',row.url);
   assert.equal(doc.querySelector('.pure-floating-shop,.spin-save-shortcut,[data-spin-shortcut]'),null,row.url+' no floating promotional buttons');
   assert.equal(doc.documentElement.dataset.purePalette,'monochrome-violet',row.url);
   if(archivedGeography(row.url))assert.equal(row.indexable,false,row.url);
   const header=doc.querySelector('header[data-pure-navigation]');
   if(row.url==='/start'){
    assert.ok(doc.querySelector('.start-brand'),row.url);
    assert.equal(header,null,'standalone landing has no shared header');
   }else{
    assert.ok(header,row.url);
    const toggle=header.querySelector('.pure-simple-menu-toggle'),sheet=header.querySelector('dialog.pure-simple-menu');
    assert.ok(toggle&&sheet,row.url);
    assert.equal(toggle.getAttribute('aria-controls'),sheet.id,row.url);
    assert.deepEqual([...sheet.querySelectorAll('nav a')].map(a=>[a.getAttribute('href'),a.textContent]),mobileLinks,row.url);
    assert.ok(header.querySelector('#pure-site-nav,#ap-nav'),row.url);
    assert.equal(header.querySelector('.pure-site-header-row,.ap-header-main').firstElementChild.matches('.pure-site-brand,.ap-brand'),true,row.url);
    assert.equal(header.querySelector('.pure-brand-subline')?.textContent,'LABS',row.url);
   }
   const footer=doc.querySelector('footer.pure-compact-footer');
   if(row.url!='/start'){
    assert.ok(footer,row.url+' compact footer');
    assert.deepEqual([...footer.querySelectorAll('.pure-compact-footer-section h2')].map(h=>h.textContent),footerGroups.map(g=>g[0]),row.url);
    assert.deepEqual([...footer.querySelectorAll('a')].map(a=>[a.getAttribute('href'),a.textContent]),footerGroups.flatMap(g=>g[1]),row.url);
   }
   if(row.url==='/privacy-policy')assert.ok(doc.getElementById('privacy-rights'),row.url);
   if(row.url==='/')assert.equal(doc.querySelector('.pure-home-canada,#pure-home-canada-title'),null,'obsolete homepage copy removed from generated HTML');
   checked++;
  }finally{d.close();}
 }
 assert.ok(checked>=200);
});

test('footer contains only requested destinations and preserves the privacy request route',()=>{
 const dom=new JSDOM('<main><h2>05. Your Rights</h2><p>To exercise your rights, contact support.</p></main><footer class="ap-footer"><a href="/old">Old link</a><span id="catalog" aria-hidden="true"></span></footer>');
 const d=dom.window.document;footerPolish(d,'/privacy-policy');
 assert.deepEqual([...d.querySelectorAll('footer h2')].map(h=>h.textContent),['Library','Support','Legal']);
 assert.deepEqual([...d.querySelectorAll('footer a')].map(a=>[a.getAttribute('href'),a.textContent]),footerGroups.flatMap(g=>g[1]));
 assert.ok(d.getElementById('catalog'));assert.ok(d.getElementById('privacy-rights'));
 dom.window.close();
});

test('legacy floating shop and gift controls are stripped without changing cart or gift account routes',()=>{
 const dom=new JSDOM('<main><a class="pure-floating-shop" href="/shop">Shop Now</a><a class="spin-save-shortcut" data-spin-shortcut href="/gift-cards">Gift Cards</a><a href="/shop">Browse the library</a><a href="/gift-cards#gift-card-account">Existing gift card</a><button data-action="cart">Cart</button></main>');
 try{const d=dom.window.document;applySitePolish(d,'/');assert.equal(d.querySelector('.pure-floating-shop,.spin-save-shortcut,[data-spin-shortcut]'),null);assert.ok(d.querySelector('a[href="/shop"]'));assert.ok(d.querySelector('a[href="/gift-cards#gift-card-account"]'));assert.ok(d.querySelector('[data-action="cart"]'));}finally{dom.window.close();}
});
