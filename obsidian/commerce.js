(() => {
  'use strict';

  const sheet = document.getElementById('oc-workflow');
  const nativeCart = document.getElementById('ap-cart-dialog');
  if (!sheet || !nativeCart) return;
  const body = sheet.querySelector('.oc-body');
  const status = sheet.querySelector('.oc-wait');
  const heading = sheet.querySelector('#oc-title');
  const close = sheet.querySelector('.oc-workflow-close');
  const nativeTrigger = document.getElementById('oc-native-cart');
  const storeOrigin = location.origin;
  const sections = new Map([
    ['/', '#hero'], ['/shop', '#catalog'], ['/bulk-orders', '#bulk-orders'],
    ['/subscribe-and-save', '#subscribe'], ['/partner-program', '#partner'], ['/contact', '#contact'],
  ]);
  const workflows = new Set([
    '/cart', '/checkout', '/bulk-orders/checkout', '/subscribe-and-save/checkout',
    '/account', '/my-account', '/monthly-orders', '/research-builder', '/research-checkout',
    '/checkout-result', '/guest-interac-pay', '/pay', '/memberships', '/gift-cards',
    '/track-order', '/coas', '/rewards', '/faq', '/about', '/research-documentation',
    '/commercial-terms', '/corrections-policy', '/medical-disclaimer', '/membership-terms',
    '/partner-terms', '/payment-options', '/privacy-policy', '/refund-policy',
    '/research-use-policy', '/shipping-policy', '/shipping-protection', '/terms-and-conditions',
  ]);

  let frame;
  let trigger;
  let cartTrigger;

  function route(input) {
    if (typeof input !== 'string' || !input) return null;
    let url;
    try { url = new URL(input, location.href); } catch { return null; }
    if (url.origin !== storeOrigin || url.username || url.password) return null;
    const path = url.pathname.replace(/\.html$/i, '').replace(/\/$/, '') || '/';
    if (!sections.has(path) && !workflows.has(path) && !/^\/(?:my-account|account|product)\/[\w/-]+$/.test(path)) return null;
    return { url, path };
  }

  function updateCount() {
    const cart = window.AltaStore?.cart;
    if (!cart) return;
    const count = cart.reduce((sum, item) => sum + item.qty, 0);
    document.querySelectorAll('[data-commerce-count]').forEach(node => {
      node.textContent = String(count);
      node.hidden = count === 0;
    });
  }

  function turnToSection(path, hash) {
    const target = document.getElementById(hash.slice(1)) || document.querySelector(sections.get(path));
    if (!target) return;
    if (nativeCart.open) nativeCart.close();
    if (sheet.open) sheet.close();
    history.replaceState(history.state, '', '#' + target.id);
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
  }

  function openCart(source) {
    if (sheet.open) sheet.close();
    cartTrigger = source?.isConnected ? source : document.activeElement;
    if (nativeCart.open) return;
    nativeTrigger.click();
    nativeCart.querySelector('.ap-dialog-head button')?.focus({ preventScroll: true });
  }

  function titleFor(path) {
    if (/checkout/.test(path)) return 'Checkout';
    if (path.startsWith('/account/') || path === '/my-account') return 'Your account';
    return path.slice(1).split('/').pop().split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  }

  function insideFrame(event) {
    const link = event.target.closest?.('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        link.hasAttribute('download') || link.getAttribute('href')?.startsWith('#')) return;
    const target = route(link.href);
    if (!target) return;
    // Keep disclosures in their own window so the existing quote stays intact.
    if (link.target === '_blank') return;
    if ((sections.has(target.path) && !target.url.search) || target.path === '/cart') {
      event.preventDefault();
      open(target.url.href, '', trigger);
    }
  }

  function loaded(event) {
    if (!frame || event.currentTarget !== frame || !sheet.open) return;
    try {
      const win = frame.contentWindow;
      const doc = frame.contentDocument;
      if (!doc || !doc.documentElement || win.location.origin !== storeOrigin) return;
      win.PureStorefrontPaymentNavigate = destination => {
        const url = new URL(destination, win.location.href);
        if (url.origin === storeOrigin) return win.location.assign(url.href);
        if (url.protocol !== 'https:' || url.username || url.password) throw Error('Invalid payment destination.');
        window.location.assign(url.href);
      };
      const css = doc.createElement('style');
      css.textContent = 'body > .ap-header,body > .ap-footer,body > .ap-announcement,.ap-skip,.pure-floating-shop,.ap-mobile-menu{display:none!important}html{scroll-padding-top:0}body{margin:0!important}.account-page{padding-top:1rem!important}';
      doc.head.append(css);
      for (const chrome of doc.querySelectorAll('body > .ap-header, body > .ap-footer, body > .ap-announcement, .pure-floating-shop, .ap-skip')) {
        chrome.style.setProperty('display', 'none', 'important');
      }
      doc.addEventListener('click', insideFrame);
      doc.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !doc.querySelector('dialog[open]')) {
          e.preventDefault();
          sheet.close();
        }
      });
      const path = win.location.pathname.replace(/\/$/,'');
      const isCheckout = path === '/checkout' || path.endsWith('/checkout');
      if (isCheckout) {
        doc.documentElement.classList.add('ob-workflow-checkout');
        const theme = doc.createElement('link');
        theme.rel = 'stylesheet';
        theme.href = '/obsidian/commerce.css';
        doc.head.append(theme);
      }
      const pageTitle = doc.title.split(/\s+(?:\||—)\s+/)[0].trim();
      if (isCheckout) heading.textContent = 'Checkout';
      else if (pageTitle) heading.textContent = pageTitle;
      frame.title = heading.textContent;
    } finally {
      status.hidden = true;
      body.removeAttribute('aria-busy');
      frame?.classList.add('oc-ready');
    }
  }

  function open(input, title, source) {
    const target = route(input);
    if (!target || document.getElementById('ap-age-dialog')?.open) return false;
    if (target.path === '/cart') {
      openCart(source);
      return true;
    }
    if (sections.has(target.path) && !target.url.search) {
      turnToSection(target.path, target.url.hash || sections.get(target.path));
      return true;
    }
    if (target.path.startsWith('/product/')) {
      const detail = { id: target.path.slice(9), size: target.url.searchParams.get('size') };
      const consumed = !window.dispatchEvent(new CustomEvent('pure:quick-view', {cancelable: true, detail}));
      if (consumed) {
        if (nativeCart.open) nativeCart.close();
        if (sheet.open) sheet.close();
        return true;
      }
    }
    if (!sheet.open) {
      trigger = source?.isConnected ? source : document.activeElement;
      if (nativeCart.open) {
        trigger = cartTrigger;
        nativeCart.close();
      }
      sheet.showModal();
      close.focus({ preventScroll: true });
    }
    heading.textContent = title || titleFor(target.path);
    frame?.remove();
    frame = document.createElement('iframe');
    frame.className = 'oc-frame';
    frame.title = heading.textContent;
    frame.allow = "payment 'self'; publickey-credentials-get 'self'; identity-credentials-get 'self'";
    frame.addEventListener('load', loaded);
    status.hidden = false;
    body.setAttribute('aria-busy', 'true');
    frame.src = target.url.href;
    body.append(frame);
    return true;
  }

  close.addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', event => {
    if (event.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) sheet.close();
  });
  sheet.addEventListener('close', () => {
    // A close event is queued. A new control may have already reopened it.
    if (sheet.open) return;
    frame?.remove();
    frame = null;
    if (!document.querySelector('dialog[open]') && trigger?.isConnected) trigger.focus({ preventScroll: true });
  });
  nativeCart.addEventListener('close', () => {
    if (!document.querySelector('dialog[open]') && cartTrigger?.isConnected) cartTrigger.focus({ preventScroll: true });
  });
  function handleRequest(event) {
    if (event.defaultPrevented) return;
    if (open(event.detail?.url, event.detail?.title, document.activeElement)) event.preventDefault();
  }
  window.addEventListener('pure:commerce', handleRequest);
  window.addEventListener('pure:open-workflow', handleRequest);
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    const control = event.target.closest('a[href],button[data-commerce-open]');
    if (!control || control.target === '_blank' || control.hasAttribute('download')) return;
    if (!control.hasAttribute('data-commerce-open') && !nativeCart.contains(control)) return;
    const url = control.getAttribute('href') || control.dataset.commerceOpen || '/cart';
    if (!open(url, control.dataset.commerceTitle, control)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  window.addEventListener('alta:cart', updateCount);
  updateCount();
})();
