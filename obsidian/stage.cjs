'use strict';

const { site } = require('../config/site.ts');
const mobile = '/obsidian/media/hero-keyframe-mobile.webp';
const desktop = '/obsidian/media/hero-keyframe.webp';
const narrow = '(width < 768px)';

module.exports = function hero() {
  return `<section class="ob-hero" id="hero" aria-labelledby="ob-hero-title">
    <picture class="ob-hero-art">
      <source media="${narrow}" srcset="${mobile}" width="752" height="752" type="image/webp">
      <img class="ob-scene-poster" src="${desktop}" width="1344" height="752" fetchpriority="high" decoding="async" alt="A glass vial with a silver cap on wet black stone.">
    </picture>
    <div class="ob-hero-inner"><div class="ob-hero-copy">
      <h1 id="ob-hero-title"><span>Research peptides,</span> <span>documented lot by lot.</span></h1>
      <p class="ob-hero-description">${site.testing.reportCount} third-party reports published. Fulfilled-lot COAs on request. ${site.shipping.originStatement}</p>
      <a class="ob-primary" href="#catalog">Explore Catalog</a>
    </div></div>
    <div class="ob-hero-foot"><span class="ob-photo-caption">Laboratory research only</span></div>
  </section>`;
};

module.exports.preloads = `<link data-obsidian rel="preload" as="image" type="image/webp" media="${narrow}" href="${mobile}" fetchpriority="high">
  <link data-obsidian rel="preload" as="image" type="image/webp" media="(width >= 768px)" href="${desktop}" fetchpriority="high">`;
