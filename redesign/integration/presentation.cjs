'use strict';

// Presentation transforms only. Metadata, product facts and native controls are
// owned by the existing build modules and are deliberately not rewritten here.
function transformPresentation(document, route) {
  document.body.dataset.purePage = route;
  for (const card of document.querySelectorAll('[data-shop-card]')) {
    const category = card.querySelector('.product-type');
    if (category) card.prepend(category);
  }

  if (route === '/') {
    for (const [selector, className] of [['.featured-grid', 'pure-home-products--research'], ['.skin-grid', 'pure-home-products--skin']]) {
      const section = document.querySelector(selector)?.closest('.home-section');
      if (section) section.classList.add('full-band', 'pure-home-products', className);
    }
    document.querySelector('.area-grid')?.closest('.home-section')?.classList.add('pure-home-areas');
    const featured = document.querySelector('#featured-grid');
    if (featured && !document.querySelector('[data-pure-featured-toggle]')) {
      const actions = document.createElement('div');
      actions.className = 'pure-featured-actions';
      actions.innerHTML = '<button class="button secondary" type="button" data-pure-featured-toggle aria-controls="featured-grid" aria-expanded="false" hidden>Show all products</button>';
      featured.after(actions);
    }
    const heading = document.querySelector('.hero h1');
    if (heading && heading.textContent.replace(/\s+/g, ' ').trim() === 'Research peptides in Canada.') {
      heading.innerHTML = 'Research peptides <br>in Canada.';
      if (!document.querySelector('.hero-promise')) {
        const promise = document.createElement('p');
        promise.className = 'hero-promise';
        promise.innerHTML = 'See what the <br>lab <em>measured.</em>';
        heading.after(promise);
      }
    }
    const hero = document.querySelector('.hero');
    const vial = hero && hero.querySelector('.hero-vial');
    if (vial && !hero.querySelector('[data-pure-hero-reflection]')) {
      const reflection = vial.cloneNode(false);
      reflection.className = 'hero-vial-reflection';
      reflection.removeAttribute('id');
      reflection.removeAttribute('fetchpriority');
      reflection.setAttribute('alt', '');
      reflection.setAttribute('aria-hidden', 'true');
      reflection.setAttribute('data-pure-hero-reflection', '');
      reflection.setAttribute('decoding', 'async');
      vial.after(reflection);
    }
    const strip = document.querySelector('.spec-strip > .wide');
    if (strip && !strip.querySelector('.pure-ticker-track')) {
      strip.classList.add('pure-ticker');
      const track = document.createElement('div');
      track.className = 'pure-ticker-track';
      const group = document.createElement('div');
      group.className = 'pure-ticker-group';
      while (strip.firstChild) group.append(strip.firstChild);
      const copy = group.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      // Keep the visible repeat tappable while exposing one set to assistive technology.
      for (const link of copy.querySelectorAll('a')) link.tabIndex = -1;
      track.append(group, copy); strip.append(track);
    }
  }

  if (route === '/coas' || route === '/shop' || route.startsWith('/shop/')) {
    const crumb = document.querySelector('main > .breadcrumbs');
    const intro = document.querySelector('.shop-intro > div, main > .page-intro');
    if (crumb && intro) {
      crumb.classList.add('pure-hero-breadcrumb');
      intro.prepend(crumb);
      document.querySelector('main').classList.add('pure-has-intro');
    }
  }
  if (route.startsWith('/research-documentation/') && document.querySelector('.guide-body')) {
    document.querySelector('main').classList.add('pure-reading-page');
  }
}

module.exports = {transformPresentation};
