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
  const normalize = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-‐‑‒–—]/g, '').replace(/(\d)\s+(?=mg\b|mcg\b|ml\b|iu\b)/g, '$1').replace(/[^a-z0-9.+/]+/g, ' ').trim();
  const matches = (text, query) => normalize(query).split(/\s+/).filter(Boolean).every(term => /^\d+(?:\.\d+)?(?:mg|mcg|ml|iu)$/.test(term)
    ? new RegExp('(?:^|[^0-9.])' + term.replace('.', '\\.') + '(?=$|[^a-z0-9])').test(text) : text.includes(term));
  const defaultImages = new WeakMap($$('.product-image img, .detail-image img').map(image => [image, image.getAttribute('src')]));
  const store = () => window.AltaStore;
  const price = usdCents => window.AltaLocale?.price?.(usdCents, {showCode: false})
    ?? '<span class="pure-price" data-usd-cents="' + usdCents + '" data-price-code="false"><span class="pure-price-value">' + escape(window.PureDisplayPricing?.formatUsdCents(usdCents) ?? '—') + '</span></span>';
  function priceFor(variant) {
    const locale = window.AltaLocale;
    if (variant.cadCents && locale?.effectiveCurrency !== 'USD' && locale?.priceFromCad) {
      return locale.priceFromCad(variant.cadCents, {showCode:false});
    }
    return price(variant.usdCents);
  }
  const variantFor = (product, size) => product?.variants.find(variant => variant.size === size);
  function announce(message) {
    const status = $('#app-status');
    if (status) status.textContent = message;
    store()?.toast?.(message);
  }
  function updateImage(image, product, variant) {
    if (!image) return;
    const source = variant.size === product.variants[0].size ? defaultImages.get(image) : variant.image;
    if (source) image.setAttribute('src', source);
    image.alt = product.name + ' ' + variant.size + ' packaging';
  }
  function updateCard(card) {
    const product = products.get(card.dataset.shopCard);
    const variant = variantFor(product, $('[data-pure-card-size]', card)?.value || card.dataset.pureSize);
    if (!variant) return;
    card.dataset.pureSize = variant.size;
    card.dataset.purePrice = String(variant.usdCents);
    $('.card-money', card).innerHTML = priceFor(variant);
    const path = product.path || '/product/' + encodeURIComponent(product.id);
    const href = variant.size === product.variants[0].size ? path : path + '?size=' + encodeURIComponent(variant.size);
    $$('.product-image, .product-body h2 a, .product-body h3 a', card).forEach(link => link.setAttribute('href', href));
    updateImage($('.product-image img', card), product, variant);
    $('[data-quick-add]', card)?.setAttribute('aria-label', 'Add ' + product.name + ' ' + variant.size + ' to cart');
  }
  const detail = $('[data-detail-product]');
  function updateBulk(variant) {
    if (!variant || !store()?.bulkAmounts || !store()?.bulkMoney) return;
    $$('[data-pure-bulk-estimate]').forEach(node => {
      const units = Number(node.dataset.bulkUnits);
      const amounts = store().bulkAmounts(variant.bulkUsdCents / 100, units, units);
      node.dataset.bulkUsdCents = String(variant.bulkUsdCents);
      node.innerHTML = Number.isFinite(amounts.netCents) ? store().bulkMoney(amounts.netCents, {divisor: units}) : '—';
    });
  }
  function updateUnitPrice(product, variant) {
    let current = variant;
    const quantity = Number($('#detail-quantity')?.value);
    const cosmetic = product.path && window.PureCosmetics?.product?.(product.id);
    if (cosmetic && Number.isInteger(quantity) && quantity > 0 && quantity <= 100) {
      const choice = cosmetic.variants.find(row => row.size === variant.size);
      const item = choice && window.PureCosmetics.unit(cosmetic, choice, quantity);
      if (item) current = {usdCents:item.usd_cents, cadCents:item.cad_cents};
    }
    $('#detail-price').innerHTML = priceFor(current) + ' <small>per ' + (cosmetic?.bundle ? 'set' : 'unit') + '</small>';
  }
  function updateDetail({updateUrl = false} = {}) {
    if (!detail) return;
    const product = products.get(detail.dataset.detailProduct);
    const variant = variantFor(product, $('#detail-size')?.value);
    if (!variant) return;
    updateUnitPrice(product, variant);
    $$('[data-selected-size]').forEach(node => { node.textContent = variant.size; });
    const reportLink = $('#detail-reports');
    if (reportLink) reportLink.setAttribute('href', '/coas?product=' + encodeURIComponent(product.id) + '&size=' + encodeURIComponent(variant.size));
    updateImage($('.detail-image img', detail), product, variant);
    if (!product.path) updateBulk(variant);
    const feedback = $('[data-cart-feedback]');
    if (feedback) { feedback.hidden = true; feedback.textContent = ''; }
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('size', variant.size);
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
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
  function updateCurrency() {
    const currency = window.AltaLocale?.effectiveCurrency || window.PureDisplayPricing?.defaultCurrency || 'CAD';
    $$('[data-pure-currency-label]').forEach(node => { node.textContent = currency; });
    for (const card of $$('[data-cosmetic-product]')) {
      const variant = variantFor(products.get(card.dataset.shopCard), card.dataset.pureSize);
      if (variant) $('.card-money',card).innerHTML = priceFor(variant);
    }
    if (detail) {
      const product = products.get(detail.dataset.detailProduct);
      const variant = variantFor(product, $('#detail-size')?.value);
      if (variant && product.path) updateUnitPrice(product, variant);
      else updateBulk(variant);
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
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) throw new Error('Choose a whole quantity between 1 and 100.');
    const gate = $('#ap-age-dialog');
    if (!gate) throw new Error('The store entry controls are unavailable. Refresh the page and try again.');
    await window.AltaLocale?.countryReady;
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
  const purchaseButtons = $$('[data-quick-add], [data-add-product]');
  if (store()?.addItems && window.AltaLocale?.countryReady && $('#ap-age-dialog')) purchaseButtons.forEach(button => { button.disabled = false; });
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-quick-add], [data-add-product]');
    if (!button || button.disabled) return;
    event.preventDefault();
    const card = button.closest('[data-shop-card]');
    const id = card?.dataset.shopCard || button.dataset.addProduct;
    const size = card ? ($('[data-pure-card-size]', card)?.value || card.dataset.pureSize) : $('#detail-size')?.value;
    const quantity = card ? 1 : Number($('#detail-quantity')?.value);
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const product = await addSelection(id, size, quantity);
      const message = quantity + ' × ' + product.name + ' ' + size + ' added to your cart.';
      announce(message);
      if (!card) {
        const feedback = $('[data-cart-feedback]');
        feedback.hidden = false; feedback.textContent = message + ' ';
        const link = document.createElement('a'); link.href = '/cart'; link.textContent = 'View cart'; feedback.append(link);
      }
    } catch (error) {
      const message = error?.message || 'The item could not be added. Please try again.';
      announce(message);
      if (!card) {
        const feedback = $('[data-cart-feedback]'); feedback.hidden = false; feedback.textContent = message;
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) $('#detail-quantity')?.focus();
      }
    } finally { button.disabled = false; button.removeAttribute('aria-busy'); }
  });
  $$('[data-pure-card-size]').forEach(select => select.addEventListener('change', () => { updateCard(select.closest('[data-shop-card]')); filterCatalog(); }));
  $('#detail-size')?.addEventListener('change', () => updateDetail({updateUrl: true}));
  if (detail) {
    const initial = new URLSearchParams(location.search).get('size');
    if (variantFor(products.get(detail.dataset.detailProduct), initial)) $('#detail-size').value = initial;
    updateDetail();
    if (detail.matches('.cosmetic-detail')) $('#detail-quantity')?.addEventListener('input', () => updateDetail());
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
    selectTab(tabs[0]);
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
  // Keep the three static collections intact for browsing and filtering.
  // Explicit sorting compares the entire catalog, so it uses one flat grid.
  const sections = catalogGrid ? $$('[data-catalog-section]', catalogGrid).map(section => ({
    section, grid: $('.shop-grid', section), total: $('[data-catalog-subtotal]', section),
    jump: $('[data-catalog-jump="' + section.id + '"]'), cards: $$('[data-shop-card]', section)
  })) : [];
  const homes = new Map(sections.flatMap(group => group.cards.map(card => [card, group.grid])));
  let sortedGrid;
  function filterCatalog() {
    if (!catalogGrid) return;
    const query = $('#catalog-search')?.value || '';
    const group = $('#catalog-category')?.value || '';
    const sort = $('#catalog-sort')?.value || 'default';
    let shown = 0;
    const sorted = catalogCards.slice().sort((a, b) => {
      const pa = products.get(a.dataset.shopCard), pb = products.get(b.dataset.shopCard);
      if (sort === 'name') return pa.name.localeCompare(pb.name);
      if (sort === 'price' || sort === 'price-desc') return (Number(a.dataset.purePrice) - Number(b.dataset.purePrice)) * (sort === 'price' ? 1 : -1) || Number(a.dataset.pureOrder) - Number(b.dataset.pureOrder);
      return Number(a.dataset.pureOrder) - Number(b.dataset.pureOrder);
    });
    const grouped = sections.length && sort === 'default';
    if (sections.length && !grouped && !sortedGrid) {
      sortedGrid = document.createElement('div');
      sortedGrid.className = 'product-grid shop-grid';
      catalogGrid.append(sortedGrid);
    }
    const active = document.activeElement;
    for (const card of sorted) {
      card.hidden = Boolean(group && card.dataset.pureGroup !== group) || !matches(card.dataset.pureSearch, query);
      if (!card.hidden) shown += 1;
      const grid = grouped ? homes.get(card) : sortedGrid || catalogGrid;
      // A size change should not detach the focused control while browsing.
      if (!grouped || card.parentElement !== grid) (grid || catalogGrid).append(card);
    }
    if (grouped && sortedGrid) { sortedGrid.remove(); sortedGrid = null; }
    for (const {section, total, jump, cards} of sections) {
      const count = cards.filter(card => !card.hidden).length;
      section.hidden = !grouped || !count;
      if (jump) jump.hidden = section.hidden;
      if (total) total.textContent = String(count);
    }
    if (active?.matches('[data-pure-card-size]') && document.activeElement !== active && !active.closest('[hidden]')) active.focus({preventScroll: true});
    if ($('#catalog-count')) $('#catalog-count').textContent = shown + ' of ' + catalogCards.length + ' products';
    if ($('#catalog-empty')) $('#catalog-empty').hidden = shown > 0;
    if ($('[data-reset-catalog]')) $('[data-reset-catalog]').hidden = !query && !group && sort === 'default';
  }
  if (catalogGrid) {
    const params = new URLSearchParams(location.search);
    if (params.has('q') && $('#catalog-search')) $('#catalog-search').value = params.get('q').slice(0,120);
    $('#catalog-search')?.addEventListener('input', filterCatalog);
    $('#catalog-category')?.addEventListener('change', filterCatalog);
    $('#catalog-sort')?.addEventListener('change', filterCatalog);
    $('[data-reset-catalog]')?.addEventListener('click', () => {
      $('#catalog-search').value = ''; $('#catalog-category').value = ''; $('#catalog-sort').value = 'default'; filterCatalog(); $('#catalog-search').focus();
    });
    filterCatalog();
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
    const params = new URLSearchParams(location.search);
    for (const [key, control] of Object.entries(controls)) if (control && params.has(key)) control.value = params.get(key).slice(0,120);
    const filterReports = () => {
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control?.value || '']));
      let shown = 0;
      reports.forEach(report => {
        report.hidden = !matches(report.dataset.reportSearch, values.q)
          || Boolean(values.product && report.dataset.reportProduct !== values.product)
          || Boolean(values.supplier && report.dataset.reportSupplier !== values.supplier)
          || Boolean(values.laboratory && report.dataset.reportLaboratory !== values.laboratory)
          || Boolean(values.size && normalize(report.dataset.reportSize) !== normalize(values.size));
        if (!report.hidden) shown += 1;
      });
      $('#report-count').textContent = shown + ' of ' + reports.length + ' supplier reports';
      $('#report-empty').hidden = shown > 0;
      $('[data-reset-reports]').hidden = !Object.values(values).some(Boolean);
    };
    Object.values(controls).filter(Boolean).forEach(control => control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'input', filterReports));
    $('[data-reset-reports]').addEventListener('click', () => { Object.values(controls).filter(Boolean).forEach(control => { control.value = ''; }); filterReports(); controls.q.focus(); });
    filterReports();
    if (location.hash.startsWith('#report-')) {
      const report = document.getElementById(location.hash.slice(1));
      if (report && !report.hidden) { report.tabIndex = -1; requestAnimationFrame(() => { report.scrollIntoView?.({block: 'start'}); report.focus({preventScroll: true}); }); }
    }
  }
  window.addEventListener('alta:cart', syncCount);
  window.AltaLocale?.onChange?.(updateCurrency);
  syncCount(); updateCurrency();
})();
