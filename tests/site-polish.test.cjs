'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {applySitePolish,archivedGeography,mobileLinks,footerGroups,footerPolish,catalogPolish}=require('../redesign/integration/site-polish.cjs');
const {pageFile}=require('../redesign/verify.cjs');
test('navigation cleanup preserves search/cart controls and source disclosures',()=>{
 const dom=new JSDOM('<header class="ap-header ap-header-compact"><div class="ap-header-main"><div class="ap-header-start"><button class="ap-menu-toggle">Menu</button><nav id="ap-nav"><a href="/shop">Products</a></nav></div><a class="ap-brand" href="/">PURE</a><div class="ap-header-actions"><button data-action="cart">Cart</button></div><dialog id="ap-mobile-menu" class="pure-shop-sheet"></dialog></div></header><main><h1>Shipping origin: Canada</h1></main><footer><a href="/locations">Locations</a><a href="/shipping-policy">Shipping policy</a></footer>');
 const d=dom.window.document;applySitePolish(d,'/shipping-policy');
 assert.ok(d.querySelector('.ap-header-main').firstElementChild.matches('.ap-brand'));
 assert.equal(d.querySelectorAll('#ap-nav > a').length,5);
  assert.deepEqual([...d.querySelectorAll('#ap-nav > a')].map(a=>[a.getAttribute('href'),a.firstChild.textContent.trim()]),mobileLinks.slice(0,5));
  assert.deepEqual([...d.querySelectorAll('#ap-nav .pure-nav-new')].map(b=>b.parentElement.getAttribute('href')),['/subscribe-and-save','/volume-pricing']);
  assert.equal(d.querySelector('#ap-nav .pure-site-nav-group,#ap-nav .pure-site-sub-toggle,#ap-nav [data-saving]'),null);
 assert.ok(d.querySelector('.ap-menu-toggle'));
 assert.deepEqual([...d.querySelectorAll('#ap-mobile-menu nav a')].map(a=>[a.getAttribute('href'),a.firstChild?.textContent?.trim()]),mobileLinks);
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
   const banner=doc.querySelector('body > .ap-announcement,body > .pure-site-announcement');if(header&&banner)assert.equal(header.nextElementSibling,banner,row.url+' notice after navigation');
   if(row.url==='/start'){
    assert.ok(doc.querySelector('.start-brand'),row.url);
    assert.equal(header,null,'standalone landing has no shared header');
   }else{
    assert.ok(header,row.url);
    const toggle=header.querySelector('.pure-simple-menu-toggle'),sheet=header.querySelector('dialog.pure-simple-menu');
    assert.ok(toggle&&sheet,row.url);
    assert.equal(toggle.getAttribute('aria-controls'),sheet.id,row.url);
    assert.deepEqual([...sheet.querySelectorAll('nav a')].map(a=>[a.getAttribute('href'),a.firstChild?.textContent?.trim()]),mobileLinks,row.url);
    assert.ok(header.querySelector('#pure-site-nav,#ap-nav'),row.url);
     const mainNav=header.querySelector('#pure-site-nav,#ap-nav');
     assert.deepEqual([...mainNav.children].map(a=>[a.getAttribute('href'),a.firstChild?.textContent?.trim()]),mobileLinks.slice(0,5),row.url+' five direct links');
     assert.equal(mainNav.querySelector('.pure-site-nav-group,.pure-site-sub-toggle,.pure-site-submenu,[data-saving]'),null,row.url+' no desktop dropdown or old discount');
     assert.deepEqual([...mainNav.querySelectorAll('.pure-nav-new')].map(b=>b.parentElement.getAttribute('href')),['/subscribe-and-save','/volume-pricing'],row.url+' two violet NEW labels');
     assert.deepEqual([...sheet.querySelectorAll('.pure-nav-new')].map(b=>b.parentElement.getAttribute('href')),['/subscribe-and-save','/volume-pricing'],row.url+' two mobile NEW labels');
    assert.equal(header.querySelector('.pure-site-header-row,.ap-header-main').firstElementChild.matches('.pure-site-brand,.ap-brand'),true,row.url);
    assert.equal(header.querySelector('.pure-brand-subline')?.textContent,'LABS',row.url);
    assert.equal(header.querySelector('.ap-brand .ap-mark,.pure-site-brand .pure-site-mark,.pure-simple-menu-brand .ap-mark,.pure-simple-menu-brand .pure-site-mark'),null,row.url+' wordmark only');
   }
   const footer=doc.querySelector('footer.pure-compact-footer');
   if(row.url!='/start'){
    assert.ok(footer,row.url+' compact footer');
    assert.ok(footer.querySelector('.pure-footer-brand,.pure-footer-coa'),row.url+' branded footer');
    assert.deepEqual([...footer.querySelectorAll('.pure-compact-footer-section h2')].map(h=>h.textContent),footerGroups.map(g=>g[0]),row.url);
    assert.deepEqual([...footer.querySelectorAll('.pure-compact-footer-inner a')].map(a=>[a.getAttribute('href'),a.textContent]),footerGroups.flatMap(g=>g[1]),row.url);
   }
   if(row.url==='/privacy-policy')assert.ok(doc.getElementById('privacy-rights'),row.url);
   if(row.url==='/'){assert.equal(doc.querySelector('.pure-home-canada,#pure-home-canada-title,.nl-hero .nl-trust'),null);assert.equal(doc.querySelector('.nl-hero .nl-primary')?.getAttribute('href'),'/shop');}
   if(row.url==='/shop'){assert.equal(doc.querySelector('main h1')?.textContent,'Research compounds');assert.ok(doc.querySelector('.pure-library-toolbar #catalog-search'));assert.ok(doc.querySelector('.pure-library-toolbar #catalog-sort'));assert.equal(doc.querySelector('#catalog-category,.collection-links,.shop-intro'),null);const catalog=require('../lib/catalog.json');const stock=require('../lib/product-availability.cjs').storefrontStock;const cards=[...doc.querySelectorAll('#catalog-results [data-shop-card]')];assert.equal(cards.length,catalog.length);assert.equal(doc.querySelector('#catalog-results .card-size,#catalog-results select,#catalog-results .card-stock'),null);for(const card of cards){const p=catalog.find(x=>x.id===card.dataset.shopCard);const available=p.variants.filter(v=>{const s=stock(p.id,v).stock;return !s||s==='in_stock'});const lowest=Math.min(...(available.length?available:p.variants).map(v=>v.price));assert.equal(card.querySelector('.pure-card-from')?.textContent,p.variants.length>1?'From':undefined,p.id);assert.equal(Number(card.querySelector('.card-money [data-usd-cents]').dataset.usdCents),Math.round(lowest*100),p.id);assert.equal(card.querySelectorAll('button[data-quick-add]').length,1,p.id);assert.equal(card.querySelector('.pure-review-summary,.product-type'),null,p.id);}}
   if(/^\/(?:ca\/)?product\//.test(row.url)){const detail=doc.querySelector('.pure-minimal-detail');assert.ok(detail,row.url);assert.ok(detail.querySelector('#detail-size'));assert.ok(detail.querySelector('#detail-quantity'));assert.ok(detail.querySelector('[data-add-product]'));assert.ok(detail.querySelector('#detail-reports'));assert.ok(doc.querySelector('[data-pure-linear-info]'));assert.equal(doc.querySelector('.detail-tabs'),null);}
   checked++;
  }finally{d.close();}
 }
 assert.ok(checked>=200);
});

test('footer contains only requested destinations and preserves the privacy request route',()=>{
 const dom=new JSDOM('<main><h2>05. Your Rights</h2><p>To exercise your rights, contact support.</p></main><footer class="ap-footer"><a href="/old">Old link</a><span id="catalog" aria-hidden="true"></span></footer>');
 const d=dom.window.document;footerPolish(d,'/privacy-policy');
 assert.deepEqual([...d.querySelectorAll('footer h2')].map(h=>h.textContent),['Library','Support','Legal']);
 assert.deepEqual([...d.querySelectorAll('footer .pure-compact-footer-inner a')].map(a=>[a.getAttribute('href'),a.textContent]),footerGroups.flatMap(g=>g[1]));
 assert.ok(d.getElementById('catalog'));assert.ok(d.getElementById('privacy-rights'));
 dom.window.close();
});

test('legacy floating shop and gift controls are stripped without changing cart or gift account routes',()=>{
 const dom=new JSDOM('<main><a class="pure-floating-shop" href="/shop">Shop Now</a><a class="spin-save-shortcut" data-spin-shortcut href="/gift-cards">Gift Cards</a><a href="/shop">Browse the library</a><a href="/gift-cards#gift-card-account">Existing gift card</a><button data-action="cart">Cart</button></main>');
 try{const d=dom.window.document;applySitePolish(d,'/');assert.equal(d.querySelector('.pure-floating-shop,.spin-save-shortcut,[data-spin-shortcut]'),null);assert.ok(d.querySelector('a[href="/shop"]'));assert.ok(d.querySelector('a[href="/gift-cards#gift-card-account"]'));assert.ok(d.querySelector('[data-action="cart"]'));}finally{dom.window.close();}
});

test('published library retains all cards and exact variant controls with search and sort only',()=>{
 const dom=new JSDOM('<main><section class="shop-intro"><h1>Old catalog</h1></section><div class="shop-toolbar"><label><input id="catalog-search"></label><label><select id="catalog-category"></select></label><label><select id="catalog-sort"><option value="default">Catalog order</option></select></label></div><div id="catalog-count"></div><div id="catalog-results"><article data-shop-card="one"><span class="product-type">Group</span><p class="card-desc">Description</p><label class="card-size"><select data-pure-card-size><option>5mg</option></select></label><button data-quick-add>+</button></article><article data-shop-card="two"></article></div><p id="catalog-empty" hidden></p></main>');
 try{const d=dom.window.document;catalogPolish(d,'/shop');assert.equal(d.querySelector('h1').textContent,'Research compounds');assert.equal(d.querySelector('#catalog-category'),null);assert.ok(d.querySelector('#catalog-search'));assert.ok(d.querySelector('#catalog-sort'));assert.equal(d.querySelectorAll('#catalog-results [data-shop-card]').length,2);assert.equal(d.querySelector('.card-size,[data-pure-card-size]'),null);assert.equal(d.querySelector('[data-quick-add]').textContent,'Add');}finally{dom.window.close();}
});
