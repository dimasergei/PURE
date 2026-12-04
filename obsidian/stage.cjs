'use strict';

const { site } = require('../config/site.ts');

module.exports = function hero() {
  return `<section class="ob-hero" id="hero" aria-labelledby="ob-hero-title">
    <div class="ob-hero-art" aria-hidden="true"><img class="ob-scene-poster" src="/obsidian/media/hero-keyframe.webp" width="1344" height="752" fetchpriority="high" decoding="async" alt=""></div>
    <div class="ob-hero-inner"><div class="ob-hero-copy">
      <h1 id="ob-hero-title"><span>Research peptides,</span> <span>documented lot by lot.</span></h1>
      <p class="ob-hero-description">${site.testing.reportCount} third-party reports published. Fulfilled-lot COAs on request. ${site.shipping.originStatement}</p>
      <a class="ob-primary" href="#catalog">Explore Catalog</a>
    </div></div>
    <div class="ob-hero-foot"><span class="ob-photo-caption">Laboratory research only</span></div>
  </section>`;
};
