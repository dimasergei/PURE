'use strict';

// Installed inside the existing storefront closure by the build. Catalog data,
// pricing, variant selection, cart state and all purchase handlers stay there.
function card(p, options = {}) {
  const v = cardVariant(p);
  const url = '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
  const artwork = `<a class="ap-product-image pc-card-art pa-card-art" href="${url}" aria-label="${esc(p.name + ' ' + v.size + ' — view product')}">
    <span class="pa-card-art-label" aria-hidden="true"><span>PURE</span><span>RESEARCH MATERIALS</span></span>
    ${cardBadge(p, v)}
    <img src="${esc(image(p, v.size))}" alt="${esc(p.name + ' ' + v.size + ' product label')}" width="1081" height="1455" loading="lazy" decoding="async">
    <span class="pa-card-art-bottom" aria-hidden="true"><span>${esc(v.size)}</span><span class="pa-card-plus">+</span></span>
  </a>`;
  if (options.featured) {
    return `<article class="ap-product-card nl-product nl-featured-product pc-product pa-product" data-product="${esc(p.id)}">
      ${artwork}
      <div class="nl-featured-meta pa-card-meta">
        <h3><a href="${url}">${esc(p.name)}</a></h3>
        <div class="ap-card-price-line"><strong class="nl-featured-price">${priceMarkup(v.price, {trimWhole:true})}</strong></div>
        <span class="pc-card-variant pa-card-strength">${esc(v.size)}<span aria-hidden="true"> / </span><span>per unit</span></span>
        ${options.quickAdd ? catalogCardAction(p, v) : ''}
      </div>
    </article>`;
  }
  return `<article class="ap-product-card nl-product pc-product pc-product-select pa-product" data-product="${esc(p.id)}">
    ${artwork}
    <div class="ap-card-body pa-card-meta pa-card-select">
      <h3><a href="${url}">${esc(p.name)} <span>(${esc(v.size)})</span></a></h3>
      <label class="nl-size-label"><span class="ap-sr">Size for ${esc(p.name)}</span><select class="ap-card-size" data-card-size="${esc(p.id)}">${p.variants.map(x => `<option value="${esc(x.size)}" ${x.size === v.size ? 'selected' : ''}>${esc(x.size)}</option>`).join('')}</select></label>
      <div class="nl-prices"><strong class="ap-card-price">${priceMarkup(v.price)}</strong><small>per unit</small></div>
      <div class="nl-card-actions"><a class="ap-button ap-button-secondary" href="${url}">View More</a><button class="ap-add" type="button" data-action="add" data-id="${esc(p.id)}" data-size="${esc(v.size)}" data-quantity="1">Add to Cart</button></div>
    </div>
  </article>`;
}

function shop() {
  const categoryLabels = {All:'All products', 'Mist Applicators':'Sprays'};
  return `<div class="pure-shop-page pc-shop pa-catalog">
    <section class="pa-catalog-masthead" aria-labelledby="pa-catalog-title">
      <div class="pa-catalog-title-block">
        <div class="pa-catalog-eyebrow"><span>THE PURE COLLECTION</span><span>01 / CATALOG</span></div>
        <h1 id="pa-catalog-title"><span data-pure-collection-title>ALL PRODUCTS</span><span class="pa-catalog-title-dot" aria-hidden="true">.</span></h1>
        <div class="pa-catalog-masthead-foot"><p data-pure-collection-intro>Find your compound. Choose your exact strength.</p><a href="/coas">Explore testing <span aria-hidden="true">↗</span></a></div>
      </div>
      <figure class="pa-catalog-study"><img src="/assets/pure-material-study.webp" alt="" width="1600" height="1200" fetchpriority="high" decoding="async"><figcaption><span>FORM. MATERIAL. DETAIL.</span><span>PURE / MATERIAL STUDY</span></figcaption></figure>
    </section>
    <section class="pa-catalog-content nl-shop" aria-label="Browse the collection">
      <div class="pa-catalog-tools">
        <div class="ap-toolbar nl-shop-controls pa-catalog-controls">
          <label class="nl-shop-search pa-catalog-search"><span class="ap-sr">Search products</span><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.7"></circle><path d="m16 16 5 5"></path></svg><input id="ap-catalog-query" type="search" placeholder="Find a compound" value="${esc(state.query)}" maxlength="120" enterkeyhint="search" autocomplete="off"></label>
          <div class="nl-shop-sort pa-catalog-sort"><label for="ap-catalog-sort">Sort</label><select id="ap-catalog-sort">
            <option value="popular" ${state.sort === 'popular' ? 'selected' : ''}>Best Selling</option>
            <option value="low" ${state.sort === 'low' ? 'selected' : ''}>Price: Low to High</option>
            <option value="high" ${state.sort === 'high' ? 'selected' : ''}>Price: High to Low</option>
            <option value="name" ${state.sort === 'name' ? 'selected' : ''}>Name: A–Z</option>
          </select></div>
        </div>
        <div class="nl-filter-pills pa-catalog-categories" role="group" aria-label="Product categories">${shopCategories.map(group => `<button type="button" data-filter-group="${esc(group)}" aria-pressed="${state.group === group}">${esc(categoryLabels[group] ?? group)}</button>`).join('')}</div>
      </div>
      <header class="nl-shop-header pa-catalog-grid-head"><p>Exact strengths. Clear prices.</p><span class="pa-catalog-edition">LABORATORY RESEARCH ONLY</span></header>
      <div class="ap-grid pa-catalog-grid" id="ap-catalog-grid"></div>
      <div class="pa-catalog-load"><button class="ap-button ap-button-secondary ap-load-more" id="ap-load-more" data-action="more" type="button">Explore more products <span aria-hidden="true">↓</span></button></div>
      <aside class="pa-catalog-documentation"><span>KNOW THE DETAILS.</span><p>Original supplier reports, organized by compound and strength.</p><a href="/coas">Open the testing library <span aria-hidden="true">↗</span></a></aside>
    </section>
  </div>`;
}

function detail(id) {
  const p = product(id);
  if (!p) return heading('Product', 'Product not found', 'Browse the current catalog.') + '<a href="/shop">View products</a>';
  const v = p.variants.find(x => x.size === (selections[p.id] || new URLSearchParams(location.search).get('size'))) || p.variants[0];
  selections[p.id] = v.size;
  document.title = p.name + ' ' + v.size + ' | PURE';
  const related = catalog.filter(x => x.id !== p.id && x.group === p.group).slice(0, 6);
  const sizeButtons = p.variants.map(x => `<button type="button" data-action="detail-size" data-id="${esc(p.id)}" data-size="${esc(x.size)}" aria-pressed="${x.size === v.size}">${esc(x.size)}</button>`).join('');
  const art = esc(image(p, v.size));
  const purchaseData = `data-id="${esc(p.id)}" data-size="${esc(v.size)}"`;
  return `<div class="pc-detail-page pa-detail">
    <nav class="nl-product-breadcrumb pa-detail-breadcrumb" aria-label="Breadcrumb"><a href="/shop"><span aria-hidden="true">←</span> The collection</a><span aria-current="page">${esc(p.name)}</span><span class="pa-detail-edition" aria-hidden="true">PURE / RESEARCH MATERIALS</span></nav>
    <section class="ap-product-layout nl-detail pa-detail-layout">
      <div class="pc-gallery-wrap pa-gallery-wrap">
        <div class="pa-gallery-heading"><span>THE PRODUCT / ${esc(v.size)}</span><span>PURE</span></div>
        <div class="ap-detail-image pc-product-gallery pa-product-gallery" id="pa-product-gallery" data-art-gallery tabindex="0" role="region" aria-label="${esc(p.name + ' product images. Swipe or use arrow keys to explore.')}">
          <figure class="pc-product-frame pa-product-frame" id="pa-gallery-0" data-art-gallery-slide>
            <span class="pa-gallery-word" aria-hidden="true">PURE</span>
            <img src="${art}" alt="${esc(p.name + ' ' + v.size + ' label')}" width="1081" height="1455" fetchpriority="high" decoding="async">
            <figcaption><span>01 / FULL VIEW</span><span>${esc(v.size)}</span></figcaption>
          </figure>
          <figure class="pc-product-frame pc-product-frame-detail pa-product-frame pa-product-frame-close" id="pa-gallery-1" data-art-gallery-slide>
            <img src="${art}" alt="${esc('Close-up of the ' + p.name + ' ' + v.size + ' product label')}" width="1081" height="1455" loading="lazy" decoding="async">
            <figcaption><span>02 / LABEL DETAIL</span><span>${esc(v.size)}</span></figcaption>
          </figure>
          <figure class="pc-product-frame pa-product-frame pa-product-frame-packaging" id="pa-gallery-2" data-art-gallery-slide>
            <img src="/assets/pure-packaging-assembly.webp" alt="PURE packaging presentation" width="1600" height="1200" loading="lazy" decoding="async">
            <figcaption><span>03 / THE PRESENTATION</span><span>PURE PACKAGING</span></figcaption>
          </figure>
        </div>
        <div class="pa-gallery-footer">
          <div class="pa-gallery-thumbnails" role="group" aria-label="Choose product image">
            <button type="button" data-art-gallery-index="0" aria-label="View full product" aria-controls="pa-product-gallery" aria-pressed="true"><img src="${art}" alt="" width="54" height="72" loading="lazy"><span>01</span></button>
            <button type="button" data-art-gallery-index="1" aria-label="View product label detail" aria-controls="pa-product-gallery" aria-pressed="false"><img src="${art}" alt="" width="54" height="72" loading="lazy"><span>02</span></button>
            <button type="button" data-art-gallery-index="2" aria-label="View PURE packaging" aria-controls="pa-product-gallery" aria-pressed="false"><img src="/assets/pure-packaging-assembly.webp" alt="" width="72" height="54" loading="lazy"><span>03</span></button>
          </div>
          <span class="pa-gallery-instruction">SWIPE TO EXPLORE <span aria-hidden="true">↔</span></span>
        </div>
      </div>
      <div class="ap-detail-copy pa-purchase-panel">
        <div class="pa-purchase-topline"><span class="ap-eyebrow">${esc(p.group)}</span><span>RESEARCH ONLY</span></div>
        <h1>${esc(p.name)} <span>(${esc(v.size)})</span></h1>
        <p class="pc-detail-intro">${esc(p.blurb)}</p>
        <p data-pure-dispatch-cutoff hidden></p><p data-pure-campaign-countdown data-campaign-product="${esc(p.id + ':' + v.size)}" hidden></p>
        <div class="pc-price-row pa-purchase-price"><div class="ap-detail-price">${priceMarkup(v.price)} <span class="ap-fine">per unit</span></div><span class="pa-purchase-currency">EXACT STRENGTH.<br>CLEAR PRICING.</span></div>
        <div class="pa-strength-heading"><p class="nl-label">Strength: <strong>${esc(v.size)}</strong></p><span>01 / SELECT</span></div>
        <div class="ap-size-options pa-size-options" role="group" aria-label="Choose a size">${sizeButtons}</div>
        <div class="ap-actions nl-purchase pa-purchase-actions" data-unit-price="${v.price}">
          <div class="pa-quantity-row"><span>Quantity</span><div class="ap-quantity"><button data-action="detail-quantity" data-step="-1" type="button" aria-label="Decrease quantity">−</button><input id="ap-detail-quantity" type="number" inputmode="numeric" min="1" max="100" step="1" value="1" aria-label="Quantity"><button data-action="detail-quantity" data-step="1" type="button" aria-label="Increase quantity">+</button></div></div>
          <div class="pa-purchase-buttons"><button class="ap-button pa-add-button" type="button" data-action="detail-add" ${purchaseData}>Add to Cart <span aria-hidden="true">+</span></button><button class="ap-button pa-checkout-button" type="button" data-action="detail-checkout" ${purchaseData}>Checkout <span aria-hidden="true">↗</span></button></div>
        </div>
        <div class="nl-mini-benefits pa-purchase-assurance"><span>Clear unit pricing</span><span>Tracked delivery</span></div>
        <a class="nl-document-link pa-document-link" href="/coas?product=${encodeURIComponent(p.id)}&amp;size=${encodeURIComponent(v.size)}"><svg class="nl-document-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none"><path d="M5.5 2.5h9l5 5v12a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 2.5 19.5 8H16a2 2 0 0 1-2-2V2.5Z" fill="currentColor"/><path d="M7 10.25h3m-3 2.5h9m-9 2.5h9m-9 2.5h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>View testing reports for ${esc(v.size)}</span><span class="pc-link-arrow" aria-hidden="true">↗</span></a>
        <div class="ap-detail-tabs pa-product-information">
          <details><summary>Description</summary><p>${esc(p.blurb)} ${esc(v.size)}. Laboratory research only. Not for human or animal use.</p></details>
          <details><summary>Shipping &amp; delivery</summary><p>Free priority shipping when eligible merchandise reaches $250 after discounts and before points or store credit. Available delivery options and fees are confirmed at checkout. <a href="/shipping-policy.html">Shipping policy</a></p></details>
          <details><summary>COAS &amp; supplier documentation</summary><p>Original supplier reports are available where matched to this product and strength. They are not proof of the lot you will receive. Request the fulfilled-lot COA with your order.</p></details>
        </div>
        <div class="nl-product-saving-options pa-purchase-programs" aria-label="Savings options">
          ${p.category === 'injectables' ? `<a class="nl-product-saving-card nl-product-saving-card-member" href="/subscribe-and-save?product=${encodeURIComponent(p.id)}&amp;size=${encodeURIComponent(v.size)}"><span>SUBSCRIBE &amp; SAVE</span><strong>Build a monthly plan</strong><small>Save this strength and reorder when needed</small></a>` : ''}
          <a class="nl-product-saving-card nl-product-saving-card-bulk" href="/bulk-orders?product=${encodeURIComponent(p.id)}"><span>BULK ORDERS</span><strong>Save up to 60%</strong><small>50% off 10+ units · 60% off 50+ units</small></a>
        </div>
        <div class="ap-mobile-purchase pa-mobile-purchase">
          <div class="ap-mobile-price"><span>${esc(p.name)} · ${esc(v.size)}</span><strong data-mobile-total></strong></div>
          <div class="ap-mobile-controls"><div class="ap-mobile-sizes" role="group" aria-label="Quick size selection">${sizeButtons}</div><div class="pa-mobile-buttons"><button class="ap-button pa-add-button" type="button" data-action="detail-add" ${purchaseData}>Add</button><button class="ap-button pa-checkout-button" type="button" data-action="detail-checkout" ${purchaseData}>Checkout <span aria-hidden="true">↗</span></button></div></div>
        </div>
      </div>
    </section>
    ${related.length ? `<section class="ap-section nl-featured ap-related pa-related"><div class="ap-section-head"><div><span class="pc-section-eyebrow">CONTINUE EXPLORING</span><h2 class="nl-related-title">THE COLLECTION<span aria-hidden="true">.</span></h2></div><a class="pc-collection-link" href="/shop">View all <span aria-hidden="true">↗</span></a></div><div class="nl-carousel pa-related-rail" aria-label="Related products">${related.map(x => card(x, {featured:true, quickAdd:true})).join('')}</div></section>` : ''}
  </div>`;
}

module.exports = {card, shop, detail};
