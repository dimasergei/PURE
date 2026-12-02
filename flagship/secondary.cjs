'use strict';
const {site} = require('../config/site.ts');
const {partner} = require('../config/conversion.json');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const action = (url,label,muted=false) => '<a class="fs-action'+(muted?' fs-outline':'')+'" href="'+esc(url)+'">'+esc(label)+'</a>';
const art = file => '<figure class="fs-art"><img src="/assets/'+file+'" width="960" height="720" alt="" decoding="async"></figure>';
const heading = (group,title,desc='',file='') => '<header class="fs-heading'+(file?' fs-heading-art':'')+'"><div><p class="fs-kicker">'+esc(group)+'</p><h1>'+esc(title)+'</h1>'+(desc?'<p class="fs-deck">'+esc(desc)+'</p>':'')+'</div>'+(file?art(file):'')+'</header>';
const links = (items,label='Related pages') => '<nav class="fs-related" aria-label="'+esc(label)+'">'+items.map(([url,text])=>'<a href="'+esc(url)+'">'+esc(text)+'</a>').join('')+'</nav>';
const main = (key,body,id='fs-main') => '<main id="'+id+'" class="fs-secondary fs-'+key+'" data-fs-service="'+key+'">'+body+'</main>';
const panel = (title,body) => '<section class="fs-panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const field = (type,name,label,attrs='') => '<label class="fs-field"><span>'+esc(label)+'</span><input type="'+type+'" name="'+name+'" '+attrs+'></label>';
const status = '<p class="fs-status" role="status" aria-live="polite"></p>';
const policies = new Set(['shipping-policy','shipping-protection','refund-policy','privacy-policy','terms-and-conditions','research-use-policy','commercial-terms','corrections-policy','medical-disclaimer','research-documentation','partner-terms','membership-terms']);
function functional(doc,selector) {
  const node=doc.querySelector('main '+selector);
  if (!node) throw new Error('Missing customer control '+selector);
  return node.outerHTML;
}
function reader(doc,slug) {
  const source=doc.querySelector('main .pure-policy-content').cloneNode(true);
  const title=({'commercial-terms':'Ordering terms','research-documentation':'Research documentation'})[slug]||source.querySelector('h1').textContent.trim();
  const date=source.querySelector('.effective')?.textContent.trim()||'';
  source.querySelectorAll('h1,.effective,.pure-policy-kicker,.ap-eyebrow,.pr-reader-index,.pr-reader-end,.pap-policy-rail,.pap-wayfinding,.pr-service-actions,script,style').forEach(n=>n.remove());
  source.querySelectorAll('a[href="/"]').forEach(n=>{if(n.textContent.includes('PURE'))n.remove();});
  source.querySelectorAll('[style],[class]').forEach(n=>{n.removeAttribute('style');n.removeAttribute('class');});
  const contents=[...source.querySelectorAll('h2')].map((n,i)=>{n.id ||= 'document-section-'+(i+1);return '<a href="#'+esc(n.id)+'">'+esc(n.textContent.trim())+'</a>';}).join('');
  return main('document',heading(slug==='research-documentation'?'Documentation':'Customer policies',title,date)+'<div class="fs-reader">'+(contents?'<nav class="fs-index" aria-label="Document contents"><details><summary>Jump to a section</summary>'+contents+'</details></nav>':'')+'<article class="fs-prose">'+source.innerHTML+links([['/faq','Frequently asked questions'],['/contact','Contact support']])+'</article></div>');
}
function faq(doc) {
  const rows=[...doc.querySelectorAll('main details')].filter(n=>n.querySelector(':scope > summary')&&n.querySelector(':scope > p'));
  const answers=rows.map(n=>'<details><summary>'+esc(n.querySelector('summary').textContent)+'</summary>'+[...n.querySelectorAll(':scope > p')].map(x=>x.outerHTML).join('')+'</details>').join('');
  return main('faq',heading('Customer service','FAQs')+'<div class="fs-reader"><div class="fs-find"><label class="fs-field"><span>Search questions</span><input type="search" data-fs-faq-search placeholder="Shipping, returns, reports" aria-controls="fs-faq-list"></label><p role="status" data-fs-faq-count></p></div><div class="fs-answers" id="fs-faq-list">'+answers+links([['/track-order','Track an order'],['/contact','Contact support']])+'</div></div>');
}
function contact() {
  const form='<form data-fs-contact class="fs-form">'+field('text','name','Name','required autocomplete="name" maxlength="120"')+field('email','email','Email address','required autocomplete="email" maxlength="254"')+'<details class="fs-disclose"><summary>Organization and country (optional)</summary>'+field('text','organization','Organization','autocomplete="organization" maxlength="160"')+field('text','country','Country','autocomplete="country-name" maxlength="100"')+'</details><label class="fs-field"><span>Topic</span><select name="topic"><option>General inquiry</option><option>Order support</option><option>Research documentation</option><option>Partnerships</option></select></label><label class="fs-field"><span>Message</span><textarea name="message" required maxlength="5000" rows="4"></textarea></label><label hidden>Leave empty<input name="website" tabindex="-1" autocomplete="off"></label><label class="fs-check"><input type="checkbox" name="consent" required><span>PURE may use these details to respond to my inquiry.</span></label><button class="fs-action" type="submit">Send message</button>'+status+'</form>';
  return main('contact',heading('Customer service','Contact PURE','For an existing order, include the order number from your confirmation email.')+'<div class="fs-split">'+panel('Send a message',form)+'<aside class="fs-side">'+links([['/track-order','Track an order'],['/coas','Find documentation'],['mailto:'+site.support.email,site.support.email],['tel:'+site.company.phone.replace(/[^+\d]/g,''),site.company.phone]],'Direct support')+'</aside></div>');
}
function tracking(){
  const form='<form class="fs-form" data-fs-tracking>'+field('text','order_number','Order number','required minlength="4" maxlength="40" pattern="[A-Za-z0-9\\-]{4,40}" autocapitalize="characters" spellcheck="false" autocomplete="off"')+field('email','email','Checkout email','required autocomplete="email" maxlength="254"')+'<button class="fs-action" type="submit">Email my order update</button>'+status+'</form>';
  return main('track',heading('Order services','Track your order','Get the latest shipment and carrier details at the email address used at checkout.')+'<div class="fs-split">'+panel('Order lookup',form)+'<aside class="fs-side">'+links([['/account/purchases','My order history'],['/shipping-policy','Shipping information'],['/contact','Contact support']])+'</aside></div>');
}
function reportLibrary(catalog) {
  const products=catalog.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('');
  return main('archive',heading('Testing & documentation','Certificate library','Find the original supplier report by product, strength, lot or report ID.','pure-studio-optics.webp')+'<section class="fs-archive-find"><label class="fs-field"><span>Search reports</span><input type="search" id="ap-coa-query" maxlength="120" aria-controls="ap-supplier-references" placeholder="Product, lot or report ID"></label><details class="fs-disclose" data-fs-report-filters><summary>Filter reports</summary><div class="fs-filter-row">'+[['Product','product','All products',products],['Strength','size','All strengths',''],['Laboratory','lab','All laboratories','']].map(([t,k,label,rest])=>'<label class="fs-field"><span>'+t+'</span><select id="ap-coa-'+k+'"><option value="">'+label+'</option>'+rest+'</select></label>').join('')+'<button id="ap-coa-reset" type="button">Reset filters</button></div></details></section><section class="fs-report-list"><header><p id="ap-coa-count" role="status">Loading reports…</p><a href="/contact">Request a lot-specific COA</a></header><div id="ap-supplier-references" aria-busy="true"></div></section>');
}
function programs(kind) {
  if(kind==='bulk') return main('bulk',heading('Ordering programs','Bulk orders','Combine strengths of the same compound to reach its volume tier.','pure-studio-case.webp')+
    '<div class="fs-program-strip"><p><strong>50% off</strong><span>10+ per compound</span></p><p><strong>60% off</strong><span>50+ per compound</span></p><details class="fs-disclose"><summary>Order terms</summary><p>Volume rates apply to every unit in the qualifying compound. Other merchandise offers do not combine with bulk rates. US bulk orders include free two-day express after dispatch.</p></details></div>'+
    '<div class="fs-split fs-builder"><section><h2>Build your order</h2><label class="fs-field"><span>Find a product</span><input type="search" data-fs-bulk-search placeholder="Search compounds or categories" maxlength="120"></label><div data-fs-bulk-categories class="fs-tabs" role="group" aria-label="Product categories"></div><div data-fs-bulk-list class="fs-sku-list"></div></section><aside id="fs-bulk-review" class="fs-order-review" tabindex="-1"><h2>Order summary</h2><div data-fs-bulk-review></div></aside></div><a class="fs-jump-review" href="#fs-bulk-review" data-fs-bulk-jump hidden>Review order</a>');
  const planner='<div data-pss-planner><div class="fs-program-strip"><p><strong>40% off</strong><span>Monthly plan price</span></p><p><strong>3 deliveries</strong><span>Separately invoiced</span></p><details class="fs-disclose"><summary>What’s included?</summary><p>Four selections per set, one 3 mL reconstitution solution per set, and express shipping for US and Canadian deliveries.</p></details></div>'+
    '<div class="fs-split fs-builder"><section><h2>Choose your products</h2><label class="fs-field"><span>Find a product</span><input data-pss-search type="search" placeholder="Search products or strengths" maxlength="120"></label><div class="fs-tabs" data-pss-filters role="group" aria-label="Filter by category"></div><p data-pss-status role="status" class="fs-status"></p><div class="fs-sku-list" data-pss-products></div></section>'+
    '<aside class="fs-order-review" id="pss-plan" data-pss-summary><header><h2 id="pss-plan-title">Your plan</h2><span><b data-pss-count></b> selected</span><button type="button" data-pss-close aria-label="Close plan">×</button></header><progress max="4" value="0" aria-label="Plan selections" data-pss-progress></progress><div data-pss-selection></div><dl class="fs-totals"><div><dt>Retail</dt><dd data-pss-subtotal></dd></div><div data-pss-monthly-line hidden><dt>Monthly savings</dt><dd data-pss-savings></dd></div><div data-pss-gift-line hidden><dt>Bundled solution</dt><dd data-pss-gift-savings></dd></div><div data-pss-monthly-line hidden><dt>Express shipping · US &amp; Canada</dt><dd>Free</dd></div><div data-pss-monthly-line hidden><dt>Monthly total</dt><dd data-pss-monthly-total></dd></div></dl><ol data-pss-timeline hidden><li>Month 1</li><li>Month 2</li><li>Month 3</li></ol><button type="button" class="fs-action" data-pss-monthly disabled>Choose four products</button><button type="button" class="fs-action" data-pss-cart hidden disabled>Add plan to cart</button><p><a href="/commercial-terms#subscribe-and-save-plan">Read plan terms</a></p><p data-pss-review-status role="status"></p></aside><dialog class="fs-plan-drawer" data-pss-drawer aria-labelledby="pss-plan-title"></dialog></div><div class="fs-plan-actions"><a href="#pss-plan" data-pss-mobile-review>View plan <span data-pss-mobile-count></span></a><button data-pss-mobile-continue disabled>Choose products</button></div></div>';
  return main('subscribe',heading('Ordering programs','Subscribe & Save','Choose four products and strengths for each monthly delivery.','pure-packaging-studio.webp')+planner);
}
function gift(doc) {
  const el=doc.querySelector('main [data-gift-form]').cloneNode(true);
  const account=doc.querySelector('#gift-card-account'),faq=doc.querySelector('.pgc-faq');
  return main('gift',heading('Gift services','Digital gift card','Choose an amount in USD and a delivery date.')+'<div class="fs-split"><section class="fs-panel">'+el.outerHTML+'</section><aside class="fs-side"><div class="fs-gift-preview"><span>PURE</span><strong data-gift-preview>$100</strong><small>Digital gift card · USD</small></div><p data-gift-intro>Send a gift or choose credit for yourself.</p>'+action('#gift-card-account','View or claim a gift',true)+'</aside></div><section class="fs-panel fs-service-section" id="gift-card-account">'+account.innerHTML+'</section>'+(faq?'<section class="fs-answers"><h2>Gift card questions</h2>'+[...faq.querySelectorAll('details')].map(n=>n.outerHTML).join('')+'</section>':''),'pure-gift-main');
}
function membership() {
 return main('memberships',heading('Account benefits','Memberships','Compare membership prices, savings and shipping benefits.')+'<section data-fs-membership-plans aria-label="Membership plans"></section>'+links([['/membership-terms','Membership terms'],['/my-account/membership','Manage membership']]));
}
function partnership(doc){
 const rates=[partner.first_order_bps,partner.repeat_order_bps].map(x=>(x/100)+'%');
 const steps=[...doc.querySelectorAll('.nl-partner-step-grid article')].map(n=>'<li><h3>'+esc(n.querySelector('h3').textContent)+'</h3><p>'+esc(n.querySelector('p').textContent)+'</p></li>').join('');
 const terms=[...doc.querySelectorAll('.nl-partner-details p')].map(n=>'<p>'+esc(n.textContent)+'</p>').join('');
 return main('partner',heading('Partnerships','Partner program','Refer laboratory research organizations to PURE and track qualifying orders.','pure-studio-case.webp')+'<div class="fs-partner-panel"><div class="fs-program-strip"><p><strong>'+rates[0]+'</strong><span>First qualifying order</span></p><p><strong>'+rates[1]+'</strong><span>Later qualifying orders</span></p></div>'+action('/account/partner','Join the program')+'</div><div class="fs-split">'+panel('From referral to payout','<ol class="fs-process">'+steps+'</ol>')+panel('Commission and payout terms',terms+action('/partner-terms','Read the full terms',true))+'</div>');
}
function local(doc){
 const hero=doc.querySelector('.pure-local-lead'),form=doc.querySelector('#local-request');
 const cards=[...doc.querySelectorAll('.pure-local-card')].filter(c=>!c.contains(form)).map(c=>'<article><h3>'+esc(c.querySelector('h2')?.textContent)+'</h3>'+[...c.children].filter(x=>x.tagName!=='H2').map(x=>x.outerHTML).join('')+'</article>').join('');
 const share=doc.querySelector('.pure-local-share-card');
 return main('local','<div class="pure-local">'+heading('Local ordering','Pickup & delivery',hero?.textContent||'','pure-studio-case.webp')+'<div class="fs-services">'+functional(doc,'.pure-local-actions')+'</div><div class="fs-split">'+panel('Arrange a local order',form.outerHTML)+'<aside class="fs-side fs-prose">'+cards+'</aside></div>'+(share?panel('Share local ordering',share.innerHTML.replace(/<h2[^>]*>[\s\S]*?<\/h2>/,'')):'')+'</div>');
}
function about() {
 return main('about',heading('About PURE','Laboratory research supplies','Browse compounds by product and strength, review supporting documentation, and select an ordering program.','pure-studio-case.webp')+
   '<div class="fs-directory">'+[['/shop','Shop products','Browse listed strengths and prices.'],['/coas','Certificate library','Read original supplier reports.'],['/bulk-orders','Bulk orders','Build orders across strengths of the same compound.'],['/subscribe-and-save','Subscribe & Save','Choose products for three monthly deliveries.']].map(([url,name,desc])=>'<a href="'+url+'"><h2>'+name+'</h2><p>'+desc+'</p></a>').join('')+'</div>'+links([['/research-use-policy','Research use policy'],['/contact','Contact PURE']]));
}
function settlement(doc,interac) {
 const support=action('/contact','Contact support',true);
 if(interac) return main('transfer',heading('Order payment','Interac e-Transfer')+functional(doc,'#interac-status')+'<div class="fs-settle">'+functional(doc,'#interac-summary')+functional(doc,'#interac-payment')+functional(doc,'#interac-refresh')+'</div>'+support);
 return main('payment','<div class="fs-service-back"><a id="native-back" href="/account/purchases">My orders</a></div><header class="fs-heading"><div><p class="fs-kicker">Order payment</p><h1 id="native-title">Loading payment details…</h1><p id="native-reference"></p><strong id="native-total"></strong></div></header>'+functional(doc,'#native-status')+'<div class="fs-settle">'+functional(doc,'#native-form')+functional(doc,'#native-refresh')+'</div><p>For questions about a payment, include your order reference when contacting PURE.</p>'+support);
}
function renderSecondary({path,document:doc,catalog=[]}) {
 const slug=String(path).split(/[?#]/)[0].replace(/^\/+|\/+$/g,'').replace(/\.html$/,'');
 const scripts=['/flagship/secondary.js'],styles=['/flagship/secondary.css'];
 const sdk='/flagship/supabase.js';
 let html;
 if (policies.has(slug)) html=reader(doc,slug);
 else switch(slug){
  case 'faq': html=faq(doc);break;
  case 'contact':html=contact();break;
  case 'track-order':html=tracking();break;
  case 'coas':html=reportLibrary(catalog);scripts.push('/supplier-coas.js');break;
  case 'bulk-orders':html=programs('bulk');scripts.unshift('/quantity-pricing.js');break;
  case 'subscribe-and-save':case 'research-builder':html=programs('subscribe');scripts.push('/subscribe-and-save.js');break;
  case 'gift-cards':html=gift(doc);scripts.push(sdk,'/gift-cards.js');break;
  case 'memberships':case 'research-checkout':html=membership();scripts.push('/conversion-config.js','/membership-experience.js');break;
  case 'partner-program':html=partnership(doc);break;
  case 'about':html=about();break;
  case 'local':html=local(doc);scripts.push('/local-inquiry.js','/local-engagement.js');break;
  case 'account':case 'my-account':
    html=main('account','<div class="fs-account-layout"><section id="account-root" class="fs-account-workspace" aria-live="polite"><h1 data-account-loading>Loading your account…</h1></section><aside class="fs-account-help" aria-label="Order help">'+art('pure-studio-optics.webp')+links([['/track-order','Track a guest order'],['/contact','Contact support']])+'</aside></div>','ap-main-account');
    scripts.push(sdk,'/conversion-config.js','/membership-experience.js','/membership-checkout.js','/readiness-ui.js','/conversion-ui.js','/manual-commerce-client.js','/operations-client.js','/nmi-inline-checkout.js','/direct-checkout-client.js','/account-navigation.js','/account-experience.js','/account.js');break;
  case 'monthly-orders':case 'subscribe-and-save/checkout':
    html=main('monthly','<div class="monthly-account-nav" hidden></div><header class="fs-heading"><div><p class="fs-kicker">Account services</p><h1>Subscription</h1></div></header><div id="monthly-content" aria-busy="true">Loading your subscription…</div><p id="monthly-status" role="status" aria-live="polite"></p>','monthly-main');scripts.push(sdk,'/account-navigation.js','/monthly-orders.js');break;
  case 'payment-options':
    html=main('payments',heading('Checkout support','Payment options','Availability and exact currency are confirmed at checkout.')+'<section id="payment-options-live" class="fs-panel" aria-live="polite">Checking payment availability…</section><p id="payment-options-updated" class="fs-status" role="status"></p>'+links([['/commercial-terms','Ordering terms'],['/contact','Payment support']]),'payment-options-main');scripts.push('/payment-options-public.js');break;
  case 'checkout-result':
   html=main('receipt','<article class="confirm-card" data-receipt-state="loading"><header class="fs-heading"><div><p class="fs-kicker">Order confirmation</p><h1 id="confirm-title">Checking your order…</h1><p class="fs-deck" id="confirm-message" role="status">Please wait while we verify your payment.</p></div></header><section id="order-details" class="fs-panel" aria-label="Receipt details" hidden><dl class="fs-totals"><div><dt>Order number</dt><dd id="order-id"></dd></div><div><dt>Payment status</dt><dd id="payment-status"></dd></div><div><dt>Order total</dt><dd id="order-total"></dd></div></dl></section><nav class="fs-receipt-actions" aria-label="Order actions"><a class="fs-action" id="receipt-primary" href="/track-order">Track an order</a>'+action('/shop','Continue shopping',true)+'</nav>'+links([['/contact','Order support']])+'</article>');
   scripts.push('/checkout-result.js');break;
  case 'pay':html=settlement(doc,false);scripts.push(sdk,'/polygon-usdc-pay.js','/direct-checkout-client.js','/native-pay.js');break;
  case 'guest-interac-pay':html=settlement(doc,true);scripts.push('/guest-interac-pay.js');break;
  case 'spin-and-save':
   html=main('spin',heading('Promotions','Spin & Save')+functional(doc,'[data-spin-state]')+functional(doc,'[data-spin-panel]')+links([['/shop','Shop products'],['/gift-cards','Gift cards']]),'spin-save-main');scripts.push(sdk,'/spin-save.js');break;
  case 'rewards':html=main('rewards',heading('Account benefits','Points & credit','Sign in to view your balance and recent activity.')+action('/account/points','View my points')+action('/account/store-credit','View store credit',true));break;
  case '404':html=main('missing',heading('404','Page not found','The page may have moved. Find a product or get help with an order.')+links([['/shop','Shop products'],['/track-order','Track an order'],['/contact','Contact support']]));break;
  default:return null;
 }
 return {html,scripts,styles,bodyClass:'flagship-service'};
}
module.exports={renderSecondary};
