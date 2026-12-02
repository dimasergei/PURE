'use strict';
const {JSDOM,VirtualConsole}=require('jsdom'),fs=require('node:fs'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(p,'utf8');
// The build runs this fixture before the final SEO publisher; the account DOM
// gate runs it against published output. Each invocation must name its phase.
const metadataPhase=process.argv.find(arg=>arg.startsWith('--metadata-phase='))?.slice('--metadata-phase='.length);
const metadataByPhase={
 'pre-seo':{
  partnerDescription:'Refer laboratory research organizations to PURE. Earn 40% on a new customer’s first qualifying merchandise order and 10% on later qualifying orders.',
  termsCanonical:'https://getpurelabs.com/partner-terms.html'
 },
 published:{
  partnerDescription:'Review partner eligibility and terms, apply to the PURE Partner Program and access your partner account.',
  termsCanonical:'https://getpurelabs.com/partner-terms'
 }
};
assert.ok(Object.hasOwn(metadataByPhase,metadataPhase),'Pass --metadata-phase=pre-seo during the build or --metadata-phase=published after the SEO publisher.');
const expectedMetadata=metadataByPhase[metadataPhase];
const retiredCopy=/\bBOGO\b|\b(?:ALTA|PURE)\s+(?:GOLD|PLATINUM)\b|buy\s*1\s*,?\s*get\s*1/i;
const retiredRoute=/^\/offers(?:[/.?#]|$)/;
function assertCurrentView(d,route){
 for(const a of d.querySelectorAll('a[href]'))assert.doesNotMatch(a.getAttribute('href'),retiredRoute,route+' has no retired destinations');
 for(const area of d.querySelectorAll('header,#ap-main,footer')){
  const content=area.cloneNode(true);
  content.querySelectorAll('.pure-bogo-home,.pure-card-sale,[data-campaign-product],[data-filter-group="Offers"],[data-pure-collection-title]').forEach(node=>node.remove());
  assert.doesNotMatch(content.textContent,retiredCopy,route+' has no retired brand or BOGO offer copy');
 }
 assert.equal(d.querySelectorAll('#ap-main [data-promo-clock],#ap-main .nl-offer-grid').length,0,route+' has no old sale presentation');
}
async function setup(route,campaign=null,quote=null,Observer=null){const errors=[];const console=new VirtualConsole();console.on('jsdomError',e=>errors.push(e.message));const dom=new JSDOM(read('public-build/index.html'),{url:'https://getpurelabs.com'+route,runScripts:'outside-only',virtualConsole:console}),w=dom.window;w.localStorage.setItem('ap-age-verified','true');w.matchMedia=()=>({matches:false});if(Observer)w.IntersectionObserver=Observer;w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.fetch=async url=>({ok:true,json:async()=>String(url).includes('campaign=window')?(campaign||{}):String(url).includes('checkout=cart')?quote:[]});w.AltaConversionConfig=require('../config/conversion.json');w.eval(read('public-build/quantity-pricing.js')+'\n'+read('public-build/membership-experience.js')+'\n'+read('public-build/conversion-ui.js')+'\n'+read('public-build/products.js')+'\n'+read('public-build/product-images.js')+'\n'+read('public-build/storefront-v2.js')+'\n'+read('public-build/workspace-v2.js'));await new Promise(r=>setTimeout(r,0));assert.deepEqual(errors,[],route);assertCurrentView(w.document,route);return{dom,w,d:w.document};}
(async()=>{
 const now=Date.now();
 {
  const html=read('public-build/index.html');
  const staticHome=new JSDOM(html);
  const entry=staticHome.window.document.querySelector('#ap-main > [data-atlas-home]');
  assert.equal(entry.querySelector('[data-story-shop]').getAttribute('href'),'/shop');
  assert.equal(entry.querySelectorAll('[data-atlas-select]').length,4);
  assert.doesNotMatch(entry.querySelector('[data-atlas-hero]').textContent,/buy one|get one|BOGO/i);
  assert.ok(html.indexOf('/conversion-ui.js?')<html.indexOf('/products.js?'));
  assert.ok(html.indexOf('/storefront-v2.js?')<html.indexOf('@supabase/supabase-js'));
  staticHome.window.close();
  const ends_at='2026-12-25T05:00:00.000Z';
  const campaign={ends_at,server_time:'2026-12-10T16:00:00.000Z',eligible_variants:['bpc-157:10mg','ghk-cu:50mg']};
  const quote={pricing:{coupon_discount_cents:299,bogo_campaign:{ends_at,free_units:[{id:'bpc-157',size:'10mg',qty:1}]}}};
  let confirm;
  const verification=new Promise(resolve=>{confirm=resolve;});
  let onIntersection, observedCTA;
  const Observer=class {
   constructor(callback){onIntersection=callback;}
   observe(target){observedCTA=target;}
   disconnect(){}
  };
  const {dom,d,w}=await setup('/',campaign,verification,Observer);
  const hero=d.querySelector('[data-atlas-hero]');
  const age=d.querySelector('#ap-age-dialog');
  const accept=age.querySelector('[data-action="age-confirm"]');
  const primary=hero.querySelector('[data-story-shop]');
  assert.equal(d.querySelector('.nl-hero,.pure-bogo-home,.pure-floating-shop'),null);
  assert.equal(age.open,true);
  accept.click();
  assert.equal(age.open,false);
  assert.equal(d.activeElement,primary);
  assert.match(d.cookie,/pure_age=21-v1/);
  assert.equal(d.querySelector('[data-atlas-offer-label]').textContent,'Intended use');
  assert.equal(primary.getAttribute('href'),'/shop');
  assert.equal(primary.querySelector('[data-atlas-shop-label]').textContent,'Shop compounds');
  confirm(quote);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(d.querySelector('[data-atlas-hero]'),hero);
  assert.equal(d.activeElement,primary);
  assert.equal(d.querySelector('[data-atlas-offer-label]').textContent,'Buy one, get one free');
  assert.match(d.querySelector('[data-atlas-offer]').textContent,/Matching eligible units through Dec 24/);
  const offerSheet=d.querySelector('#atlas-offers');
  const [christmas,blackFriday,shipping]=offerSheet.querySelector('.atlas-offer-list').children;
  assert.equal(offerSheet.open,false);
  assert.equal(christmas.querySelector('time').dateTime,ends_at);
  assert.equal(offerSheet.querySelectorAll('.pure-christmas-slide').length,1);
  assert.equal(blackFriday.querySelector('[data-copy-offer]').dataset.copyOffer,'BLACKFRIDAY10');
  assert.equal(shipping.getAttribute('href'),'/shipping-policy');
  assert.equal(shipping.querySelector('.pure-offer-free').textContent,'$250+');
  assert.equal(shipping.querySelector('.pure-offer-buy').textContent,'Free shipping');
  assert.equal(hero.querySelectorAll('.ah-vial img').length,1);
  assert.equal(hero.querySelector('h1').textContent,'Research compounds.');
  assert.equal(primary.getAttribute('href'),'/shop?category=Peptides');
  assert.equal(primary.querySelector('[data-atlas-shop-label]').textContent,'Shop the BOGO offer');
  const clock=w.Date.now.bind(w.Date);
  const remaining=Date.parse(ends_at)-Date.parse(campaign.server_time);
  w.Date.now=()=>clock()+remaining+1000;
  w.dispatchEvent(new w.Event('pageshow'));
  assert.equal(hero.querySelector('[data-story-shop]'),primary);
  assert.equal(d.activeElement,primary);
  assert.equal(primary.getAttribute('href'),'/shop');
  assert.equal(primary.querySelector('[data-atlas-shop-label]').textContent,'Shop compounds');
  assert.equal(d.querySelector('[data-atlas-offer-label]').textContent,'Intended use');
  dom.window.close();
  let rejectOffer;
  const unverified=await setup('/',campaign,new Promise(resolve=>{rejectOffer=resolve;}));
  const otherAge=unverified.d.querySelector('#ap-age-dialog');
  otherAge.querySelector('[data-action="age-confirm"]').click();
  assert.equal(otherAge.open,false);
  rejectOffer({pricing:{coupon_discount_cents:299,bogo_campaign:{ends_at,free_units:{}}}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(otherAge.open,false,'a malformed checkout estimate cannot keep the dialog open');
  assert.equal(unverified.d.querySelector('.pure-bogo-home,[data-pure-home-pending]'),null);
  assert.equal(unverified.d.querySelector('.pure-card-bogo'),null);
  assert.equal(unverified.d.querySelector('[data-atlas-offer-label]').textContent,'Intended use');
  assert.equal(unverified.d.querySelector('[data-story-shop]').getAttribute('href'),'/shop');
  assert.equal(unverified.d.querySelector('[data-atlas-shop-label]').textContent,'Shop compounds');
  unverified.dom.window.close();
  const shop=await setup('/shop',campaign,quote);
  assert.equal(shop.d.querySelector('#ap-catalog-grid [data-product="ghk-cu"] .pure-card-bogo')?.textContent,'BOGO');
  shop.d.querySelector('[data-filter-group="Supplies"]').click();
  assert.ok(shop.d.querySelector('#ap-catalog-grid article'));
  assert.equal(shop.d.querySelector('.pure-card-bogo'),null);
  shop.dom.window.close();
 }
 {
  const {dom,d,w}=await setup('/cart');
  d.querySelector('header [data-action="cart"]').click();
  const drawer=d.querySelector('#ap-cart-dialog');
  const title=d.getElementById(drawer.getAttribute('aria-labelledby'));
  assert.equal(drawer.open,true);
  assert.equal(title.textContent,'Your Cart');
  w.AltaStore.addItems([{id:'bpc-157',size:'10mg',qty:2}]);
  assert.equal(title.textContent,'Your Cart (2)');
  drawer.querySelector('[data-action="cart-quantity"][data-step="-1"]').click();
  assert.equal(title.textContent,'Your Cart (1)');
  drawer.querySelector('[data-action="cart-remove"]').click();
  assert.equal(title.textContent,'Your Cart');
  drawer.querySelector('[aria-label="Close cart"]').click();
  assert.equal(drawer.open,false);
  dom.window.close();
 }
 const offer={second_unit:{discount_bps:2500,eligible_variants:['bpc-157:10mg','ghk-cu:50mg']}};
 for(const route of ['/','/shop','/product/semaglutide?size=10mg','/product/bpc-157?size=10mg']){
  const {dom,d}=await setup(route,offer);
  const link=d.querySelector('.ap-announcement .pure-offer-trigger');
  assert.equal(link.getAttribute('href'),'/shop?offer=second-unit');
  assert.equal(link.textContent,'25% off the second unit on eligible pairs');
  assert.equal(d.querySelector('[data-pure-home-campaign]'),null,'no duplicate hero message');
  if(route.includes('/product/')){
   const reports=d.querySelector('.nl-document-link');
   assert.match(reports.textContent,/Testing reports · 10mg/);
   assert.equal(d.querySelector('.nl-related-title').textContent,'Related products');
   const reportUrl=new URL(reports.href);
   assert.equal(reportUrl.pathname,'/coas');
   assert.equal(reportUrl.searchParams.get('product'),route.split('?')[0].split('/').at(-1));
   assert.equal(reportUrl.searchParams.get('size'),'10mg');
   const timer=d.querySelector('[data-campaign-product]');
   assert.equal(timer.hidden,!route.includes('bpc-157'));
   if(!timer.hidden)assert.match(timer.textContent,/25% off the second unit/);
  }else if(route==='/shop'){
   const badges=[...d.querySelectorAll('.pure-card-sale')];
   assert.ok(badges.length>0);
   assert.ok(badges.every(b=>['bpc-157','ghk-cu'].includes(b.closest('article').dataset.product)));
  }
  dom.window.close();
 }
 {const {dom,d,w}=await setup('/shop?offer=second-unit',offer);
  assert.equal(d.querySelector('[data-filter-group="Offers"]').getAttribute('aria-pressed'),'true');
  assert.equal(d.querySelector('[data-pure-collection-title]').textContent,'SECOND-UNIT OFFERS');
  assert.deepEqual([...d.querySelectorAll('#ap-catalog-grid .ap-product-image')].map(a=>a.getAttribute('href')).sort(),['/product/bpc-157?size=10mg','/product/ghk-cu?size=50mg']);
  d.querySelector('[data-filter-group="Supplies"]').click();
  assert.equal(d.querySelector('.pure-card-sale'),null);
  assert.equal(new URL(w.location.href).searchParams.has('offer'),false);
  dom.window.close();
 }
 {
  const legacy={ends_at:new Date(now+60000).toISOString(),eligible_variants:['bpc-157:10mg']};
  const {dom,d}=await setup('/shop?offer=bogo',legacy);
  assert.equal(d.querySelector('.pure-offer-trigger:not([data-default-offer],.pure-shipping-slide),.pure-card-sale'),null);
  assert.ok(d.querySelector('#ap-catalog-grid article'),'legacy links open the regular catalog');
  assert.match(d.querySelector('.ap-announcement').textContent,/BLACKFRIDAY10/);
  dom.window.close();
 }
 {const{dom,d,w}=await setup('/');
  const home=d.querySelector('[data-atlas-home]');
  assert.equal(home.querySelector('h1').textContent,'Research compounds.');
  assert.equal(d.querySelector('#ap-nav a[href="/coas"]')?.textContent,'Testing');
  assert.equal(d.querySelector('.ap-footer a[href="/coas"]')?.textContent,'Testing');
  const pictured=home.querySelector('.ah-vial img');
  assert.equal(pictured.getAttribute('src'),'/motion-media/bpc-157-5mg.webp');
  assert.equal(pictured.getAttribute('fetchpriority'),'high');
  assert.equal(home.querySelectorAll('[data-atlas-select]').length,4);
  assert.ok(home.querySelector('.ah-record [href*="product=bpc-157"]'));
  assert.match(home.querySelector('.ah-pack figure img').src,/pure-packaging-display-v5/);
  const bulk=home.querySelector('.ah-formats'),form=bulk.querySelector('[data-home-bulk]');
  const tiers=[...form.querySelectorAll('[data-home-bulk-tier]')];
  assert.deepEqual(tiers.map(tier=>[tier.value,tier.labels[0].querySelector('strong').textContent,tier.labels[0].querySelector('small').textContent,tier.checked]),[['10','10 units','50% off',true],['50','50 units','60% off',false]]);
  assert.match(bulk.querySelector('header a[href="/bulk-orders"]').textContent,/All bulk products/);
  assert.equal(form.querySelector('img,article,details,[data-home-bulk-step],[data-home-bulk-remove]'),null);
  assert.equal(form.querySelectorAll('button').length,1);
  const checkout=form.querySelector('[data-home-bulk-checkout]');
  assert.match(checkout.textContent,/Bulk checkout/i);
  assert.equal(checkout.disabled,false);
  const compound=form.querySelector('[data-home-bulk-compound]');
  const strength=form.querySelector('[data-home-bulk-size]');
  const estimate=form.querySelector('[data-home-bulk-estimate]');
  assert.deepEqual([...compound.options].map(option=>option.value),['retatrutide','bpc-157','ghk-cu']);
  const update=(field,index)=>{
   field.selectedIndex=index;
   field.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  const assertTotal=quantity=>{
   const variant=w.AltaStore.product(compound.value).variants.find(v=>v.size===strength.value);
   const retail=Math.round(variant.price*100)*quantity;
   const net=retail-w.PureQuantityPricing.bulkDiscountCents(retail,quantity);
   assert.equal(estimate.querySelector('span').textContent,'Est. subtotal');
   assert.equal(estimate.querySelector('del').textContent,w.AltaStore.money(retail/100));
   assert.equal(estimate.querySelector('strong').textContent,w.AltaStore.money(net/100));
  };
  assertTotal(10);
  assert.equal(w.localStorage.getItem('ap-bulk-draft-v2'),null);
  update(compound,1);
  update(strength,1);
  tiers[1].click();
  assertTotal(50);
  const selectedStrength=strength.value;
  update(compound,2);
  update(compound,1);
  assert.equal(strength.value,selectedStrength);
  const storage=Object.getPrototypeOf(w.localStorage),setItem=storage.setItem;
  storage.setItem=function(key,value){
   if(key==='ap-bulk-draft-v2')throw Error('Storage blocked.');
   return setItem.call(this,key,value);
  };
  try{
   form.dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));
   assert.equal(form.querySelector('[data-home-bulk-notice]').textContent,'Allow browser storage to carry this order to checkout.');
   assert.equal(checkout.disabled,false);
  }finally{storage.setItem=setItem;}
  w.AltaStore.render();
  const refreshed=d.querySelector('[data-home-bulk]');
  assert.equal(refreshed.querySelector('[data-home-bulk-compound]').value,compound.value);
  assert.equal(refreshed.querySelector('[data-home-bulk-size]').value,selectedStrength);
  assert.equal(refreshed.querySelector('[data-home-bulk-tier]:checked').value,'50');
  assert.equal(refreshed,form,'pricing controls survive metadata and currency renders');
  const club=home.querySelector('.ah-updates');
  assert.ok(club.querySelector('a[href="/faq"]'));
  assert.ok(club.querySelector('form input[name="email"][required]'));
  assert.ok(club.querySelector('form input[name="consent"][required]'));
  assert.equal(club.querySelector('h2').textContent,'10% off your first order.');
  dom.window.close();
 }
 {
  const {dom,d,w}=await setup('/');
  d.querySelector('[data-action="cart"]').click();
  const dialog=d.querySelector('#ap-cart-dialog');
  const empty=dialog.querySelector('.nlc-empty-cart');
  assert.ok(dialog.open);
  assert.equal(empty.querySelector('a.ap-button[href="/shop"]').textContent,'Continue Shopping');
  const suggestions=[...empty.querySelectorAll('.nlc-empty-add')];
  assert.deepEqual(suggestions.map(button=>button.dataset.id),['retatrutide','bpc-157','ghk-cu']);
  for(const button of suggestions){
   const product=w.AltaStore.product(button.dataset.id);
   const variant=product.variants.find(v=>v.size===button.dataset.size);
   assert.ok(button.closest('li').querySelector('small').textContent.includes(variant.size));
   assert.ok(variant.price>0);
  }
  const {id,size}=suggestions[0].dataset;
  suggestions[0].click();
  assert.equal(dialog.querySelector('.nlc-empty-cart'),null);
  assert.deepEqual(JSON.parse(w.localStorage.getItem('pp-cart')).map(({id,size,qty})=>({id,size,qty})),[{id,size,qty:1}]);
  assert.equal(d.activeElement,dialog.querySelector('.ap-cart-line a'));
  dialog.querySelector('[data-action="cart-remove"]').click();
  assert.equal(dialog.querySelectorAll('.nlc-empty-add').length,3);
  dom.window.close();
 }
 {const{dom,d,w}=await setup('/shop');
  assert.equal(d.querySelector('h1').textContent,'Compound index');
  assert.equal(d.querySelector('[data-pure-collection-intro]').textContent,'Research compounds and laboratory supplies, listed by exact strength and unit price.');
  assert.equal(d.querySelector('[data-collection-count]').textContent,w.AltaStore.catalog.length+' products');
  assert.equal(d.querySelector('.nl-shop-sale'),null);assert.equal(d.querySelector('#ap-result-count'),null);
  assert.deepEqual([...d.querySelectorAll('.nl-filter-pills button')].map(x=>x.textContent),['All','Peptides','Sprays','Supplies']);
  const cards=[...d.querySelectorAll('#ap-catalog-grid .ap-product-card')];assert.equal(cards.length,20);
  for(const card of cards){
   const p=w.AltaStore.product(card.dataset.product),photo=card.querySelector('a.ap-product-image'),url=new URL(photo.href);
   const variant=p.variants.find(v=>v.size===url.searchParams.get('size'));
   assert.ok(variant,'catalog photo links to an available strength');
   assert.equal(url.pathname,'/product/'+p.id);
   assert.equal(card.querySelector('.nl-featured-meta h3').textContent,p.name);
   assert.equal(card.querySelector('.nl-featured-meta h3 a').href,photo.href);
   assert.equal(card.querySelector('.nl-featured-price').textContent,new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:Number.isInteger(variant.price)?0:2,maximumFractionDigits:2}).format(variant.price));
   assert.equal(card.querySelector('select,.nl-card-actions,.nl-size-label,.ap-card-body'),null);
   assert.equal(card.querySelector('button.ap-catalog-action')?.dataset.action,p.variants.length>1?'catalog-options':'add');
   assert.equal(card.querySelector('a.ap-catalog-view').href,photo.href);
   assert.doesNotMatch(card.textContent,/per unit|\(\d+\s*mg\)/i);
  }
  const input=d.querySelector('#ap-catalog-query'),sort=d.querySelector('#ap-catalog-sort');
  assert.ok(input.closest('.ax-tools')?.contains(sort));
  assert.equal(input.placeholder,'Search name or strength');
  assert.equal(sort.querySelector('[value="popular"]').textContent,'Catalog order');
  assert.equal(d.querySelector('label[for="ap-catalog-sort"]').textContent,'Sort');
  d.querySelector('#ap-load-more').click();assert.ok(d.querySelectorAll('#ap-catalog-grid .ap-product-card').length>cards.length);
  input.value='BPC-157';input.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.ok(d.querySelector('#ap-catalog-grid').textContent.includes('BPC-157'));
  const group=d.querySelectorAll('[data-filter-group]')[1];group.click();assert.equal(group.getAttribute('aria-pressed'),'true');
  input.value='';input.dispatchEvent(new w.Event('input',{bubbles:true}));
  d.querySelector('[data-filter-group=Supplies]').click();assert.equal(d.querySelectorAll('#ap-catalog-grid .ap-product-card').length,2);
  assert.equal(d.querySelector('[data-filter-group=Equipment]'),null);
  d.querySelector('[data-filter-group=Supplies]').click();sort.value='low';sort.dispatchEvent(new w.Event('change',{bubbles:true}));
  const prices=[...d.querySelectorAll('#ap-catalog-grid .ap-product-card')].map(card=>Math.min(...w.AltaStore.catalog.find(p=>p.id===card.dataset.product).variants.map(v=>v.price)));
  assert.deepEqual(prices,[...prices].sort((a,b)=>a-b));
  assert.equal(w.AltaStore.cart.length,0,'browsing catalog cards does not alter the cart');
  dom.window.close();
 }
 {const{dom,d,w}=await setup('/product/retatrutide');
  assert.equal(d.querySelector('h1').textContent,'Retatrutide');
  assert.doesNotMatch(d.querySelector('.ap-detail-copy').textContent,/PU-1 RT/);
  assert.equal(d.querySelector('[data-pure-campaign-countdown]').dataset.campaignProduct,'retatrutide:10mg');
  const paths=[...d.querySelectorAll('.nl-product-saving-card')];
  assert.equal(paths.length,2);
  assert.match(paths[0].getAttribute('href'),/^\/subscribe-and-save\?product=/);
  assert.match(paths[0].textContent,/Subscribe & Save/i);
  assert.match(paths[1].textContent,/Save up to 60%/);
  assert.match(paths[1].getAttribute('href'),/^\/bulk-orders\?product=/);
  assert.equal(d.querySelector('[data-bundle-quantity]'),null);
  assert.equal(d.querySelector('#ap-detail-quantity').value,'1');d.querySelector('[data-action="detail-add"]').click();assert.equal(w.AltaStore.cart[0].qty,1);const options=d.querySelectorAll('[data-action="detail-size"]');options[1].click();assert.equal(d.querySelector('.ax-field-name span').textContent,options[1].dataset.size);dom.window.close();}
 {const{dom,d,w}=await setup('/bulk-orders');
  assert.equal(d.querySelector('.vol-count'),null);assert.equal(d.querySelector('#ap-bulk-count'),null);
  const benefits=[...d.querySelectorAll('.vol-benefit')];
  assert.deepEqual(benefits.map(benefit=>benefit.querySelector('.vol-benefit-rate').textContent),['50%','60%']);
  assert.deepEqual(benefits.map(benefit=>benefit.querySelector('.vol-benefit-copy').textContent),['Off every unit at 10+','Off every unit at 50+']);
  const hero=d.querySelector('.vol-hero');
  assert.equal(hero.querySelector('.volume-label').textContent,'PURE / BULK ORDERS');
  assert.equal(hero.querySelector('h1').textContent,'VOLUME ORDERS.');
  assert.match(hero.textContent,/U.S. bulk orders include free 2-day express delivery after dispatch/);
  assert.equal(hero.querySelector('.volume-enter').getAttribute('href'),'#ap-bulk-catalog');
  assert.deepEqual([...d.querySelectorAll('[data-action="bulk-category"]')].map(button=>button.textContent),['All Products','Peptides','Mist Applicators','Supplies']);
  const category=d.querySelector('[data-action="bulk-category"][data-group="Supplies"]');category.click();
  assert.equal(category.getAttribute('aria-pressed'),'true');
  const supplies=[...d.querySelectorAll('.vol-product')];assert.ok(supplies.length>0);
  assert.ok(supplies.every(card=>w.AltaStore.categoryOf(w.AltaStore.catalog.find(p=>p.id===card.dataset.bulkProduct))==='Supplies'));
  d.querySelector('[data-action="bulk-category"][data-group="All"]').click();
  const qty=d.querySelector('#ap-bulk-rows [data-bulk-id]');
  const product=w.AltaStore.product(qty.dataset.bulkId);
  const variant=product.variants.find(v=>v.size===qty.dataset.bulkSize);
  const card=qty.closest('article');
  const selectedPrice=()=>card.querySelector('.vol-sizes [aria-pressed="true"] .vol-prices strong').textContent;
  const subtotal=()=>d.querySelector('.vol-estimate-total strong').textContent;
  const money=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value);
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').disabled,true);
  for(const row of card.querySelectorAll('.vol-sizes button')){
   const retail=product.variants.find(v=>v.size===row.dataset.size).price;
   assert.equal(row.querySelector('del').textContent,money(retail));
   assert.equal(row.querySelector('strong').textContent,money(retail/2)+' / unit');
  }
  const preview=selectedPrice();
  qty.value='1';qty.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(subtotal(),money(variant.price));
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').disabled,true,'one unit is below the bulk minimum');
  assert.equal(selectedPrice(),preview);
  assert.equal(d.querySelector('.vol-tier-savings'),null);
  qty.value='10';qty.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(subtotal(),money(variant.price*10),'larger quantities retain the same catalog unit price');
  assert.equal(w.AltaStore.read('ap-bulk-draft-v2',[])[0].qty,10,'the draft contains exactly the selected units');
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').textContent,'Checkout · '+money(variant.price*5));
  assert.equal(d.querySelector('[data-bulk-threshold="10"]').dataset.tierActive,'true');
  assert.equal(selectedPrice(),preview,'adding the minimum matches the advertised unit price');
  qty.value='50';qty.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(d.querySelector('[data-bulk-threshold="50"]').dataset.tierActive,'true');
  assert.equal(selectedPrice(),money(variant.price*.4)+' / unit');
  assert.equal(card.querySelector('.vol-sizes [aria-pressed="true"] del').textContent,money(variant.price));
  assert.match(card.querySelector('[data-bulk-photo-discount]').textContent,/60% off/);
  qty.value='9';qty.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(d.querySelector('[data-bulk-threshold][data-tier-active="true"]'),null);
  assert.equal(selectedPrice(),preview);
  assert.equal(w.AltaStore.cart.length,0);
  assertCurrentView(d,'/bulk-orders after quantity changes');
  dom.window.close();
 }
 // Exercise native support owners both before publication and on the final documents.
 function serviceDocument(slug){
  const source=read('public-build/'+slug+'.html');
  return new JSDOM(metadataPhase==='published'?source:require('../scripts/atlas-support.cjs').renderSupportPage(source,slug,require('../lib/public-site-facts.json')));
 }
 {
  const dom=serviceDocument('track-order'),main=dom.window.document.querySelector('main');
  const vercel=require('../vercel.json'),form=main.querySelector('#ap-track-order-form');
  assert.equal(vercel.rewrites.find(rule=>rule.source==='/track-order')?.destination,'/track-order.html');
  assert.equal(vercel.redirects.some(rule=>rule.source==='/track-order'),false);
  assert.ok(form.querySelector('input[name="order_number"][required]'));
  assert.ok(form.querySelector('input[name="email"][type="email"][required]'));
  assert.ok(form.querySelector('[role=status]'));
  assert.ok(main.querySelector('a[href="/account/purchases"]'));
  assert.match(main.textContent,/sent to the email used at checkout/i);
  assert.ok(main.querySelector('a[href="/contact"]'));dom.window.close();
  const help=serviceDocument('contact');
  assert.ok(help.window.document.querySelector('main a[href="/track-order"]'));
  assert.ok(help.window.document.querySelector('main form[data-inquiry-type=contact] [name=consent][required]'));
  help.window.close();
 }
 {
  const dom=serviceDocument('coas'),d=dom.window.document,archive=d.querySelector('main [data-atlas-archive]');
  assert.ok(archive);
  assert.ok(archive.querySelector('form[action="/coas/search"][method=get]'));
  for(const key of ['q','product','size','lab','supplier','lot','date'])assert.ok(archive.querySelector('label [name='+key+']'));
  assert.equal(archive.querySelectorAll('.mt-report').length,20);
  const reports=require('../data/supplier-coas.json').reports;
  for(const row of archive.querySelectorAll('.mt-report')){
   const id=row.querySelector('[data-preview-report]').dataset.previewReport,report=reports.find(r=>r.id===id);
   assert.equal(row.querySelector('summary strong').textContent,report.product+' · '+report.size);
   assert.equal(row.querySelector('.mt-summary-lab').textContent,report.lab_name);
   const originals=[...row.querySelectorAll('[data-label=Report] a')];
   assert.deepEqual(originals.map(a=>a.href),report.document_pages||[report.document_url]);
   assert.ok(originals.every(a=>a.target==='_blank'&&a.rel.includes('noopener')));
  }
  assert.match(archive.textContent,/Supplier reports identify the submitted sample/);
  assert.ok(archive.querySelector('.pc-guide a[href="/contact"]'));
  dom.window.close();
 }
 {
  const dom=serviceDocument('partner-program'),d=dom.window.document;
  assert.equal(d.querySelector('main h1').textContent,'Partner with PURE.');
  assert.deepEqual([...d.querySelectorAll('.as-partner-ledger article strong')].map(x=>x.textContent),['40%','10%']);
  assert.ok(d.querySelector('.as-partner-cta a[href="/account/partner"]'));
  assert.ok(d.querySelector('.as-partner-cta a[href="/partner-terms.html"]'));
  assert.equal(d.querySelectorAll('.as-partner-steps article').length,4);
  const rawPage=new JSDOM(read('public-build/partner-program.html'));
  const raw=rawPage.window.document;
  assert.equal(raw.title,d.title);
  assert.equal(raw.querySelector('link[rel="canonical"]').href,'https://getpurelabs.com/partner-program');
  assert.equal(raw.querySelector('meta[property="og:url"]').content,raw.querySelector('link[rel="canonical"]').href);
  assert.equal(raw.querySelector('meta[property="og:description"]').content,expectedMetadata.partnerDescription,metadataPhase+' partner description');
  assert.equal(raw.querySelector('meta[name="description"]').content,raw.querySelector('meta[property="og:description"]').content);
  const partnerMain=d.querySelector('main');
  assert.equal(partnerMain.id,'atlas-service','legacy #ap-main router has no ownership of this content');
  if(metadataPhase==='published') assert.equal(raw.querySelector('main').innerHTML,partnerMain.innerHTML);
  assert.match(raw.querySelector('main').textContent,/20% off[\s\S]*at least \$100 USD in merchandise after discounts/);
  assert.match(raw.querySelector('main').textContent,/first day of the following month.*eligible balance reaches \$100 USD/);
  assert.match(raw.querySelector('main').textContent,/recorded chargebacks reverse/);
  assert.match(raw.querySelector('main').textContent,/first valid referral link is remembered for 30 days/);
  assert.match(read('public-build/sitemap.xml'),/<loc>https:\/\/getpurelabs\.com\/partner-program<\/loc>/);
  assert.doesNotMatch(read('public-build/robots.txt'),/Disallow: \/(?:partner|$)/m);
  const termsPage=new JSDOM(read('public-build/partner-terms.html'));
  const policy=termsPage.window.document;
  assert.equal(policy.querySelector('link[rel="canonical"]').href,expectedMetadata.termsCanonical,metadataPhase+' partner terms canonical');
  assert.equal(policy.querySelector('meta[property="og:url"]').content,policy.querySelector('link[rel="canonical"]').href);
  assert.match(policy.querySelector('main').textContent,/discounted merchandise subtotal must be at least \$100 USD/i);
  rawPage.window.close();termsPage.window.close();
  dom.window.close();
 }
 console.log('PASS: built reference pages, retired view removal, product size changes, regular quantities/prices, search/category filters, isolated bulk order and '+metadataPhase+' metadata.');
})().catch(e=>{console.error(e);process.exitCode=1;});
