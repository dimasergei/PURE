'use strict';

// The storefront serializes this view into its catalog closure. The initial
// server paint uses the same image, headline and action as the interactive view.
function homeHero(staticEntry = false) {
  const looks = [
    { tab: 'Collection', first: 'Research', last: 'in focus.', image: 'wide', mobile: 'portrait', alt: 'PURE research collection on a dark glass stage', link: '/shop', action: 'Shop all products' },
    { tab: 'Packaging', first: 'Inside', last: 'the case.', image: 'case', alt: 'A close view of the PURE presentation case', link: '#inside-the-case', action: 'Explore the packaging' },
    { tab: 'Testing', first: 'Explore', last: 'the reports.', image: 'optics', alt: 'Optical glass and brushed metal under a studio light', link: '/coas', action: 'View testing reports' }
  ];
  const visibleLooks = staticEntry ? looks.slice(0, 1) : looks;
  const phone = !staticEntry && typeof window !== 'undefined' && window.matchMedia?.('(max-width: 699px)')?.matches;
  return `<section id="pure-studio-stage" class="rb-studio${staticEntry ? ' rb-studio-static' : ''}" data-pure-home-hero${staticEntry ? '' : ' data-art-hero'} aria-label="Explore PURE">
    <div class="rb-studio-screen">
      ${visibleLooks.map((look, i) => `<div class="rb-studio-scene" data-art-scene="${i}" ${i ? 'hidden' : ''} ${i === 0 && !staticEntry ? 'data-cinema-film' : ''}>
        <picture>${look.mobile ? `<source media="(max-width:699px)" srcset="/assets/pure-studio-${look.mobile}.webp">` : ''}<img src="/assets/pure-studio-${look.image}.webp" alt="${look.alt}" width="1728" height="977" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>
        ${i === 0 && !staticEntry ? `<video data-cinema-video data-src="/assets/pure-studio-${phone ? 'mobile' : 'wide'}.mp4" muted playsinline loop preload="none" aria-hidden="true"></video><button class="rb-film-control" type="button" data-cinema-film-toggle aria-label="Play film"><span class="rb-film-icon" aria-hidden="true"></span><span class="ap-sr" data-cinema-film-label>Play film</span></button>` : ''}
      </div>`).join('')}
      <div class="rb-studio-copy">
        <p class="rb-studio-label">Laboratory use only</p>
        ${visibleLooks.map((look, i) => `<div class="rb-studio-caption" data-art-product-link="${i}" ${i ? 'hidden' : ''}>
          <${i === 0 ? 'h1' : 'h2'} class="rb-studio-title">${look.first} <em>${look.last}</em></${i === 0 ? 'h1' : 'h2'}>
          <a class="rb-action${i === 0 ? ' nl-primary' : ''}" href="${look.link}" ${i === 0 ? 'data-pure-sale-cta' : ''}>${look.action}</a>
        </div>`).join('')}
      </div>
    </div>
    ${staticEntry ? `<div class="rb-studio-switcher rb-studio-placeholder" aria-hidden="true">${looks.map(l => `<span>${l.tab}</span>`).join('')}</div><noscript><p class="rb-no-script">Browse <a href="/shop">all products</a>. Enable JavaScript to choose strengths and add to your cart.</p></noscript>` : `<div class="rb-studio-switcher pa-hero-selection" role="region" aria-roledescription="carousel" aria-label="Collection, packaging and testing" tabindex="0">
      ${looks.map((look, i) => `<button type="button" data-art-select="${i}" aria-label="Show ${look.tab}" aria-pressed="${i === 0}">${look.tab}</button>`).join('')}
      <span class="ap-sr" data-art-stage-status role="status" aria-live="polite"></span>
    </div>`}
  </section>`;
}

function home() {
  const featured = ['retatrutide', 'bpc-157', 'ghk-cu', 'nad', 'tirzepatide', 'semaglutide'].map(product).filter(Boolean);
  const caseSteps = [
    { tab: 'Case', title: 'The magnetic case', description: 'Every order includes a rigid magnetic-close case. Lift the lid to find your selection inside.', image: 'pure-studio-case', alt: 'Detail of the PURE presentation case' },
    { tab: 'Insert', title: 'The fitted insert', description: 'Each vial has its own place in the fitted insert, keeping the selection organized in transit.', image: 'pure-four-vial-case', alt: 'Open PURE case showing four vials arranged in a fitted insert' },
    { tab: 'Vials', title: 'The labeled vials', description: 'Compare the compound and strength on each label with your order. Request the certificate for your fulfilled lot with your order.', image: 'pure-material-study', alt: 'Macro study of the printed PURE vial label and glass' }
  ];
  return `<div id="pure-studio-home">
    ${homeHero()}
    <section id="pure-collection" class="rb-shop" aria-labelledby="rb-shop-title">
      <div class="rb-section-head"><h2 id="rb-shop-title">Featured compounds</h2><a class="rb-quiet-link" href="/shop">View all products</a></div>
      <div class="rb-product-rail" id="nl-featured" aria-label="Featured compounds">${featured.map(p => card(p, { featured: true, quickAdd: true })).join('')}</div>
      <div class="rb-rail-nav" data-home-rail-controls hidden><div class="rb-rail-meter" aria-hidden="true"><i></i></div><button type="button" data-home-rail-step="-1" aria-label="Previous products" aria-controls="nl-featured" disabled><span aria-hidden="true">‹</span></button><button type="button" data-home-rail-step="1" aria-label="Next products" aria-controls="nl-featured"><span aria-hidden="true">›</span></button></div>
    </section>
    <section class="rb-ordering" aria-labelledby="rb-ordering-title"><div class="rb-section-head"><h2 id="rb-ordering-title">Ways to order</h2></div>
      <div class="rb-paths">
        <a href="/bulk-orders" class="rb-path"><img alt="" loading="lazy" decoding="async" width="900" height="560" src="/assets/pure-four-vial-case.webp"><span class="rb-path-copy"><strong>Bulk orders</strong><span>Build a larger order by compound and strength.</span><b>Explore bulk pricing</b></span></a>
        <a href="/subscribe-and-save" class="rb-path"><img alt="" loading="lazy" decoding="async" width="900" height="560" src="/assets/pure-hero-ring.webp"><span class="rb-path-copy"><strong>Subscribe &amp; Save</strong><span>Set up a recurring selection with monthly invoicing.</span><b>Build a monthly order</b></span></a>
      </div></section>
    <section class="rb-unbox" id="inside-the-case" data-art-story aria-labelledby="rb-unbox-title">
      <header class="rb-section-head"><h2 id="rb-unbox-title">Inside the case</h2></header>
      <div class="rb-unbox-body pa-assembly-sticky"><div class="rb-unbox-looks">${caseSteps.map((step, i) => `<div class="rb-unbox-look" data-art-chapter="${i}" ${i ? 'hidden' : ''}><img src="/assets/${step.image}.webp" width="1440" height="960" loading="lazy" decoding="async" alt="${step.alt}"><div><h3>${step.title}</h3><p>${step.description}</p></div></div>`).join('')}</div>
        <div class="rb-step-buttons" role="group" aria-label="Inspect the packaging">${caseSteps.map((step, i) => `<button type="button" data-art-story-step="${i}" aria-pressed="${i === 0}">${step.tab}</button>`).join('')}</div>
      </div></section>
    <section class="rb-services" aria-label="Order information">
      <a href="/coas"><strong>Testing reports</strong><span>Browse supplier reports by compound and strength.</span></a>
      <a href="/shipping-policy"><strong>Free shipping over ${priceMarkup(250,{trimWhole:true})}</strong><span>View destinations, delivery options and eligibility.</span></a>
      <a href="/contact"><strong>Order support</strong><span>Get help with an order or lot documentation.</span></a>
      <div data-cinema-reviews>${homeReviewSummary()}</div>
    </section><div class="rb-faq">${homeFAQ()}</div><div class="rb-club">${homeEmailUpdates()}</div>
  </div>`;
}

function staticHero() {
  return homeHero(true);
}

module.exports = { homeHero, home, staticHero };
