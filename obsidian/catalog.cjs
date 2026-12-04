'use strict';

const products = require('../lib/catalog.json');
const photos = require('../assets/products-pure/manifest.json');
const facts = require('../lib/public-site-facts.json');
const local = require('../config/local-presence.json');
const photoIndex = new Map(photos.map(p => [p.product_id + ':' + p.size, '/' + p.file]));
const featured = ['ghk-cu', 'nad', 'bpc-157', 'glutathione'];
const ordered = [...featured.map(id => products.find(p => p.id === id)).filter(Boolean), ...products.filter(p => !featured.includes(p.id))];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

const arrow = '<svg aria-hidden="true" focusable="false" class="oc-arrow" viewBox="0 0 16 16"><path d="M3 13 13 3M4 3h9v9"/></svg>';
const previous = '<svg aria-hidden="true" focusable="false" class="oc-arrow" viewBox="0 0 16 16"><path d="M13 8H3m5-5L3 8l5 5"/></svg>';
const next = '<svg aria-hidden="true" focusable="false" class="oc-arrow" viewBox="0 0 16 16"><path d="M3 8h10M8 3l5 5-5 5"/></svg>';

function card(p, index) {
  const v = p.variants[0];
  const img = photoIndex.get(p.id + ':' + v.size);
  const href = '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
  return `<article class="oc-item" data-oc-id="${escape(p.id)}"${index >= 4 ? ' hidden' : ''}>
    <a class="oc-photo" href="${href}" data-oc-view aria-haspopup="dialog" aria-label="View ${escape(p.name)} options">
      <span class="oc-sku">${escape(p.sku_code)}</span>
      <span class="oc-object"><img src="${escape(img)}" width="1081" height="1455" loading="lazy" decoding="async" alt="${escape(p.name+' '+v.size+' PURE vial')}"></span>
      <span class="oc-size">${escape(v.size)}</span><span class="oc-expand" aria-hidden="true">${arrow}</span>
    </a>
    <div class="oc-item-info"><div class="oc-offer" hidden></div>
      <h3><a data-oc-view aria-haspopup="dialog" href="${href}">${escape(p.name)}</a></h3>
      <p class="oc-strength" data-oc-strength>${escape(v.size)}</p>
      <div class="oc-item-meta"><span data-oc-price data-usd-cents="${Math.round(v.price*100)}" data-price-code="true"><span class="pure-price-value">$${v.price.toFixed(2)} USD</span></span>
      <button type="button" data-oc-view aria-haspopup="dialog">${p.variants.length === 1 ? 'Details' : p.variants.length + ' sizes'}</button></div>
      <button type="button" data-oc-add class="oc-add" aria-label="Add ${escape(p.name+' '+v.size)} to cart"><span>Add ${escape(v.size)}</span><span aria-hidden="true">+</span></button>
    </div></article>`;
}

module.exports = function catalog() {
  return `<section id="catalog" class="oc-catalog oc-spatial-catalog" aria-labelledby="oc-catalog-title">
    <svg width="0" height="0" aria-hidden="true" focusable="false" class="oc-mask"><defs><clipPath id="oc-vial-outline" clipPathUnits="objectBoundingBox"><path d="M.499 .080 C.605 .080 .692 .093 .703 .121 L.704 .167 Q.701 .181 .687 .186 L.688 .241 Q.685 .259 .645 .268 L.644 .300 Q.704 .319 .722 .375 L.723 .847 Q.720 .880 .679 .884 Q.5 .899 .319 .884 Q.275 .881 .274 .850 L.279 .379 Q.289 .325 .355 .301 L.355 .270 Q.312 .260 .311 .244 L.312 .185 Q.295 .183 .295 .168 L.296 .121 Q.312 .083 .499 .080Z"/></clipPath></defs></svg>
    <div class="oc-wrap"><div class="oc-head"><h2 id="oc-catalog-title">The catalog<span>.</span></h2>
      <a class="oc-cart-link" href="/cart" data-commerce-open>View cart <span data-oc-cart-count></span><span aria-hidden="true">${arrow}</span></a></div>
    <div class="oc-toolbar"><div class="oc-filters" role="group" aria-label="Product category">
      <button type="button" data-oc-filter="all" aria-pressed="true">All materials</button><button type="button" data-oc-filter="injectables" aria-pressed="false">Compounds</button><button type="button" data-oc-filter="supplies" aria-pressed="false">Supplies</button>
    </div><label class="oc-search"><span aria-hidden="true"></span><input type="search" placeholder="Search catalog" aria-label="Search catalog by product, size or research area" maxlength="100" data-oc-search></label></div>
    <div class="oc-results-info"><span data-oc-results role="status" aria-live="polite">${products.length} products</span><span data-display-currency="note">Catalog prices in USD.</span></div>
    <div class="oc-spatial-stage">
      <div class="oc-spatial-art" aria-hidden="true"></div>
      <div class="oc-grid" role="region" aria-roledescription="carousel" aria-label="Research materials" aria-describedby="oc-spatial-help" tabindex="0">${ordered.map(card).join('')}</div>
    </div>
    <div class="oc-spatial-nav" data-oc-navigation hidden>
      <p id="oc-spatial-help">Drag or swipe to explore<span> · Use arrow keys</span></p>
      <div class="oc-spatial-position"><button type="button" data-oc-previous aria-label="Previous product">${previous}</button><span data-oc-position aria-live="off">01 / ${ordered.length}</span><button type="button" data-oc-next aria-label="Next product">${next}</button></div>
    </div>
    <div class="oc-empty" data-oc-empty hidden><p>No products match this search.</p><button type="button" class="oc-quiet" data-oc-reset>Clear filters</button></div>
    <div class="oc-more"><a href="/shop/browse">Browse all products ${arrow}</a></div>
    <noscript><p><a href="/shop/browse">Browse the full catalog</a></p></noscript>
    <dialog class="oc-detail" id="oc-detail" aria-labelledby="oc-detail-title"><div class="oc-detail-inner">
      <div class="oc-detail-photo"><span class="oc-sku" data-oc-detail-sku></span><span class="oc-object"><img alt="" width="1081" height="1455" data-oc-detail-image></span></div>
      <button class="oc-close" type="button" data-oc-close aria-label="Close product details">×</button>
      <div class="oc-detail-body"><p class="oc-area" data-oc-area></p><h3 id="oc-detail-title"></h3><p class="oc-blurb" data-oc-blurb></p>
      <fieldset class="oc-variants"><legend>Size</legend><div data-oc-variants></div></fieldset>
      <div class="oc-detail-price"><span data-oc-detail-price></span><small>per unit</small></div><p class="oc-detail-offer" data-oc-detail-offer hidden></p>
      <button type="button" class="oc-purchase" data-oc-detail-add>Add to cart <span aria-hidden="true">+</span></button>
      <a class="oc-detail-cart" data-oc-cart data-commerce-open href="/cart" hidden>View cart <span aria-hidden="true">${arrow}</span></a>
      <nav class="oc-detail-links" aria-label="Product information"><a class="oc-detail-more" data-oc-full-detail data-commerce-open>Full product details ${arrow}</a><a class="oc-detail-doc" data-oc-documentation data-commerce-open>Testing &amp; documentation ${arrow}</a></nav>
      <p class="oc-detail-fulfillment">Free ${escape(local.public_address.city)} pickup for eligible in-stock items. Availability and times are confirmed at checkout. <a data-commerce-open href="/local">Pickup details ${arrow}</a></p>
      <p data-oc-detail-status aria-live="polite" class="oc-detail-status"></p><p class="oc-ruo">${escape(facts.ruo)}</p></div></div></dialog>
      <div class="oc-feedback" role="status" aria-live="polite" aria-atomic="true" hidden><span data-oc-feedback></span><a data-commerce-open href="/cart">View cart</a></div>
    </div></section>`;
};
