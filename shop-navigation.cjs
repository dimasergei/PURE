'use strict';

// These destinations also populate the desktop Shop disclosure. Each artwork is
// an existing PURE catalog strength, including the labelled 3 mL supply bottle.
const categories = [
  ['/shop/tissue-research', 'Recovery', '20_bpc-157_5mg.svg'],
  ['/shop/metabolic-research', 'Metabolic & Endocrine', '76_cagrilintide_5mg.svg'],
  ['/collections/cellular-ageing-research', 'Longevity', '46_epithalon_10mg.svg'],
  ['/shop/cellular-research', 'Cellular Repair', '50_ss-31_10mg.svg'],
  ['/shop/neuroscience-research', 'Neurobiology', '56_semax_5mg.svg'],
  ['/collections/solution-formats', 'Reconstitution Solution', '82_bac_water_3ml.svg'],
  ['/collections/featured-compounds', 'Best Sellers', '21_bpc-157_10mg.svg'],
  ['/shop/blends', 'Research Blends', '24_bpc_tb-500_10mg_10mg.svg']
];
const serviceLinks = [
  ['/coas','Lab Results'], ['/partner-program','Partner Program'],
  ['/research-documentation','Resources'], ['/faq','FAQ'], ['/contact','Contact'],
  ['/my-account','My Account'], ['/track-order','Track an order'],
  ['/shipping-policy','Shipping'], ['/buying-in-the-united-states','US buying guide'],
  ['/buying-in-canada','Canadian buying guide'], ['/subscribe-and-save','Subscribe & Save'],
  ['/memberships','Memberships']
];
const format = text => text.replaceAll('&','&amp;');
const vial = file => `<img width="108" height="146" src="/assets/products-pure/${file}" alt="" loading="lazy" decoding="async">`;
const wordmark = '<img src="/assets/pure-wordmark-white.png" width="104" height="24" alt="">';
function shopSheet(id) {
  return `<dialog id="${id}" class="pure-shop-sheet" aria-labelledby="${id}-title">
    <div class="pure-shop-sheet-head">
      <a href="/" aria-label="PURE home"><img src="/assets/pure-studio-mark.svg" width="26" height="26" alt="">${wordmark}</a>
      <button type="button" data-mobile-menu-close aria-label="Close navigation" autofocus><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
    </div>
    <div class="pure-shop-sheet-scroll"><nav aria-label="Mobile navigation">
      <div class="pure-shop-sheet-heading"><h2 id="${id}-title">Research Peptides</h2><a href="/shop">Shop All</a></div>
      <div class="pure-shop-sheet-grid">${categories.map(([href,label,file])=>
        `<a href="${href}">${vial(file)}<span>${format(label)}</span></a>`).join('')}</div>
      <div class="pure-shop-sheet-promos">
        <a href="/gift-cards" class="pure-sheet-gift"><span>Gift Cards</span><i aria-hidden="true">${wordmark}</i></a>
        <a href="/volume-pricing" class="pure-sheet-volume"><span>Volume Pricing<small>Up to 60% off bulk list prices</small></span><i aria-hidden="true">${vial(categories[0][2])}${vial(categories[1][2])}</i></a>
      </div>
      <div class="pure-shop-sheet-links">${serviceLinks.map(([href,label])=>`<a href="${href}">${format(label)}</a>`).join('')}</div>
    </nav></div></dialog>`;
}
module.exports = {categories, shopSheet};
