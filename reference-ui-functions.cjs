'use strict';
// These views reuse the storefront's catalog, cart, inquiry, and checkout handlers.
function card(p,options={}) {
 const v=cardVariant(p);
 const url='/product/'+encodeURIComponent(p.id)+'?size='+encodeURIComponent(v.size);
 if(options.featured){
  return `<article class="ap-product-card nl-product nl-featured-product" data-product="${esc(p.id)}"><a class="ap-product-image" href="${url}">${cardBadge(p,v)}<img src="${esc(image(p,v.size))}" alt="${esc(p.name+' '+v.size+' product label')}" loading="lazy"></a><div class="nl-featured-meta"><h3><a href="${url}">${esc(p.name)}</a></h3><div class="ap-card-price-line"><strong class="nl-featured-price">${priceMarkup(v.price,{trimWhole:true})}</strong></div>${options.quickAdd?catalogCardAction(p,v):''}</div></article>`;
 }
 return `<article class="ap-product-card nl-product" data-product="${esc(p.id)}"><a class="ap-product-image" href="${url}">${cardBadge(p,v)}<img src="${esc(image(p,v.size))}" alt="${esc(p.name+' '+v.size+' product label')}" loading="lazy"></a><div class="ap-card-body"><h3><a href="${url}">${esc(p.name)} <span>(${esc(v.size)})</span></a></h3><label class="nl-size-label"><span class="ap-sr">Size for ${esc(p.name)}</span><select class="ap-card-size" data-card-size="${esc(p.id)}">${p.variants.map(x=>`<option value="${esc(x.size)}" ${x.size===v.size?'selected':''}>${esc(x.size)}</option>`).join('')}</select></label><div class="nl-prices"><strong class="ap-card-price">${priceMarkup(v.price)}</strong><small>per unit</small></div><div class="nl-card-actions"><a class="ap-button ap-button-secondary" href="${url}">View More</a><button class="ap-add" data-action="add" data-id="${esc(p.id)}" data-size="${esc(v.size)}" data-quantity="1">Add to Cart</button></div></div></article>`;
}
function home() {
 const featured=['retatrutide','bpc-157','ghk-cu','nad'].map(product).filter(Boolean);
 featured.push(...catalog.filter(x=>!featured.includes(x)).slice(0,10-featured.length));
 return `${homeHero()}<section class="ap-container nl-featured"><div class="ap-section-head"><div><span class="ap-eyebrow">BEST SELLERS</span><h2 class="pure-home-featured-title">Featured Compounds</h2></div><div class="nl-carousel-controls"><button data-carousel="-1" aria-label="Previous products">‹</button><button data-carousel="1" aria-label="Next products">›</button></div></div><div class="nl-carousel" id="nl-featured">${featured.map(p=>card(p,{featured:true,quickAdd:true})).join('')}</div><div class="nl-center"><a class="ap-button" href="/shop">View All Products</a></div></section>${homePackaging()}${homeBulkPromo(featured)}<section class="ap-container nl-editorial"><div><span class="nl-capsule pure-glow-pill">PURE DOCUMENTATION</span><h2>KNOW WHAT’S<br>IN YOUR ORDER.</h2><p>Request the certificate for your fulfilled lot when you order.</p></div><div class="nl-doc-art" aria-label="Prodigy Labs Retatrutide 20mg supplier laboratory report reference"><div class="nl-doc-top"><span class="nl-doc-logo"><span class="ap-mark" aria-hidden="true"><i></i><i></i><i></i></span><b>PURE</b></span><span class="nl-doc-edition">DOCUMENTATION / 001</span></div><div class="nl-doc-heading"><span class="nl-doc-kicker">RESEARCH, RECONSIDERED.</span><strong>THE DETAILS<br>MATTER<span aria-hidden="true">.</span></strong><p>Certificates of Analysis</p></div><div class="nl-doc-sheet"><div class="nl-doc-sheet-top"><span>VERIFIED LAB TESTING</span></div><div class="nl-doc-sheet-row"><span>COMPOUND</span><b>Retatrutide <small>· 20mg</small></b></div><div class="nl-doc-sheet-row"><span>LAB</span><b>Prodigy Labs</b></div><div class="nl-doc-sheet-row"><span>LAB SAMPLE</span><b>202607-PRO-005</b></div></div><div class="nl-doc-bottom"><span>SEARCH BY PRODUCT · STRENGTH · REPORT</span><a href="/coas">EXPLORE TESTING <span aria-hidden="true">↗</span></a></div></div></section>${homeResearchCallout()}${homeFAQ()}${homeEmailUpdates()}<a class="pure-floating-shop" href="/shop">Shop Now</a>`;
}
function detail(id) {
 const p=product(id);if(!p)return heading('Product','Product not found','Browse the current catalog.')+'<a href="/shop">View products</a>';
 const v=p.variants.find(x=>x.size===(selections[p.id]||new URLSearchParams(location.search).get('size')))||p.variants[0];
 selections[p.id]=v.size;
 const related=catalog.filter(x=>x.id!==p.id&&x.group===p.group).slice(0,6);
 const sizeButtons=p.variants.map(x=>`<button data-action="detail-size" data-id="${p.id}" data-size="${esc(x.size)}" aria-pressed="${x.size===v.size}">${esc(x.size)}</button>`).join('');
 return `<div class="ap-container nl-product-breadcrumb"><a href="/">Home</a> / <a href="/shop">Products</a> / ${esc(p.name)}</div><section class="ap-container ap-product-layout nl-detail"><div class="ap-detail-image"><img src="${esc(image(p,v.size))}" alt="${esc(p.name+' '+v.size+' label')}" fetchpriority="high"></div><div class="ap-detail-copy"><span class="ap-eyebrow">${esc(p.group)}</span><h1>${esc(p.name)} <span>(${esc(v.size)})</span></h1><p>${esc(p.blurb)}</p><p data-pure-dispatch-cutoff hidden></p><p data-pure-campaign-countdown data-campaign-product="${esc(p.id+':'+v.size)}" hidden></p><div class="ap-detail-price">${priceMarkup(v.price)} <span class="ap-fine">per unit</span></div><p class="nl-label">Strength: <strong>${esc(v.size)}</strong></p><div class="ap-size-options" role="group" aria-label="Choose a size">${sizeButtons}</div><div class="ap-actions nl-purchase" data-unit-price="${v.price}"><label class="ap-quantity"><span class="ap-sr">Quantity</span><button data-action="detail-quantity" data-step="-1" type="button" aria-label="Decrease quantity">−</button><input id="ap-detail-quantity" type="number" min="1" max="100" value="1" aria-label="Quantity"><button data-action="detail-quantity" data-step="1" type="button" aria-label="Increase quantity">+</button></label><button class="ap-button" data-action="detail-add" data-id="${p.id}" data-size="${esc(v.size)}">Add to Cart</button></div><div class="nl-product-saving-options" aria-label="Savings options">
  ${p.category==='injectables' ? `<a class="nl-product-saving-card nl-product-saving-card-member" href="/subscribe-and-save?product=${encodeURIComponent(p.id)}&amp;size=${encodeURIComponent(v.size)}"><span>SUBSCRIBE &amp; SAVE</span><strong>Build a monthly plan</strong><small>Save this strength and reorder when needed</small></a>` : ''}
  <a class="nl-product-saving-card nl-product-saving-card-bulk" href="/bulk-orders?product=${encodeURIComponent(p.id)}"><span>BULK ORDERS</span><strong>Save up to 60%</strong><small>50% off bulk list at 10+ units · 60% at 50+ units</small></a>
  </div><div class="ap-mobile-purchase"><div class="ap-mobile-price"><span>${esc(p.name)} · ${esc(v.size)}</span><strong data-mobile-total></strong></div><div class="ap-mobile-controls"><div class="ap-mobile-sizes" role="group" aria-label="Quick size selection">${sizeButtons}</div><button class="ap-button" data-action="detail-add" data-id="${p.id}" data-size="${esc(v.size)}">Add</button></div></div><div class="nl-mini-benefits"><span>✓ Member savings available</span><span>✓ Tracked delivery</span></div><a class="nl-document-link" href="/coas?product=${encodeURIComponent(p.id)}&amp;size=${encodeURIComponent(v.size)}"><svg class="nl-document-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none"><path d="M5.5 2.5h9l5 5v12a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 2.5 19.5 8H16a2 2 0 0 1-2-2V2.5Z" fill="currentColor"/><path d="M7 10.25h3m-3 2.5h9m-9 2.5h9m-9 2.5h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>View testing reports for ${esc(v.size)}</span></a><div class="ap-detail-tabs"><details open><summary>Description</summary><p>${esc(p.blurb)} ${esc(v.size)}. Laboratory research only. Not for human or animal use.</p></details><details><summary>Shipping & delivery</summary><p>Free standard shipping when eligible merchandise reaches <span data-cad-cents="14900" data-price-trim-whole="true">$149</span> after discounts and before points or store credit. Available delivery options and fees are confirmed at checkout. <a href="/shipping-policy.html">Shipping policy</a></p></details><details><summary>COAS & supplier documentation</summary><p>Original supplier reports are available where matched to this product and strength. They are not proof of the lot you will receive. Request the fulfilled-lot COA with your order.</p></details></div></div></section>${related.length?`<section class="ap-container ap-section nl-featured ap-related"><div class="ap-section-head"><h2 class="nl-related-title">RELATED PRODUCTS</h2></div><div class="nl-carousel" aria-label="Related products">${related.map(x=>card(x,{featured:true,quickAdd:true})).join('')}</div></section>`:''}`;
}
function bulkPage() {
 return `
  <section class="nl-wide-hero nl-bulk-hero">
   <div class="ap-container">
    <span class="nl-capsule pure-glow-pill">BULK ORDERS · SALE PRICING</span>
    <h1>BUY IN BULK. SAVE UP TO <strong>60%</strong>.</h1>
    <p>Save 50% on every unit at 10+ or 60% at 50+, based on bulk list prices. U.S. bulk orders ship with <strong>free 2-day express delivery after dispatch.</strong></p>
   </div>
  </section>
  <section class="ap-container nl-wide-benefits nl-bulk-benefits" aria-label="Bulk order highlights">
   <article class="nl-bulk-benefit" data-bulk-threshold="10">
    <strong class="nl-bulk-benefit-rate">50<span>%</span></strong><span class="nl-bulk-benefit-copy">Off bulk list at 10+</span><small>Per compound, strengths combined</small>
   </article>
   <article class="nl-bulk-benefit nl-bulk-benefit-best" data-bulk-threshold="50">
    <div class="nl-bulk-tier-head"><strong class="nl-bulk-benefit-rate">60<span>%</span></strong><span class="nl-bulk-best-value">Best value</span></div>
    <span class="nl-bulk-benefit-copy">Off bulk list at 50+</span><small>Applies to the full compound quantity</small>
   </article>
  </section>
  <div class="ap-container ap-workspace-layout nl-bulk-layout" id="ap-bulk-catalog">
   <div>
    <div class="ap-toolbar nl-bulk-toolbar">
     <label class="ap-sr" for="ap-bulk-query">Search products</label>
     <input id="ap-bulk-query" type="search" maxlength="120" value="${esc(bulkQuery)}" placeholder="Search compounds or categories">
    </div>
    <div class="nl-bulk-categories" role="group" aria-label="Product categories">${A.shopCategories.map(g=>`<button type="button" data-action="bulk-category" data-group="${esc(g)}" aria-pressed="${g===bulkGroup}">${esc(g==='All'?'All Products':g)}</button>`).join('')}</div>
    <div id="ap-bulk-rows" class="nl-bulk-grid"></div>
   </div>
   <aside class="ap-summary nl-bulk-summary" aria-label="Your bulk order"><div id="ap-bulk-summary"></div></aside>
  </div>
  <button class="nl-bulk-mobile-bar" type="button" data-action="bulk-open-summary" aria-haspopup="dialog" aria-controls="nl-bulk-sheet" aria-expanded="false">
   <span><strong data-bulk-bar-total>Bulk order</strong><small data-bulk-bar-detail>10+ units per product · up to 60% off bulk list</small></span><span aria-hidden="true">⌃</span>
  </button>
  <dialog id="nl-bulk-sheet" class="nl-bulk-sheet" aria-label="Your bulk order"><button type="button" class="nl-bulk-close" data-action="bulk-close-summary" aria-label="Close bulk order" autofocus>×</button></dialog>
  <section class="ap-container nl-bulk-faq">
   <div class="nl-bulk-faq-intro"><h2>Bulk order FAQs</h2><p>Volume pricing, eligible quantities and delivery.</p><a href="/contact">Contact us <span aria-hidden="true">↗</span></a></div>
   <div class="nl-bulk-faq-list">
    <details><summary>How are prices calculated?</summary><p>At 10 units of a compound, every unit of that compound is 50% off its bulk list price. At 50 units, the 60% discount applies to the bulk list price of every unit of that compound.</p></details>
    <details><summary>Can I combine strengths or compounds?</summary><p>Strengths of the same compound count together. Different compounds can go in one order, and each compound reaches its own tier.</p></details>
    <details><summary>Can I apply other offers to bulk pricing?</summary><p>The bulk tier is your merchandise discount. Coupon and partner codes, membership discounts and Crypto savings are available on eligible retail orders.</p></details>
    <details><summary>How is shipping calculated?</summary><p>US bulk orders include free two-day express shipping after dispatch. Other destinations show available delivery options and rates at checkout.</p></details>
    <details><summary>How do I complete my order?</summary><p>Choose your strengths and quantities, then select Checkout to review the order.</p></details>
   </div>
  </section>`;
}
function renderCart() {
 const root=$('#ap-cart-content');if(!root)return;
 const count=cartItemCount();
 $('#ap-cart-title').textContent=count>0?`Your Cart (${count})`:'Your Cart';
 if(!cart.length)return renderEmptyCart(root);
 const subtotal=cart.reduce((n,x)=>n+x.qty*x.price,0);const tierSavings=cart.reduce((n,x)=>n+(window.PureQuantityPricing?.discountCents(Math.round(x.price*100),x.qty)||0),0)/100;
 root.innerHTML=cart.map(x=>`<div class="ap-cart-line"><img src="${esc(image(product(x.id),x.size))}" alt="${esc(x.name+' '+x.size)}"><div><a href="/product/${x.id}?size=${encodeURIComponent(x.size)}"><strong>${esc(x.name)}</strong></a><small>${esc(x.size)} · ${priceMarkup(x.price)} each</small><div class="ap-quantity"><button data-action="cart-quantity" data-key="${esc(x.key)}" data-step="-1" aria-label="Decrease ${esc(x.name)} quantity">−</button><input value="${x.qty}" readonly aria-label="Quantity"><button data-action="cart-quantity" data-key="${esc(x.key)}" data-step="1" aria-label="Increase ${esc(x.name)} quantity">+</button></div></div><div><strong>${priceMarkup(x.qty*x.price)}</strong><button class="ap-remove" data-action="cart-remove" data-key="${esc(x.key)}">Remove</button></div></div>`).join('')+`<div class="ap-cart-totals"><strong>Merchandise subtotal</strong><strong>${priceMarkup(subtotal)}</strong></div>${tierSavings>0?`<div class="pure-cart-tier"><span>Quantity savings (before other offers)</span><strong>−${priceMarkup(tierSavings)}</strong></div><div class="pure-cart-tier pure-cart-tier-total"><span>Estimated merchandise total</span><strong>${priceMarkup(subtotal-tierSavings)}</strong></div>`:''}<p class="ap-fine">Coupons, delivery, tax, points and store credit are confirmed at checkout. Final totals and payment currency are confirmed at checkout.</p><a class="ap-button" href="/checkout">Proceed to Checkout</a><a class="ap-button ap-button-secondary" href="/shop">Continue Shopping</a>`;
 window.AltaCartNmi?.offer(root);
}

function shop() {
 const categoryLabels={All:'All','Mist Applicators':'Sprays'};
 return `<div class="pure-shop-page">
  <section class="pure-shop-hero"><div class="ap-container pure-shop-hero-inner">
   <span class="pure-shop-kicker">PURE / THE COLLECTION</span>
   <h1><span data-pure-collection-title>ALL PRODUCTS</span><span class="pure-shop-period">.</span></h1>
   <p data-pure-collection-intro>Exact strengths. Clear prices. One place.</p>
   <span class="pure-shop-watermark" aria-hidden="true">PURE</span>
  </div></section>
  <section class="ap-container nl-shop">
   <header class="nl-shop-header"><span class="pure-shop-section-label">CURATED RESEARCH CATALOG</span><h2>Find your next compound.</h2><p>Browse the collection and choose the precise strength for your research.</p></header>
   <div class="ap-toolbar nl-shop-controls">
    <label class="nl-shop-search"><span class="ap-sr">Search products</span><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.7"></circle><path d="m16 16 5 5"></path></svg><input id="ap-catalog-query" type="search" placeholder="Search products" value="${esc(state.query)}" maxlength="120"></label>
    <div class="nl-shop-sort">
     <label class="nl-shop-sort-label" for="ap-catalog-sort">Sort by:</label>
     <select id="ap-catalog-sort">
      <option value="popular" ${state.sort==='popular'?'selected':''}>Best Selling</option>
      <option value="low" ${state.sort==='low'?'selected':''}>Price: Low to High</option>
      <option value="high" ${state.sort==='high'?'selected':''}>Price: High to Low</option>
      <option value="name" ${state.sort==='name'?'selected':''}>Name: A–Z</option>
     </select>
    </div>
   </div>
   <div class="nl-filter-pills" role="group" aria-label="Product categories">${shopCategories.map(group=>`<button type="button" data-filter-group="${esc(group)}" aria-pressed="${state.group===group}">${esc(categoryLabels[group]??group)}</button>`).join('')}</div>
   <div class="ap-grid" id="ap-catalog-grid"></div>
   <button class="ap-button ap-button-secondary ap-load-more" id="ap-load-more" data-action="more">Load More Products</button>
  </section>
 </div>`;
}
function contactPage(businessContact){return `<div class="pure-contact-page"><section class="pure-contact-hero"><div class="ap-container pure-contact-hero-inner"><span class="pure-contact-kicker">PURE / CONTACT</span><h1>LET'S TALK.<br><em>MAKE IT PURE.</em></h1><p>Questions about orders, documentation or your research program? Get in touch with our team.</p><div class="pure-contact-chips"><span>ORDER SUPPORT</span><span>DOCUMENTATION</span><span>PARTNERSHIPS</span></div><div class="pure-contact-watermark" aria-hidden="true">PURE</div></div></section><section class="ap-container pure-contact-main">${businessContact}<aside class="pure-contact-side"><span class="pure-contact-caption">DIRECT SUPPORT / 001</span><h2>HERE TO<br>HELP.</h2><p>For an existing order, include the order number from your PURE email and the email address you used at checkout. For documentation questions, include the product and strength.</p><a class="pure-contact-email" href="mailto:support@getpurelabs.com">support@getpurelabs.com <span aria-hidden="true">↗</span></a><div class="pure-contact-links"><a href="/track-order"><span><b>01</b><strong>Order status & tracking</strong></span><span aria-hidden="true">↗</span></a><a href="/coas"><span><b>02</b><strong>Certificates of Analysis</strong></span><span aria-hidden="true">↗</span></a><a href="/bulk-orders"><span><b>03</b><strong>Bulk orders</strong></span><span aria-hidden="true">↗</span></a></div><small class="pure-contact-motto">PURE — RESEARCH, RECONSIDERED.</small></aside><section class="pure-contact-form-card" aria-labelledby="pure-contact-form-title"><span class="pure-contact-caption">SEND A REQUEST / 002</span><h2 id="pure-contact-form-title">How can we help?</h2><p>Tell us what you need and we'll route your message to the right team.</p>${inquiryForm('contact')}</section></section><div class="ap-container pure-contact-outro"><span>EXPLORE <a href="/shop">PRODUCTS ↗</a></span><span>REVIEW <a href="/coas">DOCUMENTATION ↗</a></span></div></div>`;}
function partnerPage(){return `<div class="pure-partner-page"><section class="pure-partner-hero"><div class="ap-container pure-partner-hero-inner"><div class="pure-partner-hero-copy"><span class="pure-partner-kicker">PURE / THE PARTNER NETWORK</span><h1>PARTNER WITH<br><em>PURE.</em></h1><p>Thoughtful collaborations. Clear communication. A direct connection to our research community.</p><a class="pure-partner-hero-link" href="#pure-partner-inquiry">START A CONVERSATION <span aria-hidden="true">↗</span></a></div><span class="pure-partner-watermark" aria-hidden="true">PURE</span></div></section><section class="ap-container pure-partner-content"><div class="pure-partner-steps"><div class="pure-partner-intro"><span class="pure-partner-small">01 / HOW IT WORKS</span><h2>Simple to start.<br>Built on clarity.</h2><p>Tell us about your audience, organization, or proposed collaboration. We’ll review the details and explain the next steps.</p></div><div class="pure-partner-step-list"><article class="pure-partner-step"><b>01</b><div><h3>Introduce yourself</h3><p>Share your website, audience and proposed collaboration using the form.</p></div></article><article class="pure-partner-step"><b>02</b><div><h3>Agree on your terms</h3><p>Referral rates, attribution and payouts are confirmed individually before activation.</p></div></article><article class="pure-partner-step"><b>03</b><div><h3>Stay connected</h3><p>Manage your profile and partnership inquiries in your account.</p><a href="/account/partner">Open partner dashboard <span aria-hidden="true">↗</span></a></div></article></div></div><section class="pure-partner-form" id="pure-partner-inquiry" aria-labelledby="pure-partner-form-title"><span class="pure-partner-small">02 / GET IN TOUCH</span><h2 id="pure-partner-form-title">Start your partnership inquiry.</h2><p>Introduce your research community or business and let us know how you’d like to work together.</p>${inquiryForm('partner')}</section></section><section class="ap-container pure-partner-outro"><span>EXPLORE <a href="/shop">THE CATALOG ↗</a></span><span>NEED SUPPORT? <a href="/contact">CONTACT PURE ↗</a></span></section></div>`;}
module.exports={store:{card,home,shop,detail,renderCart},workspace:{contactPage,partnerPage,bulkPage}};
