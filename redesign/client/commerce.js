/* PURE static storefront enhancements. Checkout and cart ownership remain native. */
(() => {
  'use strict';
  const payload = document.getElementById('pure-commerce-data');
  if (!payload) return;
  let data;
  try { data = JSON.parse(payload.textContent); } catch { return; }
  if (!data || data.version !== 1 || !Array.isArray(data.products)) return;
  const products = new Map(data.products.map(product => [product.id, product]));
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character]));
  const normalize = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-‐‑‒–—]/g, '').replace(/([a-z])[.+/](?=[a-z0-9])/g, '$1 ').replace(/(\d)\s+(?=mg\b|mcg\b|ml\b|iu\b)/g, '$1').replace(/[^a-z0-9.+/]+/g, ' ').trim();
  function matchQuery(query) {
    const terms = normalize(query).split(/\s+/).filter(Boolean).map(term =>
      /^\d+(?:\.\d+)?(?:mg|mcg|ml|iu)$/.test(term)
        ? new RegExp('(?:^|[^0-9.])' + term.replace('.', '\\.') + '(?=$|[^a-z0-9])') : term);
    return text => terms.every(term => typeof term === 'string' ? text.includes(term) : term.test(text));
  }
  const store = () => window.AltaStore;
  const price = usdCents => window.AltaLocale?.price?.(usdCents, {showCode: false})
    ?? '<span class="pure-price" data-usd-cents="' + usdCents + '" data-price-code="false"><span class="pure-price-value">' + escape(window.PureDisplayPricing?.formatUsdCents(usdCents,{currency:document.documentElement.dataset.offerCurrency || window.PureDisplayPricing.defaultCurrency}) ?? '—') + '</span></span>';
  function stockLabel(variant) {
    return variant.stock === 'in_stock' ? 'Available to order' : variant.stock === 'out_of_stock' ? 'Out of stock' : variant.stock ? 'Unavailable' : 'Stock unconfirmed';
  }
  const orderable = variant => !!variant && (!variant.stock || variant.stock === 'in_stock');
  const bridgeReady = () => Boolean(store()?.addItems && window.AltaLocale?.countryReady && $('#ap-age-dialog'));
  function retailTotal(variant, quantity) {
    const pricing = window.PureDisplayPricing;
    if (!pricing || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) return '';
    const currency = window.AltaLocale?.effectiveCurrency || document.documentElement.dataset.offerCurrency || pricing.defaultCurrency;
    const unit = currency === 'CAD' ? pricing.cadCents(variant.usdCents) : variant.usdCents;
    return currency === 'CAD' ? pricing.formatCadCents(unit * quantity) : pricing.formatUsdCents(unit * quantity, {currency:'USD'});
  }
  const variantFor = (product, size) => product?.variants.find(variant => variant.size === size);
  function announce(message) {
    const status = $('#app-status');
    if (status) status.textContent = message;
    store()?.toast?.(message);
  }
  function updateImage(image, product, variant) {
    if (!image) return;
    if (variant.image && image.getAttribute('src') !== variant.image) {
      if (variant.srcset) image.srcset = variant.srcset;
      else image.removeAttribute('srcset');
      image.src = variant.image;
    }
    image.alt = 'PURE Labs ' + product.name + ' ' + variant.size + ' packaging';
  }
  function updateCard(card) {
    const product = products.get(card.dataset.shopCard);
    const minimal=card.hasAttribute('data-pure-minimal-card');
    const available=product?.variants.filter(orderable)||[];
    const variant=minimal&&product?.variants.length
      ? (available.length?available:product.variants).reduce((best,v)=>v.usdCents<best.usdCents?v:best)
      : variantFor(product, $('[data-pure-card-size]', card)?.value || card.dataset.pureSize);
    if (!variant) return;
    card.dataset.pureSize = variant.size;
    card.dataset.purePrice = String(variant.usdCents);
    $('.card-money', card).innerHTML = price(variant.usdCents);
    const path = (window.AltaLocale?.effectiveCurrency === 'CAD' ? '/ca' : '') + (product.path || '/product/' + encodeURIComponent(product.id));
    const href = variant.size === product.variants[0].size ? path : path + '?size=' + encodeURIComponent(variant.size);
    $$('.product-image, .product-body h2 a, .product-body h3 a', card).forEach(link => link.setAttribute('href', href));
    updateImage($('.product-image img', card), product, variant);
    const summary = $('[data-product-rating]', card);
    if (summary) summary.href = href + '#reviews';
    const stock = $('.card-stock', card);
    if (stock) stock.textContent = stockLabel(variant);
    const add = $('[data-quick-add]', card);
    if (add && !add.hasAttribute('aria-busy')) {
      add.disabled = !orderable(variant) || !bridgeReady();
      if(minimal){add.textContent=available.length?'Add':'Out of stock';if(product.variants.length>1)add.setAttribute('aria-haspopup','dialog');}
    }
    const status = $('.card-feedback', card);
    if (status) status.hidden = true;
    add?.setAttribute('aria-label', minimal&&product.variants.length>1?'Choose size for '+product.name:'Add '+product.name+' '+variant.size+' to cart');
  }
  const detail = $('[data-detail-product]');
  if(detail){
    const requested = Number(new URLSearchParams(location.search).get('qty'));
    if(Number.isSafeInteger(requested) && requested>=1 && requested<=100) $('#detail-quantity').value=String(requested);
  }
  function updateBulk(variant) {
    if (!variant || !store()?.bulkAmounts || !store()?.bulkMoney) return;
    $$('[data-pure-bulk-estimate]').forEach(node => {
      const units = Number(node.dataset.bulkUnits);
      const amounts = store().bulkAmounts(variant.bulkUsdCents / 100, units, units);
      node.dataset.bulkUsdCents = String(variant.bulkUsdCents);
      node.innerHTML = Number.isFinite(amounts.netCents) ? store().bulkMoney(amounts.netCents, {divisor: units}) : '—';
    });
  }
  function updateSelection(product, variant) {
    const quantity = Number($('#detail-quantity')?.value);
    const total = retailTotal(variant, quantity);
    $('#detail-price').innerHTML = price(variant.usdCents);
    $('[data-variant-availability]').textContent = stockLabel(variant) + (variant.confirmedOn ? ' · Confirmed ' + variant.confirmedOn : '');
    for (const button of $$('[data-add-product]')) {
      if (!button.hasAttribute('aria-busy')) button.disabled = !bridgeReady() || !orderable(variant);
      button.textContent = orderable(variant) ? 'Add to cart' + (total ? ' · ' + total : '') : stockLabel(variant);
    }
    const sticky = $('[data-sticky-selection]');
    if (sticky) {
      const currency = window.AltaLocale?.effectiveCurrency || document.documentElement.dataset.offerCurrency || 'USD';
      sticky.textContent = variant.size + (total ? ' · Qty ' + quantity + ' · ' + currency : '');
    }
    for (const button of $$('[data-size-choice], [data-gallery-choice]')) {
      const current = (button.dataset.sizeChoice || button.dataset.galleryChoice) === variant.size;
      if (button.type === 'radio') button.checked = current;
      else button.setAttribute('aria-pressed', String(current));
    }
    const selectedQuery = new URLSearchParams();
    if (variant.size !== product.variants[0].size) selectedQuery.set('size',variant.size);
    if (Number.isSafeInteger(quantity) && quantity>1 && quantity<=100) selectedQuery.set('qty',String(quantity));
    for(const link of $$('[data-market-offer]')) {
      link.href=(link.dataset.marketOffer==='CAD'?'/ca':'')+'/product/'+encodeURIComponent(product.id)+(selectedQuery.size?'?'+selectedQuery:'')+location.hash;
    }
    const monthly = $('[data-monthly-selection]');
    if (monthly) monthly.href = '/subscribe-and-save?product=' + encodeURIComponent(product.id) + '&size=' + encodeURIComponent(variant.size) + (Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 100 ? '&qty=' + quantity : '');
    for (const link of $$('[data-volume-link]')) link.href = '/volume-pricing?product=' + encodeURIComponent(product.id) + '&size=' + encodeURIComponent(variant.size);
    return selectedQuery;
  }
  function updateDetail({updateUrl = false} = {}) {
    if (!detail) return;
    const product = products.get(detail.dataset.detailProduct);
    const variant = variantFor(product, $('#detail-size')?.value);
    if (!variant) return;
    const selected = updateSelection(product, variant);
    $$('[data-selected-size]').forEach(node => { node.textContent = variant.size; });
    const reportLink = $('#detail-reports');
    if (reportLink) {
      const record = $('#detail-size').selectedOptions[0]?.dataset.reportId;
      const url = new URL(reportLink.href, location.href);
      url.searchParams.set('product', product.id);
      url.searchParams.set('size', variant.size);
      const fragment = record ? '#report-' + encodeURIComponent(record) : '';
      reportLink.setAttribute('href', url.pathname + url.search + fragment);
      const label = $('[data-report-link-label]', reportLink);
      if (label) label.textContent = (record ? 'Supplier sample report · ' : 'No exact supplier report · ') + variant.size;
    }
    updateImage($('.detail-image img', detail), product, variant);
    updateBulk(variant);
    const feedback = $('[data-cart-feedback]');
    if (feedback) { feedback.hidden = true; feedback.textContent = ''; }
    if (updateUrl) {
      const url = new URL(location.href);
      if (selected.has('size')) url.searchParams.set('size', selected.get('size'));
      else url.searchParams.delete('size');
      if (selected.has('qty')) url.searchParams.set('qty', selected.get('qty'));
      else url.searchParams.delete('qty');
      if (url.href !== location.href) history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
  }
  function syncCount() {
    const cart = store()?.cart;
    if (!Array.isArray(cart)) return;
    const count = cart.reduce((sum, line) => sum + line.qty, 0);
    $$('#cart-count,[data-pure-cart-count]').forEach(node => { node.textContent = String(count); });
    const subtotal = $('#cart-subtotal');
    if (subtotal) {
      const pricing = window.PureDisplayPricing;
      if (window.AltaLocale?.effectiveCurrency === 'CAD' && pricing && cart.some(line => line.cad_cents != null)) {
        const cents = cart.reduce((sum, line) => sum + (line.cad_cents ?? pricing.cadCents(Math.round(line.price * 100))) * line.qty, 0);
        subtotal.textContent = pricing.formatCadCents(cents);
      } else subtotal.innerHTML = price(cart.reduce((sum, line) => sum + Math.round(line.price * 100) * line.qty, 0));
    }
  }
  let lastCardCurrency;
  let lastBridgeReady;
  function updateCurrency() {
    const currency = window.AltaLocale?.effectiveCurrency || document.documentElement.dataset.offerCurrency || window.PureDisplayPricing?.defaultCurrency || 'USD';
    const ready = bridgeReady();
    if (currency !== lastCardCurrency) {
      for (const node of $$('[data-pure-currency-label]')) {
        if (node.textContent !== currency) node.textContent = currency;
      }
      for (const card of $$('[data-shop-card]')) updateCard(card);
    } else if (ready !== lastBridgeReady) {
      for (const card of $$('[data-shop-card]')) {
        const add = $('[data-quick-add]', card);
        const variant = variantFor(products.get(card.dataset.shopCard), card.dataset.pureSize);
        if (add && variant && !add.hasAttribute('aria-busy')) add.disabled = !ready || !orderable(variant);
      }
    }
    // The locale layer already refreshed tagged prices on this notification.
    // Only a new market needs new catalog links, or a new bridge new controls.
    lastCardCurrency = currency;
    lastBridgeReady = ready;
    if (detail) {
      const product = products.get(detail.dataset.detailProduct);
      const variant = variantFor(product, $('#detail-size')?.value);
      if (variant) { updateSelection(product, variant); updateBulk(variant); }
    }
    syncCount();
  }
  function verifyStorage() {
    const key = 'pure-cart-storage-check';
    try {
      const previous = localStorage.getItem(key);
      localStorage.setItem(key, '1');
      if (previous === null) localStorage.removeItem(key); else localStorage.setItem(key, previous);
    } catch { throw new Error('Your browser could not save the cart. Allow site storage and try again.'); }
  }
  async function addSelection(id, size, quantity) {
    const native = store();
    if (!native?.addItems || !native?.product || !window.AltaLocale?.countryReady) throw new Error('The cart is still loading. Please try again.');
    const product = native.product(id);
    const variant = product?.variants.find(item => item.size === size);
    const shown = variantFor(products.get(id), size);
    if (!variant || !shown || Math.round(variant.price * 100) !== shown.usdCents) throw new Error('This selection has changed. Refresh the page to see its current price.');
    if (!orderable(shown)) throw new Error(stockLabel(shown));
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) throw new Error('Choose a whole quantity between 1 and 100.');
    const gate = $('#ap-age-dialog');
    if (!gate) throw new Error('The store entry controls are unavailable. Refresh the page and try again.');
    await window.AltaLocale?.countryReady;
    native.requireAgeConfirmation?.();
    if (gate.open) { $('[data-action="age-confirm"]', gate)?.focus(); throw new Error('Complete the store entry confirmation before adding an item.'); }
    verifyStorage();
    native.addItems([{id: product.id, size: variant.size, qty: quantity}]);
    const current = native.cart.find(line => line.id === id && line.size === size);
    let persisted;
    try { persisted = JSON.parse(localStorage.getItem('pp-cart') || '[]'); } catch { persisted = []; }
    if (!current || !Array.isArray(persisted) || !persisted.some(line => line.id === id && line.size === size && line.qty === current.qty)) throw new Error('The cart could not be saved for checkout. Allow site storage before continuing.');
    syncCount();
    return product;
  }
  const pending = new Set();
  document.addEventListener('pure:products-rendered', event => {
    for (const card of $$('[data-shop-card]', event.target)) updateCard(card);
  });
  function openLibrarySizePicker(card,button,product){
    if(document.querySelector('.pure-library-picker[open]'))return;
    const dialog=document.createElement('dialog');
    dialog.className='pure-library-picker';
    dialog.setAttribute('aria-labelledby','pure-library-picker-title');
    dialog.innerHTML='<header><div><h2 id="pure-library-picker-title">'+escape(product.name)+'</h2><p>Choose a strength</p></div><button type="button" data-picker-close aria-label="Close size selection">×</button></header><div class="pure-library-picker-options">'+product.variants.map(v=>'<button type="button" data-picker-size="'+escape(v.size)+'" '+(orderable(v)?'':'disabled')+'><span>'+escape(v.size)+(orderable(v)?'':' · '+escape(stockLabel(v)))+'</span><strong>'+price(v.usdCents)+'</strong></button>').join('')+'</div>';
    document.body.append(dialog);
    if(typeof dialog.showModal!=='function'){dialog.remove();location.assign($('a.product-image',card).href);return;}
    const dismiss=()=>{if(dialog.open)dialog.close();dialog.remove();button.focus({preventScroll:true});};
    dialog.addEventListener('close',()=>{dialog.remove();button.focus({preventScroll:true});},{once:true});
    dialog.addEventListener('click',event=>{
      if(event.target===dialog||event.target.closest('[data-picker-close]')){dismiss();return;}
      const choice=event.target.closest('[data-picker-size]');
      if(!choice||choice.disabled)return;
      const size=choice.dataset.pickerSize;
      dismiss();
      commitSelection(button,card,product.id,size,1);
    });
    dialog.showModal();
    $('button[data-picker-size]:not(:disabled)',dialog)?.focus();
  }
  async function commitSelection(button,card,id,size,quantity){
    const key=JSON.stringify([id,size]);
    if(pending.has(key))return;
    pending.add(key);
    const controls=card?[button]:$$('[data-add-product]');
    controls.forEach(control=>{control.disabled=true;control.setAttribute('aria-busy','true');});
    const feedback=card?$('.card-feedback',card):$('[data-cart-feedback]');
    try{
      const product=await addSelection(id,size,quantity);
      const message=quantity+' × '+product.name+' '+size+' added to your cart.';
      announce(message);
      if(feedback){feedback.hidden=false;feedback.textContent=message+' ';const link=document.createElement('a');link.href='/cart';link.textContent='View cart';feedback.append(link);}
    }catch(error){
      const message=error?.message||'The item could not be added. Please try again.';
      announce(message);
      if(feedback){feedback.hidden=false;feedback.textContent=message;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100)$('#detail-quantity')?.focus();}
    }finally{
      pending.delete(key);
      const selected=card?card.dataset.pureSize:$('#detail-size')?.value;
      controls.forEach(control=>{control.removeAttribute('aria-busy');control.disabled=!bridgeReady()||!orderable(variantFor(products.get(id),selected));});
    }
  }
  document.addEventListener('click', event=>{
    const button=event.target.closest('[data-quick-add], [data-add-product]');
    if(!button||button.disabled)return;
    event.preventDefault();
    const card=button.closest('[data-shop-card]'),id=card?.dataset.shopCard||button.dataset.addProduct;
    const product=products.get(id);
    if(card?.hasAttribute('data-pure-minimal-card')&&product?.variants.length>1){
      openLibrarySizePicker(card,button,product);return;
    }
    const size=card?($('[data-pure-card-size]',card)?.value||card.dataset.pureSize):$('#detail-size')?.value;
    commitSelection(button,card,id,size,card?1:Number($('#detail-quantity')?.value));
  });
  document.addEventListener('change', event => {
    const select = event.target.closest('[data-pure-card-size]');
    if (select) { updateCard(select.closest('[data-shop-card]')); filterCatalog(true); }
  });
  $('#detail-size')?.addEventListener('change', () => updateDetail({updateUrl: true}));
  if (detail) {
    const initial = new URLSearchParams(location.search).get('size');
    if (variantFor(products.get(detail.dataset.detailProduct), initial)) $('#detail-size').value = initial;
    updateDetail();
    $('#detail-quantity')?.addEventListener('input', event => {
      const field = event.currentTarget;
      updateDetail({updateUrl: field.value !== '' && field.validity.valid});
    });
    const field = $('#detail-size');
    const picker = $('.size-picker', detail);
    if (picker) { picker.hidden = false; field.closest('label').hidden = true; }
    const gallery = $('.size-gallery', detail);
    if (gallery) gallery.hidden = false;
    for (const button of $$('[data-size-choice], [data-gallery-choice]', detail)) {
      button.addEventListener(button.type === 'radio' ? 'change' : 'click', () => {
        if (button.disabled || (button.type === 'radio' && !button.checked)) return;
        field.value = button.dataset.sizeChoice || button.dataset.galleryChoice;
        field.dispatchEvent(new Event('change', {bubbles:true}));
      });
    }
    const sticky = $('.sticky-purchase');
    const primary = $('.shop-add-row', detail);
    if (sticky && primary && window.IntersectionObserver) {
      const observer = new IntersectionObserver(entries => {
        const row = entries[0];
        sticky.hidden = row.isIntersecting || row.boundingClientRect.bottom > 0;
      });
      observer.observe(primary);
    }
    $$('[data-step]', detail).forEach(button => button.addEventListener('click', () => {
      const field = $('#detail-quantity');
      const raw = Number(field.value);
      const current = Number.isSafeInteger(raw) ? raw : 1;
      field.value = String(Math.min(100, Math.max(1, current + Number(button.dataset.step))));
      field.dispatchEvent(new Event('input', {bubbles: true}));
    }));
  }
  const tabs = $$('.detail-tabs [data-product-tab]');
  function selectTab(tab, focus = false) {
    tabs.forEach(button => {
      const active = button === tab;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      if (panel) panel.hidden = !active;
    });
    if (focus) tab.focus();
  }
  if (tabs.length) {
    $('.detail-tabs').hidden = false;
    const reviewTab = tabs.find(tab => tab.getAttribute('aria-controls') === 'reviews');
    selectTab('#reviews' === location.hash && reviewTab ? reviewTab : tabs[0]);
    function showReviews() {
      if (!reviewTab) return;
      selectTab(reviewTab);
      $('#reviews')?.scrollIntoView?.({block:'start'});
    }
    $('.detail-copy [data-product-rating]')?.addEventListener('click', showReviews);
    window.addEventListener('hashchange', () => { if ('#reviews' === location.hash) showReviews(); });
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', event => {
        let next;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        if (next === undefined) return;
        event.preventDefault(); selectTab(tabs[next], true);
      });
    });
  }
  const zoomButton = $('[data-zoom]');
  if (zoomButton) {
    const dialog = document.createElement('dialog');
    dialog.className = 'pure-product-zoom'; dialog.setAttribute('aria-label', 'Enlarged product image');
    dialog.innerHTML = '<button type="button" class="pure-zoom-close" aria-label="Close enlarged product image">×</button><img alt="">';
    document.body.append(dialog);
    const close = () => { dialog.close(); zoomButton.focus(); };
    $('.pure-zoom-close', dialog).addEventListener('click', close);
    dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
    dialog.addEventListener('close', () => zoomButton.focus());
    zoomButton.addEventListener('click', () => {
      const source = $('img', zoomButton), image = $('img', dialog);
      image.src = source.src; image.alt = source.alt;
      if (typeof dialog.showModal === 'function') { dialog.showModal(); $('.pure-zoom-close', dialog).focus(); }
      else window.open(source.src, '_blank', 'noopener');
    });
  }
  const catalogGrid = $('#catalog-results');
  const catalogCards = catalogGrid ? $$('[data-shop-card]', catalogGrid) : [];
  const catalogOrder = new Map(data.products.map((product, index) => [product.id, index]));
  const searchTerms = new Map();
  function termsFor(card) {
    if (!searchTerms.has(card)) {
      const product = products.get(card.dataset.shopCard);
      searchTerms.set(card, normalize([product?.name, card.dataset.shopCard, product?.group, card.dataset.pureGroup,
        $('.card-desc', card)?.textContent, ...(product?.variants || []).map(variant => variant.size)].join(' ')));
    }
    return searchTerms.get(card);
  }
  // Keep the three static collections intact for browsing and filtering.
  // Explicit sorting compares the entire catalog, so it uses one flat grid.
  const sections = catalogGrid ? $$('[data-catalog-section]', catalogGrid).map(section => ({
    section, grid: $('.shop-grid', section), total: $('[data-catalog-subtotal]', section),
    jump: $('[data-catalog-jump="' + section.id + '"]'), cards: $$('[data-shop-card]', section)
  })) : [];
  const homes = new Map(sections.flatMap(group => group.cards.map(card => [card, group.grid])));
  let sortedGrid;
  // The build emits the flat collection in catalog order. Preserve its live DOM
  // on first load, while still correcting an older or differently ordered list.
  const inCatalogOrder = catalogCards.every((card, index) => index === 0 ||
    catalogOrder.get(catalogCards[index - 1].dataset.shopCard) <= catalogOrder.get(card.dataset.shopCard));
  let lastSort = inCatalogOrder ? 'default' : undefined;
  function filterCatalog(sizeChanged = false) {
    if (!catalogGrid) return;
    const query = $('#catalog-search')?.value || '';
    const group = $('#catalog-category')?.value || '';
    const sort = $('#catalog-sort')?.value || 'default';
    let shown = 0;
    const matches = query && matchQuery(query);
    const reorder = sort !== lastSort || (sizeChanged === true && sort.startsWith('price'));
    const sorted = reorder ? catalogCards.slice().sort((a, b) => {
      const pa = products.get(a.dataset.shopCard), pb = products.get(b.dataset.shopCard);
      if (sort === 'name') return pa.name.localeCompare(pb.name);
      if (sort === 'price' || sort === 'price-desc') return (Number(a.dataset.purePrice) - Number(b.dataset.purePrice)) * (sort === 'price' ? 1 : -1) || catalogOrder.get(pa.id) - catalogOrder.get(pb.id);
      return catalogOrder.get(pa.id) - catalogOrder.get(pb.id);
    }) : catalogCards;
    const grouped = sections.length && sort === 'default';
    if (sections.length && !grouped && !sortedGrid) {
      sortedGrid = document.createElement('div');
      sortedGrid.className = 'product-grid shop-grid';
      catalogGrid.append(sortedGrid);
    }
    const active = document.activeElement;
    for (const card of sorted) {
      const hidden = Boolean((group && card.dataset.pureGroup !== group) || (matches && !matches(termsFor(card))));
      if (card.hidden !== hidden) card.hidden = hidden;
      if (!hidden) shown += 1;
      const grid = grouped ? homes.get(card) : sortedGrid || catalogGrid;
      // A size change should not detach the focused control while browsing.
      if ((reorder && !grouped) || card.parentElement !== grid) (grid || catalogGrid).append(card);
    }
    lastSort = sort;
    if (grouped && sortedGrid) { sortedGrid.remove(); sortedGrid = null; }
    for (const {section, total, jump, cards} of sections) {
      const count = cards.filter(card => !card.hidden).length;
      const hidden = !grouped || !count;
      if (section.hidden !== hidden) section.hidden = hidden;
      if (jump && jump.hidden !== hidden) jump.hidden = hidden;
      if (total && total.textContent !== String(count)) total.textContent = String(count);
    }
    if (active?.matches('[data-pure-card-size]') && document.activeElement !== active && !active.closest('[hidden]')) active.focus({preventScroll: true});
    const count = $('#catalog-count');
    const label = shown + ' of ' + catalogCards.length + ' products';
    if (count && count.textContent !== label) count.textContent = label;
    if ($('#catalog-empty')) $('#catalog-empty').hidden = shown > 0;
    if ($('[data-reset-catalog]')) $('[data-reset-catalog]').hidden = !query && !group && sort === 'default';
  }
  if (catalogGrid) {
    const search = $('#catalog-search'), category = $('#catalog-category'), sort = $('#catalog-sort');
    const selectedSizes = {};
    function saveFilters() {
      try {
        history.replaceState({...history.state, pureCatalog:{path:location.pathname, query:search.value, category:category?.value||'', sort:sort.value, sizes:selectedSizes}}, '');
      } catch { /* History storage is optional for filtering. */ }
    }
    function restoreFilters() {
      const saved = history.state?.pureCatalog;
      if (saved?.path === location.pathname) {
        search.value = saved.query;
        if(category)category.value = saved.category || '';
        sort.value = saved.sort || 'default';
        for (const card of catalogCards) {
          const id = card.dataset.shopCard, size = saved.sizes?.[id];
          const select = size && $('[data-pure-card-size]', card);
          if (select && products.get(id)?.variants.some(variant => variant.size === size)) {
            select.value = size;
            selectedSizes[id] = size;
            updateCard(card);
          }
        }
      } else {
        const query = new URLSearchParams(location.search).get('q');
        if (query !== null) search.value = query.slice(0,120);
      }
      filterCatalog(true);
    }
    const changeFilters = () => { filterCatalog(); saveFilters(); };
    search.addEventListener('input', changeFilters);
    category?.addEventListener('change', changeFilters);
    sort.addEventListener('change', changeFilters);
    catalogGrid.addEventListener('change', event => {
      if (!event.target.matches('[data-pure-card-size]')) return;
      selectedSizes[event.target.closest('[data-shop-card]').dataset.shopCard] = event.target.value;
      saveFilters();
    });
    $('[data-reset-catalog]')?.addEventListener('click', () => {
      search.value = ''; if(category)category.value = ''; sort.value = 'default'; changeFilters(); search.focus();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) restoreFilters(); });
    restoreFilters();
  }
  const featured = $('#featured-grid');
  if (featured) {
    const cards = $$('[data-shop-card]', featured);
    const filters = $$('[data-feature-group]');
    const toggle = $('[data-pure-featured-toggle]');
    let group = filters.find(button => button.getAttribute('aria-pressed') === 'true')?.dataset.featureGroup || '';
    let expanded = false;
    function showFeatured(trigger) {
      const matching = cards.filter(card => !group || card.dataset.pureGroup === group);
      // Initial enhancement must not hide a product that already has focus.
      if (!trigger && matching.slice(4).some(card => card.contains(document.activeElement))) expanded = true;
      const shown = toggle && !expanded ? matching.slice(0, 4) : matching;
      const visible = new Set(shown);
      const hideToggle = matching.length <= 4;
      if (trigger && (cards.some(card => !visible.has(card) && card.contains(document.activeElement)) || (hideToggle && toggle?.contains(document.activeElement)))) trigger.focus();
      for (const card of cards) card.hidden = !visible.has(card);
      if (toggle) {
        toggle.hidden = hideToggle;
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = featured.hasAttribute('data-full-range')
          ? (expanded ? 'Show less' : 'Show all ' + matching.length)
          : (expanded ? 'Show fewer products' : 'Show all products');
      }
      const status = $('[data-feature-count]');
      if (status) status.textContent = shown.length + ' of ' + matching.length + ' featured products shown' + (group ? ' in ' + group : '') + '.';
      return shown;
    }
    for (const button of filters) button.addEventListener('click', () => {
      group = button.dataset.featureGroup;
      expanded = false;
      filters.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
      showFeatured(button);
    });
    toggle?.addEventListener('click', event => {
      if (toggle.hidden) return;
      const previous = new Set(cards.filter(card => !card.hidden));
      expanded = !expanded;
      const shown = showFeatured(toggle);
      if (!expanded) featured.scrollIntoView?.({block:'start',behavior:'instant'});
      // Keyboard users can continue into the newly disclosed cards, which are
      // before the toggle in reading order. Pointer activation keeps its focus.
      if (expanded && event.detail === 0) shown.find(card => !previous.has(card))?.querySelector('a[href], button:not(:disabled), select:not(:disabled)')?.focus();
    });
    // The server renders the full list and a hidden button. Concealment begins
    // only after the disclosure and filtering controls have their handlers.
    showFeatured();
  }
  const reportGrid = $('#report-results');
  if (reportGrid) {
    const reports = $$('[data-pure-report]', reportGrid);
    const controls = {q: $('#report-search'), size: $('#report-size'), product: $('#report-product'), laboratory: $('#report-lab'), supplier: $('#report-supplier')};
    const invalid = new Set();
    const sizeKey = value => value.trim().replace(/\s+/g,'').toLowerCase();
    const filterReports = (updateUrl = false) => {
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control?.value || '']));
      let shown = 0;
      const matches = matchQuery(values.q);
      reports.forEach(report => {
        report.hidden = invalid.size > 0 || !matches(report.dataset.reportSearch)
          || Boolean(values.product && report.dataset.reportProduct !== values.product)
          || Boolean(values.supplier && report.dataset.reportSupplier !== values.supplier)
          || Boolean(values.laboratory && report.dataset.reportLaboratory !== values.laboratory)
          || Boolean(values.size && sizeKey(report.dataset.reportSize) !== sizeKey(values.size));
        if (!report.hidden) shown += 1;
      });
      const scope = [values.product && controls.product.selectedOptions[0]?.textContent, values.size,
        invalid.size ? 'Unknown or conflicting filter' : ''].filter(Boolean);
      $('#report-count').textContent = [...scope,shown + ' of ' + reports.length + ' supplier reports'].join(' · ');
      $('#report-empty').hidden = shown > 0;
      $('[data-reset-reports]').hidden = !invalid.size && !Object.values(values).some(Boolean);
      if (updateUrl) {
        const url = new URL(location.href);
        for (const [key,value] of Object.entries(values)) {
          if (invalid.has(key)) continue;
          if (value) url.searchParams.set(key,value);
          else url.searchParams.delete(key);
        }
        const fragment = url.hash.startsWith('#report-') ? '' : url.hash;
        history.replaceState(history.state, '', url.pathname+url.search+fragment);
      }
    };
    function restoreReportFilters() {
      const params = new URLSearchParams(location.search);
      invalid.clear();
      for (const [key, control] of Object.entries(controls)) {
        const value = params.get(key) || '';
        if (control) control.value = value.slice(0,120);
        if (new Set(params.getAll(key)).size > 1 || (value && control?.value !== value)) invalid.add(key);
      }
      filterReports();
      if (!location.hash.startsWith('#report-')) return;
      const report = document.getElementById(location.hash.slice(1));
      if (reports.includes(report) && !report.hidden) {
        requestAnimationFrame(() => {
          if (report.hidden || location.hash !== '#'+report.id) return;
          report.tabIndex = -1;
          report.scrollIntoView?.({block:'start'});
          report.focus({preventScroll:true});
        });
      }
    }
    for (const [key, control] of Object.entries(controls)) control?.addEventListener(control.tagName === 'SELECT' ? 'change' : 'input', () => {
      invalid.delete(key);
      filterReports(true);
    });
    $('[data-reset-reports]').addEventListener('click', () => {
      invalid.clear();
      for (const control of Object.values(controls)) if (control) control.value = '';
      filterReports(true);
      controls.q.focus();
    });
    window.addEventListener('popstate',restoreReportFilters);
    window.addEventListener('pageshow',event=>{ if(event.persisted)restoreReportFilters(); });
    restoreReportFilters();
  }
  window.addEventListener('alta:cart', syncCount);
  window.AltaLocale?.onChange?.(updateCurrency);
  updateCurrency();
})();
