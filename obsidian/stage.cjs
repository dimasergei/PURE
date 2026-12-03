'use strict';

const catalog = require('../lib/catalog.json');
const selections = [
  ['nad', '500mg', 'nad-500mg.webp'],
  ['ghk-cu', '50mg', 'ghk-cu-50mg.webp'],
  ['b-12', '10mg', 'b-12-10mg.webp'],
  ['glutathione', '600mg', 'glutathione-600mg.webp'],
];
const specimens = selections.map(([id, size, file]) => {
  const product = catalog.find(item => item.id === id);
  if (!product?.variants.some(variant => variant.size === size)) throw new Error('Featured variant no longer exists: ' + id + '/' + size);
  return { name:product.name, sku:product.sku_code, size, file };
});

function hero() {
  return `<section class="ob-hero" id="hero" aria-labelledby="ob-hero-title">
    <div class="ob-hero-art scene-media" data-scene="hero" aria-hidden="true"></div>
    <div class="ob-hero-prop" aria-hidden="true"><img class="ob-hero-vial" src="/obsidian/media/nad-500mg.webp" width="365" height="863" alt="" fetchpriority="high"></div>
    <div class="ob-vial-flight" aria-hidden="true" hidden><canvas width="230" height="620"></canvas><img src="/obsidian/media/nad-500mg.webp" width="365" height="863" alt=""></div>
    <div class="ob-hero-inner"><div class="ob-hero-copy">
      <p class="ob-kicker">Laboratory research compounds</p>
      <h1 id="ob-hero-title"><span><b>Cutting edge</b></span> <span><b>purity.</b></span></h1>
      <p class="ob-hero-description">Research compounds, product documentation, and straightforward ordering for laboratories and research teams.</p>
      <a class="ob-primary" href="#catalog">Explore Catalog</a>
    </div></div>
    <div class="ob-hero-foot"><a class="ob-down" href="#products">Scroll to explore</a>
      <span class="ob-photo-caption">Laboratory research only</span></div>
  </section>`;
}

function projectedArc(side) {
  const rear = side === 'rear';
  const path = rear ? 'M18 55C18 27 234 8 500 8s482 19 482 47' : 'M982 55c0 27-216 46-482 46S18 82 18 55';
  const echo = rear ? 'M64 53C64 32 254 17 500 17s436 15 436 36' : 'M936 53c0 21-190 36-436 36S64 74 64 53';
  const gradient = 'ob-silver-' + side;
  return `<svg class="ob-orbit-line ob-orbit-${side}" viewBox="0 0 1000 110" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs><linearGradient id="${gradient}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0" stop-color="#bcc4cf" stop-opacity=".22"/><stop offset=".19" stop-color="#b6bdc5" stop-opacity=".85"/>
      <stop offset=".50" stop-color="#fafbff"/><stop offset=".83" stop-color="#c4c8cc" stop-opacity=".72"/><stop offset="1" stop-color="#c5cbd6" stop-opacity=".24"/>
    </linearGradient></defs>
    <path class="ob-ring-echo" d="${echo}" vector-effect="non-scaling-stroke"/>
    <path class="ob-ring-light" d="${path}" stroke="url(#${gradient})" vector-effect="non-scaling-stroke"/>
    <path class="ob-ring-glint" d="${path}" pathLength="100" stroke-dasharray="12 188" vector-effect="non-scaling-stroke" data-ring-glint="${side}"/>
  </svg>`;
}

function stage() {
  const escape = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const featured = specimens.map((specimen,i) => {
    const id = selections[i][0];
    const variant = catalog.find(product => product.id === id).variants.find(row => row.size === specimen.size);
    const cents = Math.round(variant.price * 100);
    if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('Featured variant has no valid price: ' + id);
    return {...specimen,id,cents,url:'/product/' + encodeURIComponent(id) + '?size=' + encodeURIComponent(specimen.size)};
  });
  const first = featured[0];
  const layers = featured.map((p,i) => `<span data-type="${i}" aria-hidden="true"${i ? ' style="opacity:0"' : ''}>${escape(p.name)}</span>`).join('');
  // The two boundaries follow the crimp and shoulder of the original 365 × 863 photograph.
  // Curved complementary paths preserve the glass silhouette when the three parts register.
  const jointA = 'M0 .243 L.16 .243 C.166 .210 .189 .192 .238 .185 C.399 .163 .602 .163 .762 .185 C.811 .192 .834 .210 .84 .243 L1 .243';
  const jointB = 'M0 .304 L.163 .304 C.179 .287 .199 .283 .243 .279 C.404 .266 .596 .266 .757 .279 C.801 .283 .821 .287 .837 .304 L1 .304';
  const clips = `<svg width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs>
    <clipPath id="ob-cap-cut" clipPathUnits="objectBoundingBox"><path d="${jointA} L1 0 H0 Z"/></clipPath>
    <clipPath id="ob-neck-cut" clipPathUnits="objectBoundingBox"><path d="${jointA} L1 .304 H.837 C.821 .287 .801 .283 .757 .279 C.596 .266 .404 .266 .243 .279 C.199 .283 .179 .287 .163 .304 H0 Z"/></clipPath>
    <clipPath id="ob-body-cut" clipPathUnits="objectBoundingBox"><path d="${jointB} V1 H0 Z"/></clipPath>
  </defs></svg>`;
  const arc = featured.map((p,i) => {
    const image = `src="/obsidian/media/${p.file}" alt="" width="365" height="863" decoding="async"`;
    const visual = i === 0
      ? '<div class="ob-assembly">' + ['cap','neck','body'].map(part => `<img ${image} class="ob-part" data-part="${part}" style="clip-path:url(#ob-${part}-cut)">`).join('') + '</div>'
      : `<img ${image}>`;
    return `<div class="ob-specimen${i === 0 ? ' is-assembled' : ''}" data-specimen="${i}" data-product-id="${escape(p.id)}" data-name="${escape(p.name)}" data-size="${escape(p.size)}" data-sku="${escape(p.sku)}" data-price-cents="${p.cents}" data-product-url="${escape(p.url)}" aria-hidden="true">${visual}</div>`;
  }).join('');
  return `<section class="ob-showcase" id="products" aria-labelledby="ob-stage-title"><div class="ob-sticky">
    <div class="ob-stage-glow" aria-hidden="true"></div>
    <div class="ob-stage-top"><div><p class="ob-kicker">Product collection</p><h2 id="ob-stage-title">In focus.</h2></div><a href="#catalog">Shop the catalog</a></div>
    <div class="ob-orbit" role="group" aria-roledescription="carousel" tabindex="0" aria-label="Featured research compounds. Swipe or use the left and right arrow keys to explore. Home selects the first compound; End selects the last.">
      <div class="ob-film scene-media" data-scene="showcase" aria-hidden="true"></div>
      <div class="ob-stage-type" aria-hidden="true">${layers}</div>
      <div class="ob-floor" aria-hidden="true"></div>
      ${projectedArc('rear')}
      <div class="ob-arc">${clips}${arc}</div>
      ${projectedArc('front')}
      <div class="ob-stage-callout" aria-hidden="true"><span data-stage-callout>${first.sku}</span></div>
    </div>
    <div class="ob-stage-foot"><div class="ob-stage-readout"><small data-stage-size>${escape(first.size)} · Research vial</small><h3 data-stage-name>${escape(first.name)}</h3></div>
      <div class="ob-stage-purchase"><div class="ob-stage-price" data-stage-price-wrap><strong data-stage-price><span class="pure-price pure-price-compact" data-usd-cents="${first.cents}" data-price-code="true" data-price-base="false"><span class="pure-price-value">${new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(first.cents / 100)}</span></span></strong><small><span data-stage-currency>USD</span> · per vial</small></div><a class="ob-stage-details" data-stage-details data-commerce-open href="${escape(first.url)}" aria-label="View ${escape(first.name)} ${escape(first.size)} product details">View product</a></div>
      <div class="ob-stage-controls" role="group" aria-label="Change featured compound">
        <button type="button" data-step="-1" aria-label="Previous compound"></button>
        <span data-counter aria-hidden="true">01 / 04</span><button type="button" data-step="1" aria-label="Next compound"></button>
      </div>
    </div>
    <span class="ob-stage-announcement" role="status" aria-live="polite" aria-atomic="true" style="position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden"></span>
  </div></section>`;
}

module.exports = { hero, stage };
