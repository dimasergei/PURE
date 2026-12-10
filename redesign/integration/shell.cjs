'use strict';

const assetRoot = '/assets/pure-design';
const {site} = require('../../config/site.ts');
const {profiles} = require('../../config/business-profile.json');
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
// Use the master mark's three original rectangles and transformation directly.
// Only the transparent padding is cropped. Keep one scale for both axes.
const logoSource = require('node:fs').readFileSync(require('node:path').join(__dirname,'../../assets/pure-studio-mark.svg'),'utf8');
const logoBars = logoSource.match(/<g\s[^>]+>[\s\S]+?<\/g>/)?.[0];
if (!logoBars || (logoBars.match(/<rect /g)||[]).length !== 3) throw Error('PURE master mark must contain three bars.');
const mark = '<svg class="pure-site-mark" viewBox="6 7 20 18" width="20" height="18" aria-hidden="true" focusable="false">'+logoBars.replace('fill="#fff"','fill="currentColor"')+'</svg>';
const cosmeticPaths = new Set(require('../../data/pure-cosmetics.json').map(item=>'/assortment/'+item.id));
const brand = `<a class="pure-site-brand" href="/" aria-label="PURE home">${mark}<img src="${assetRoot}/82f6b7050e9eda54.svg" alt="PURE" width="86" height="20"></a>`;
const groups = [
  ['Shop', [['/shop','All products'],['/shop/research-peptides','Research Peptides'],['/shop/blends','Research blends'],['/shop/supplies','Laboratory supplies'],['/collections/finished-cosmetics','Cosmetic Peptides'],['/skin-research','Skin research'],['/collection-directory','Collection directory'],['/bulk-orders','Wholesale'],['/payment-options','Payment options']]],
  ['Resources', [['/research-documentation','Research library'],['/research-tools','Laboratory calculators'],['/research-glossary','Research glossary'],['/research-documentation/reading-research-studies','Reading research'],['/research-documentation#worksheets','Worksheets'],['/faq','FAQ']]],
  ['Evidence', [['/coas','Lab Results'],['/testing-process','Documentation process'],['/research-documentation/reading-a-coa','Read a certificate'],['/research-documentation/report-traceability','Trace a report'],['/research-use-policy','Research use policy']]],
  ['Help', [['/about','About PURE'],['/contact','Contact'],['/local','Waterloo Region service'],['/locations','Canadian delivery'],['/service-directory','Service directory'],['/shipping-policy','Shipping'],['/track-order','Track your order'],['/my-account','My account']]],
];

function megaColumn(title, links) {
  return `<div><p class="pure-site-mega-heading">${esc(title)}</p>${links.map(([href,label,note,image])=>`<a href="${href}"${image?' class="pure-site-mega-category"':''}>${image?`<img src="${assetRoot}/${image}" alt="" width="56" height="56" loading="lazy"><span>`:''}${esc(label)}${note?`<small>${esc(note)}</small>`:''}${image?'</span>':''}</a>`).join('')}</div>`;
}
function shopMenu() {
  return `<div class="pure-site-mega-grid">${megaColumn('Research Peptides',[
    ['/shop/tissue-research','Recovery','BPC-157, TB-500 and blends','area-1.webp'],
    ['/shop/metabolic-research','Metabolic & Endocrine','Metabolic signalling research','area-2.webp'],
    ['/collections/cellular-ageing-research','Longevity','Cellular ageing research','area-3.webp'],
    ['/shop/cellular-research','Cellular Repair','NAD+, MOTS-C and SS-31','area-4.webp'],
    ['/shop/neuroscience-research','Neurobiology','Selank, Semax and DSIP','area-5.webp']
  ])}${megaColumn('Collections',[
    ['/shop/research-peptides','All research peptides'],['/shop/blends','Research blends'],
    ['/shop/growth-hormone-research','Growth hormone research'],['/shop/endocrine-research','Endocrine research'],
    ['/skin-research','Skin research'],['/shop/supplies','Laboratory supplies'],['/collection-directory','Collection directory'],
    ['/bulk-orders','Wholesale'],['/partner-program','Partner program']
  ])}<div class="pure-mega-care">${megaColumn('Cosmetic Peptides',[
    ['/collections/face-care','Face','Serums and moisturizer','7368e610a91ccbe0.webp'],
    ['/collections/body-care','Body','Lotion, balm and cream','9ebcdbcb821234fb.webp'],
    ['/collections/hair-care','Hair & scalp','Shampoo, conditioner and serum','d5f42c9260aee701.webp']
  ])}<div class="pure-mega-care-links">
    <a href="/collections/finished-cosmetics">All cosmetic peptides</a><a href="/volume-pricing">Volume pricing</a><a href="/subscribe-and-save">Subscription</a><a href="/coas">Lab results</a>
  </div></div><a class="pure-site-mega-feature" href="/research-documentation"><img src="${assetRoot}/vial-still.webp" alt="" width="1280" height="720" loading="lazy"><span>Explore the research library<small>Guides, laboratory tools and supplier documentation.</small></span></a></div>
  <div class="pure-shop-menu-foot"><a href="/shop">Shop all products</a><a href="/local">Waterloo pickup &amp; delivery</a><a href="/contact">Contact</a></div>`;
}
function resourceMenu() {
  return `<div class="pure-site-mega-grid">${megaColumn('Learn',groups[1][1])}${megaColumn('Evidence',groups[2][1])}${megaColumn('Useful links',[
    ['/research-tools/mass-concentration','Mass concentration'],['/research-tools/molar-concentration','Molar concentration'],
    ['/research-tools/dilution','Dilution calculator'],['/research-tools/unit-conversion','Unit conversion'],
    ['/research-guides.xml','Research RSS feed'],['/corrections-policy','Editorial corrections']
  ])}<a class="pure-site-mega-feature" href="/coas"><img src="${assetRoot}/dbe1be5dc0257b2c.webp" alt="" width="740" height="1000" loading="lazy"><span>Review the available evidence<small>Search supplier reports by compound or report number.</small></span></a></div>`;
}

function header(route, mainId = 'view') {
  let section=route;
  if (cosmeticPaths.has(route) || /^\/collections\/(?:face-care|body-care|hair-care|skincare-assortment|cosmetic-appearance|scalp-care|skin-care-formats)$/.test(route)) section='/collections/finished-cosmetics';
  else if (/^\/shop\/(?:.*-research|research-peptides)$/.test(route) || route==='/skin-research') section='/shop/research-peptides';
  else if (/^\/(?:product|shop|assortment|collections)\//.test(route) && route!=='/collections/finished-cosmetics') section='/shop';
  else if (/^\/research-(?:documentation|tools|glossary)/.test(route)) section='/research-documentation';
  const current = value => route === value ? ' aria-current="page"' : section===value ? ' aria-current="location"' : '';
  return `<a class="pure-site-skip" href="#${esc(mainId)}">Skip to content</a>
  <div class="pure-site-announcement" lang="en-CA">
    <div class="pure-notice-window"><div class="pure-notice-track"><div class="pure-notice-group">
      <a href="/volume-pricing"><strong>Volume pricing</strong> Up to 60% off bulk list prices <span aria-hidden="true">↗</span></a>
      <a href="/shipping-policy">Free Canadian standard shipping from CA${esc(site.shipping.freeThresholdLabel)} <span aria-hidden="true">↗</span></a>
      <a href="/local">Waterloo pickup &amp; local delivery <span aria-hidden="true">↗</span></a>
      <span>Research peptides for laboratory use only</span>
    </div></div></div>
    <button type="button" aria-label="Dismiss announcements" data-notice-close hidden><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="m4 4 12 12M4 16 16 4" stroke="currentColor" stroke-width="1.6"/></svg></button>
  </div>
  <header class="pure-site-header" data-pure-site-header lang="en-CA">
    <div class="pure-site-container pure-site-header-row">${brand}
      <button class="pure-site-icon pure-site-menu-toggle" type="button" aria-controls="pure-site-nav" aria-expanded="false" aria-label="Open navigation"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
      <nav id="pure-site-nav" class="pure-site-nav" aria-label="Main navigation">
        <div class="pure-site-nav-group"><a href="/shop"${current('/shop')}>Shop</a><button type="button" class="pure-site-sub-toggle" aria-label="Show shop collections" aria-controls="pure-site-shop-menu" aria-expanded="false"><svg viewBox="0 0 12 12" aria-hidden="true" width="12" height="12"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="m2.5 4.25 3.5 3.5 3.5-3.5"/></svg></button>
          <div class="pure-site-submenu" id="pure-site-shop-menu" hidden>${shopMenu()}</div></div>
        <a href="/shop/research-peptides"${current('/shop/research-peptides')}>Research Peptides</a>
        <a href="/collections/finished-cosmetics"${current('/collections/finished-cosmetics')}>Cosmetic Peptides</a>
        <a class="pure-pricing-link" data-saving="60%" aria-label="Volume Pricing, up to 60% off the bulk list" href="/volume-pricing"${current('/volume-pricing')}>Volume Pricing</a>
        <a href="/coas"${current('/coas')}>Lab Results</a>
        <a href="/bulk-orders"${current('/bulk-orders')}>Wholesale</a>
        <div class="pure-site-nav-group"><a href="/research-documentation"${current('/research-documentation')}>Resources</a><button type="button" class="pure-site-sub-toggle" aria-label="Show learning resources" aria-controls="pure-site-resource-menu" aria-expanded="false"><svg viewBox="0 0 12 12" aria-hidden="true" width="12" height="12"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="m2.5 4.25 3.5 3.5 3.5-3.5"/></svg></button>
          <div class="pure-site-submenu" id="pure-site-resource-menu" hidden>${resourceMenu()}</div></div>
        <a href="/faq"${current('/faq')}>FAQ</a>
        <a href="/contact"${current('/contact')}>Contact</a>
      </nav>
      <div class="pure-site-actions">
        <a class="pure-site-shop-all" href="/shop">Shop all</a>
        <button type="button" class="pure-site-icon" data-pure-search-toggle aria-label="Search PURE" aria-controls="pure-site-search" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg></button>
        <a class="pure-site-icon pure-site-account" href="/my-account" aria-label="My account"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg></a>
        <a class="pure-site-icon pure-site-cart" href="/cart" aria-label="Your shopping cart"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16l1 15H3L4 7Z"/><path d="M8 8V5a4 4 0 0 1 8 0v3"/></svg><span id="cart-count" aria-hidden="true">0</span></a>
      </div>
      <section id="pure-site-search" class="pure-site-search" aria-labelledby="pure-site-search-label" hidden>
        <form action="/search" method="get" role="search"><div class="pure-site-search-title"><label id="pure-site-search-label" for="pure-site-query">Search products & resources</label><button class="pure-site-icon" data-pure-search-close type="button" aria-label="Close search">×</button></div>
        <div class="pure-site-search-row"><input id="pure-site-query" name="q" type="search" autocomplete="off" placeholder="Compound, guide, calculator…"><button type="submit">Search</button></div></form>
        <div id="pure-site-search-results" class="pure-site-search-results" aria-live="polite"></div>
      </section>
    </div>
  </header>`;
}

function footer(showProfiles) {
  const social = showProfiles ? profiles.map(({name,url})=>
    `<a href="${esc(url)}" rel="me noopener noreferrer" target="_blank">${esc(name)}</a>`).join('') : '';
  return `<footer class="pure-site-footer" lang="en-CA"><div class="pure-site-container">
    <div class="pure-footer-tools">
      <div><h2>Research updates</h2><p>Follow new guides and revisions in your feed reader.</p><a href="/research-guides.xml">Subscribe via RSS <span aria-hidden="true">↗</span></a></div>
      <div><h2>Order support</h2><p>Check shipment progress or ask about a lot number.</p><a href="/track-order">Track an order <span aria-hidden="true">→</span></a> <a href="/contact">Contact PURE <span aria-hidden="true">→</span></a></div>
    </div>
    <div class="pure-site-footer-intro">${brand}<p>Canadian research supply.<br>Based in Waterloo, Ontario.</p></div>
    <div class="pure-site-footer-grid">${groups.map(([label,links])=>`<section><h2>${label}</h2>${links.map(([href,text])=>`<a href="${href}">${text}</a>`).join('')}</section>`).join('')}<section><h2>Contact PURE</h2><a href="mailto:support@getpurelabs.com">support@getpurelabs.com</a><a href="tel:+16477929074">647-792-9074</a><p>Pickup by arrangement.<br>Waterloo · Kitchener · Cambridge</p><a href="/research-guides.xml">Research RSS feed</a>${social}</section></div>
    <div class="pure-site-footer-legal"><p>Research peptides and laboratory supplies are for laboratory research only. Not for human or animal use.</p><nav aria-label="Policies"><a href="/privacy-policy">Privacy</a><a href="/refund-policy">Returns</a><a href="/shipping-protection">Shipping protection</a><a href="/medical-disclaimer">Medical disclaimer</a><a href="/terms-and-conditions">Terms</a><a href="/corrections-policy">Corrections</a></nav><p>© <span id="year">2026</span> PURE</p></div>
  </div></footer>`;
}

function installShell(document, route, {native = false} = {}) {
  const main = document.querySelector('main');
  if (!main) throw new Error('Missing main content: '+route);
  if (!main.id) main.id = 'view';
  // Store entry and account dialogs can live inside the previous navigation.
  // Preserve their original IDs and contents before changing the public shell.
  for (const previous of document.querySelectorAll('body > .header,body > .ap-header,body > .guide-header')) {
    for (const dialog of previous.querySelectorAll('dialog')) document.body.append(dialog);
    previous.remove();
  }
  for (const previous of document.querySelectorAll('body > .footer,body > .ap-footer,body > .guide-footer,body > #announcement,body > .ap-announcement,body > .skip,body > .ap-skip,body > .guide-skip,body > .pure-site-header,body > .pure-site-footer,body > .pure-site-announcement,body > .pure-site-skip')) previous.remove();
  document.body.insertAdjacentHTML('afterbegin',header(route,main.id));
  main.insertAdjacentHTML('afterend',footer(!native));
  // The retained planner opens the native drawer through this header selector.
  // Keep its contract on that route without restoring the legacy header layout.
  if (native && route === '/subscribe-and-save') document.querySelector('.pure-site-header').classList.add('ap-header');
  if (native && (route === '/cart' || route === '/subscribe-and-save')) {
    const link = document.querySelector('.pure-site-cart');
    const button = document.createElement('button');
    for (const attribute of link.attributes) if (attribute.name !== 'href') button.setAttribute(attribute.name,attribute.value);
    button.type = 'button';
    button.dataset.action = 'cart';
    button.setAttribute('aria-haspopup','dialog');
    button.setAttribute('aria-controls','ap-cart-dialog');
    button.innerHTML = link.innerHTML;
    link.replaceWith(button);
  }
  document.body.classList.add(native ? 'pure-integrated-native' : 'pure-integrated-design');
  if (!document.querySelector('link[data-pure-font-preload]')) {
    const preload = document.createElement('link');
    preload.rel = 'preload'; preload.as = 'font'; preload.type = 'font/woff2';
    preload.href = assetRoot + '/geist-latin.woff2'; preload.crossOrigin = 'anonymous';
    preload.setAttribute('data-pure-font-preload',''); document.head.append(preload);
  }
  if (!document.querySelector('noscript[data-pure-navigation-fallback]')) {
    const fallback = document.createElement('noscript');
    fallback.setAttribute('data-pure-navigation-fallback', '');
    const fallbackStyle = document.createElement('style');
    fallbackStyle.textContent = '.pure-integrated-design:is([data-pure-page="/"],[data-pure-page="/shop"],[data-pure-page="/coas"])>.pure-site-header{background:#000e15!important}@media(max-width:1099px){.pure-site-header,.pure-integrated-native>.pure-site-header{position:static!important}html body:is(.pure-integrated-design,.pure-integrated-native){padding-top:56px!important}.pure-site-header .pure-site-header-row{flex-wrap:wrap}.pure-site-header .pure-site-nav{display:flex;position:static;order:3;flex:1 1 100%;flex-wrap:wrap;gap:4px 20px;max-height:none;overflow:visible;padding:12px 0;border:0;box-shadow:none;background:transparent;color:inherit}.pure-site-header .pure-site-nav-group{display:block;border:0}.pure-site-header .pure-site-nav a{display:block;color:inherit!important;padding:8px 0}.pure-site-header .pure-site-menu-toggle,.pure-site-header .pure-site-sub-toggle,.pure-site-header [data-pure-search-toggle]{display:none}}';
    fallback.append(fallbackStyle);
    document.head.append(fallback);
  }
  for (const item of document.querySelectorAll('[data-preview-href]')) item.removeAttribute('data-preview-href');
  document.documentElement.removeAttribute('data-search-format');
  document.documentElement.removeAttribute('data-search-policy');
  document.documentElement.removeAttribute('data-search-route');
}

module.exports = {assetRoot, esc, installShell};
