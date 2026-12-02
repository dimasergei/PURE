'use strict';
/** Builds the unified storefront without changing catalog prices or payment handlers. */
const fs = require('node:fs');
const vm = require('node:vm');
const context = {};
vm.runInNewContext(fs.readFileSync('products.js','utf8')+';globalThis.catalog=CATALOG;',context,{timeout:1000});
const products=context.catalog;
const variants=products.reduce((n,p)=>n+p.variants.length,0);
const displayCurrencies=JSON.parse(fs.readFileSync('config/display-currencies.json','utf8')).supported_currencies;
const {free_shipping_threshold_cents:freeShippingThreshold}=JSON.parse(fs.readFileSync('config/checkout.json','utf8'));
function currencyControl(id,statusId){
 const options=displayCurrencies.map(code=>'<option value="'+code+'">'+code+'</option>').join('');
 return `<div class="pure-currency-control"><label class="ap-sr" for="${id}" data-currency-control-label>Display currency</label><span class="pure-currency-picker"><span aria-hidden="true" data-display-currency="code">USD</span><select id="${id}" data-currency-select aria-describedby="${statusId}"><option value="auto">Automatic (USD)</option>${options}</select></span><p id="${statusId}" class="ap-sr" data-currency-status role="status" aria-live="polite">Catalog prices in USD.</p></div>`;
}
const primaryLinks=[['Products','/shop','shop'],['Bulk Orders','/bulk-orders','bulk'],['Subscribe & Save','/subscribe-and-save'],['Testing','/coas','coas']];
const accountLinks=[['Overview','/my-account'],['Orders','/account/purchases'],['Track','/track-order'],['Profile','/account/profile']];
function menuLinks(items){
 return items.map(([label,url,translation])=>`<a href="${url}"${translation?` data-ap-i18n="${translation}"`:''}>${label}</a>`).join('');
}
const mobileNavigation=`<dialog id="ap-mobile-menu" class="ap-mobile-menu" aria-label="Site menu">
 <div class="ap-mobile-menu-head"><a href="/" aria-label="PURE home">PURE</a><button type="button" data-mobile-menu-close aria-label="Close navigation" autofocus>×</button></div>
 <div class="ap-mobile-menu-links">
  <form class="pure-menu-search" role="search" action="/shop/browse"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" name="q" maxlength="120" aria-label="Search the catalog" placeholder="Search the catalog" enterkeyhint="search"><button type="submit">Search</button></form>
  <nav aria-label="Mobile navigation">${menuLinks(primaryLinks)}</nav>
  <div class="pure-menu-service"><a href="/track-order">Track an order</a><a href="/contact">Contact PURE</a><a href="/gift-cards">Gift cards</a><a href="/partner-program">Partner program</a></div>
  <div class="ap-mobile-menu-tools">
   <details class="ap-mobile-menu-account"><summary>Account</summary><div>${menuLinks(accountLinks)}</div></details>
   <button type="button" class="ap-mobile-cart-link" data-mobile-menu-cart>Cart</button>
   <div class="ap-mobile-menu-currency"><span aria-hidden="true">Display currency</span>${currencyControl('mobile-currency-select','mobile-currency-display-status')}</div>
  </div>
 </div>
</dialog>`;
const header=`<a class="ap-skip" href="#ap-main">Skip to content</a>
<div class="ap-announcement pure-offer-active" data-free-shipping-cents="${freeShippingThreshold}"><div class="pure-offer-trigger" data-default-offer><span class="pure-offer-buy">10% off</span> <button type="button" class="pure-offer-free" data-copy-offer="BLACKFRIDAY10" aria-label="Copy code BLACKFRIDAY10"><span>BLACKFRIDAY10</span></button> <a class="pure-offer-action" href="/shop">Shop now</a><span class="ap-sr" role="status" data-offer-status></span></div></div>
<header class="ap-header ap-header-compact"><div class="ap-header-main ap-container">
 <div class="ap-header-start">
  <button class="ap-icon ap-menu-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="ap-mobile-menu" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18M3 16h18"/></svg></button>
  <button class="ap-icon ap-header-search" type="button" data-action="search" aria-label="Search products"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>
  <nav id="ap-nav" class="ap-nav" aria-label="Main navigation">${menuLinks(primaryLinks)}</nav>
 </div>
 <a class="ap-brand" href="/" aria-label="PURE home"><span class="ap-mark" aria-hidden="true"><i></i><i></i><i></i></span><span><span class="pure-wordmark">PURE</span><small>RESEARCH, RECONSIDERED.</small></span></a>
 <div class="ap-header-actions">${currencyControl('currency-select','currency-display-status')}<div class="ap-header-dropdown ap-account-dropdown" data-header-menu><a class="ap-icon" href="/my-account" aria-label="My account" data-menu-trigger aria-expanded="false" aria-controls="ap-account-menu"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg></a><div id="ap-account-menu" class="ap-header-popover" hidden>${menuLinks(accountLinks)}</div></div><button class="ap-icon" type="button" data-action="cart" aria-label="Open cart"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16l-1 14H5L4 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg><span class="ap-cart-count" hidden>0</span></button></div>
</div>${mobileNavigation}</header>`;
const footer=`<footer class="ap-footer"><div class="ap-container ap-footer-grid"><div><a class="ap-brand" href="/"><span class="ap-mark" aria-hidden="true"><i></i><i></i><i></i></span><span><span class="pure-wordmark">PURE</span></span></a><p>Research compounds, product documentation, and straightforward ordering for laboratories and research teams.</p><span id="currency-status" class="pure-currency-note" data-display-currency="note">Catalog prices in USD.</span></div><details class="pure-footer-links" open><summary>Shop</summary><div><a href="/shop">Products</a><a href="/coas">Testing</a><a href="/subscribe-and-save">Subscribe &amp; Save</a><a href="/partner-program">Partner Program</a></div></details><details class="pure-footer-links" open><summary>Customer service</summary><div><a href="/my-account">My Account</a><a href="/bulk-orders">Bulk Orders</a><a href="/memberships">Memberships</a><a href="/gift-cards">Gift Cards</a><a href="/track-order">Track Order</a><a href="/contact">Contact Us</a><a href="/faq">FAQs</a></div></details><section aria-label="Business contact and policies"><!-- business-contact --><details class="pure-footer-links" open><summary>Store policies</summary><div><a href="/shipping-policy.html">Shipping policy</a><a href="/refund-policy.html">Returns & refunds</a><a href="/privacy-policy.html">Privacy policy</a><a href="/terms-and-conditions.html">Terms & conditions</a><a href="/research-use-policy.html">Research-use policy</a></div></details></section></div><div class="ap-container ap-footer-bottom"><span>© <span id="year">2026</span> PURE.</span><span>Laboratory research only. Not for human or animal use.</span><a href="/research-use-policy.html">Research-use policy</a></div></footer>`;
const dialogs=`<dialog id="ap-search-dialog" class="ap-dialog ap-search-dialog" aria-labelledby="ap-search-title"><div class="ap-dialog-head"><h2 id="ap-search-title">Search PURE</h2><button data-action="close-dialog" aria-label="Close search">×</button></div><label class="ap-sr" for="ap-global-search">Search products and pages</label><input id="ap-global-search" type="search" maxlength="120" placeholder="Search products, shipping, and help…" autocomplete="off"><div id="ap-search-results" aria-live="polite"></div></dialog>
<dialog id="ap-cart-dialog" class="ap-dialog ap-cart-dialog" aria-labelledby="ap-cart-title"><div class="ap-dialog-head"><h2 id="ap-cart-title">Your Cart</h2><button type="button" data-action="close-dialog" aria-label="Close cart">×</button></div><div id="ap-cart-content"></div></dialog>
<dialog id="ap-compare-dialog" class="ap-dialog ap-compare-dialog" aria-labelledby="ap-compare-title"><div class="ap-dialog-head"><h2 id="ap-compare-title">Compare your selections</h2><button data-action="close-dialog" aria-label="Close comparison">×</button></div><div id="ap-compare-content"></div></dialog>
<dialog id="ap-age-dialog" class="ap-dialog ap-age-dialog" aria-labelledby="ap-age-title" aria-describedby="ap-age-rules">
<span class="ap-eyebrow">PURE · Research materials</span><h2 id="ap-age-title">Welcome to PURE</h2>
<p data-age-loading data-i18n="welcomeLoading" role="status">Checking the entry age for your location…</p>
<div data-age-options hidden><p id="ap-age-rules" data-age-rules></p><p data-age-research></p>
<button class="ap-button" type="button" data-action="age-confirm" disabled>Confirm and enter</button>
<button class="ap-text-button" type="button" data-action="age-exit" disabled>I don’t meet the age requirement</button>
<p id="ap-age-message" role="status"></p></div>
<p><a href="/research-use-policy.html" data-age-research-link>Research-use policy</a> · <a href="/terms-and-conditions.html" data-age-terms-link>Terms and conditions</a></p></dialog>
<div id="ap-toast" class="ap-toast" role="status" aria-live="polite" hidden></div><div id="ap-compare-bar" class="ap-compare-bar" hidden></div>`;
const head=`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Research compounds, product documentation, and straightforward ordering for laboratories and research teams."><link rel="preload" href="/assets/fonts/archivo-latin-variable.woff" as="font" type="font/woff" crossorigin><link rel="stylesheet" href="/storefront-v2.css?v=2"><link rel="stylesheet" href="/cart-reference.css"><link rel="stylesheet" href="/storefront-navigation.css?v=20261126-menu"><link rel="stylesheet" href="/pure-currency.css"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23163832'/%3E%3Ctext x='32' y='40' text-anchor='middle' font-size='22' font-family='Arial' fill='white'%3EAP%3C/text%3E%3C/svg%3E">`;
const scripts=`<script src="/storefront-navigation.js?v=20261126-menu"></script><script src="/products.js"></script><script src="/product-images.js"></script><script src="/locale.js"></script><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script><script src="/quantity-pricing.js?v=20261118"></script><script src="/storefront-v2.js?v=20261122-clean-offers"></script><script src="/workspace-v2.js?v=17"></script><script src="/cart-nmi-express.js"></script><script src="/cart-reference.js"></script>`;
const homeFallback=`<section class="pure-cinema-hero pure-cinema-static" data-pure-home-hero><div class="ap-container pure-cinema-hero-layout"><div class="pure-cinema-hero-copy"><span class="pure-cinema-kicker">THE PURE COLLECTION</span><h1>RESEARCH.<br><em>RECONSIDERED.</em></h1><p>Research compounds. Clear documentation.<br>A more considered way to order.</p><a class="ap-button nl-primary" href="/shop">Explore the collection ↗</a></div><div class="pure-cinema-static-art"><img src="/assets/pure-packaging-studio.webp" alt="PURE labeled research vial and box" width="1344" height="816" fetchpriority="high"></div></div><noscript><div class="ap-container"><p>Browse <a href="/shop">all products</a> or contact support@getpurelabs.com for ordering assistance. Enable JavaScript to filter products and use the cart.</p></div></noscript></section>`;
const shell=`<!doctype html><html lang="en"><head><title>PURE | Cutting Edge Purity</title>${head}</head><body class="ap-site">${header}<main id="ap-main">${homeFallback}</main>${footer}${dialogs}${scripts}</body></html>`;
for(const name of ['index.html','storefront-v2.html','bulk-orders.html','coas.html'])fs.writeFileSync(name,shell);
let account=fs.readFileSync('account.html','utf8');
account=account.includes('class="ap-skip"')?account.replace(/<a class="ap-skip"[\s\S]*?<\/header>/,header):account.replace(/<div class="announce">[\s\S]*?<\/header>/,header);
account=account.replace(/<footer[\s\S]*?<\/footer>/,footer);
if(!account.includes('storefront-v2.css'))account=account.replace('</head>','<link rel="stylesheet" href="/storefront-v2.css?v=2"></head>');
account=account.replace('<body>','<body class="ap-site ap-account-site">');
if(!account.includes('id="ap-search-dialog"'))account=account.replace('<script src="/account.js">',dialogs+'<script src="/products.js"></script><script src="/product-images.js"></script><script src="/locale.js"></script><script src="/quantity-pricing.js?v=20261118"></script><script src="/storefront-v2.js?v=20261122-clean-offers"></script><script src="/workspace-v2.js?v=17"></script><script src="/account.js">');
account=account.replace('<main class="account-page">','<main class="account-page" id="ap-main-account">');
account=account.replace('href="#ap-main"','href="#ap-main-account"');
if(!account.includes('/storefront-navigation.css'))account=account.replace('</head>','<link rel="stylesheet" href="/storefront-navigation.css?v=20261126-menu"></head>');
if(!account.includes('/pure-currency.css'))account=account.replace('</head>','<link rel="stylesheet" href="/pure-currency.css"></head>');
if(!account.includes('/storefront-navigation.js'))account=account.replace('<script src="/products.js">','<script src="/storefront-navigation.js?v=20261126-menu"></script><script src="/products.js">');
// Account and checkout use the same header cart as the storefront, including
// server-priced totals and hosted Apple Pay / Google Pay shortcuts.
if(!account.includes('href="/cart-reference.css"'))account=account.replace('</head>','<link rel="stylesheet" href="/cart-reference.css"></head>');
if(!account.includes('src="/cart-reference.js"'))account=account.replace('<script src="/account.js">','<script src="/cart-reference.js"></script><script src="/account.js">');
fs.writeFileSync('account.html',account);
let js=fs.readFileSync('account.js','utf8');
js=js.replace("if(['/account/membership','/account/subscriptions'].includes(p))return go('/account');",'')
 .replace("if(p==='/research-checkout'||p==='/research-builder'||p==='/research-subscriptions')return go('/shop');",'')
 .replace("['/account/points','/account/store-credit','/account/partner'].includes(p)","['/account/points','/account/store-credit','/account/partner','/account/membership'].includes(p)")
 .replace("['/account/points','/account/store-credit','/account/partner','/account/membership'].includes(p)){if(!user)return go('/account/login');", "['/account/points','/account/store-credit','/account/partner','/account/membership'].includes(p)){if(!user)return go('/account/login?returnTo='+encodeURIComponent(accountReturnDestination(p)));");

js=js.replace("const p=location.pathname.replace(/\\/$/,'')||'/account';","const p=location.pathname.replace(/^\\/my-account(?=\\/|$)/,'/account').replace(/\\/$/,'')||'/account';if(p==='/account/stack'||p==='/account/subscriptions')return go('/account/membership');");
const start=js.indexOf('function placeholder('),end=js.indexOf('async function orders()',start);
if(start<0||end<0)throw Error('Account panel integration point not found.');
js=js.slice(0,start)+`function placeholder(path){const labels={'/account/membership':'Membership','/account/points':'Points','/account/store-credit':'Store credit','/account/partner':'Partner workspace'};root.innerHTML=head(labels[path]||'Workspace')+accountNav(path)+'<section id="ap-account-panel"></section>';document.getElementById('logout').onclick=logout;window.AltaWorkspace.renderAccountPanel(path,document.getElementById('ap-account-panel'),auth,user);}\n`+js.slice(end);
fs.writeFileSync('account.js',js);
console.log('Built unified PURE storefront, product routes, research workspace, and account integration. Catalog unchanged: '+products.length+' records / '+variants+' variants.');
