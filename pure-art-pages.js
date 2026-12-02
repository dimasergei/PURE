/* Build and hydrate the same customer-facing layouts. Commerce scripts own form state. */
(function () {
  'use strict';
  const documents = new Set(['shipping-policy', 'shipping-protection', 'refund-policy', 'privacy-policy',
    'terms-and-conditions', 'research-use-policy', 'commercial-terms', 'corrections-policy',
    'medical-disclaimer', 'research-documentation', 'partner-terms', 'membership-terms']);
  const routes = {
    'bulk-orders': 'bulk', 'subscribe-and-save': 'subscribe', 'monthly-orders': 'monthly', coas: 'coas',
    contact: 'contact', 'partner-program': 'partner', memberships: 'memberships', 'gift-cards': 'gift',
    'track-order': 'tracking', about: 'about', rewards: 'rewards', faq: 'faq', local: 'local',
    'payment-options': 'payments', 'spin-and-save': 'spin', '404': 'missing', 'pay': 'payment', 'guest-interac-pay': 'transfer'
  };
  function route(path) {
    const slug = path.toLowerCase().replace(/^\/+|\/+$/g, '').replace(/\.html$/, '');
    if (routes[slug]) return routes[slug];
    if (slug === 'subscribe-and-save/checkout') return 'monthly';
    if (/(^|\/)(checkout|pay|research-checkout|guest-interac-pay)(\/|$)/.test(slug)) return '';
    if (/^(my-account|account)(\/|$)/.test(slug)) return 'account';
    return routes[slug] || (documents.has(slug) ? 'document' : '');
  }
  function element(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function anchor(doc, href, label) {
    const a = element(doc, 'a', '', label);
    a.setAttribute('href', href);
    return a;
  }
  function image(doc, file, css) {
    const img = element(doc, 'img', css);
    img.src = '/assets/' + file; img.alt = ''; img.width = 960; img.height = 640;
    img.decoding = 'async'; img.loading = 'lazy';
    return img;
  }
  function disclosures(doc, children, label, className) {
    const expander = element(doc, 'details', className);
    expander.append(element(doc, 'summary', '', label), ...children);
    return expander;
  }
  function prependWorkspaceTitle(doc, container, label) {
    if (!container || container.querySelector('.pr-work-title')) return;
    container.prepend(element(doc, 'h2', 'pr-work-title', label));
  }
  function addActions(doc, parent, links, name) {
    const nav = element(doc, 'nav', 'pr-service-actions');
    nav.setAttribute('aria-label', name);
    links.forEach(([url,label]) => nav.append(anchor(doc,url,label)));
    parent.append(nav);
  }
  function commerce(doc, main, key) {
    const bulk = key === 'bulk';
    const hero = main.querySelector(bulk ? '.nl-bulk-hero' : '.pss-hero');
    if (!hero || hero.parentElement.classList.contains('pr-commerce-mast')) return;
    const copy = hero.querySelector('.ap-container'), rates = main.querySelector(bulk ? '.nl-bulk-benefits' : '.pss-benefits');
    if (!copy || !rates) return;
    const mast = element(doc, 'div', 'pr-commerce-mast');
    hero.before(mast);
    mast.append(hero, rates);
    const illustration = image(doc, bulk ? 'pure-studio-case.webp' : 'pure-packaging-studio.webp', 'pr-program-art');
    copy.append(illustration);
    const jump = anchor(doc, bulk ? '#ap-bulk-catalog' : '#pss-catalog-title', bulk ? 'Choose quantities' : 'Choose your products');
    jump.className = 'pr-mast-action';
    copy.append(jump);
    if (bulk) {
      prependWorkspaceTitle(doc, main.querySelector('.nl-bulk-layout > div'), 'Build your bulk order');
    } else {
      const intro = copy.querySelector('h1');
      intro.textContent = 'Subscribe & Save';
    }
  }
  function archive(doc, main) {
    const page = main.querySelector('.pure-coa-page');
    if (!page || page.classList.contains('pr-archive')) return;
    const hero = page.querySelector('.ap-coa-hero'), panel = page.querySelector('.ap-coa-search-panel');
    const controls = panel?.querySelector('.ap-coa-controls');
    if (!hero || !panel || !controls) return;
    page.classList.add('pr-archive');
    const desk = element(doc, 'div', 'pr-archive-desk');
    hero.before(desk);
    desk.append(hero, panel);
    const filter = disclosures(doc, [], 'Filter by product, strength or laboratory', 'pr-filters');
    controls.before(filter); filter.append(controls);
    filter.open = Array.from(controls.querySelectorAll('select')).some(select => select.value || select.dataset.initialSize);
    const title = hero.querySelector('h1');
    title.textContent = 'Certificate library';
    hero.querySelector('.ap-eyebrow')?.remove();
    if (hero.querySelector('.pure-coa-hero-art')) {
      hero.querySelector('.pure-coa-hero-art').replaceChildren(image(doc, 'pure-studio-optics.webp', 'pr-archive-art'));
    }
  }
  function tracking(doc, main) {
    const form = main.querySelector('.pure-track-form'), intro = main.querySelector('.pure-track-intro');
    if (!form || !intro || form.closest('.pr-tracking-desk')) return;
    const desk = element(doc, 'div', 'pr-tracking-desk');
    intro.before(desk); desk.append(intro, form);
    const button = form.querySelector('[type="submit"]');
    if (button) button.textContent = 'Email my shipment update';
    const introCopy = intro.querySelector('p'), instructions = form.querySelector('.pure-track-instructions');
    if (introCopy && instructions) {
      introCopy.textContent = instructions.textContent;
      instructions.remove();
    }
    const help = main.querySelector('.pure-track-help');
    if (help) {
      const related = disclosures(doc, [], 'Order tracking help', 'pr-track-help');
      help.before(related); related.append(help);
    }
  }
  function contact(doc, main) {
    const hero = main.querySelector('.pure-contact-hero-inner'), form = main.querySelector('.pure-contact-form-card');
    if (!hero || !form || hero.querySelector('.pr-service-actions')) return;
    hero.querySelector('h1').textContent = 'Contact PURE';
    hero.querySelector('p').textContent = 'Find an order, request a report or send a message.';
    hero.querySelector('.pure-contact-watermark')?.remove();
    hero.querySelector('.pure-contact-chips')?.remove();
    form.id = 'contact-inquiry';
    addActions(doc, hero, [['/track-order','Track an order'], ['/coas','Find a certificate'], ['#contact-inquiry','Send a message']], 'Contact options');
    main.querySelector('.pure-contact-side .pure-contact-links')?.remove();
    main.querySelector('.pure-contact-motto')?.remove();
    const side = main.querySelector('.pure-contact-side');
    if (side) {
      const h2 = side.querySelector('h2');
      if (h2) h2.textContent = 'Direct support';
      const address = main.querySelector('.pure-business-contact');
      if (address && !side.contains(address)) side.append(address);
    }
  }
  function gift(doc, main) {
    const layout = main.querySelector('.pgc-layout'), form = main.querySelector('[data-gift-form]');
    if (!layout || !form || layout.querySelector('.pr-gift-header')) return;
    const title = layout.querySelector('.pgc-details h1'), intro = layout.querySelector('[data-gift-intro]');
    const card = layout.querySelector('.pgc-aside');
    if (!title || !intro || !card) return;
    const header = element(doc, 'header', 'pr-gift-header'), copy = element(doc,'div','pr-gift-copy');
    title.textContent = 'Digital gift card';
    copy.append(title,intro);
    const claim = layout.querySelector('.pgc-account-link');
    if (claim) copy.append(claim);
    header.append(copy,card); layout.prepend(header);
    const range = form.querySelector('#pgc-range'), amount = form.querySelector('#pgc-amount');
    if (range && amount) {
      const custom = disclosures(doc, [], 'Choose a custom amount', 'pr-custom-amount');
      const hiddenLabel = form.querySelector('label[for="pgc-range"]'), label = form.querySelector('label[for="pgc-amount"]');
      range.before(custom);
      if (hiddenLabel) custom.append(hiddenLabel);
      custom.append(range);
      if (label) custom.append(label);
      custom.append(amount);
    }
  }
  function documentLayout(doc, main) {
    const content = main.querySelector('.pure-policy-content');
    if (!content || content.querySelector('.pr-reader-heading')) return;
    const title = content.querySelector('h1');
    if (!title) return;
    const head = element(doc, 'header', 'pr-reader-heading');
    title.before(head); head.append(title);
    const effective = content.querySelector('.effective');
    if (effective) head.append(effective);
    const headings = [...content.querySelectorAll('h2')].filter(h => h.textContent.trim());
    if (!headings.length) return;
    const list = element(doc, 'ol');
    headings.forEach((heading, index) => {
      if (!heading.id) {
        const base = 'section-' + heading.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
        let id = base;
        while (doc.getElementById(id)) id += '-' + (index + 1);
        heading.id = id;
      }
      const li = element(doc, 'li');
      li.append(anchor(doc, '#' + heading.id, heading.textContent.trim().replace(/^\d+\.\s*/, '')));
      list.append(li);
    });
    const nav = element(doc, 'nav', 'pr-reader-index');
    nav.setAttribute('aria-label', 'Document sections');
    nav.append(disclosures(doc, [list], 'Jump to a section', 'pr-index-disclosure'));
    head.append(nav);
    const end = element(doc,'div','pr-reader-end');
    end.append(anchor(doc,'/faq','Frequently asked questions'),anchor(doc,'/contact','Contact support'));
    content.append(end);
  }
  function faq(doc, main) {
    const content = main.querySelector('.pure-policy-content');
    if (!content || content.querySelector('.pr-faq-search')) return;
    const questions = [...content.querySelectorAll(':scope > details')], title = content.querySelector('h1');
    if (!questions.length || !title) return;
    const header = element(doc, 'header','pr-faq-header');
    title.before(header); title.textContent = 'FAQs'; header.append(title);
    const search = element(doc, 'label','pr-faq-search');
    search.append(element(doc, 'span','','Search questions'));
    const input = element(doc, 'input');
    input.type = 'search'; input.placeholder = 'Shipping, returns, reports…';
    input.setAttribute('aria-controls','pr-faq-results');
    search.append(input); header.append(search);
    const results = element(doc, 'section','pr-faq-results');
    results.id = 'pr-faq-results'; results.setAttribute('aria-label','Frequently asked questions');
    const status = element(doc,'p','pr-faq-status');
    status.setAttribute('role','status');
    questions[0].before(status,results); results.append(...questions);
    const help = element(doc,'div','pr-reader-end');
    help.append(anchor(doc,'/track-order','Track an order'), anchor(doc,'/contact','Contact support'));
    results.after(help);
  }
  function memberships(doc, main) {
    const page = main.querySelector('.mx-membership-page');
    if (!page) return;
    const comparison = page.querySelector('.mx-comparison, [data-mx-comparison], .mx-grid');
    const intro = page.querySelector('.mx-intro-copy');
    if (!intro || !comparison) return;
    comparison.id ||= 'membership-plans';
    if (!intro.querySelector('.pr-membership-jump')) {
      const link = anchor(doc,'#' + comparison.id,'Compare plans');
      link.className = 'pr-membership-jump'; intro.append(link);
    }
    const wide = doc.defaultView?.matchMedia?.('(min-width: 801px)').matches;
    for (const group of comparison.querySelectorAll('.mx-card > .mx-feature-groups')) {
      const title = group.parentElement.querySelector('h3')?.textContent;
      const detail = disclosures(doc,[],title ? title + ' benefits' : 'Membership benefits','pr-tier-benefits');
      const action = group.parentElement.querySelector(':scope > .mx-choose, :scope > .mx-current-note');
      group.before(detail); detail.append(group);
      if (action) detail.before(action);
      detail.open = Boolean(wide);
    }
  }
  function editorial(doc, main, key) {
    const intro = main.querySelector('.ap-page-intro, .pure-local-hero');
    if (!intro || intro.querySelector('.pr-editorial-image')) return;
    const copy = element(doc, 'div','pr-editorial-copy');
    copy.append(...intro.childNodes); intro.append(copy, image(doc, 'pure-packaging-assembly.webp', 'pr-editorial-image'));
    if (key === 'about') {
      addActions(doc, copy, [['/shop','Browse products'],['/coas','View certificates']], 'Explore PURE');
      const extra = main.querySelector('.pure-simple-page > .ap-section');
      if (extra && extra.children.length === 1 && extra.querySelector('[href="/shop"]')) extra.remove();
    }
  }
  function account(doc,main) {
    const root = main.querySelector('#account-root'), shell = main.querySelector('.account-shell');
    if (!root || !shell) return;
    const publicEntry = !root.querySelector('form,.account-nav') && Boolean(root.querySelector('.account-actions a[href^="/account/signup"]'));
    doc.body.classList.toggle('pap-account-entry', publicEntry);
    if (publicEntry && !root.querySelector('.pr-guest-tracking')) {
      const guest = anchor(doc,'/track-order','Track a guest order'); guest.className = 'pr-guest-tracking';
      const actions = root.querySelector('.account-actions');
      if (actions) actions.after(guest);
    }
    const showArt = doc.body.classList.contains('ap-auth-page') || publicEntry;
    let art = shell.querySelector(':scope > .pap-account-art');
    if (!showArt) { if (art) art.remove(); return; }
    if (!art) {
      art = element(doc,'figure','pap-account-art');
      art.setAttribute('aria-hidden','true');
      art.append(image(doc,'pure-hero-glass.webp',''));
      shell.append(art);
    }
  }
  function payment(doc, main, key) {
    if (main.querySelector('.pr-payment-header')) return;
    const summary = key === 'transfer' ? main.querySelector('h1') : main.querySelector('.native-summary');
    const status = main.querySelector('[role="status"]');
    if (!summary || !status) return;
    const header = element(doc,'header','pr-payment-header');
    summary.before(header); header.append(summary,status);
    const link = main.querySelector(':scope > a');
    if (link) {
      const nav = element(doc,'nav','pr-payment-nav'); nav.setAttribute('aria-label','Payment navigation');
      link.before(nav); nav.append(link,anchor(doc,'/contact','Contact support'));
    }
  }
  function paymentOptions(doc,main) {
    const intro = main.querySelector('.ap-page-intro'), offers = main.querySelector('#payment-options-live');
    if (!intro || !offers || intro.classList.contains('pr-payment-options')) return;
    intro.classList.add('pr-payment-options');
    const title = intro.querySelector('h1');
    if (title) title.textContent = 'Payment options';
    addActions(doc,intro,[['#payment-options-live','View availability'],['/contact','Payment support']],'Payment options');
  }
  function promotion(doc,main) {
    const intro = main.querySelector('.ap-page-intro');
    if (!intro || intro.querySelector('.pr-service-actions')) return;
    addActions(doc,intro,[['/shop','Browse products'],['/gift-cards','Gift cards']],'Continue browsing');
  }
  function compose(doc, pathname) {
    const main = doc.querySelector('main');
    const key = route(pathname) || (main?.querySelector('.pr-recovery-links') ? 'missing' : '');
    if (!key || !main || doc.body.classList.contains('ap-checkout-page')) {
      delete doc.body.dataset.pureArtPage; return;
    }
    doc.body.dataset.pureArtPage = key;
    main.classList.add('pap-page');
    switch (key) {
      case 'bulk': case 'subscribe': return commerce(doc,main,key);
      case 'coas': return archive(doc,main);
      case 'tracking': return tracking(doc,main);
      case 'contact': return contact(doc,main);
      case 'gift': return gift(doc,main);
      case 'document': return documentLayout(doc,main);
      case 'faq': return faq(doc,main);
      case 'memberships': return memberships(doc,main);
      case 'about': case 'local': case 'rewards': return editorial(doc,main,key);
      case 'account': return account(doc,main);
      case 'payment': case 'transfer': return payment(doc,main,key);
      case 'payments': return paymentOptions(doc,main);
      case 'spin': return promotion(doc,main);
      case 'missing': {
        if (main.querySelector('.pr-recovery-links')) return;
        const links = [...main.querySelectorAll(':scope > a')];
        if (!links.length) return;
        const nav = element(doc,'nav','pr-recovery-links');
        nav.setAttribute('aria-label','Page recovery'); nav.append(...links); main.append(nav);
      }
    }
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = {route,compose}; return; }
  if (window.__pureInterior) return;
  window.__pureInterior = true;
  let frame = 0, observed, observer;
  function refresh() {
    frame = 0;
    compose(document, location.pathname);
    const key = document.body.dataset.pureArtPage;
    const target = key === 'account' ? document.getElementById('account-root') : key === 'memberships' ? document.querySelector('main') : null;
    if (observed === target) return;
    observer?.disconnect(); observed = target;
    if (target) {
      observer = new MutationObserver(schedule);
      observer.observe(target,{childList:true,subtree:key === 'memberships'});
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  document.addEventListener('input', event => {
    if (!event.target.matches('.pr-faq-search input')) return;
    const query = event.target.value.trim().toLowerCase();
    const rows = document.querySelectorAll('#pr-faq-results > details');
    let matches = 0;
    rows.forEach(row => {
      row.hidden = Boolean(query) && !row.textContent.toLowerCase().includes(query);
      if (!row.hidden) matches++;
    });
    document.querySelector('.pr-faq-status').textContent = query ? (matches ? matches + (matches === 1 ? ' matching question' : ' matching questions') : 'No matching questions. Try another search or contact support.') : '';
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, {once:true});
  else refresh();
  window.addEventListener('pure:storefront-view', refresh);
  window.addEventListener('popstate',schedule);
  window.addEventListener('pageshow',schedule);
})();
