'use strict';

// The build embeds these functions within the storefront's catalog and cart scope.
function card(p, options = {}) {
  const v = cardVariant(p);
  const url = '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
  const label = esc(p.name + ' ' + v.size);
  const choose = p.variants.length > 1;
  const actionLabel = purchaseLabel(p.id);
  const featuredAction = options.quickAdd ? `<div class="ap-catalog-actions merchandise-action">
    <button class="ap-catalog-action" type="button" data-action="${choose ? 'catalog-options' : 'add'}" data-id="${esc(p.id)}" ${choose ? 'aria-haspopup="dialog"' : `data-size="${esc(v.size)}" data-open-cart`} aria-label="${esc(actionLabel + ' · ' + p.name)}">${esc(actionLabel)}</button></div>` : '';
  return `<article class="ap-product-card nl-product pa-product merchandise-card" data-product="${esc(p.id)}">
    <a class="ap-product-image ap-catalog-view merchandise-image" href="${url}" aria-label="${label} — product details">
      <img src="${esc(image(p, v.size))}" alt="${label} product label" width="1081" height="1455" loading="lazy" decoding="async">
      ${cardBadge(p,v)}
    </a>
    <div class="nl-featured-meta merchandise-meta">
      <h3><a href="${url}">${esc(p.name)}</a></h3>
      <div class="merchandise-spec">
        <span class="pc-card-variant">${esc(v.size)}<span class="merchandise-unit"> per unit</span></span>
        <div class="ap-card-price-line"><strong class="nl-featured-price">${priceMarkup(v.price,{trimWhole:true})}</strong></div>
      </div>
      ${options.featured ? featuredAction : `<label class="merchandise-select">Size<select data-card-size="${esc(p.id)}">${p.variants.map(x=>`<option value="${esc(x.size)}" ${x.size===v.size?'selected':''}>${esc(x.size)}</option>`).join('')}</select></label><div class="merchandise-action"><button type="button" data-action="add" data-open-cart data-id="${esc(p.id)}" data-size="${esc(v.size)}">Add to cart</button></div>`}
    </div>
  </article>`;
}

function shop() {
  const labels = {All:'All products','Mist Applicators':'Sprays'};
  return `<div class="collection-store">
    <header class="collection-cover">
      <img src="/assets/pure-studio-optics.webp" alt="" width="1080" height="806" decoding="async">
      <div><h1><span data-pure-collection-title>ALL PRODUCTS</span>.</h1>
      <p data-pure-collection-intro>Find your compound. Choose your exact strength.</p></div>
    </header>
    <section class="collection-body" aria-label="Product catalog">
      <div class="collection-controls nl-shop-controls">
        <label class="collection-search"><span class="ap-sr">Search products</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="10" cy="10" r="6.4"></circle><path d="m15 15 5 5"></path></svg><input id="ap-catalog-query" type="search" placeholder="Find a compound" value="${esc(state.query)}" maxlength="120" enterkeyhint="search" autocomplete="off"></label>
        <div class="collection-sort"><label for="ap-catalog-sort">Sort</label><select id="ap-catalog-sort">${[['popular','Best Selling'],['low','Price: low to high'],['high','Price: high to low'],['name','Name: A–Z']].map(([val,text])=>`<option value="${val}" ${state.sort===val?'selected':''}>${text}</option>`).join('')}</select></div>
        <nav class="nl-filter-pills collection-categories" aria-label="Product categories">${shopCategories.map(group=>`<button type="button" data-filter-group="${esc(group)}" aria-pressed="${state.group===group}">${esc(labels[group]??group)}</button>`).join('')}</nav>
      </div>
      <header class="nl-shop-header collection-results"><span data-collection-results role="status"></span><a href="/shop/browse">Advanced filters</a></header>
      <div class="collection-wall" id="ap-catalog-grid"></div>
      <div class="collection-more"><button type="button" id="ap-load-more" data-action="more">Show more products</button></div>
    </section>
  </div>`;
}

function detail(id) {
  const p=product(id);
  if(!p)return heading('Product','Product not found','Browse the current catalog.')+'<a href="/shop">View products</a>';
  const v=p.variants.find(x=>x.size===(selections[p.id]||new URLSearchParams(location.search).get('size')))||p.variants[0];
  selections[p.id]=v.size;
  document.title=p.name+' '+v.size+' | PURE';
  const related=catalog.filter(x=>x.id!==p.id&&x.group===p.group).slice(0,6);
  const strengthLabel=p.category==='supplies'?'Size':'Strength';
  const sizeButtons=p.variants.map(x=>`<button type="button" data-action="detail-size" data-id="${esc(p.id)}" data-size="${esc(x.size)}" aria-pressed="${x.size===v.size}">${esc(x.size)}</button>`).join('');
  const art=esc(image(p,v.size));
  const data=`data-id="${esc(p.id)}" data-size="${esc(v.size)}"`;
  const docs='/coas?product='+encodeURIComponent(p.id)+'&amp;size='+encodeURIComponent(v.size);
  const ctas=`<button type="button" class="product-add" data-action="detail-add" ${data}>Add to cart</button><button type="button" class="product-buy" data-action="detail-checkout" ${data}>Checkout</button>`;
  return `<div class="product-spread">
    <nav class="product-crumb" aria-label="Breadcrumb"><a href="/shop">All products</a><span aria-hidden="true">/</span><span aria-current="page">${esc(p.name)}</span></nav>
    <section class="nl-detail product-layout" aria-label="Product and purchase options">
      <header class="product-heading">
        <p>${esc(p.category==='supplies'?'Laboratory supplies':categoryOf(p))}</p>
        <h1>${esc(p.name)} <span>(${esc(v.size)})</span></h1>
        <div class="product-unit-price">${priceMarkup(v.price)} <small>per unit</small></div>
      </header>
      <section class="pa-gallery-wrap product-studio" aria-label="Product photography">
        <div id="product-gallery" class="product-slides" data-art-gallery tabindex="0" role="region" aria-label="${esc(p.name)} product images">
          <figure data-art-gallery-slide class="product-shot shot-full"><img src="${art}" alt="${esc(p.name+' '+v.size+' full product view')}" width="1081" height="1455" fetchpriority="high" decoding="async"></figure>
          <figure data-art-gallery-slide class="product-shot shot-detail"><img src="${art}" alt="${esc(p.name+' '+v.size+' label close-up')}" width="1081" height="1455" loading="lazy" decoding="async"></figure>
          <figure data-art-gallery-slide class="product-shot shot-case"><img src="/assets/pure-studio-case.webp" alt="PURE presentation case and fitted insert" width="1080" height="806" loading="lazy" decoding="async"></figure>
        </div>
        <div class="product-gallery-tabs" role="group" aria-label="Choose product image">${['Product','Label detail','Packaging'].map((name,i)=>`<button type="button" data-art-gallery-index="${i}" aria-controls="product-gallery" aria-label="View ${name.toLowerCase()}" aria-pressed="${i===0}">${name}</button>`).join('')}</div>
      </section>
      <section class="ap-detail-copy product-order" aria-label="Configure your order">
        <div class="product-options">
          <div class="product-options-heading"><h2>${strengthLabel}</h2><span>${p.variants.length} ${p.variants.length===1?'option':'options'}</span></div>
          <div class="ap-size-options product-sizes" role="group" aria-label="Choose ${strengthLabel.toLowerCase()}">${sizeButtons}</div>
        </div>
        <div class="product-actions nl-purchase" data-unit-price="${v.price}">
          <div class="product-quantity"><label for="ap-detail-quantity">Quantity</label><div class="product-stepper"><button type="button" data-action="detail-quantity" data-step="-1" aria-label="Decrease quantity">−</button><input id="ap-detail-quantity" type="number" inputmode="numeric" min="1" max="100" step="1" value="1"><button type="button" data-action="detail-quantity" data-step="1" aria-label="Increase quantity">+</button></div></div>
          <div class="pa-purchase-buttons product-ctas">${ctas}</div>
        </div>
        <p data-pure-dispatch-cutoff hidden></p><p data-pure-campaign-countdown data-campaign-product="${esc(p.id+':'+v.size)}" hidden></p>
        <a class="product-report-link" href="${docs}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 2.5h10L20 7v14.5H5zM15 3v5h5M8 12h9M8 16h7"/></svg><span>Testing reports</span><small>${esc(v.size)}</small></a>
        <div class="product-accordion">
          <details open><summary>Product details</summary><p>${esc(p.blurb)}</p><p>Laboratory research only. Not for human or animal use.</p></details>
          <details><summary>Shipping &amp; delivery</summary><p>Free priority shipping when eligible merchandise reaches $250 after discounts and before points or store credit. Delivery options and fees are confirmed at checkout. <a href="/shipping-policy">Shipping policy</a></p></details>
          <details><summary>Lot documentation</summary><p>Available supplier reports cover the sample identified on each report. Request a matching certificate for your fulfilled lot with your order.</p></details>
        </div>
        <div class="product-programs" aria-label="Ordering programs">
          ${p.category==='injectables'?`<a class="nl-product-saving-card nl-product-saving-card-member" href="/subscribe-and-save?product=${encodeURIComponent(p.id)}&amp;size=${encodeURIComponent(v.size)}"><span>SUBSCRIBE &amp; SAVE</span><strong>Monthly orders</strong><small>Explore monthly ordering for this strength.</small></a>`:''}
          <a class="nl-product-saving-card nl-product-saving-card-bulk" href="/bulk-orders?product=${encodeURIComponent(p.id)}"><span>BULK ORDERS</span><strong>Save up to 60%</strong><small>View quantity tiers and eligibility.</small></a>
        </div>
      </section>
      <aside class="ap-mobile-purchase product-dock" aria-label="Quick purchase">
        <details class="dock-options"><summary aria-label="Change selected ${strengthLabel.toLowerCase()}"><span>${esc(v.size)}</span><small>Change</small></summary><div class="ap-mobile-sizes product-sizes" role="group" aria-label="Quick ${strengthLabel.toLowerCase()} selection">${sizeButtons}</div></details>
        <div class="ap-mobile-controls product-dock-main"><strong data-mobile-total>${priceMarkup(v.price,{trimWhole:true})}</strong><div class="pa-mobile-buttons product-ctas">${ctas}</div></div>
      </aside>
    </section>
    ${related.length?`<section class="ap-related product-related"><header><h2>Related products</h2><a href="/shop">View all</a></header><div class="product-rail">${related.map(x=>card(x,{featured:true,quickAdd:true})).join('')}</div></section>`:''}
  </div>`;
}

module.exports={card,shop,detail};
