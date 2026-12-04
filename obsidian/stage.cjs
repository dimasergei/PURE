'use strict';

const catalog = require('../lib/catalog.json');

function hero() {
  return `<section class="ob-hero" id="hero" aria-labelledby="ob-hero-title">
    <div class="ob-hero-art scene-media" data-scene="hero" aria-hidden="true"></div>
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

const featured = [
  ['retatrutide', 'GLP-3'],
  ['tirzepatide', 'GLP-2'],
  ['bpc-157', 'BPC-157'],
  ['ghk-cu', 'GHK-Cu'],
];

function stage() {
  const usd = new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' });
  const slides = featured.map(([id, backdrop], index) => {
    const product = catalog.find(row => row.id === id);
    const variant = product?.variants[0];
    if (!variant || !Number.isFinite(variant.price)) throw new Error('Missing featured product or price: ' + id);
    const url = '/product/' + encodeURIComponent(id) + '?size=' + encodeURIComponent(variant.size);
    return `<article class="ob-featured-slide" role="group" aria-roledescription="slide" aria-label="${index + 1} of ${featured.length}" data-product-id="${id}">
      <div class="ob-featured-art" aria-hidden="true">
        <span class="ob-featured-word">${backdrop}</span>
        <span class="ob-featured-vial"><img src="/obsidian/media/featured-glass.webp" width="350" height="432" alt="" loading="lazy" decoding="async" draggable="false"></span>
      </div>
      <div class="ob-featured-details">
        <div><small>${variant.size} · Research vial</small><h3>${product.name}</h3></div>
        <span class="pure-price pure-price-compact" data-usd-cents="${Math.round(variant.price * 100)}" data-price-code="true" data-price-base="false"><span class="pure-price-value">${usd.format(variant.price)}</span></span>
        <a href="${url}" aria-label="View ${product.name} ${variant.size} product details">View product</a>
      </div>
    </article>`;
  }).join('');
  return `<section class="ob-showcase" id="products" aria-labelledby="ob-stage-title" aria-roledescription="carousel">
    <div class="ob-stage-top"><div><p class="ob-kicker">Product collection</p><h2 id="ob-stage-title">In focus.</h2></div><a href="#catalog">Shop the catalog</a></div>
    <div class="ob-featured-track" id="ob-featured-track" tabindex="0" role="group" aria-label="Featured research compounds. Swipe or use the left and right arrow keys.">${slides}</div>
    <div class="ob-stage-controls ob-featured-controls" aria-label="Change featured compound" role="group" hidden>
      <button type="button" data-step="-1" aria-controls="ob-featured-track" aria-label="Previous compound"></button>
      <span data-counter aria-hidden="true">01 / 04</span>
      <button type="button" data-step="1" aria-controls="ob-featured-track" aria-label="Next compound"></button>
      <button type="button" class="ob-featured-motion" aria-label="Pause vial rotation" aria-pressed="false" hidden></button>
    </div>
    <span class="ob-featured-announcement" role="status" aria-atomic="true"></span>
  </section>`;
}

module.exports = { hero, stage };
