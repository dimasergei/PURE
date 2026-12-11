'use strict';

// The former geographic marketing routes remain recoverable, but no longer
// participate in the public index. Keep policies, source evidence, currency
// display, shipping eligibility and authenticated/order-related state intact.
const archivedGeography=route=>/^\/(?:local|locations|delivery|service-directory|buying-in-canada|ca\/product|fr\/(?:guide-achat-canada|livraison))(?:\/|$)/.test(route);
const origin='https://getpurelabs.com';
function pathOf(href){try{const u=new URL(href,origin);return u.origin===origin?u.pathname.replace(/\/$/,'')||'/':'';}catch{return '';}}
const labels=[['/shop','Products'],['/coas','Testing'],['/research-documentation','Resources'],['/shipping-policy','Shipping'],['/volume-pricing','Volume Pricing']];
function headerPolish(document,route) {
 const headers=[...document.querySelectorAll('header[data-pure-site-header],header.ap-header-compact')];
 for(const header of headers){
  header.dataset.pureNavigation='centered-visible';
  const row=header.querySelector('.pure-site-header-row,.ap-header-main');
  if(!row)continue;
  const brand=row.querySelector('.pure-site-brand,.ap-brand');
  if(brand){
   row.prepend(brand);
   brand.querySelector('.labs-wordmark')?.remove();
   brand.querySelector('small')?.remove();
  }
  for(const button of header.querySelectorAll('.pure-site-menu-toggle,.ap-menu-toggle,[aria-controls="pure-site-mobile-menu"],[aria-controls="ap-mobile-menu"]'))button.remove();
  for(const sheet of header.querySelectorAll('dialog.pure-shop-sheet'))sheet.remove();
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
  // Preserve access to the removed secondary top-level links via the
  // existing Resources disclosure and footer, without a hamburger or drawer.
  const resource=nav.querySelector('#pure-site-resource-menu .pure-site-mega-grid > div');
  if(resource&&!resource.querySelector('a[href="/contact"]')){
   const contact=document.createElement('a');contact.href='/contact';contact.textContent='Contact';resource.append(contact);
  }
  // The top-level categories and account/search/cart retain their existing
  // handlers and destination URLs.
 }
 for(const sheet of document.querySelectorAll('#ap-mobile-menu,#pure-site-mobile-menu'))sheet.remove();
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
function applySitePolish(document,route){
 document.documentElement.dataset.pureUi='mobile-first';
 headerPolish(document,route);
 geographicPolish(document,route);
}
module.exports={applySitePolish,archivedGeography,headerPolish,geographicPolish};
