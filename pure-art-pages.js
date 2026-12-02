/* Supporting-page presentation only. Existing forms, prices and actions own their behavior. */
(() => {
  'use strict';
  if (window.__pureArtPages) return;
  window.__pureArtPages = true;

  const documents = new Set([
    'shipping-policy', 'shipping-protection', 'refund-policy', 'privacy-policy',
    'terms-and-conditions', 'research-use-policy', 'commercial-terms',
    'corrections-policy', 'medical-disclaimer', 'research-documentation',
    'partner-terms', 'membership-terms', 'payment-options'
  ]);
  const pages = {
    'bulk-orders': ['bulk', 'Bulk orders', 'ORDERING / 01'],
    'subscribe-and-save': ['subscribe', 'Subscribe & Save', 'ORDERING / 02'],
    'monthly-orders': ['monthly', 'Subscription', 'YOUR ACCOUNT'],
    coas: ['coas', 'Testing & documentation', 'THE ARCHIVE'],
    contact: ['contact', 'Contact', 'A DIRECT CONNECTION'],
    'partner-program': ['partner', 'Partner program', 'THE PURE NETWORK'],
    memberships: ['memberships', 'Memberships', 'MORE FROM PURE'],
    'gift-cards': ['gift', 'Gift cards', 'THE GIFT OF CHOICE'],
    'track-order': ['tracking', 'Track an order', 'IN GOOD ORDER'],
    about: ['about', 'About PURE', 'THE PURE STANDARD'],
    rewards: ['rewards', 'Points & credit', 'YOUR ACCOUNT'],
    faq: ['faq', 'Questions & answers', 'GOOD TO KNOW'],
    local: ['local', 'Local orders', 'CLOSER TO HOME']
  };
  let observer;
  let observedMain;
  let frame = 0;

  function currentPage() {
    const path = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '').toLowerCase();
    if (/^\/(?:admin|team|studio)(?:[-/]|$)/.test(path) || /(?:^|\/)(?:checkout|research-checkout|pay|guest-interac-pay|checkout-result)(?:\/|$)/.test(path)) return null;
    if (/^\/(?:account|my-account)(?:\/|$)/.test(path)) return ['account', 'Your account', 'IN GOOD ORDER'];
    const slug = path.slice(1);
    return pages[slug] || (documents.has(slug) ? ['document', 'Information & policies', 'THE DETAILS'] : null);
  }

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function addWayfinding(main, page) {
    if (page[0] === 'account' || main.querySelector(':scope > .pap-wayfinding')) return;
    const nav = make('nav', 'pap-wayfinding');
    nav.setAttribute('aria-label', 'Breadcrumb');
    const trail = make('div', 'pap-wayfinding-trail');
    const home = make('a', '', 'PURE');
    home.href = '/';
    const divider = make('span', 'pap-wayfinding-divider', '/');
    divider.setAttribute('aria-hidden', 'true');
    const current = make('span', '', page[1]);
    current.setAttribute('aria-current', 'page');
    const edition = make('span', 'pap-wayfinding-edition', page[2]);
    edition.setAttribute('aria-hidden', 'true');
    trail.append(home, divider, current);
    nav.append(trail, edition);
    main.prepend(nav);
  }

  function addArt(parent, className, source) {
    if (!parent || parent.querySelector(':scope > .' + className)) return;
    const figure = make('figure', 'pap-page-art ' + className);
    figure.setAttribute('aria-hidden', 'true');
    const image = make('img');
    image.src = source;
    image.alt = '';
    image.width = 1536;
    image.height = 1024;
    image.loading = 'lazy';
    image.decoding = 'async';
    figure.append(image);
    parent.append(figure);
  }

  function addAccountArt(main) {
    const shell = main.querySelector('.account-shell');
    if (!shell || shell.querySelector(':scope > .pap-account-art')) return;
    const figure = make('figure', 'pap-account-art');
    figure.setAttribute('aria-hidden', 'true');
    const image = make('img');
    image.src = '/assets/pure-packaging-assembly.webp';
    image.alt = '';
    image.width = 1536;
    image.height = 1024;
    image.loading = 'lazy';
    image.decoding = 'async';
    const caption = make('figcaption');
    caption.append(make('span', '', 'PURE / YOUR ACCOUNT'), make('span', '', 'EVERY DETAIL, TOGETHER.'));
    figure.append(image, caption);
    shell.prepend(figure);
  }

  function markAccountEntry(main) {
    const path = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '').toLowerCase();
    const root = main.querySelector('#account-root');
    const entry = /^\/(?:account|my-account)$/.test(path) && root &&
      !document.body.classList.contains('ap-auth-page') &&
      !root.querySelector('form, .account-nav') &&
      root.querySelector(':scope > h1') &&
      root.querySelector(':scope > .account-tabs a[href^="/account/login"]') &&
      root.querySelector(':scope > .account-actions a[href^="/account/login"]') &&
      root.querySelector(':scope > .account-actions a[href^="/account/signup"]');
    document.body.classList.toggle('pap-account-entry', Boolean(entry));
  }

  function addDocumentContents(main) {
    const content = main.querySelector('.pure-policy-content');
    if (!content || main.querySelector(':scope > .pap-policy-rail')) return;
    const headings = [...content.querySelectorAll('h2')].filter(node => node.textContent.trim());
    if (headings.length < 3) return;
    const rail = make('aside', 'pap-policy-rail');
    const disclosure = make('details', 'pap-policy-contents');
    disclosure.open = !window.matchMedia || !window.matchMedia('(max-width: 840px)').matches;
    disclosure.append(make('summary', '', 'On this page'));
    const nav = make('nav');
    nav.setAttribute('aria-label', 'Document contents');
    const list = make('ol');
    headings.forEach((heading, index) => {
      if (!heading.id) {
        const base = 'pure-document-' + heading.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        let id = base || 'pure-document-section-' + (index + 1);
        let count = 1;
        while (document.getElementById(id)) id = base + '-' + (++count);
        heading.id = id;
      }
      const item = make('li');
      const link = make('a', '', heading.textContent.trim().replace(/^\d+[.\s]+/, ''));
      link.href = '#' + heading.id;
      item.append(link);
      list.append(item);
    });
    nav.append(list);
    disclosure.append(nav);
    rail.append(disclosure);
    main.insertBefore(rail, content);
    main.classList.add('pap-document-with-contents');
  }

  function composeFAQ(main) {
    const content = main.querySelector('.pure-policy-content');
    if (!content || content.querySelector(':scope > .pap-faq-answers')) return;
    const first = content.querySelector(':scope > details');
    if (!first) return;
    const intro = make('div', 'pap-faq-intro');
    const answers = make('div', 'pap-faq-answers');
    while (content.firstChild && content.firstChild !== first) intro.append(content.firstChild);
    while (content.firstChild) answers.append(content.firstChild);
    content.append(intro, answers);
  }

  function enhance() {
    frame = 0;
    const page = currentPage();
    if (!page || !document.body || document.body.classList.contains('ap-checkout-page')) {
      if (document.body) {
        delete document.body.dataset.pureArtPage;
        document.body.classList.remove('pap-account-entry');
      }
      if (observer) observer.disconnect();
      observedMain = null;
      return;
    }
    document.body.dataset.pureArtPage = page[0];
    const main = document.querySelector('main');
    if (!main) return;
    main.classList.add('pap-page');
    addWayfinding(main, page);
    const title = main.querySelector('h1');
    if (title) title.classList.add('pap-page-title');
    if (page[0] === 'document') addDocumentContents(main);
    if (page[0] === 'faq') composeFAQ(main);
    if (page[0] === 'account') {
      addAccountArt(main);
      markAccountEntry(main);
    } else document.body.classList.remove('pap-account-entry');
    if (page[0] === 'about' || page[0] === 'rewards') addArt(main.querySelector('.ap-page-intro'), 'pap-editorial-art', '/assets/pure-packaging-assembly.webp');
    if (page[0] === 'local') addArt(main.querySelector('.pure-local-hero'), 'pap-local-art', '/assets/pure-packaging-assembly.webp');
    if (observedMain !== main) {
      if (observer) observer.disconnect();
      observer = new MutationObserver(schedule);
      observer.observe(main, {childList: true, subtree: true});
      observedMain = main;
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(enhance);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enhance, {once: true});
  else enhance();
  window.addEventListener('pageshow', schedule);
  window.addEventListener('popstate', schedule);
})();
