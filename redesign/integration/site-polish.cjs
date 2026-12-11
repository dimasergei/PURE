'use strict';

// The former geographic marketing routes remain recoverable, but no longer
// participate in the public index. Keep policies, source evidence, currency
// display, shipping eligibility and authenticated/order-related state intact.
const archivedGeography=route=>/^\/(?:local|locations|delivery|service-directory|buying-in-canada|ca\/product|fr\/(?:guide-achat-canada|livraison))(?:\/|$)/.test(route);
const origin='https://getpurelabs.com';
function pathOf(href){try{const u=new URL(href,origin);return u.origin===origin?u.pathname.replace(/\/$/,'')||'/':'';}catch{return '';}}
const labels=[['/shop','Products'],['/coas','Testing'],['/research-documentation','Resources'],['/shipping-policy','Shipping'],['/volume-pricing','Volume Pricing']];
// Reuse the approved PURE mark; the compact LABS line is a brand treatment,
// not a new identity. The menu points only to existing destinations.
const mobileLinks=[['/shop','Research Compounds'],['/subscribe-and-save','Research Panels'],['/volume-pricing','Volume Pricing'],['/coas','COAs'],['/contact','Contact'],['/my-account','Account'],['/cart','Cart']];
function stackBrand(brand){
 if(!brand||brand.querySelector('.pure-brand-lockup'))return;
 const wordmark=brand.querySelector('.pure-wordmark,img');
 if(!wordmark)return;
 const lockup=brand.ownerDocument.createElement('span');
 lockup.className='pure-brand-lockup';
 wordmark.replaceWith(lockup);lockup.append(wordmark);
 const sub=brand.ownerDocument.createElement('small');sub.className='pure-brand-subline';sub.textContent='LABS';
 lockup.append(sub);
 for(const old of brand.querySelectorAll('.labs-wordmark,small:not(.pure-brand-subline)'))old.remove();
 brand.setAttribute('aria-label','PURE Labs home');
}
function headerPolish(document,route) {
 const headers=[...document.querySelectorAll('header[data-pure-site-header],header.ap-header-compact')];
 for(const sheet of document.querySelectorAll('#ap-mobile-menu,#pure-site-mobile-menu'))sheet.remove();
 for(const header of headers){
  header.dataset.pureNavigation='compact-mobile';
  const row=header.querySelector('.pure-site-header-row,.ap-header-main');
  if(!row)continue;
  const brand=row.querySelector('.pure-site-brand,.ap-brand');
  if(brand){row.prepend(brand);stackBrand(brand);}
  for(const button of header.querySelectorAll('.pure-site-menu-toggle,.ap-menu-toggle,[aria-controls="pure-site-mobile-menu"],[aria-controls="ap-mobile-menu"]'))button.remove();
  header.querySelector('.pure-site-shop-all')?.remove();
  const nav=header.querySelector('#pure-site-nav,#ap-nav');
  if(!nav)continue;
  const old=[...nav.children];
  const next=[];
  for(const [href,label] of labels){
   let child=old.find(node=>pathOf((node.matches('a')?node:node.querySelector(':scope > a'))?.getAttribute('href'))===href);
   if(!child){child=document.createElement('a');child.href=href;}
   const a=child.matches('a')?child:child.querySelector(':scope > a');
   a.textContent=label;
   if(pathOf(a.getAttribute('href'))===route)a.setAttribute('aria-current','page');
   else if(a.getAttribute('aria-current')==='page')a.removeAttribute('aria-current');
   next.push(child);
  }
  nav.replaceChildren(...next);
  const resource=nav.querySelector('#pure-site-resource-menu .pure-site-mega-grid > div');
  if(resource&&!resource.querySelector('a[href="/contact"]')){
   const contact=document.createElement('a');contact.href='/contact';contact.textContent='Contact';resource.append(contact);
  }
  const native=nav.id==='ap-nav',id=native?'ap-mobile-menu':'pure-site-mobile-menu';
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.className=(native?'ap-icon ap-menu-toggle':'pure-site-icon pure-site-menu-toggle')+' pure-simple-menu-toggle';
  toggle.setAttribute('aria-controls',id);toggle.setAttribute('aria-haspopup','dialog');
  toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Open navigation');
  toggle.innerHTML='<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 8h16M4 16h16"/></svg>';
  if(brand)brand.after(toggle);else row.prepend(toggle);
  const sheet=document.createElement('dialog');sheet.id=id;sheet.className='pure-shop-sheet pure-simple-menu';
  sheet.dataset.pureSimpleMenu='';sheet.setAttribute('aria-label','Navigation');
  const head=document.createElement('div');head.className='pure-shop-sheet-head';
  const close=document.createElement('button');close.type='button';close.dataset.mobileMenuClose='';close.setAttribute('aria-label','Close navigation');close.autofocus=true;
  close.innerHTML='<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m5 5 14 14M5 19 19 5"/></svg>';
  head.append(close);
  const mark=document.createElement('div');mark.className='pure-simple-menu-brand';
  mark.setAttribute('aria-hidden','true');mark.innerHTML=brand?.innerHTML||'<span class="pure-brand-lockup">PURE<small class="pure-brand-subline">LABS</small></span>';
  head.append(mark);
  const scroll=document.createElement('div');scroll.className='pure-shop-sheet-scroll';
  const menu=document.createElement('nav');menu.className='pure-simple-menu-links';menu.setAttribute('aria-label','Mobile navigation');
  mobileLinks.forEach(([href,label],i)=>{
   const link=document.createElement('a');link.href=href;link.textContent=label;
   if(i>=5)link.className='pure-simple-menu-secondary';
   if(href===route)link.setAttribute('aria-current','page');
   menu.append(link);
  });
  scroll.append(menu);sheet.append(head,scroll);header.append(sheet);
 }
 // The social landing intentionally has no site header. Match its brand
 // treatment without changing its standalone content or destinations.
 const standalone=document.querySelector('.start-brand');
 if(standalone)stackBrand(standalone);
}
function geographicPolish(document,route){
 // Navigation and editorial discovery only; don't strip genuine location,
 // origin, customs or legal facts out of policy and scientific documents.
 const shared=document.querySelectorAll('header a[href],footer a[href],.pure-site-announcement a[href],.pure-market-guides a[href],main nav[aria-label="Ordering from PURE"] a[href]');
 for(const a of shared){
  const target=pathOf(a.getAttribute('href'));
  if(archivedGeography(target)&&!a.hasAttribute('data-market-offer'))a.remove();
 }
 for(const a of document.querySelectorAll('.pure-site-announcement a[href="/shipping-policy"]')){
  if(/Shipping to the United States and Canada/i.test(a.textContent)){
   a.textContent='Shipping information';
  }
 }
 const heading=document.querySelector('#pure-home-canada-title');
 if(heading&&/Waterloo/i.test(heading.textContent))heading.textContent='Research materials and documentation.';
 if(route==='/'){
  const title=document.querySelector('head title');
  if(title)title.textContent=title.textContent.replace(/\s+(?:in|from)\s+Waterloo(?:, Ontario)?/gi,'');
  const description=document.querySelector('meta[name="description"]');
  if(description)description.content=description.content.replace(/\s+(?:in|from)\s+Waterloo(?:, Ontario)?/gi,'');
 }
}
// A single set of public footer links; keep functional settings and historic
// bookmark targets, but do not add any new commercial or legal behavior.
const footerGroups=[
 ['Library',[['/shop','Research compounds'],['/coas','Certificates'],['/subscribe-and-save','Research Panels'],['/volume-pricing','Volume pricing']]],
 ['Support',[['/contact','Contact'],['/faq','FAQ'],['/shipping-policy','Shipping'],['/refund-policy','Returns and refunds']]],
 ['Legal',[['/privacy-policy','Privacy policy'],['/terms-and-conditions','Terms of service'],['/medical-disclaimer','Disclaimer'],['/research-use-policy','Research use only'],['/privacy-policy#privacy-rights','Do Not Sell or Share My Personal Information']]]
];
function footerPolish(document,route){
 if(route==='/privacy-policy'){
  const rights=[...document.querySelectorAll('main h2,main h3')].find(node=>/^\s*(?:05\.\s*)?Your Rights\s*$/i.test(node.textContent));
  if(!rights)throw Error('Privacy rights section missing');
  rights.id='privacy-rights';
 }
 const footer=document.querySelector('body > footer.ap-footer,body > footer.pure-site-footer,body > footer.footer');
 if(!footer)return;
 const bookmarks=[...footer.querySelectorAll('span[id][aria-hidden="true"]')];
 const currency=[...footer.querySelectorAll('.pure-currency-control')].filter(node=>node.querySelector('[data-currency-select]'));
 if(currency.length){
  let utility=document.querySelector('[data-pure-prefooter-utilities]');
  if(!utility){utility=document.createElement('div');utility.dataset.purePrefooterUtilities='';footer.before(utility);}
  utility.append(...currency);
 }
 const wrapper=document.createElement('div');wrapper.className='pure-compact-footer-inner';
 for(const [heading,links] of footerGroups){
  const section=document.createElement('section');section.className='pure-compact-footer-section';
  const title=document.createElement('h2');title.textContent=heading;section.append(title);
  for(const [href,label] of links){
   const a=document.createElement('a');a.href=href;a.textContent=label;section.append(a);
  }
  wrapper.append(section);
 }
 const legal=document.createElement('p');legal.className='pure-compact-footer-note';legal.textContent='Laboratory research only. Not for human or animal use.';
 footer.replaceChildren(...bookmarks,wrapper,legal);
 footer.classList.add('pure-compact-footer');
}

function applySitePolish(document,route){
 document.documentElement.dataset.pureUi='mobile-first';
 headerPolish(document,route);
 geographicPolish(document,route);
 footerPolish(document,route);
 // Remove legacy promotional shortcuts from archived and current route templates.
 document.querySelectorAll('.pure-floating-shop,.spin-save-shortcut,[data-spin-shortcut]').forEach(node=>node.remove());
}
module.exports={applySitePolish,archivedGeography,headerPolish,geographicPolish,footerPolish,footerGroups,mobileLinks};
