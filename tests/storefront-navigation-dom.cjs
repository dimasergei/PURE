'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const primary=[['Peptides','/#catalog'],['Testing','/coas'],['Bulk Orders','/#bulk-orders'],['Subscribe & Save','/#subscribe'],['Partner','/#partner'],['Contact Us','/#contact']];
const accounts=[['Overview','/my-account'],['Orders','/account/purchases'],['Track','/account/purchases?view=tracking'],['Profile','/account/profile']];
const entries=root=>[...root.querySelectorAll('a')].map(a=>[a.textContent.trim(),new URL(a.getAttribute('href'),'https://getpurelabs.com/').href]);
const expectedPrimary=primary.map(([name,href])=>[name,'https://getpurelabs.com'+href]);
const expectedAccounts=accounts.map(([name,href])=>[name,'https://getpurelabs.com'+href]);

// Exercise generated pages and deployed clients without loading remote resources.
function fixture(file,{hover=true}={}){
 const errors=[],scrolled=[],mediaListeners=new Map(),virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM(read('public-build/'+file),{url:'https://getpurelabs.com/'+(file==='index.html'?'':file),runScripts:'outside-only',virtualConsole});
 const w=dom.window,d=w.document;
 let hoverCapable=hover;
 w.matchMedia=query=>({matches:query.includes('prefers-reduced-motion')?true:query.includes('hover: hover')?hoverCapable:false,
  addEventListener(type,listener){if(type==='change')mediaListeners.set(query,listener);},removeEventListener(){}});
 w.requestAnimationFrame=callback=>{callback(0);return 1;};
 w.ResizeObserver=class{observe(){}disconnect(){}};
 w.IntersectionObserver=class{observe(){}unobserve(){}disconnect(){}};
 w.HTMLElement.prototype.scrollIntoView=function(options){scrolled.push({id:this.id,options});};
 w.HTMLMediaElement.prototype.pause=function(){};
 w.HTMLMediaElement.prototype.play=()=>Promise.resolve();
 w.HTMLMediaElement.prototype.load=function(){};
 w.eval(read('public-build/storefront-navigation.js'));
 w.eval(read('public-build/obsidian/page.js'));
 return {w,d,scrolled,mediaListeners,setHover(value){hoverCapable=value;},close(){dom.window.close();assert.deepEqual(errors,[],file+' has no client errors');}};
}

const pages=['index.html','account.html','shop.html','coas.html','contact.html','partner-program.html','track-order.html','memberships.html','research-builder.html','membership-terms.html','subscribe-and-save.html','research-use-policy.html','product/bpc-157.html','local.html'];
for(const file of pages){
 const page=new JSDOM(read('public-build/'+file)),d=page.window.document;
 try{
  if(file==='index.html'){
   const viewport=d.head.querySelector('meta[name="viewport"]'),preloads=[...d.head.querySelectorAll('link[rel="preload"][as="image"]')];
   assert.equal(preloads.length,2);
   assert.equal(viewport.nextElementSibling,preloads[0],'Set the device viewport before evaluating the first hero preload');
   assert.equal(preloads[0].nextElementSibling,preloads[1],'Keep both responsive hero preloads together');
  }
  const header=d.querySelector('#ob-header');assert.ok(header,file+' has the current shared header');
  assert.equal(d.querySelectorAll('#ob-header').length,1,file);
  assert.equal(header.querySelectorAll('.ob-nav').length,1,file);
  assert.deepEqual(entries(header.querySelector('.ob-nav')),expectedPrimary,file+' desktop destinations');
  assert.deepEqual(entries(header.querySelector('#ob-menu-panel nav')),expectedPrimary,file+' mobile destinations');
  assert.deepEqual(entries(header.querySelector('#ap-account-menu')),expectedAccounts,file+' account destinations');
  assert.equal(d.querySelector('#ap-nav,#ap-more-menu,#ap-mobile-menu'),null,file+' contains no retired menu');
  const search=header.querySelector('.ob-header-actions > [aria-controls="ap-search-dialog"]');
  assert.equal(search.getAttribute('aria-label'),'Search',file);
  assert.ok(search.nextElementSibling.matches('.ob-account'),file+' search precedes account');
  assert.equal(d.querySelectorAll('#ap-search-dialog').length,1,file+' shares one search dialog');
  assert.equal(header.querySelector('.ob-menu').getAttribute('aria-controls'),'ob-menu-panel',file);
  assert.equal(header.querySelector('.ob-account-trigger').getAttribute('aria-controls'),'ap-account-menu',file);
  assert.equal(header.querySelector('#ob-menu-panel').hidden,true,file);
  assert.equal(header.querySelector('#ap-account-menu').hidden,true,file);
  assert.ok(d.querySelector('.obc-footer [data-currency-select]'),file+' retains the shared currency control');
  assert.equal(d.querySelectorAll('[data-currency-select]').length,1,file);
  const skip=d.querySelector('.ob-skip');assert.ok(d.querySelector(skip.getAttribute('href')),file+' skip destination exists');
  const scripts=[...d.scripts].map(script=>script.getAttribute('src'));
  const navIndex=scripts.findIndex(src=>src?.startsWith('/storefront-navigation.js'));
  assert.equal(scripts.filter(src=>src?.startsWith('/storefront-navigation.js')).length,1,file);
  assert.ok(navIndex>=0&&navIndex<scripts.findIndex(src=>src?.startsWith('/storefront-v2.js')),file+' account submenu handles Escape before commerce clients');
  assert.equal(scripts.filter(src=>src==='/obsidian/page.js').length,1,file);
 }finally{page.window.close();}
}

// Account disclosure: hover, touch-safe opening, keyboard traversal and Escape.
{
 const f=fixture('index.html'),{w,d}=f;
 try{
  const panel=d.querySelector('#ap-account-menu'),trigger=d.querySelector('.ob-account-trigger'),group=trigger.parentElement;
  const enter=pointerType=>{const event=new w.Event('pointerenter');Object.defineProperty(event,'pointerType',{value:pointerType});group.dispatchEvent(event);};
  enter('mouse');assert.equal(panel.hidden,false);assert.equal(trigger.getAttribute('aria-expanded'),'true');
  d.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));assert.equal(panel.hidden,true);
  enter('touch');assert.equal(panel.hidden,true,'Touch does not trigger hover opening');
  f.setHover(false);enter('mouse');assert.equal(panel.hidden,true,'Narrow/coarse-pointer navigation does not rely on hover');
  trigger.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));trigger.focus();
  trigger.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));assert.equal(panel.hidden,false,'Pointer click opens the account disclosure');
  trigger.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));assert.equal(d.activeElement.textContent,'Overview');
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));assert.equal(d.activeElement.textContent,'Profile');
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));assert.equal(d.activeElement.textContent,'Overview');
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}));assert.equal(d.activeElement.textContent,'Profile');
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));assert.equal(d.activeElement.textContent,'Overview');
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(panel.hidden,true);assert.equal(d.activeElement,trigger);
 }finally{f.close();}
}

// Mobile sections use an accessible disclosure with ordinary links. Account
// access remains a separate disclosure, and currency remains in the shared footer.
for(const file of ['index.html','account.html','shop.html','subscribe-and-save.html','research-use-policy.html','product/bpc-157.html','local.html']){
 const f=fixture(file,{hover:false}),{w,d}=f;
 try{
  const menu=d.querySelector('#ob-menu-panel'),toggle=d.querySelector('.ob-menu'),account=d.querySelector('.ob-account-trigger');
  toggle.focus();toggle.click();assert.equal(menu.hidden,false,file);assert.equal(toggle.getAttribute('aria-expanded'),'true',file);assert.equal(toggle.getAttribute('aria-label'),'Close menu',file);
  const first=menu.querySelector('a');first.focus();assert.equal(d.activeElement,first,file);
  const tab=new w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});first.dispatchEvent(tab);assert.equal(tab.defaultPrevented,false,file+' retains native link tabbing');
  first.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(menu.hidden,true,file);assert.equal(d.activeElement,toggle,file);assert.equal(toggle.getAttribute('aria-expanded'),'false',file);
  toggle.click();d.querySelector('main').dispatchEvent(new w.Event('pointerdown',{bubbles:true}));assert.equal(menu.hidden,true,file+' closes on an outside pointer');
  toggle.click();account.focus();assert.equal(menu.hidden,true,file+' closes when entering account navigation');
  account.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  toggle.click();f.mediaListeners.get('(min-width:768px)')({matches:true});assert.equal(menu.hidden,true,file+' closes at the desktop breakpoint');
  toggle.click();toggle.click();assert.equal(menu.hidden,true,file+' button toggles the disclosure closed');
  if(file==='index.html'){
   toggle.click();menu.querySelector('[data-ob-nav="catalog"]').click();assert.equal(menu.hidden,true);assert.equal(w.location.hash,'#catalog');assert.equal(d.activeElement.id,'catalog');
   assert.equal(f.scrolled.at(-1).id,'catalog');assert.equal(f.scrolled.at(-1).options.behavior,'instant','Reduced motion reaches the actual catalog without smooth scrolling');
  }
 }finally{f.close();}
}
assert.match(read('public-build/storefront-v2.js'),/coas:'Testing'/);
assert.doesNotMatch(read('public-build/storefront-v2.js'),/FIND YOUR FOCUS/);
console.log('PASS: generated shared navigation on 14 page families, account hover/pointer/keyboard access, mobile disclosures, focus restoration, and direct catalog navigation.');
