'use strict';

// The former geographic marketing routes remain recoverable, but no longer
// participate in the public index. Keep policies, source evidence, currency
// display, shipping eligibility and authenticated/order-related state intact.
const archivedGeography=route=>/^\/(?:local|locations|delivery|service-directory|buying-in-canada|ca\/product|fr\/(?:guide-achat-canada|livraison))(?:\/|$)/.test(route);
const origin='https://getpurelabs.com';
function pathOf(href){try{const u=new URL(href,origin);return u.origin===origin?u.pathname.replace(/\/$/,'')||'/':'';}catch{return '';}}
const labels=[['/shop','Research Compounds'],['/subscribe-and-save','Research Panels'],['/volume-pricing','Volume Pricing'],['/coas','COAs'],['/contact','Contact']];
// Reuse the approved PURE mark; the compact LABS line is a brand treatment,
// not a new identity. The menu points only to existing destinations.
const mobileLinks=[['/shop','Research Compounds'],['/subscribe-and-save','Research Panels'],['/volume-pricing','Volume Pricing'],['/coas','COAs'],['/contact','Contact'],['/my-account','Account'],['/cart','Cart']];
function stackBrand(brand){
 if(!brand)return;
 const existing=brand.querySelector('.pure-brand-lockup');
 if(existing){brand.replaceChildren(existing);brand.setAttribute('aria-label','PURE Labs home');return;}
 const wordmark=brand.querySelector('.pure-wordmark,img');
 if(!wordmark)return;
 const lockup=brand.ownerDocument.createElement('span');
 lockup.className='pure-brand-lockup';
 lockup.append(wordmark);
 const sub=brand.ownerDocument.createElement('small');sub.className='pure-brand-subline';sub.textContent='LABS';
 lockup.append(sub);
 // The wordmark stands alone: no separate bars, symbol or decorative SVG.
 brand.replaceChildren(lockup);
 brand.setAttribute('aria-label','PURE Labs home');
}
function headerPolish(document,route) {
 const headers=[...document.querySelectorAll('header[data-pure-site-header],header.ap-header-compact')];
 for(const sheet of document.querySelectorAll('#ap-mobile-menu,#pure-site-mobile-menu'))sheet.remove();
 for(const header of headers){
  header.dataset.pureNavigation='compact-mobile';
  const banner=document.querySelector('body > .ap-announcement,body > .pure-site-announcement');
  if(banner && banner!==header.nextElementSibling)header.after(banner);
  const row=header.querySelector('.pure-site-header-row,.ap-header-main');
  if(!row)continue;
  const brand=row.querySelector('.pure-site-brand,.ap-brand');
  if(brand){row.prepend(brand);stackBrand(brand);}
  for(const button of header.querySelectorAll('.pure-site-menu-toggle,.ap-menu-toggle,[aria-controls="pure-site-mobile-menu"],[aria-controls="ap-mobile-menu"]'))button.remove();
  header.querySelector('.pure-site-shop-all')?.remove();
  const nav=header.querySelector('#pure-site-nav,#ap-nav');
  if(!nav)continue;
  // Never retain a legacy nav-group, disclosure arrow or 60% badge.
  // Every route gets the same five direct links.
  const next=labels.map(([href,label])=>{
   const link=document.createElement('a');
   link.href=href;
   link.append(document.createTextNode(label));
   if(href==='/subscribe-and-save'||href==='/volume-pricing'){
    link.classList.add('pure-nav-featured');
    link.setAttribute('aria-label',label+', new');
    const badge=document.createElement('span');
    badge.className='pure-nav-new';badge.textContent='NEW';badge.setAttribute('aria-hidden','true');
    link.append(badge);
   }
   if(route===href)link.setAttribute('aria-current','page');
   else if(href==='/shop' && /^\/(?:shop(?:\/|$)|product\/|collections\/|skin-research(?:\/|$))/.test(route))link.setAttribute('aria-current','location');
   return link;
  });
  nav.replaceChildren(...next);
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
   if(href==='/subscribe-and-save'||href==='/volume-pricing'){
    link.classList.add('pure-nav-featured');link.setAttribute('aria-label',label+', new');
    const badge=document.createElement('span');badge.className='pure-nav-new';
    badge.textContent='NEW';badge.setAttribute('aria-hidden','true');link.append(badge);
   }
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
 if(route==='/')document.querySelectorAll('.pure-home-canada').forEach(node=>node.remove());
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
 let utility=document.querySelector('[data-pure-prefooter-utilities]');
 if(currency.length){if(!utility){utility=document.createElement('div');utility.dataset.purePrefooterUtilities='';}utility.append(...currency);}
 const intro=document.createElement('div');intro.className='pure-compact-footer-intro';
 const headerBrand=document.querySelector('header[data-pure-navigation] :is(.pure-site-brand,.ap-brand)');
 const brand=headerBrand?headerBrand.cloneNode(true):document.createElement('a');
 if(!headerBrand){brand.href='/';brand.textContent='PURE Labs';}
 brand.classList.add('pure-footer-brand');brand.setAttribute('aria-label','PURE Labs home');intro.append(brand);
 const copy=document.createElement('p');copy.textContent='Research compounds and supplier laboratory documentation.';intro.append(copy);
 const certificates=document.createElement('a');certificates.className='pure-footer-coa';certificates.href='/coas';certificates.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg><span>Certificates of analysis</span>';intro.append(certificates);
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
 footer.replaceChildren(...bookmarks,intro,wrapper,...(utility?[utility]:[]),legal);
 footer.classList.add('pure-compact-footer');
}

// Keep all product records and their real size/stock controls. Simplify the
// published catalog layout around the existing search, sort and cart bridge.
function catalogPolish(document,route){
 if(route!=='/shop')return;
 const main=document.querySelector('main'),grid=document.getElementById('catalog-results'),search=document.getElementById('catalog-search'),sort=document.getElementById('catalog-sort');
 if(!main||!grid||!search||!sort)return;
 const cards=[...grid.querySelectorAll('[data-shop-card]')];
 if(!cards.length)throw Error('Cannot publish an empty research library');
 const count=document.getElementById('catalog-count'),empty=document.getElementById('catalog-empty');
 const title=main.querySelector('h1')||document.createElement('h1');
 title.textContent='Research compounds';title.id='page-title';title.tabIndex=-1;
 const intro=document.createElement('section');intro.className='pure-library-intro';intro.append(title);
 const toolbar=document.createElement('div');toolbar.className='shop-toolbar pure-library-toolbar';
 const searchLabel=search.closest('label')||document.createElement('label');searchLabel.className='shop-search';search.placeholder='Search compounds';search.setAttribute('aria-label','Search compounds');searchLabel.append(search);
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.innerHTML='<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15.5 15.5 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';searchLabel.prepend(icon);
 const sortLabel=sort.closest('label')||document.createElement('label');sortLabel.className='shop-sort';sort.setAttribute('aria-label','Sort compounds');sortLabel.append(sort);const defaultOption=sort.querySelector('option[value="default"]');if(defaultOption)defaultOption.textContent='Most popular';
 toolbar.append(searchLabel,sortLabel);
 grid.replaceChildren(...cards);grid.classList.add('product-grid','shop-grid','pure-library-grid');
 for(const card of cards){
  card.querySelectorAll('.product-type,.pure-review-summary,.card-size,.card-stock').forEach(node=>node.remove());
  card.classList.add('pure-minimal-card');card.dataset.pureMinimalCard='';
  const description=card.querySelector('.card-desc');if(description)description.hidden=true;
  const button=card.querySelector('[data-quick-add]');if(button&&button.textContent.trim()==='+')button.textContent='Add';
 }
 if(count){count.className='commerce-sr';count.setAttribute('role','status');}
 if(empty)empty.textContent='No matching compounds. Try another search.';
 main.classList.add('pure-minimal-library');main.replaceChildren(intro,toolbar,...(count?[count]:[]),grid,...(empty?[empty]:[]));
}
function productPolish(document,route){
 if(!/^\/(?:ca\/)?product\//.test(route))return;
 const detail=document.querySelector('[data-detail-product]'),copy=detail?.querySelector('.detail-copy');
 if(!copy)return;
 detail.classList.add('pure-minimal-detail');
 const title=copy.querySelector('#page-title'),field=copy.querySelector('#detail-size')?.closest('label'),picker=copy.querySelector('.size-picker');
 const price=copy.querySelector('#detail-price'),currency=copy.querySelector('.retail-currency'),add=copy.querySelector('.shop-add-row');
 const legal=copy.querySelector('.intended-use'),blurb=copy.querySelector('.detail-blurb'),availability=copy.querySelector('[data-variant-availability]'),facts=copy.querySelector('.purchase-facts'),bulk=copy.querySelector('[data-detail-bulk]'),feedback=copy.querySelector('[data-cart-feedback]'),note=copy.querySelector('.pure-purchase-note'),rating=copy.querySelector('[data-product-rating]');
 copy.querySelector('.product-type')?.remove();
 const notice=document.createElement('p');notice.className='pure-detail-use';notice.textContent='Research use only';
 if(title)title.after(notice);
 const qtyLabel=document.createElement('span');qtyLabel.className='pure-detail-quantity-label';qtyLabel.textContent='Quantity';
 if(add)add.prepend(qtyLabel);
 // Keep all functional controls and disclosures, with the purchase action
 // before secondary links, bulk estimates and longer product information.
 for(const node of [field,picker,price,currency,add,feedback,availability,facts,note,blurb,bulk,legal,rating])if(node)copy.append(node);
 const info=document.querySelector('.shop-product-info');
 if(info){
  info.dataset.pureLinearInfo='';
  info.querySelector('.detail-tabs')?.remove();
  for(const panel of info.querySelectorAll('[role="tabpanel"]')){
   panel.hidden=false;panel.removeAttribute('role');panel.removeAttribute('aria-labelledby');panel.removeAttribute('tabindex');
  }
  const overview=info.querySelector('#panel-overview');if(overview){const heading=overview.querySelector(':scope > h2');if(heading)heading.textContent='Compound information';}
 }
 const related=document.querySelector('.shop-related');
 if(related){const heading=related.querySelector('.shop-section-head h2');if(heading)heading.textContent='Related research compounds';const link=related.querySelector('.shop-section-head a');if(link){link.href='/shop';link.textContent='View all';}}
}
function applySitePolish(document,route){
 document.documentElement.dataset.pureUi='mobile-first';
 headerPolish(document,route);
 geographicPolish(document,route);
 catalogPolish(document,route);
 productPolish(document,route);
 footerPolish(document,route);
 // Remove legacy promotional shortcuts from archived and current route templates.
 document.querySelectorAll('.pure-floating-shop,.spin-save-shortcut,[data-spin-shortcut]').forEach(node=>node.remove());
}
module.exports={applySitePolish,archivedGeography,headerPolish,geographicPolish,footerPolish,footerGroups,mobileLinks,catalogPolish,productPolish};
