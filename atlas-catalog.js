/* Shared catalog composition for static documents, native queries and the live storefront. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PureCatalog = factory();
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const productUrl = (p, v) => '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
  const format = p => p.category === 'supplies' ? 'Volume' : 'Strength';
  const type = p => p.category === 'supplies' ? 'Laboratory supply' : p.premixed_blend ? 'Premixed blend' : 'Research compound';
  const arrow = '<span aria-hidden="true" class="ax-arrow">↗</span>';
  function stage(p, v, io, main, eager) {
    const src = io.image(p, v.size);
    return '<img class="ax-vial" src="'+esc(src)+'" width="1081" height="1455" decoding="async" alt="'+esc(p.name+' '+v.size+' product label')+'" '+(main||eager?'loading="eager"':'loading="lazy"')+(main?' fetchpriority="high"':'')+'>';
  }
  function card(p, v, io, opt = {}) {
    const url = productUrl(p,v), sizes = opt.variants || p.variants;
    const action = opt.quickAdd === false ? '' : opt.actions || '<button type="button" class="ap-catalog-action ax-card-buy" data-action="'+(p.variants.length>1?'catalog-options':'add')+'" data-id="'+esc(p.id)+'" '+(p.variants.length>1?'aria-haspopup="dialog"':'data-size="'+esc(v.size)+'" data-open-cart')+' aria-label="'+esc((io.purchaseLabel?.(p.id)||'Add to cart')+' · '+p.name)+'">'+esc(io.purchaseLabel?.(p.id)||'Add to cart')+'</button>';
    const info = sizes.length === 1 ? v.size : sizes.length+' '+(p.category==='supplies'?'volumes':'strengths');
    return '<article class="ax-item ap-product-card nl-featured-product'+(opt.query?' pc-card':'')+'" data-product="'+esc(p.id)+'" data-format="'+esc(p.category)+'"><a class="ax-card-stage ap-product-image'+(opt.query?' pc-card-image':'')+'" href="'+esc(url)+'" aria-label="'+esc('View '+p.name+' '+v.size)+'"><span class="ax-stage-spec">'+esc(v.size)+'</span>'+ (io.badge?.(p,v)||'')+stage(p,v,io,false,opt.eager)+'</a><div class="ax-card-info nl-featured-meta"><h3><a class="ap-catalog-view" href="'+esc(url)+'">'+esc(p.name)+'</a></h3><div class="ax-card-facts"><span>'+esc(info)+'</span><strong class="nl-featured-price">'+io.price(v.price,{trimWhole:true})+'</strong></div>'+action+'</div></article>';
  }
  function catalogHead(title, description) {
    return '<header class="ax-catalog-head"><div><a href="/">PURE</a><span aria-hidden="true">/</span><span>Products</span></div><h1 data-pure-collection-title>'+esc(title)+'</h1><p data-pure-collection-intro>'+esc(description)+'</p></header>';
  }
  function collection(products, state, io, cards) {
    const groups = ['All','Peptides','Mist Applicators','Supplies'];
    const sort = [['popular','Catalog order'],['low','Price ↑'],['high','Price ↓'],['name','Name A–Z']];
    const options = sort.map(([value,label]) => `<option value="${value}"${value===state.sort?' selected':''}>${label}</option>`).join('');
    const choices = groups.map(group => `<button type="button" data-filter-group="${esc(group)}" aria-pressed="${state.group===group}">${esc(group==='Mist Applicators'?'Sprays':group)}</button>`).join('');
    return `<section class="ax-catalog" data-atlas-collection>
      ${catalogHead('Compound index','Research compounds and laboratory supplies, listed by exact strength and unit price.')}
      <div class="ax-tools">
        <form action="/shop/browse" role="search" class="ax-search">
          <label class="ap-sr" for="ap-catalog-query">Search products or strengths</label>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>
          <input id="ap-catalog-query" name="q" value="${esc(state.query)}" type="search" placeholder="Search name or strength" maxlength="120">
          <button type="submit" aria-label="Open full search">↵</button>
        </form>
        <div class="ax-sort"><label for="ap-catalog-sort">Sort</label><select id="ap-catalog-sort">${options}</select></div>
        <a class="ax-filter-link" href="/shop/browse">All filters ${arrow}</a>
      </div>
      <div class="ax-catalog-nav">
        <div class="nl-filter-pills" role="group" aria-label="Product categories">${choices}</div>
        <output data-collection-count>${products.length} product${products.length===1?'':'s'}</output>
      </div>
      <div class="ax-grid" id="ap-catalog-grid">${cards}</div>
      <div class="ax-catalog-foot">
        <button class="ap-button ap-load-more" id="ap-load-more" data-action="more">Show more products</button>
        <a href="/shop/browse">Search by research area, size or availability ${arrow}</a>
      </div>
    </section>`;
  }
  function sizeButtons(p, v) {
    return p.variants.map(x=>'<button type="button" data-action="detail-size" data-id="'+esc(p.id)+'" data-size="'+esc(x.size)+'" aria-pressed="'+(x.size===v.size)+'">'+esc(x.size)+'</button>').join('');
  }
  function detail(p, v, io, related) {
    const id = encodeURIComponent(p.id);
    const size = encodeURIComponent(v.size);
    const buttons = sizeButtons(p, v);
    const group = io.groups?.[p.group] || type(p);
    const docs = '/coas?product=' + id + '&amp;size=' + size;
    const selected = esc(v.size);
    const add = `data-action="detail-add" data-id="${esc(p.id)}" data-size="${selected}"`;
    const subscription = p.category === 'injectables' ? `
      <a class="nl-product-saving-card nl-product-saving-card-member" href="/subscribe-and-save?product=${id}&amp;size=${size}">
        <span>Subscribe &amp; Save</span><strong>Build a monthly plan</strong>
        <small>Review four products and monthly terms</small>${arrow}
      </a>` : '';
    const relatedSection = related.length ? `
      <section class="ax-related nl-featured ap-related">
        <header class="ap-section-head"><h2 class="nl-related-title">Related products</h2><a href="/shop">All products ${arrow}</a></header>
        <div class="nl-carousel" aria-label="Related products">${related.map(item => card(item, item.variants[0], io)).join('')}</div>
      </section>` : '';
    const quickSizes = p.variants.length > 1 ? `
      <details class="ax-dock-choices">
        <summary aria-label="Change selected ${format(p).toLowerCase()}"><span>${selected}</span> ⌃</summary>
        <div class="ap-mobile-sizes" role="group" aria-label="Quick size selection">${buttons}</div>
      </details>` : '';

    return `<article class="ax-product" data-atlas-product="${esc(p.id)}" data-selected-size="${selected}">
      <nav class="ax-crumbs" aria-label="Breadcrumb">
        <a href="/">PURE</a><span>/</span><a href="/shop">Products</a><span>/</span><span aria-current="page">${esc(p.name)}</span>
      </nav>
      <section class="ax-product-top nl-detail">
        <div class="ax-specimen ap-detail-image">
          <div class="ax-plate-top"><span>${esc(type(p))}</span><span>${esc(p.sku_code || p.id)}</span></div>
          ${stage(p, v, io, true)}
          <div class="ax-plate-base"><span>PURE</span><strong>${selected}</strong></div>
        </div>
        <div class="ax-product-copy ap-detail-copy">
          <span class="ax-category">${esc(group)}</span><h1>${esc(p.name)}</h1><p class="ax-lede">${esc(p.blurb)}</p>
          <div class="ax-price"><strong>${io.price(v.price)}</strong><span>per unit</span></div>
          <div class="ax-options">
            <div class="ax-field-name">${format(p)} <span>${selected}</span></div>
            <div class="ap-size-options" role="group" aria-label="Choose a size">${buttons}</div>
          </div>
          <div class="ax-buy nl-purchase" data-unit-price="${Number(v.price)}">
            <div class="ap-quantity">
              <button data-action="detail-quantity" type="button" data-step="-1" aria-label="Decrease quantity">−</button>
              <input id="ap-detail-quantity" type="number" inputmode="numeric" min="1" max="100" value="1" aria-label="Quantity">
              <button data-action="detail-quantity" type="button" data-step="1" aria-label="Increase quantity">+</button>
            </div>
            <button class="ax-buy-button ap-button" ${add}>Add to cart <span aria-hidden="true">+</span></button>
          </div>
          <p data-pure-campaign-countdown data-campaign-product="${esc(p.id+':'+v.size)}" hidden></p>
          <p data-pure-dispatch-cutoff hidden></p>
          <a class="nl-document-link ax-product-doc" href="${docs}"><span>Testing reports · ${selected}</span>${arrow}</a>
        </div>
      </section>
      <section class="ax-dossier">
        <div><h2>Product notes</h2><p>${esc(io.ruo || 'For in-vitro laboratory research only. Not for human or veterinary use.')}</p></div>
        <div class="ap-detail-tabs">
          <details><summary>Product specifications</summary>
            <dl><div><dt>Product</dt><dd>${esc(p.name)}</dd></div><div><dt>Catalog ID</dt><dd>${esc(p.sku_code || p.id)}</dd></div>
            <div><dt>Listed formats</dt><dd>${p.variants.map(x=>esc(x.size)).join(' · ')}</dd></div></dl>
          </details>
          <details><summary>Testing &amp; lot documentation</summary>
            <p>Supplier reports identify the sample tested. Request documentation for the fulfilled lot with your order. <a href="${docs}">Find matching reports</a></p>
          </details>
          <details><summary>Shipping &amp; delivery</summary>
            <p>Free priority shipping applies when eligible merchandise reaches $250 after discounts and before points or store credit. Available services and prices are confirmed at checkout. <a href="/shipping-policy.html">Shipping policy</a></p>
          </details>
        </div>
      </section>
      <section class="ax-order-path">
        <h2>Ordering options</h2>
        <div class="nl-product-saving-options">${subscription}
          <a class="nl-product-saving-card nl-product-saving-card-bulk" href="/bulk-orders?product=${id}">
            <span>Bulk orders</span><strong>Save up to 60%</strong>
            <small>50% off 10+ units · 60% off 50+ units per compound</small>${arrow}
          </a>
        </div>
      </section>
      ${relatedSection}
      <div class="ap-mobile-purchase ax-dock">
        <div class="ap-mobile-price"><span>${esc(p.name)} · ${selected}</span><strong data-mobile-total>${io.price(v.price)}</strong></div>
        <div class="ap-mobile-controls">${quickSizes}<button class="ap-button" ${add}>Add to cart</button></div>
      </div>
    </article>`;
  }
  return {card, collection, detail, catalogHead};
});
