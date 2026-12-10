'use strict';

// Select existing content by its real template. Keep every heading, language,
// fragment target, form and destination intact when grouping the introduction.
function introduce(document, title) {
  if (!title) return;
  const intro = document.createElement('header');
  intro.className = 'reading-intro';
  const label = title.previousElementSibling;
  const meta = title.nextElementSibling;
  title.before(intro);
  if (label?.matches('.guide-kicker, .pure-policy-kicker, [data-pure-policy-label]')) intro.append(label);
  intro.append(title);
  if (meta?.matches('.guide-meta, .pure-policy-lead, .pure-policy-meta')) intro.append(meta);
}

function positionGuideLinks(main) {
  const panel = main.querySelector('.ed-layout > .ed-side');
  const article = main.querySelector('.ed-layout > .ed-article');
  if (!panel || !article || !panel.querySelector('.ed-toc')) return;
  // All 148 archived guides retain their real section links at the start.
  // Move the links to other pages below the reading flow, in DOM order.
  const links = panel.querySelector(':scope > .ed-links');
  if (links) {
    links.classList.add('reading-next');
    article.after(links);
  }
  article.before(panel);
  const topic = article.querySelector(':scope > .ed-topic:not([data-editorial-author])');
  const title = main.querySelector('.ed-hero h1');
  if (topic && title) title.before(topic);
}

function refineReading(document, route) {
  const main = document.querySelector('main#view');
  if (!main || main.dataset.readingLayout || document.body.classList.contains('pure-integrated-native')) return;
  if (route === '/research-documentation' || route === '/faq') {
    main.dataset.readingLayout = route === '/faq' ? 'faq' : 'library';
    introduce(document, main.querySelector('h1'));
    if (route === '/faq') {
      // Keep a single search form inside the original filter controller.
      const intro = main.querySelector('.reading-intro');
      const search = intro?.nextElementSibling;
      if (search?.matches('[data-pr-controls]')) {
        const query = search.querySelector('#pr-faq-query');
        if (query) query.placeholder = 'Search questions';
        intro.append(search);
      }
    }
  } else if (main.matches('.pure-resource-view')) {
    // Two old calculator URLs use the same tools as their canonical pages.
    const canonical = main.dataset.prCanonical || route;
    if (canonical.startsWith('/research-documentation/')) {
      main.dataset.readingLayout = 'article';
      positionGuideLinks(main);
      // The existing observer animates a heading once, outside any card reveal.
      for (const section of main.querySelectorAll('.ed-article > section, .guide-body')) {
        section.classList.add('pr-section-heading');
      }
    } else {
      main.dataset.readingLayout = 'reference';
    }
  } else if (route === '/search') {
    const intro = main.querySelector('.pure-full-search > .page-intro');
    if (!intro) return;
    main.dataset.readingLayout = 'search';
    intro.classList.add('reading-intro');
    const crumb = intro.previousElementSibling;
    const form = intro.nextElementSibling;
    if (crumb?.matches('.breadcrumbs')) intro.prepend(crumb);
    if (form?.matches('[data-pure-full-search]')) intro.append(form);
  } else if (['/local', '/about', '/payment-options'].includes(route)) {
    const intro = main.querySelector('.pure-local-hero, .pure-business-intro, .ap-page-intro');
    if (!intro) return;
    main.dataset.readingLayout = 'service';
    intro.classList.add('reading-intro');
  } else if (main.querySelector('.pure-policy-content')) {
    main.dataset.readingLayout = 'policy';
    introduce(document, main.querySelector('.pure-policy-content h1'));
  } else if (/^\/(?:support|service-directory|skin-research|volume-pricing|locations|delivery|fr\/livraison|buying-in-canada|buying-in-the-united-states|fr\/guide-achat-canada|testing-process|programmes)(?:\/|$)/.test(route)) {
    const header = main.querySelector('.ed-hero');
    if (!header) return;
    main.dataset.readingLayout = 'service';
    header.classList.add('reading-intro');
    const breadcrumb = header.previousElementSibling;
    const lead = header.querySelector(':scope > div');
    if (lead && breadcrumb?.matches('.ed-crumbs')) lead.prepend(breadcrumb);
  }
}

module.exports = {refineReading};
