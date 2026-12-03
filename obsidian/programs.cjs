'use strict';

const catalog = require('../lib/catalog.json');
const pricing = require('../quantity-pricing.js');
const {plans, memberships_enabled: membershipsEnabled} = require('../config/conversion.json');
const products = catalog.filter(p => p.category === 'injectables' && p.variants.some(v => v.price > 0)).sort((a,b) => a.name.localeCompare(b.name));
const bulkProducts = catalog.filter(p => !/\bneedles?\b/i.test(p.name) && p.variants.some(v => v.price > 0)).sort((a,b) => a.name.localeCompare(b.name));
const tiers = pricing.TIERS.filter(tier => tier.bps > 0).slice().reverse();
const money = cents => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(cents / 100);
const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const options = (items, initial) => items.map(p => `<option value="${esc(p.id)}"${p.id === initial ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
const disclosureIcon = '<span class="pg-disclosure-icon" aria-hidden="true"></span>';

function memberOptions() {
  return ['member','vip','elite'].map(id => {
    const tier = plans[id];
    const price = tier.monthly_cents ? `${money(tier.monthly_cents)} <small>/ month</small>` : 'Free';
    const href = id === 'member' ? '/account/signup' : `/checkout?plan=${id}&amp;period=monthly`;
    const benefit = id === 'member' ? 'Order history and tracking' : `${tier.discount_bps / 100}% off eligible merchandise · ${tier.points_per_dollar} points per eligible US$1`;
    return `<article class="pg-member"><h4>${esc(tier.name)}</h4><p>${price}</p><span>${esc(benefit)}</span>${id === 'member' || membershipsEnabled ? `<a data-commerce-open href="${href}">${id === 'member' ? 'Create account' : 'Review membership'}</a>` : ''}</article>`;
  }).join('');
}

module.exports = function programs() {
  const first = bulkProducts.find(p => p.id === 'ghk-cu') || bulkProducts[0];
  const variants = first.variants.filter(v => v.price > 0);
  const initialUnits = tiers[0].min;
  const initialGross = Math.round(variants[0].price * 100) * initialUnits;
  const initialNet = initialGross - pricing.bulkDiscountCents(initialGross, initialUnits);
  return `<section id="bulk-orders" class="pg-section pg-bulk" aria-labelledby="pg-bulk-heading">
    <div class="pg-inner"><div class="pg-bulk-intro"><div><p class="pg-label">Bulk orders</p><h2 id="pg-bulk-heading">Supply at scale.</h2></div><p class="pg-lede">Choose a compound and strength to price a volume order. Quantities across strengths count toward the same compound’s tier.</p></div>
    <div class="pg-bulk-layout"><div class="pg-bulk-rates"><h3 class="pg-label">Volume tiers</h3>
      <div class="pg-tiers" role="group" aria-label="Set quantity to a volume threshold">${tiers.map((t,i) => `<button class="pg-tier" type="button" data-pg-tier="${t.min}" aria-pressed="${i === 0}"><span>${t.min}+ units</span><strong>${t.bps / 100}<small>%</small></strong><span>off retail</span></button>`).join('')}</div>
      <p class="pg-footnote">Bulk pricing applies separately from the vial BOGO offer.</p></div>
      <form class="pg-panel" id="pg-bulk-form"><h3>Estimate your order</h3><div class="pg-form-grid"><label>Compound<select name="compound">${options(bulkProducts,first.id)}</select></label><label>Strength<select name="strength">${variants.map(v => `<option>${esc(v.size)}</option>`).join('')}</select></label></div>
      <label class="pg-qty-label" for="pg-bulk-exact">Quantity <output id="pg-bulk-qty-readout" for="pg-bulk-qty pg-bulk-exact">${initialUnits} units</output></label>
      <div class="pg-quantity-control" role="group" aria-label="Order quantity"><button type="button" data-pg-qty-step="-1" aria-label="Decrease quantity">−</button><input id="pg-bulk-exact" type="number" name="quantity_exact" min="1" max="100" step="1" inputmode="numeric" value="${initialUnits}" aria-describedby="pg-bulk-limit pg-bulk-guidance"><span aria-hidden="true">units</span><button type="button" data-pg-qty-step="1" aria-label="Increase quantity">+</button></div>
      <input id="pg-bulk-qty" class="pg-range" type="range" name="quantity" aria-label="Quantity slider" min="1" max="100" step="1" value="${initialUnits}" aria-describedby="pg-bulk-limit">
      <p class="pg-footnote pg-quantity-limit" id="pg-bulk-limit">${initialUnits} units per compound minimum, combined across strengths. Up to 100 units per strength.</p>
      <div class="pg-total"><span>Estimated merchandise subtotal</span><strong id="pg-bulk-total">${money(initialNet)}</strong></div>
      <p class="pg-footnote" id="pg-bulk-saving">Save ${money(initialGross-initialNet)} on ${initialUnits} units.</p>
      <p class="pg-status" id="pg-bulk-guidance" role="status"></p><div class="pg-actions"><button class="pg-primary" type="submit" aria-describedby="pg-bulk-guidance">Review bulk order</button><button class="pg-link" id="pg-add-line" type="button">Add another line <span aria-hidden="true">+</span></button></div>
      <ul class="pg-queued" id="pg-bulk-lines" aria-label="Additional bulk order lines" hidden></ul><p class="pg-status" id="pg-bulk-status" role="status"></p></form></div>
      <details class="pg-disclosure pg-inquiry"><summary>Request a volume quote ${disclosureIcon}</summary><form id="pg-bulk-inquiry"><div class="pg-form-grid"><label>Name<input name="name" required maxlength="120" autocomplete="name"></label><label>Email<input name="email" type="email" required maxlength="254" autocomplete="email"></label></div><label>Organization <small>(optional)</small><input name="organization" maxlength="160" autocomplete="organization"></label><label>What does your team need?<textarea name="message" required minlength="10" maxlength="4000" rows="3"></textarea></label><label class="pg-check"><input required type="checkbox" name="consent"> PURE may use these details to respond to my inquiry.</label><p class="pg-footnote" id="pg-inquiry-selection"></p><button class="pg-primary" type="submit">Send inquiry</button><p class="pg-status" role="status"></p></form></details>
    </div></section>
    <section id="subscribe" class="pg-section pg-subscribe" aria-labelledby="pg-sub-heading"><div class="pg-inner"><div class="pg-sub-layout"><div class="pg-sub-art"><div class="scene-media" data-scene="molecule"></div><div class="pg-sub-copy"><p class="pg-label">Subscribe &amp; Save</p><h2 id="pg-sub-heading">On repeat.</h2><p id="pg-sub-summary">Four selections per set. Three monthly deliveries. One invoice at a time.</p></div></div>
      <form class="pg-builder" id="pg-plan"><h3>Build your delivery</h3><fieldset class="pg-fieldset"><legend>Delivery frequency</legend><div class="pg-frequency"><label><input type="radio" name="frequency" value="monthly" checked><span>Monthly</span></label><label><input type="radio" name="frequency" value="once"><span>One time</span></label></div></fieldset>
      <label class="pg-switch"><span><strong>Auto-Stack™</strong><small>One-time set for verified members</small></span><input type="checkbox" name="stack" role="switch"><i aria-hidden="true"></i></label>
      <p id="pg-plan-terms" class="pg-plan-terms">Save 40% on each selected vial. Every complete set includes 3 mL Reconstitution Solution and express shipping to the US and Canada.</p>
      <p id="pg-plan-commitment" class="pg-plan-commitment">Three monthly deliveries, with each invoice paid separately. The plan ends after delivery three. Change future selections after your first shipment; contact support for early cancellation.</p><a class="pg-plan-terms-link" id="pg-plan-terms-link" data-commerce-open href="/commercial-terms#subscribe-and-save-plan">View plan terms</a>
      <div class="pg-section-rule"><h4>Your selections</h4><output id="pg-plan-count">0 / 4</output></div>
      <template id="pg-eligible-products"><option value="">Choose compound</option>${options(products)}</template><div id="pg-plan-slots"></div>
      <button type="button" class="pg-link pg-add-set" id="pg-add-set" hidden>Add another set +</button><button type="button" class="pg-link pg-add-set" id="pg-remove-set" hidden>Remove last set</button>
      <div class="pg-total"><span id="pg-plan-total-label">Estimated monthly subtotal</span><strong id="pg-plan-total">—</strong></div>
      <button type="submit" class="pg-primary" id="pg-plan-continue" aria-describedby="pg-plan-status pg-plan-commitment" disabled>Review delivery</button><p id="pg-plan-status" class="pg-status" role="status"></p></form></div>
      <details class="pg-disclosure pg-membership"><summary>Compare PURE memberships ${disclosureIcon}</summary><div class="pg-membership-art" aria-hidden="true"><div class="scene-media" data-scene="card"></div></div><div class="pg-members">${memberOptions()}</div><p class="pg-footnote">Membership prices are in USD. Paid access is prepaid by the month or year, separately from a monthly delivery plan. <a data-commerce-open href="/memberships">Compare all benefits and annual prices</a></p></details></div></section>`;
};
