'use strict';

const catalog = require('../lib/catalog.json');
const pricing = require('../quantity-pricing.js');
const products = catalog.filter(p => p.category === 'injectables' && p.variants.some(v => v.price > 0)).sort((a,b) => a.name.localeCompare(b.name));
const bulkProducts = catalog.filter(p => !/\bneedles?\b/i.test(p.name) && p.variants.some(v => v.price > 0)).sort((a,b) => a.name.localeCompare(b.name));
const tiers = pricing.TIERS.filter(tier => tier.min > 1).slice().reverse();
const money = cents => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(cents / 100);
const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const options = (items, initial) => items.map(p => `<option value="${esc(p.id)}"${p.id === initial ? ' selected' : ''}>${esc(p.name)}</option>`).join('');

module.exports = function programs() {
  const first = bulkProducts.find(p => p.id === 'ghk-cu') || bulkProducts[0];
  const variants = first.variants.filter(v => v.price > 0);
  const initialUnits = tiers[0].min;
  const initialGross = Math.round(variants[0].price * 100) * initialUnits;
  return `<section id="bulk-orders" class="pg-section pg-bulk" aria-labelledby="pg-bulk-heading">
    <div class="pg-inner"><div class="pg-bulk-intro"><div><p class="pg-label">Bulk orders</p><h2 id="pg-bulk-heading">Supply at scale.</h2></div><p class="pg-lede">Choose a compound and strength to price a volume order. Quantities across strengths count toward the minimum for each compound.</p></div>
    <div class="pg-bulk-layout"><div class="pg-bulk-rates"><h3 class="pg-label">Quantity presets</h3>
      <div class="pg-tiers" role="group" aria-label="Set order quantity">${tiers.map((t,i) => `<button class="pg-tier" type="button" data-pg-tier="${t.min}" aria-pressed="${i === 0}"><strong>${t.min}</strong><span>units</span></button>`).join('')}</div></div>
      <form class="pg-panel" id="pg-bulk-form"><h3>Estimate your order</h3><div class="pg-form-grid"><label>Compound<select name="compound">${options(bulkProducts,first.id)}</select></label><label>Strength<select name="strength">${variants.map(v => `<option>${esc(v.size)}</option>`).join('')}</select></label></div>
      <label class="pg-qty-label" for="pg-bulk-exact">Quantity <output id="pg-bulk-qty-readout" for="pg-bulk-qty pg-bulk-exact">${initialUnits} units</output></label>
      <div class="pg-quantity-control" role="group" aria-label="Order quantity"><button type="button" data-pg-qty-step="-1" aria-label="Decrease quantity">−</button><input id="pg-bulk-exact" type="number" name="quantity_exact" min="1" max="100" step="1" inputmode="numeric" value="${initialUnits}" aria-describedby="pg-bulk-limit pg-bulk-guidance"><span aria-hidden="true">units</span><button type="button" data-pg-qty-step="1" aria-label="Increase quantity">+</button></div>
      <input id="pg-bulk-qty" class="pg-range" type="range" name="quantity" aria-label="Quantity slider" min="1" max="100" step="1" value="${initialUnits}" aria-describedby="pg-bulk-limit">
      <p class="pg-footnote pg-quantity-limit" id="pg-bulk-limit">${initialUnits} units per compound minimum, combined across strengths. Up to 100 units per strength.</p>
      <div class="pg-total"><span>Estimated merchandise subtotal</span><strong id="pg-bulk-total">${money(initialGross)}</strong></div>
      <p class="pg-status" id="pg-bulk-guidance" role="status"></p><div class="pg-actions"><button class="pg-primary" type="submit" aria-describedby="pg-bulk-guidance">Review bulk order</button><button class="pg-link" id="pg-add-line" type="button">Add another line <span aria-hidden="true">+</span></button></div>
      <ul class="pg-queued" id="pg-bulk-lines" aria-label="Additional bulk order lines" hidden></ul><p class="pg-status" id="pg-bulk-status" role="status"></p></form></div>
    </div></section>
    <section id="subscribe" class="pg-section pg-subscribe" aria-labelledby="pg-sub-heading"><div class="pg-inner"><div class="pg-sub-layout"><div class="pg-sub-art"><div class="scene-media" data-scene="molecule"></div><div class="pg-sub-copy"><p class="pg-label">Monthly delivery</p><h2 id="pg-sub-heading">On repeat.</h2><p id="pg-sub-summary">Four selections per set. Three monthly deliveries. One invoice at a time.</p></div></div>
      <form class="pg-builder" id="pg-plan"><h3>Build your monthly delivery</h3>
      <div class="pg-section-rule"><h4>Your selections</h4><output id="pg-plan-count">0 / 4</output></div>
      <template id="pg-eligible-products"><option value="">Choose compound</option>${options(products)}</template><div id="pg-plan-slots"></div>
      <button type="button" class="pg-link pg-add-set" id="pg-add-set" hidden>Add another set +</button><button type="button" class="pg-link pg-add-set" id="pg-remove-set" hidden>Remove last set</button>
      <div class="pg-total"><span id="pg-plan-total-label">Estimated monthly subtotal</span><strong id="pg-plan-total">—</strong></div>
      <button type="submit" class="pg-primary" id="pg-plan-continue" aria-describedby="pg-plan-status" disabled>Review monthly delivery</button><p id="pg-plan-status" class="pg-status" role="status"></p></form></div>
    </div></section>`;
};
