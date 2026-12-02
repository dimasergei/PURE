'use strict';

const { validReport } = require('../supplier-coas.js');
const supplierReports = require('../data/supplier-coas.json').reports.filter(validReport);
const defaultCatalog = require('../lib/catalog.json');
const imageRows = require('../assets/products-pure/manifest.json');
const {thumbnail} = require('./thumb.cjs');
const checkout = require('../config/checkout.json');
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function price(value) {
  const cents = Math.round(value * 100);
  return `<span class="pure-price" data-usd-cents="${cents}" data-price-trim-whole="true" data-price-code="false">${new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:cents % 100 ? 2 : 0}).format(value)}</span>`;
}

function film(name, alt, hero = false) {
  const asset = '/assets/flagship/' + (hero ? 'hero-wide' : name);
  return `<div class="fh-film${hero ? ' fh-film-cover' : ''}" data-fh-film>
    <picture>${hero ? '<source media="(max-width:699px)" srcset="/assets/flagship/hero-mobile.webp" width="882" height="1568">' : ''}<img src="${asset}.webp" width="${hero ? 1728 : 1104}" height="${hero ? 972 : 828}" alt="${esc(alt)}" ${hero ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>
    <video data-wide="${asset}.mp4"${hero ? ' data-phone="/assets/flagship/hero-mobile.mp4"' : ''} autoplay muted playsinline loop preload="none" aria-hidden="true"></video>
    <button type="button" class="fh-film-toggle" data-fh-film-toggle aria-label="Play film" hidden><span aria-hidden="true"></span></button>
  </div>`;
}

function indexRow(p) {
  const variants = p.variants.map(v => Array.isArray(v) ? { size:v[0], price:v[1] } : v)
    .filter(v => v && typeof v.size === 'string' && Number.isFinite(v.price) && v.price >= 0);
  if (!variants.length) return '';
  const image = imageRows.find(row => row.product_id === p.id && row.size === variants[0].size);
  const productUrl = '/product/' + encodeURIComponent(p.id);
  return `<details class="fh-product" name="fh-index">
    <summary>${image ? `<img src="${esc(thumbnail(image.file))}" alt="" width="48" height="54" loading="lazy" decoding="async">` : ''}
      <span class="fh-product-title">${esc(p.name)}<small>${variants.length} ${variants.length === 1 ? 'strength' : 'strengths'}</small></span>
      <span class="fh-expand" aria-hidden="true"></span>
    </summary>
    <div class="fh-strengths"><p>Choose a strength</p>
      ${variants.map(v => `<a href="${productUrl}?size=${encodeURIComponent(v.size)}"><strong>${esc(v.size)}</strong> ${price(v.price)}</a>`).join('')}
    </div>
  </details>`;
}

function renderHome({ catalog = defaultCatalog } = {}) {
  const products = new Map(catalog.map(p => [p.id,p]));
  const selected = ['bpc-157','ghk-cu','retatrutide','nad'].map(id => products.get(id)).filter(Boolean);
  const count = new Set(supplierReports.map(r => r.document_url)).size;
  const offer = Math.round(checkout.promotions.coupon_discount_bps / 100);
  return `<div class="fh-home">
    <section class="fh-cover" aria-labelledby="fh-title">
      ${film('hero','PURE research vial on an optical glass plinth',true)}
      <div class="fh-cover-type"><h1 id="fh-title">Research<br>materials<span>.</span></h1></div>
      <div class="fh-cover-foot">
        <a class="fh-proof" href="/coas"><span class="fh-file-icon" aria-hidden="true"></span>${count.toLocaleString('en-US')} supplier lab reports</a>
        <p>Shop by compound and strength.<br>Inspect the documentation before you order.</p>
        <a class="fh-buy" href="/shop">Shop the collection<span class="fh-bag-icon" aria-hidden="true"></span></a>
      </div>
    </section>
    <aside class="fo-home" data-fo-slot="home" aria-label="Current offers" data-fo-code="${esc(checkout.promotions.coupon)}" data-fo-rate="${offer}" hidden></aside>
    <section class="fh-index fh-wrap" aria-labelledby="fh-index-title" id="compound-index">
      <header class="fh-section-head"><h2 id="fh-index-title">Compound index<span>.</span></h2><a class="fh-underline" href="/shop">View all ${catalog.length} products</a></header>
      <div class="fh-index-grid"><div class="fh-feature-film" data-fh-reveal>${film('showcase','Studio view of the PURE Retatrutide vial')}</div>
        <div class="fh-product-list" aria-label="Featured compound strengths">${selected.map(indexRow).join('')}</div></div>
    </section>
    <section class="fh-case" aria-labelledby="fh-case-title">
      <div class="fh-case-frame" data-fh-reveal>${film('mechanism','The PURE magnetic case, fitted insert and four vials')}</div>
      <div class="fh-case-text"><h2 id="fh-case-title">Inside the<br>case<span>.</span></h2><div><p>Every order includes a rigid magnetic-close case. A fitted insert keeps each vial in place.</p><a class="fh-underline" href="/shipping-policy">Shipping &amp; delivery</a></div></div>
    </section>
    <section class="fh-docs fh-wrap" aria-labelledby="fh-doc-title">
      <div class="fh-doc-number" aria-hidden="true" data-fh-reveal>${count.toLocaleString('en-US')}</div>
      <div><h2 id="fh-doc-title">Supplier reports</h2><p>Search original reports by compound and strength. To match a report to the product you receive, request the certificate for your fulfilled lot.</p><a class="fh-ink-action" href="/coas">Open testing library</a><p class="fh-review" data-fh-review hidden></p></div>
    </section>
    <section class="fh-plans fh-wrap" aria-label="Ordering options">
      <a href="/bulk-orders"><strong>Bulk orders</strong><span>Explore volume pricing by compound and strength.</span><i aria-hidden="true">+</i></a>
      <a href="/subscribe-and-save"><strong>Subscribe &amp; Save</strong><span>Build a recurring selection with monthly invoicing.</span><i aria-hidden="true">+</i></a>
    </section>
    <section class="fh-club fh-wrap" aria-labelledby="fh-club-title"><div><p>PURE Club</p><h2 id="fh-club-title">Get ${offer}% off<br>your first order.</h2></div>
      <form action="/api/customer-config?campaign=newsletter" method="post" data-fh-club>
        <label for="fh-email">Email address</label><div><input id="fh-email" name="email" type="email" autocomplete="email" maxlength="254" required placeholder="you@example.com"><button type="submit">Get my code</button></div>
        <label class="fh-consent"><input type="checkbox" name="consent" value="on" required>I agree to receive email updates from PURE.</label>
        <p role="status" aria-live="polite"></p>
      </form>
    </section>
  </div>`;
}

module.exports = {renderHome};
