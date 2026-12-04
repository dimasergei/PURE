(() => {
  'use strict';

  // The top-level storefront owns the single drawer and its navigation.
  if (window !== window.parent) return;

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
  let lastLineKey;
  let quantities = new Map();
  let addedFrom;
  let toastFlight;
  let addTrigger;
  let lastTotal = '';
  const exits = new Map();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const feedback = document.querySelector('.oc-feedback');
  const thumb = document.createElement('img');
  thumb.alt = '';
  thumb.className = 'oc-feedback-vial';
  thumb.hidden = true;
  feedback?.prepend(thumb);

  function animate(node, frames, duration = 260) {
    if (!node?.animate || reduced.matches) return;
    return node.animate(frames, {duration, easing:'cubic-bezier(.2,.75,.2,1)'});
  }

  function visibleRect(node) {
    if (!node?.isConnected) return null;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth ? r : null;
  }
  function settleThumbnail(node, from) {
    const to = visibleRect(node);
    if (!from || !to || reduced.matches) return;
    const x = from.left + from.width/2 - to.left - to.width/2;
    const y = from.top + from.height/2 - to.top - to.height/2;
    const scale = Math.min(2.7, Math.max(.55, from.height/to.height));
    return animate(node, [
      {transform:'translate('+x+'px,'+y+'px) scale('+scale+')',opacity:.45},
      {transform:'translate(0,0) scale(1)',opacity:1}
    ],360);
  }

  function cancelExit(dialog) {
    const exit = exits.get(dialog);
    exits.delete(dialog);
    exit?.cancel();
  }
  function dismiss(dialog) {
    if (!dialog.open || exits.has(dialog)) return;
    const exit = animate(dialog,[{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX(22px)'}],135);
    if (!exit) { dialog.close(); return; }
    exits.set(dialog,exit);
    exit.onfinish = () => {
      if(exits.get(dialog)!==exit) return;
      exits.delete(dialog);
      if(dialog.open) dialog.close();
    };
  }

  function cartPhoto(key, fallback = true) {
    const rows = [...nativeCart.querySelectorAll('.nlc-line')];
    const row=rows.find(node=>node.querySelector('[data-key]')?.dataset.key===key);
    return (row || (fallback && rows[0]))?.querySelector?.(':scope > img');
  }
  document.addEventListener('click',event=>{
    const control=event.target.closest('[data-oc-add],[data-oc-detail-add]');
    if(!control)return;
    const detail=control.closest('#oc-detail');
    const photo=detail?.querySelector('[data-oc-detail-image]') ||
      control.closest('[data-oc-id]')?.querySelector('.oc-object img');
    addedFrom=photo ? {src:photo.currentSrc||photo.src,rect:visibleRect(photo),detail} : null;
    if(!detail)addTrigger=control;
    const source = addedFrom;
    setTimeout(() => { if (addedFrom === source) addedFrom = null; }, 0);
  },true);

  nativeCart.addEventListener('click', event => {
    const selected=event.target.closest('[data-action="cart-quantity"],[data-action="cart-remove"]');
    if(!selected) return;
    const viewport=nativeCart.querySelector('.nlc-scrollable-items');
    const scroll=viewport?.scrollTop || 0;
    const rows=[...nativeCart.querySelectorAll('.nlc-line')];
    const position=rows.indexOf(selected.closest('.nlc-line'));
    const hadFocus=document.activeElement===selected;
    setTimeout(()=>{
      if(!nativeCart.open || selected.isConnected)return;
      const nextViewport=nativeCart.querySelector('.nlc-scrollable-items');
      if(nextViewport)nextViewport.scrollTop=scroll;
      if(!hadFocus)return;
      const current=[...nativeCart.querySelectorAll('.nlc-line')];
      const row=current.find(node=>node.querySelector('[data-key]')?.dataset.key===selected.dataset.key) ||
        current[Math.min(position,current.length-1)];
      const control=[...row?.querySelectorAll('[data-action]')||[]].find(node=>
        node.dataset.action===selected.dataset.action && node.dataset.step===selected.dataset.step);
      (control||nativeCart.querySelector('.ap-dialog-head button'))?.focus({preventScroll:true});
    });
  },true);

  function syncCartPolish() {
    const items=window.AltaStore?.cart || [];
    const changed=items.find(line=>line.qty>(quantities.get(line.key)||0));
    const adjusted=changed||items.find(line=>quantities.has(line.key)&&line.qty!==quantities.get(line.key));
    quantities=new Map(items.map(line=>[line.key,line.qty]));
    if(changed)lastLineKey=changed.key;
    if(!quantities.has(lastLineKey))lastLineKey=items[0]?.key;
    if(adjusted && nativeCart.open) {
      const img=cartPhoto(adjusted.key,false);
      animate(img,[{opacity:.55,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],195);
    }
    if(changed && addedFrom && !nativeCart.open && !addedFrom.detail && feedback) {
      const source=addedFrom;
      thumb.src=source.src;
      thumb.hidden=false;
      requestAnimationFrame(()=>{
        toastFlight?.cancel();
        if(!feedback.hidden)toastFlight=settleThumbnail(thumb,source.rect);
      });
    }
  }

  function syncCartCurrency() {
    const code = window.AltaLocale?.effectiveCurrency || 'USD';
    const converted = code !== 'USD';
    const summary = nativeCart.querySelector('.nlc-breakdown > summary');
    if (summary) {
      let label = summary.querySelector('.oc-cart-currency');
      if (!label) {
        label = document.createElement('small');
        label.className = 'oc-cart-currency';
        summary.append(label);
      }
      const text = ` · ${code}${converted ? ' estimate' : ''}`;
      if (label.textContent !== text) label.textContent = text;
    }
    const footer = nativeCart.querySelector('.nlc-cart-checkout');
    if (footer) {
      let note = footer.querySelector('.oc-cart-currency-note');
      if (!note) {
        note = document.createElement('p');
        note.className = 'oc-cart-currency-note';
        footer.prepend(note);
      }
      const text = converted
        ? `${code} estimates · Final total and payment currency at checkout.`
        : 'USD · Final total and payment currency at checkout.';
      if (note.textContent !== text) note.textContent = text;
    }
    const amount = nativeCart.querySelector('.nlc-proceed .nlc-amount');
    if (amount?.querySelector('[data-usd-cents]')) {
      let label = amount.querySelector('.oc-cart-amount-currency');
      if (!label) {
        label = document.createElement('small');
        label.className = 'oc-cart-amount-currency';
        amount.append(label);
      }
      if (label.textContent !== code) label.textContent = code;
    }
  }

  function route(input) {
    if (typeof input !== 'string' || !input) return null;
    let url;
    try { url = new URL(input, location.href); } catch { return null; }
    if (url.origin !== storeOrigin || url.username || url.password) return null;
    let path = url.pathname.replace(/\.html$/i, '').replace(/\/$/, '') || '/';
    if (path === '/' && url.hash === '#faq') {
      path = '/faq';
      url.pathname = path;
      url.hash = '';
    }
    if (path === '/track-order') {
      path = '/account/purchases';
      url.pathname = path;
      url.searchParams.set('view', 'tracking');
    }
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
    cancelExit(nativeCart);
    if (nativeCart.open) return;
    const detail=source?.closest?.('#oc-detail[open]');
    let startRect;
    let originPhoto;
    cartTrigger = source?.isConnected ? source : document.activeElement;
    if(detail) {
      originPhoto=detail.querySelector('[data-oc-detail-image]');
      startRect=visibleRect(originPhoto);
      detail.close();
      cartTrigger=document.activeElement;
    } else if(feedback?.contains(source)) {
      originPhoto=thumb;
      startRect=visibleRect(thumb);
      feedback.hidden=true;
      cartTrigger=addTrigger||document.querySelector('[data-commerce-open][href="/cart"]');
    }
    if (sheet.open) sheet.close();
    lastTotal='';
    nativeTrigger.click();
    const sourceUrl=originPhoto?.src;
    const matchingPhoto=sourceUrl && [...nativeCart.querySelectorAll('.nlc-line > img')].find(img=>img.src===sourceUrl);
    const incoming=matchingPhoto||cartPhoto(lastLineKey);
    if(startRect && matchingPhoto)settleThumbnail(matchingPhoto,startRect);
    else animate(incoming,[{transform:'translateY(8px) rotate(-3deg)',opacity:.4},{transform:'translateY(0) rotate(0)',opacity:1}],320);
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
        link.hasAttribute('download') || link.hasAttribute('data-oc-product-link') || link.getAttribute('href')?.startsWith('#')) return;
    const target = route(link.href);
    if (!target) return;
    // Keep disclosures in their own window so the existing quote stays intact.
    if (link.target === '_blank') return;
    if (sections.has(target.path) || target.path === '/cart' || target.path.startsWith('/product/')) {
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
      const redirected = route(win.location.href);
      if (redirected && sections.has(redirected.path)) {
        open(redirected.url.href, '', trigger);
        return;
      }
      win.PureStorefrontPaymentNavigate = destination => {
        const url = new URL(destination, win.location.href);
        if (url.origin === storeOrigin) return win.location.assign(url.href);
        if (url.protocol !== 'https:' || url.username || url.password) throw Error('Invalid payment destination.');
        window.location.assign(url.href);
      };
      const css = doc.createElement('style');
      css.textContent = 'body > .ap-header,body > .ap-footer,body > .ob-header,body > .obc-footer,body > .ap-announcement,.ap-skip,.ob-skip,.pure-floating-shop,.ap-mobile-menu{display:none!important}html{scroll-padding-top:0}body{margin:0!important}.account-page{padding-top:1rem!important}';
      doc.head.append(css);
      for (const chrome of doc.querySelectorAll('body > .ap-header, body > .ap-footer, body > .ob-header, body > .obc-footer, body > .ap-announcement, .pure-floating-shop, .ap-skip, .ob-skip')) {
        chrome.style.setProperty('display', 'none', 'important');
      }
      doc.addEventListener('click', insideFrame);
      doc.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !e.defaultPrevented && !doc.querySelector('dialog[open]')) {
          e.preventDefault();
          dismiss(sheet);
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
    const fullProductDetails = source?.hasAttribute?.('data-oc-full-detail');
    const sourceDialog = source?.closest?.('#ap-search-dialog[open],#ap-compare-dialog[open],#oc-detail[open]');
    if (sourceDialog) {
      sourceDialog.close();
      const restored = document.activeElement;
      source = restored?.isConnected && restored !== document.body && !sourceDialog.contains(restored)
        ? restored : document.querySelector('.ob-wordmark');
    }
    if (target.path === '/cart') {
      openCart(source);
      return true;
    }
    if (sections.has(target.path)) {
      const hash = target.url.hash || sections.get(target.path);
      if (target.url.search || !document.querySelector('#ob-main')) {
        window.location.assign('/' + target.url.search + hash);
      } else {
        turnToSection(target.path, hash);
      }
      return true;
    }
    if (target.path.startsWith('/product/') && !fullProductDetails) {
      const detail = { id: target.path.slice(9), size: target.url.searchParams.get('size') };
      const consumed = !window.dispatchEvent(new CustomEvent('pure:quick-view', {cancelable: true, detail}));
      if (consumed) {
        if (nativeCart.open) nativeCart.close();
        if (sheet.open) sheet.close();
        return true;
      }
    }
    cancelExit(sheet);
    const launchPhoto=nativeCart.open && target.path==='/checkout' ? cartPhoto(lastLineKey) : null;
    const launchRect=visibleRect(launchPhoto);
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
    const material=status.querySelector('.oc-wait-material');
    const photo=material.querySelector('img');
    material.hidden=!launchPhoto;
    if(launchPhoto) photo.src=launchPhoto.currentSrc||launchPhoto.src;
    else photo.removeAttribute('src');
    status.querySelector('[data-oc-wait-label]').textContent=launchPhoto ? 'Opening checkout…' : 'Opening…';
    status.hidden = false;
    if(launchPhoto)settleThumbnail(photo,launchRect);
    body.setAttribute('aria-busy', 'true');
    frame.src = target.url.href;
    body.append(frame);
    return true;
  }

  close.addEventListener('click', () => dismiss(sheet));
  for(const dialog of [sheet,nativeCart]){
    dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss(dialog);});
    dialog.addEventListener('close',()=>{if(!dialog.open)cancelExit(dialog);});
  }
  nativeCart.addEventListener('click',event=>{
    const control=event.target.closest('[data-action="close-dialog"]');
    if(!control)return;
    event.preventDefault();
    event.stopPropagation();
    dismiss(nativeCart);
  });
  sheet.addEventListener('click', event => {
    if (event.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dismiss(sheet);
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
    if (!control || control.target === '_blank' || control.hasAttribute('download') || control.hasAttribute('data-oc-product-link')) return;
    const target = route(control.getAttribute('href'));
    const productLink = target?.path.startsWith('/product/');
    const discoveryLink = control.closest('#ap-search-dialog,#ap-compare-dialog');
    if (!control.hasAttribute('data-commerce-open') && !nativeCart.contains(control) && !productLink && !discoveryLink) return;
    const url = control.getAttribute('href') || control.dataset.commerceOpen || '/cart';
    if (!open(url, control.dataset.commerceTitle, control)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  // Pricing can resolve after the cart has rendered. Animate only a changed
  // quoted number, keeping wallet buttons and keyboard focus in place.
  const cartContent=document.getElementById('ap-cart-content');
  if(cartContent)new MutationObserver(()=>{
    syncCartCurrency();
    if(!nativeCart.open)return;
    const price=cartContent.querySelector('.nlc-proceed [data-usd-cents]');
    if(!price)return;
    const next=price.textContent.trim();
    if(lastTotal && next!==lastTotal)animate(price,[{opacity:.5},{opacity:1}],230);
    lastTotal=next;
  }).observe(cartContent,{childList:true,subtree:true,characterData:true});
  window.AltaLocale?.onChange(syncCartCurrency);
  syncCartCurrency();
  window.addEventListener('alta:cart', syncCartPolish);
  syncCartPolish();
  window.addEventListener('alta:cart', updateCount);
  updateCount();
})();
