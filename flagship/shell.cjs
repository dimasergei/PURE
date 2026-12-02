'use strict';
const {supported_currencies: currencies}=require('../config/display-currencies.json');
const {site}=require('../lib/public-site.cjs');
const paths={
 home:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
 shop:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/>',
 bag:'<path d="M4 8h16l-1 13H5L4 8Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
 user:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
 menu:'<path d="M3 8h18M3 16h18"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>'
};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
const wordmark='<img class="fs-logo" src="/assets/pure-wordmark.svg" alt="PURE" width="104" height="24">';
const primary=[['Shop','/shop'],['Bulk orders','/bulk-orders'],['Subscribe & Save','/subscribe-and-save'],['Testing','/coas']];
const service=[['My account','/my-account'],['Track an order','/track-order'],['Gift cards','/gift-cards'],['Contact','/contact'],['FAQs','/faq'],['Partner program','/partner-program']];
function navLinks(items,path){return items.map(([label,to])=>'<a href="'+to+'"'+(to===path?' aria-current="page"':'')+'>'+esc(label)+'</a>').join('');}
function header(path,checkout){
 const brand='<a class="fs-brand" href="/" aria-label="PURE home">'+wordmark+'</a>';
 if(checkout)return '<header class="fs-check-head"><a href="/cart">Back to cart</a>'+brand+'<a href="/contact">Help</a></header>';
 return '<a class="fs-skip" href="#fs-main">Skip to content</a><header class="fs-head"><div class="fs-head-inner"><button class="fs-icon fs-menu-trigger" type="button" data-fs-open="fs-menu" aria-haspopup="dialog" aria-label="Open menu">'+icon('menu')+'</button>'+brand+'<nav class="fs-desktop-nav" aria-label="Store">'+navLinks(primary,path)+'</nav><div class="fs-tools"><button type="button" class="fs-icon" data-fs-open="fs-search" aria-label="Search" aria-haspopup="dialog">'+icon('search')+'</button><a class="fs-icon fs-account-icon" href="/my-account" aria-label="My account">'+icon('user')+'</a><button type="button" class="fs-icon fs-bag" data-fs-open="fs-cart" aria-label="Open cart">'+icon('bag')+'<span data-fs-count hidden></span></button></div></div></header>';
}
function dock(path,kind){
 if(kind==='checkout'||kind==='product')return '';
 const item=(name,label,href)=>'<a href="'+href+'"'+(path===href?' aria-current="page"':'')+'>'+icon(name)+'<span>'+label+'</span></a>';
 return '<nav class="fs-dock" aria-label="Quick navigation">'+item('home','Home','/')+item('shop','Shop','/shop')+'<button type="button" data-fs-open="fs-cart">'+icon('bag')+'<span>Cart</span><small data-fs-count hidden></small></button>'+item('user','Account','/my-account')+'</nav>';
}
function footer(){
 return '<footer class="fs-footer"><div class="fs-footer-inner"><div class="fs-footer-mark"><a href="/" aria-label="PURE home">'+wordmark+'</a><p>Laboratory research only. Not for human or animal use.</p></div><nav aria-label="Shop and programs">'+navLinks([...primary,['Memberships','/memberships']],null)+'</nav><nav aria-label="Orders and support">'+navLinks(service,null)+'</nav><div class="fs-footer-legal"><span>© <span id="year">2026</span> PURE</span><nav aria-label="Policies">'+navLinks([['Shipping','/shipping-policy'],['Refunds','/refund-policy'],['Privacy','/privacy-policy'],['Terms','/terms-and-conditions'],['Research use','/research-use-policy']],null)+'</nav></div></div></footer>';
}
function dialogs(path,drawer,consent=true){
 const close=label=>'<button type="button" class="fs-icon" data-fs-close aria-label="'+label+'">'+icon('close')+'</button>';
 const menu='<dialog id="fs-menu" class="fs-overlay fs-menu" aria-labelledby="fs-menu-title"><header><h2 id="fs-menu-title">Menu</h2>'+close('Close menu')+'</header><div class="fs-menu-body"><nav class="fs-menu-primary" aria-label="Shop">'+navLinks(primary,path)+'</nav><nav class="fs-menu-service" aria-label="Account and orders">'+navLinks(service,path)+'</nav><label class="fs-currency">Display currency<select aria-label="Display currency" data-currency-select><option value="auto">Automatic</option>'+currencies.map(c=>'<option>'+c+'</option>').join('')+'</select></label></div></dialog>';
 const search='<dialog class="fs-overlay fs-search" id="fs-search" aria-labelledby="fs-search-title"><header><h2 id="fs-search-title">Search PURE</h2>'+close('Close search')+'</header><form action="/shop" role="search">'+icon('search')+'<input name="q" type="search" id="fs-query" placeholder="Product, strength or SKU" aria-label="Search products" enterkeyhint="search" autocomplete="off" maxlength="120"><button type="submit">Search</button></form><div id="fs-hits"></div><nav class="fs-search-links" aria-label="Popular actions"><a href="/coas">Testing reports</a><a href="/track-order">Track an order</a></nav></dialog>';
 const age=consent?'<dialog id="fs-age" class="fs-overlay fs-age" aria-labelledby="fs-age-title" data-age="'+site.minimumAge+'">'+wordmark+'<h2 id="fs-age-title">Research use only.</h2><p>'+esc(site.ruo)+'</p><p>You must be '+site.minimumAge+' or older and meet your local age requirement to enter.</p><button type="button" class="fs-button" data-fs-accept>Confirm and enter</button><a href="/api/customer-config?age_gate=exit">Exit store</a><a href="/research-use-policy">Research-use policy</a></dialog>':'';
 return menu+search+'<dialog class="fs-overlay fs-cart" aria-label="Your cart" id="fs-cart"><div id="fs-cart-content">'+drawer+'</div></dialog>'+age+'<div class="fs-toast" data-fs-toast role="status" aria-live="polite" hidden></div>';
}
module.exports={header,dock,footer,dialogs,icon,esc};
