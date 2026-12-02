'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {archive} = require('../lib/public-catalog-view.cjs');

const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link = (url, title) => '<a class="as-link" href="'+escape(url)+'">'+escape(title)+' <span aria-hidden="true">↗</span></a>';
const mast = (section,title,summary) => '<header class="as-mast"><p class="as-label">'+section+'</p><h1>'+title+'</h1><p class="as-lead">'+summary+'</p></header>';
const support = (site) => '<address class="pure-business-contact as-contacts"><a href="mailto:'+escape(site.support.email)+'">'+escape(site.support.email)+'</a><a href="tel:+1'+site.company.phone.replace(/\D/g,'')+'">'+escape(site.company.phone)+'</a></address>';
const fallback = '<noscript><p><a href="mailto:support@getpurelabs.com">Email support@getpurelabs.com</a> for assistance with JavaScript turned off.</p></noscript>';
function contact(site){
  return mast('Customer service','Contact PURE.','Support for your order, documentation or research procurement.')+'<div class="as-service-grid"><aside class="as-rail"><h2>Direct contact</h2>'+support(site)+link('/track-order','Track an order')+link('/coas','Find a report')+link('/bulk-orders','Bulk ordering')+'</aside><section class="as-panel"><h2>Send an inquiry</h2><form class="ap-inquiry-form as-form" data-inquiry-type="contact" method="post"><div class="as-fields"><label>Name<input name="name" autocomplete="name" required maxlength="120"></label><label>Email<input name="email" autocomplete="email" type="email" required maxlength="254"></label><label>Organization <small>Optional</small><input name="organization" autocomplete="organization" maxlength="160"></label><label>Country <small>Optional</small><input name="country" autocomplete="country-name" maxlength="100"></label><label class="as-full">Topic<select name="topic"><option>General inquiry</option><option>Order support</option><option>Product documentation</option><option>Partnerships</option></select></label><label class="as-full">Message<textarea name="message" required maxlength="5000" rows="5"></textarea></label><label class="ap-honeypot" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label></div><label class="as-consent"><input type="checkbox" name="consent" required> PURE may use these details to respond to my inquiry.</label><button type="submit" class="ap-button">Send inquiry <span aria-hidden="true">↗</span></button><p class="ap-form-status" role="status" aria-live="polite"></p>'+fallback+'</form></section></div>';
}
function tracking(){
  return mast('Order services','Track your order.','Request your shipment status and carrier tracking by email.')+'<div class="as-service-grid"><aside class="as-rail"><h2>Order lookup</h2><p>Your order ID is in your confirmation email. Updates are sent to the email used at checkout.</p>'+link('/account/purchases','Account order history')+link('/shipping-protection.html','Shipment protection')+link('/contact','Contact support')+'</aside><section class="as-panel"><h2>Shipment update</h2><form method="post" class="as-form" id="ap-track-order-form"><label>Order ID<input name="order_number" type="text" required minlength="4" maxlength="40" pattern="[A-Za-z0-9\\-]{4,40}" autocapitalize="characters" spellcheck="false" autocomplete="off"></label><label>Billing email<input name="email" type="email" required maxlength="254" autocomplete="email"></label><button class="ap-button" type="submit">Request update <span aria-hidden="true">↗</span></button><p class="pure-track-status" role="status" aria-live="polite" aria-atomic="true"></p>'+fallback+'</form></section></div>';
}
function about(site){
  return '<div class="as-about-cover">'+mast('About PURE','Research,<br>on record.','Laboratory research compounds with documentation you can inspect before you order.')+'<figure><img src="/assets/pure-packaging-studio.webp" alt="PURE presentation case and research vials" width="1200" height="900"><figcaption>PURE / Research packaging</figcaption></figure></div><div class="as-about-chapters"><article><h2>The compounds</h2><p>Browse compounds by identity and strength. Product pages list the available variants and prices.</p>'+link('/shop','Explore the catalog')+'</article><article><h2>The records</h2><p>Follow each listed supplier record to the source document. Contact PURE with your order number and vial lot for order-specific documentation.</p>'+link('/coas','Open the report library')+'</article><article><h2>Research use</h2><p>'+escape(site.ruo)+' Purchasers must meet the applicable age and eligibility requirements.</p>'+link('/research-use-policy.html','Research-use policy')+'</article></div>';
}
function policy(doc,main,slug){
  const container=main.querySelector('.pure-policy-content'), heading=container.querySelector('h1');
  const hero=doc.createElement('header');hero.className='as-policy-head';
  const kicker=container.querySelector('[data-pure-policy-label], .pure-policy-intro > .ap-eyebrow');
  if(kicker) hero.append(kicker);
  hero.append(heading);
  const meta=container.querySelector('.effective,.pure-policy-meta');if(meta) hero.append(meta);
  const layout=doc.createElement('div');layout.className='as-reader';
  const article=doc.createElement('article');article.className='as-reading';
  while(container.firstChild) article.append(container.firstChild);
  const aside=doc.createElement('aside');aside.className='as-chapters';
  const heads=[...article.querySelectorAll('h2')];
  const isFaq=slug==='faq';
  if(isFaq){
    const records=[...article.querySelectorAll('details')],groups=[['Purchasing', [0,3,7,8]],['Documentation',[1,2]],['Shipping & returns',[4,5,6,9]]];
    const first=records[0];
    if(first&&records.length===10){
      for(const [name,indexes] of groups){const section=doc.createElement('section'),h=doc.createElement('h2');h.textContent=name;section.append(h);article.append(section);for(const index of indexes)section.append(records[index]);heads.push(h);}
      for(const h of [...heads].reverse())article.prepend(h.parentElement);
    }
  }
  const links=heads.map((h,i)=>{if(!h.id)h.id='section-'+(i+1);return '<a href="#'+escape(h.id)+'">'+escape(h.textContent.replace(/^\d+[.\s]+/,''))+'</a>';}).join('');
  if(links) aside.innerHTML='<details class="as-toc"><summary>On this page</summary><nav aria-label="Document contents">'+links+'</nav></details><nav class="as-desktop-toc" aria-label="Document contents"><strong>On this page</strong>'+links+'</nav>';
  aside.insertAdjacentHTML('beforeend',link('/contact','Contact PURE')+(isFaq?link('/coas','Report library'):link('/faq','Customer FAQ')));
  layout.append(aside,article);container.append(hero,layout);
}
function partner(main){
  const hero=main.querySelector('.nl-partner-hero'),stats=main.querySelector('.nl-partner-rates'),step=main.querySelector('.nl-partner-steps'),basis=main.querySelector('.nl-partner-details');
  const intro=hero.querySelector('p'),ctas=[...hero.querySelectorAll('a')].map(a=>link(a.getAttribute('href'),a.textContent.trim())).join('');
  main.innerHTML=mast('Partner program','Partner with PURE.',escape(intro.textContent))+'<div class="as-partner-ledger">'+stats.innerHTML+'</div><div class="as-partner-cta">'+ctas+'</div>';
  step.className='as-partner-steps';basis.className='as-partner-terms';main.append(step,basis);
}
function gift(doc,main){
  const aside=main.querySelector('.pgc-aside'),intro=main.querySelector('h1'),details=main.querySelector('.pgc-details');
  const masthead=doc.createElement('header');masthead.className='as-gift-head';masthead.innerHTML='<p class="as-label">Digital / Store credit</p>';intro.textContent='Gift cards.';masthead.append(intro,main.querySelector('[data-gift-intro]'));
  main.insertBefore(masthead,main.firstChild);aside.querySelector('.pgc-card').insertAdjacentHTML('afterbegin','<p class="as-gift-issue">Digital issue <span>USD</span></p>');
  details.insertAdjacentHTML('afterbegin','<h2>Build your gift</h2>');
}
function account(doc,main){
  const shell=main.querySelector('.account-shell');
  const sidebar=doc.createElement('aside');sidebar.className='as-account-rail';
  sidebar.innerHTML='<p class="as-label">Customer workspace</p><strong>Your&nbsp;<br>account.</strong><p>Orders, documentation requests and account benefits.</p>'+link('/track-order','Track a guest order')+link('/contact','Customer support');shell.prepend(sidebar);
  const state=doc.createElement('script');state.textContent="if(/^\\/(?:my-)?account(?:[/.]|$)/.test(location.pathname))document.documentElement.dataset.atlasAccount='';";doc.head.append(state);
}
  const policies=['faq','privacy-policy','medical-disclaimer','shipping-policy','shipping-protection','refund-policy','research-use-policy','research-documentation','commercial-terms','terms-and-conditions','partner-terms','membership-terms','corrections-policy'];
  const aliases=['about','contact','track-order','coas','partner-program','local','gift-cards','spin-and-save','payment-options','account','404',...policies];

function renderSupportPage(source,slug,site){
  const dom=new JSDOM(source),doc=dom.window.document,main=doc.querySelector('main');
    let stylesheet=doc.querySelector('link[href="/atlas-support.css"]');
    if(!stylesheet){stylesheet=doc.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/atlas-support.css';doc.head.append(stylesheet);}
    const existing=main.dataset.atlasService===slug;
    main.dataset.atlasService=slug;
    if(['about','contact','track-order','partner-program','404'].includes(slug)){main.id='atlas-service';main.className='as-service';}
    if(slug==='contact') main.innerHTML=contact(site);
    if(slug==='track-order') main.innerHTML=tracking();
    if(slug==='about') main.innerHTML=about(site);
    if(slug==='partner-program'&&!existing) partner(main);
    if(slug==='gift-cards'&&!existing)gift(doc,main);
    if(slug==='account'&&!existing)account(doc,main);
    if(slug==='local'&&!existing) {const hero=main.querySelector('header'),picture=doc.createElement('figure');picture.className='as-local-photo';picture.innerHTML='<img src="/assets/pure-four-vial-case.webp" loading="lazy" width="900" height="600" alt="PURE case with individual vial compartments">';hero.append(picture);}
    if(slug==='spin-and-save'&&!existing)main.querySelector('.ap-page-intro').insertAdjacentHTML('beforeend',link('/shop','Browse the catalog'));
    if(slug==='404')main.innerHTML=mast('404 / Page unavailable','Page not found.','The address may have changed. Find a product or contact PURE for help.')+link('/shop','Browse products')+link('/contact','Contact PURE');
    if(policies.includes(slug)&&!existing)policy(doc,main,slug);
    if(slug==='coas'){
      main.id='pure-query-main';main.innerHTML=archive(new URLSearchParams(),site);
      if(!doc.querySelector('script[src="/catalog-query.js"]')){const script=doc.createElement('script');script.src='/catalog-query.js';script.defer=true;doc.body.append(script);}
      if(!doc.querySelector('link[href="/catalog-query.css"]')){const link=doc.createElement('link');link.rel='stylesheet';link.href='/catalog-query.css';doc.head.insertBefore(link,stylesheet);}
    }
    for(const jump of doc.querySelectorAll('.ap-skip,a[href="#ap-main"]')) jump.setAttribute('href','#'+main.id);
  const html=dom.serialize();
  dom.window.close();
  return html;
}
function publishSupport(out,site){
  fs.copyFileSync(path.resolve(__dirname,'../atlas-support.css'),path.join(out,'atlas-support.css'));
  for(const slug of aliases){
    const file=path.join(out,slug+'.html');
    fs.writeFileSync(file,renderSupportPage(fs.readFileSync(file,'utf8'),slug,site));
  }
}
module.exports={publishSupport,renderSupportPage};
