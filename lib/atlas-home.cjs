'use strict';

const catalog = require('./catalog.json');
const images = require('../assets/products-pure/manifest.json');
const {reports} = require('../data/supplier-coas.json');
const {TIERS, bulkDiscountCents} = require('../quantity-pricing.js');
const {validReport} = require('../supplier-coas.js');

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const money = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents / 100);
const price = cents => '<span class="pure-price" data-usd-cents="'+cents+'">'+money(cents)+'</span>';
const arrow = '<span aria-hidden="true" class="ah-arrow">↗</span>';
const productUrl = (p, v) => '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
const featured = ['bpc-157','retatrutide','ghk-cu','nad'].map(id => catalog.find(p => p.id === id)).filter(p => p?.variants.length);
const sorted = p => [...p.variants].sort((a,b)=>parseFloat(a.size)-parseFloat(b.size));

function hero() {
  return `<section class="ah-hero" data-atlas-hero aria-labelledby="atlas-hero-title">
    <picture class="ah-optics"><source media="(min-width:760px)" srcset="/motion-media/studio-wide.webp"><img src="/motion-media/studio-mobile.webp" width="820" height="1450" alt="" fetchpriority="high"></picture>
    <div class="ah-hero-inner ah-wrap">
      <div class="ah-hero-copy">
        <a class="ah-meta ah-proof" href="/testing"><i aria-hidden="true"></i> Laboratory documentation <span aria-hidden="true">↗</span></a>
        <h1 id="atlas-hero-title"><span><b>Research</b></span> <span><b>compounds.</b></span></h1>
        <p class="ah-hero-lede">Explore the PURE collection by compound, strength and sample report.</p><p data-atlas-reviews class="ah-reviews" hidden></p>
      </div>
      <figure class="ah-vial"><div class="ah-vial-motion"><img src="/motion-media/bpc-157-5mg.webp" alt="PURE BPC-157, 5mg research vial" width="492" height="1167" fetchpriority="high"></div><div class="ah-hero-macro" id="atlas-hero-detail" hidden><video muted playsinline loop preload="none" width="800" height="450" poster="/motion-media/studio-detail.webp" data-atlas-film aria-label="Studio detail of the vial cap and crimp"></video></div><button class="ah-loupe" type="button" data-atlas-loupe aria-controls="atlas-hero-detail" aria-pressed="false" disabled><span aria-hidden="true">⊕</span> <span data-atlas-loupe-label>Inspect cap</span></button><figcaption><i aria-hidden="true"></i> BPC-157 <span>/</span> 5mg</figcaption></figure>
      <div class="ah-actions"><a class="ah-cta" href="/shop" data-story-shop><span data-atlas-shop-label>Shop compounds</span> ${arrow}</a><a class="ah-down" href="#atlas-collection" aria-label="Browse featured compounds">↓</a></div>
      <div class="ah-hero-foot"><p class="ah-offer" aria-live="polite"><span class="ah-offer-kicker" data-atlas-offer-label>Intended use</span><span data-atlas-offer>For laboratory research only.</span></p></div>
    </div>
  </section>`;
}

function collection() {
  const p = featured[0], v = p.variants[0];
  const src = images.find(row=>row.product_id === p.id && row.size === v.size)?.file;
  return `<section class="ah-collection" id="atlas-collection" aria-labelledby="atlas-index-title"><div class="ah-wrap">
    <header class="ah-intro"><div><p class="ah-meta">The collection</p><h2 id="atlas-index-title">Compound index.</h2></div><a class="ah-text-link" href="/shop">Shop all ${catalog.length} products ${arrow}</a></header>
    <div class="ah-index">
      <nav class="ah-index-list" aria-label="Featured compound selection">${featured.map((item,i)=>`<a data-atlas-select="${esc(item.id)}" aria-current="${i===0?'true':'false'}" href="${productUrl(item,item.variants[0])}"><span>${esc(item.name)}</span><small>${item.variants.length} strengths</small><i aria-hidden="true">↗</i></a>`).join('')}</nav>
      <figure class="ah-specimen" data-atlas-specimen><span class="ah-meta">Label study</span><span class="ah-photograph"><img data-atlas-image src="/${esc(src)}" width="1081" height="1455" alt="${esc(p.name+' '+v.size+' product label')}" loading="lazy" decoding="async"></span><figcaption><span data-atlas-count>01 / ${String(featured.length).padStart(2,'0')}</span><span data-atlas-code>${esc(p.sku_code)}</span></figcaption></figure>
      <div class="ah-order"><p class="ah-meta" data-atlas-group>${esc(p.group)}</p><h3 data-atlas-name>${esc(p.name)}</h3><p class="ah-blurb" data-atlas-blurb>${esc(p.blurb)}</p>
        <div class="ah-price"><strong data-atlas-price>${price(Math.round(v.price*100))}</strong><span>per unit</span></div>
        <div class="ah-sizes"><label class="ah-field">Strength<select data-atlas-size>${p.variants.map(x=>`<option>${esc(x.size)}</option>`).join('')}</select></label><label class="ah-field">Quantity<input data-atlas-quantity type="number" min="1" max="100" step="1" value="1"></label></div>
        <a class="ah-cta" data-atlas-detail href="${productUrl(p,v)}">View product ${arrow}</a>
        <button type="button" data-atlas-add class="ah-text-link" disabled>Add to cart <span aria-hidden="true">＋</span></button><p class="ah-feedback" role="status" data-atlas-feedback></p>
      </div>
    </div></div></section>`;
}

function documentation() {
  const record = reports.find(r=>r.product_id==='bpc-157' && r.size==='5mg' && validReport(r));
  if (!record) return '';
  return `<section class="ah-doc" aria-labelledby="atlas-doc-title"><div class="ah-wrap">
    <div class="ah-doc-layout"><div class="ah-doc-copy"><p class="ah-meta">Testing &amp; documentation</p><h2 id="atlas-doc-title">Inside the<br>sample record.</h2><p>Read the original laboratory report for a supplier sample. Request the certificate for your fulfilled lot with your order.</p><a class="ah-text-link" href="/testing">Browse all reports ${arrow}</a></div>
    <article class="ah-record"><div class="ah-macro"><video muted playsinline loop preload="none" width="800" height="450" poster="/motion-media/studio-detail.webp" data-atlas-film aria-label="Studio close-up of a vial cap and silver crimp"></video></div>
      <div class="ah-record-text"><div class="ah-record-title"><p class="ah-meta">Supplier sample</p><h3>${esc(record.product)} <span>/ ${esc(record.size)}</span></h3></div><dl><div><dt>Laboratory</dt><dd>${esc(record.lab_name)}</dd></div><div><dt>Report</dt><dd>${esc(record.report_id)}</dd></div><div><dt>Sample lot</dt><dd>${esc(record.lot)}</dd></div></dl><a href="/coas/search?product=${encodeURIComponent(record.product_id)}&amp;size=${encodeURIComponent(record.size)}" class="ah-text-link">Inspect sample reports ${arrow}</a></div>
    </article></div></div></section>`;
}

function packaging() {
  return `<section class="ah-pack" aria-labelledby="atlas-pack-title"><div class="ah-wrap">
    <div class="ah-pack-story"><div><p class="ah-meta">Packaging</p><h2 id="atlas-pack-title">In the<br>case.</h2></div><div class="ah-pack-text"><p>Every order ships in a rigid magnetic-close case. A fitted insert holds each vial in place.</p><span>Included with every order</span></div></div>
    <figure><img src="/assets/pure-packaging-display-v5.webp" width="1536" height="1024" loading="lazy" decoding="async" alt="Open PURE magnetic case with four fitted vials beside a PURE carton and a loose vial"></figure>
  </div></section>`;
}

function bulk() {
  const products = ['retatrutide','bpc-157','ghk-cu'].map(id=>catalog.find(p=>p.id===id)).filter(Boolean);
  const tiers = TIERS.filter(t=>t.bps>0).slice().reverse(), p=products[0], v=sorted(p)[0], q=tiers[0].min;
  const retail = Math.round(v.price*100)*q, net=retail-bulkDiscountCents(retail,q);
  return `<section class="ah-formats" aria-labelledby="atlas-order-title"><div class="ah-wrap">
    <header class="ah-intro"><div><p class="ah-meta">Order options</p><h2 id="atlas-order-title">Shop by volume.</h2></div><a href="/bulk-orders" class="ah-text-link">All bulk products ${arrow}</a></header>
    <div class="ah-formats-grid"><form class="ah-bulk-form" data-home-bulk action="/bulk-orders"><div class="ah-form-fields"><label class="ah-field">Compound<select name="compound" data-home-bulk-compound>${products.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><label class="ah-field">Strength<select name="strength" data-home-bulk-size>${sorted(p).map(v=>`<option>${esc(v.size)}</option>`).join('')}</select></label></div>
    <fieldset><legend>Volume pricing</legend><div class="ah-tiers">${tiers.map(t=>`<label><input type="radio" data-home-bulk-tier name="quantity" value="${t.min}" ${t.min===q?'checked':''}><span><strong>${t.min} units</strong><small>${t.bps/100}% off</small></span></label>`).join('')}</div></fieldset>
    <div class="ah-estimate"><p data-home-bulk-estimate role="status"><span>Est. subtotal</span><span class="pure-home-express-prices"><del>${price(retail)}</del><strong>${price(net)}</strong></span></p><button class="ah-cta" type="submit" data-home-bulk-checkout>Bulk checkout ${arrow}</button></div><p data-home-bulk-notice class="ah-feedback" role="status"></p></form>
    <div class="ah-paths"><a href="/subscribe-and-save"><span><small>Recurring orders</small><strong>Build a four-product plan</strong></span>${arrow}</a><a href="/memberships"><span><small>Memberships</small><strong>Compare member benefits</strong></span>${arrow}</a><a href="/shop"><span><small>The full catalog</small><strong>Shop all compounds</strong></span>${arrow}</a></div></div>
  </div></section>`;
}

function updates() {
  return `<section class="ah-updates"><div class="ah-wrap"><div><p class="ah-meta">PURE email list</p><h2>10% off your first order.</h2></div><form class="ap-newsletter-form"><label class="ah-field">Email address<input type="email" name="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required></label><label class="ah-consent"><input type="checkbox" name="consent" required> I agree to receive email updates from PURE.</label><button type="submit" class="ah-text-link">Email my code ${arrow}</button><p class="ap-form-status" role="status"></p></form>
    <div class="ah-help" id="faq"><h3>Ordering questions</h3><div><details><summary>Who can order?</summary><p>PURE supplies materials for controlled laboratory research. Purchasers must be 21 or older and meet any higher local age requirement. <a href="/research-use-policy">Research use policy</a>.</p></details><details><summary>How can I track a shipment?</summary><p>Use the tracking link in your dispatch email or <a href="/track-order">look up an order</a> with your order number and email.</p></details><a class="ah-text-link" href="/faq">All FAQs ${arrow}</a></div></div>
    </div></section>`;
}

module.exports = function atlasHome() {
  return '<div class="atlas-home" data-atlas-home>'+[hero(),collection(),documentation(),packaging(),bulk(),updates()].join('')+'</div>';
};
