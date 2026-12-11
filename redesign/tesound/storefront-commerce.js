// All prices, saved lines, eligibility checks and checkout belong to the native store.
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  if (!$('[data-product-id]')) return;

  const featured = new Map([
    ['retatrutide', {finish: 'Obsidian', sizes: ['20mg', '30mg']}],
    ['tirzepatide', {finish: 'Graphite', sizes: ['10mg', '30mg']}],
    ['ghk-cu', {finish: 'Ivory', sizes: ['50mg']}],
    ['bpc-tb-500', {finish: 'Titanium Blue', sizes: ['10mg/10mg']}],
    ['bac-10', {finish: 'Space Gray', sizes: ['10 mL']}],
  ]);
  const store = window.AltaStore;
  const locale = window.AltaLocale;
  const gate = $('#ap-age-dialog');
  let id = 'retatrutide';
  let size = featured.get(id).sizes[0];
  let heroSelection = {id, size};
  let quantity = 1;
  let busy = false;
  let returnFocus;
  const bag = $('[data-bag]');
  const heroControls = $$('[data-hero-code]');
  const sizeLabel = value => value.replace(/(\d)(mg|mcg|mL)/g, '$1 $2').replaceAll('/', ' / ');
  const imageFor = productId => '/tesound/media/' + productId + '.webp';
  const currency = () => locale?.effectiveCurrency || 'USD';
  const unitCents = dollars => {
    const cents = Math.round(dollars * 100);
    return locale?.convertUsdCents ? locale.convertUsdCents(cents) : currency() === 'USD' ? cents : null;
  };
  const money = cents => Number.isSafeInteger(cents)
    ? new Intl.NumberFormat('en', {style: 'currency', currency: currency(), currencyDisplay: 'code'}).format(cents / 100)
    : '—';
  function text(selector, value) {
    for (const el of $$(selector)) if (el.textContent !== value) el.textContent = value;
  }
  function announce(message, showToast = false) {
    text('[data-cart-status]', message);
    if (showToast) store?.toast?.(message);
  }
  const ready = () => Boolean(store?.addItems && locale?.countryReady && gate);
  const variantFor = (productId, strength) => store?.product(productId)?.variants.find(variant => variant.size === strength);

  function renderHero(variant) {
    const {id: heroId, size: heroSize} = heroSelection;
    const control = heroControls.find(button => button.dataset.productId === heroId);
    const config = featured.get(heroId);
    text('[data-hero-product-code]', control.dataset.heroCode);
    text('[data-hero-finish]', config.finish);
    text('[data-hero-price]', variant ? money(unitCents(variant.price)) : '—');
    for (const image of $$('[data-hero-image]')) {
      const active = image.dataset.heroImage === heroId;
      image.classList.toggle('on', active);
      image.setAttribute('aria-hidden', String(!active));
      if (active) image.alt = control.getAttribute('aria-label') + ' · ' + sizeLabel(heroSize) + ' vial illustration';
    }
  }

  function renderSelection() {
    const config = featured.get(id);
    const product = store?.product(id);
    const variant = variantFor(id, size);
    const heroVariant = variantFor(heroSelection.id, heroSelection.size);
    for (const control of $$('[data-product-id]')) {
      const selectedId = control.hasAttribute('data-hero-code') ? heroSelection.id : id;
      const on = control.dataset.productId === selectedId;
      if (control.getAttribute('role') === 'radio') {
        control.setAttribute('aria-checked', String(on));
        control.tabIndex = on ? 0 : -1;
      } else control.setAttribute('aria-pressed', String(on));
      control.classList.toggle('on', on);
      control.classList.toggle('is-active', on);
    }
    for (const row of $$('[data-strength-options]')) {
      row.hidden = config.sizes.length === 1;
      // Keep a focused size button in the DOM when just the price or quantity changes.
      if (row.dataset.forProduct !== id) {
        row.dataset.forProduct = id;
        row.replaceChildren(...config.sizes.map(value => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'swatch-size';
          button.dataset.strength = value;
          button.textContent = sizeLabel(value);
          return button;
        }));
      }
      for (const button of row.querySelectorAll('[data-strength]')) {
        const on = button.dataset.strength === size;
        button.setAttribute('aria-pressed', String(on));
        button.classList.toggle('on', on);
        button.classList.toggle('is-active', on);
      }
    }
    if (product) text('[data-product-name]', product.name);
    text('[data-product-size]', sizeLabel(size));
    text('[data-active-finish]', config.finish);
    const cents = variant ? unitCents(variant.price) : null;
    text('[data-product-price]', money(cents));
    text('[data-add-price]', money(cents === null ? null : cents * quantity));
    for (const image of $$('[data-active-image]')) {
      if (image.getAttribute('src') !== imageFor(id)) image.src = imageFor(id);
      if (image.alt) image.alt = (product?.name || config.finish) + ' · ' + sizeLabel(size) + ' vial illustration';
    }
    renderHero(heroVariant);
    for (const control of $$('[data-quantity]')) {
      if (control.tagName === 'INPUT') control.value = String(quantity);
      else control.textContent = String(quantity);
    }
    for (const control of $$('[data-quantity-change]')) {
      control.disabled = Number(control.dataset.quantityChange) > 0 ? quantity >= 100 : quantity <= 1;
    }
    for (const control of $$('[data-add], [data-checkout-now]')) {
      const actionVariant = control.hasAttribute('data-hero-add') ? heroVariant : variant;
      control.disabled = busy || !ready() || !actionVariant || Boolean(actionVariant.stock_status && actionVariant.stock_status !== 'in_stock');
      control.setAttribute('aria-busy', String(busy));
    }
  }

  function escape(value) {
    return String(value).replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
  }
  function lineHTML(line) {
    const product = store.product(line.id);
    const amount = unitCents(line.price);
    const photo = featured.has(line.id) && featured.get(line.id).sizes.includes(line.size)
      ? imageFor(line.id) : store.image(product, line.size);
    const key = escape(line.key);
    return `<div class="line"><div class="ph"><img src="${escape(photo)}" alt=""></div>
      <div class="meta"><b>${escape(line.name)}</b><span>${escape(sizeLabel(line.size))}</span>
      <div class="lq"><button type="button" data-line-change="-1" data-key="${key}" aria-label="Decrease ${escape(line.name)} quantity">−</button>
      <span>${line.qty}</span><button type="button" data-line-change="1" data-key="${key}" aria-label="Increase ${escape(line.name)} quantity" ${line.qty >= 100 ? 'disabled' : ''}>+</button></div>
      <button class="rm" type="button" data-line-remove data-key="${key}" aria-label="Remove ${escape(line.name)} ${escape(sizeLabel(line.size))}">Remove</button></div>
      <b>${money(amount === null ? null : amount * line.qty)}</b></div>`;
  }
  function renderBag() {
    const lines = store?.cart || [];
    const count = lines.reduce((total, line) => total + line.qty, 0);
    const amounts = lines.map(line => unitCents(line.price));
    const subtotal = amounts.some(value => !Number.isFinite(value)) ? null
      : amounts.reduce((sum, value, index) => sum + value * lines[index].qty, 0);
    text('[data-bag-count]', String(count));
    text('[data-bag-subtotal]', money(subtotal));
    const host = $('[data-bag-lines]');
    if (host) {
      const active = host.contains(document.activeElement) ? document.activeElement : null;
      host.innerHTML = lines.map(lineHTML).join('');
      if (active) {
        const next = [...host.querySelectorAll('button')].find(button =>
          button.dataset.key === active.dataset.key && button.dataset.lineChange === active.dataset.lineChange);
        (next || host.querySelector('button') || bag?.querySelector('[data-bag-close]'))?.focus();
      }
    }
    for (const node of $$('[data-bag-empty]')) node.hidden = count > 0;
    for (const node of $$('[data-bag-footer]')) node.hidden = count === 0;
    for (const node of $$('[data-checkout]')) node.setAttribute('aria-disabled', String(!ready() || !count));
    const progress = $('[data-bag-progress]');
    if (progress) {
      const threshold = Number(({USD: progress.dataset.freeUsdCents, CAD: progress.dataset.freeCadCents})[currency()]);
      const valid = Number.isFinite(threshold) && threshold > 0 && subtotal !== null;
      progress.hidden = !count || !valid;
      if (valid) {
        const fraction = Math.min(1, subtotal / threshold);
        progress.max = 100;
        progress.value = Math.round(fraction * 100);
        if (progress.tagName !== 'PROGRESS') progress.style.width = progress.value + '%';
      }
      text('[data-bag-shipping]', valid && count
        ? 'Free shipping threshold: ' + money(threshold) + ' after discounts on eligible orders.'
        : 'Shipping and discounts are calculated at checkout.');
    }
  }

  function openBag(control) {
    if (!bag) return;
    renderBag();
    returnFocus = control;
    bag.hidden = false;
    bag.classList.add('is-open', 'open');
    bag.closest('.ts2bag')?.classList.add('open');
    if (bag.tagName === 'DIALOG' && !bag.open) bag.showModal();
    bag.setAttribute('aria-hidden', 'false');
    bag.querySelector('[data-bag-close]')?.focus();
  }
  function closeBag() {
    if (!bag) return;
    if (bag.tagName === 'DIALOG' && bag.open) bag.close();
    bag.classList.remove('is-open', 'open');
    bag.closest('.ts2bag')?.classList.remove('open');
    bag.setAttribute('aria-hidden', 'true');
    bag.hidden = true;
    returnFocus?.focus();
  }

  function storedLines() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem('pp-cart') || '[]'); } catch {}
    if (!Array.isArray(saved)) throw Error('Your browser could not read the bag. Enable site storage and try again.');
    return saved;
  }
  function verifySaved() {
    const lines = storedLines();
    if (lines.length !== store.cart.length || !store.cart.every(line => lines.some(item =>
      item?.id === line.id && item.size === line.size && item.qty === line.qty))) {
      throw Error('Your saved bag has changed. Refresh the page to see its current contents.');
    }
  }
  async function checkEntry() {
    if (!ready()) throw Error('The store is loading. Refresh the page and try again.');
    await locale.countryReady;
    store.requireAgeConfirmation();
    if (gate.open) {
      if (bag && !bag.hidden) closeBag();
      gate.querySelector('[data-action="age-confirm"]')?.focus();
      throw Error('Confirm your age and research use before adding an item.');
    }
  }
  function select(productId, strength) {
    const config = featured.get(productId);
    if (!config || !config.sizes.includes(strength)) return;
    id = productId;
    size = strength;
    if (heroControls.some(control => control.dataset.productId === id)) heroSelection = {id, size};
    announce('');
    renderSelection();
    document.dispatchEvent(new CustomEvent('tesound:selection', {detail: {id, size, image: imageFor(id)}}));
  }
  document.addEventListener('click', async event => {
    const target = event.target.closest('button,a,[data-bag-close]');
    if (!target) return;
    if (target.hasAttribute('data-product-id')) {
      const next = target.dataset.productId;
      const current = target.hasAttribute('data-hero-code') ? heroSelection : {id, size};
      if (featured.has(next)) select(next, current.id === next ? current.size : featured.get(next).sizes[0]);
    } else if (target.hasAttribute('data-hero-buy')) {
      if (id !== heroSelection.id || size !== heroSelection.size) select(heroSelection.id, heroSelection.size);
    } else if (target.hasAttribute('data-strength')) select(id, target.dataset.strength);
    else if (target.hasAttribute('data-quantity-change')) {
      quantity = Math.min(100, Math.max(1, quantity + Number(target.dataset.quantityChange)));
      renderSelection();
    } else if (target.hasAttribute('data-bag-open')) { event.preventDefault(); openBag(target); }
    else if (target.hasAttribute('data-bag-close')) { event.preventDefault(); closeBag(); }
    else if (target.matches('[data-add],[data-checkout-now],[data-checkout],[data-line-change],[data-line-remove]')) {
      event.preventDefault();
      if (busy || target.disabled) return;
      busy = true;
      const selection = target.hasAttribute('data-hero-add')
        ? {...heroSelection, qty: 1}
        : {id, size, qty: target.hasAttribute('data-quick-add') ? 1 : quantity};
      try {
        renderSelection();
        if (!ready()) throw Error('The store is loading. Refresh the page and try again.');
        const increase = target.matches('[data-add],[data-checkout-now]') || target.dataset.lineChange === '1';
        if (increase) await checkEntry();
        verifySaved();
        if (target.matches('[data-line-remove]')) store.removeItem(target.dataset.key);
        else if (target.matches('[data-line-change]')) {
          const line = store.cart.find(item => item.key === target.dataset.key);
          if (!line) throw Error('This item has already been removed.');
          if (increase) store.addItems([{id: line.id, size: line.size, qty: 1}]);
          else store.adjustQuantity(line.key, -1);
        } else if (target.matches('[data-add],[data-checkout-now]')) store.addItems([selection]);
        verifySaved();
        if (target.matches('[data-checkout],[data-checkout-now]')) {
          if (store.cart.length) location.assign('/checkout');
        } else if (target.matches('[data-add]')) {
          announce(store.product(selection.id).name + ' ' + sizeLabel(selection.size) + ' added to your bag.');
          openBag(target);
        } else renderBag();
      } catch (error) { announce(error.message || 'The bag could not be updated.', true); }
      finally { busy = false; renderSelection(); }
    }
  });
  document.addEventListener('change', event => {
    if (!event.target.matches('input[data-quantity]')) return;
    const value = Number(event.target.value);
    if (Number.isSafeInteger(value) && value >= 1 && value <= 100) quantity = value;
    else announce('Choose a whole quantity between 1 and 100.', true);
    renderSelection();
  });
  document.addEventListener('keydown', event => {
    const radio = event.target.closest('[data-product-id][role="radio"]');
    if (radio && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const group = radio.closest('[role="radiogroup"]') || radio.parentElement;
      const buttons = [...group.querySelectorAll('[data-product-id]')];
      const delta = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
      const index = (buttons.indexOf(radio) + buttons.length + delta) % buttons.length;
      const next = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1) : buttons[index];
      event.preventDefault();
      next.click();
      next.focus();
      return;
    }
    if (!bag || bag.hidden || !bag.classList.contains('is-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeBag(); }
    if (event.key !== 'Tab' || bag.tagName === 'DIALOG') return;
    const controls = [...bag.querySelectorAll('button:not(:disabled),a[href]')].filter(node => !node.closest('[hidden]'));
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  window.addEventListener('alta:cart', renderBag);
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.dispatchEvent(new StorageEvent('storage', {key: 'pp-cart'}));
  });
  locale?.onChange?.(() => { renderSelection(); renderBag(); });
  renderSelection();
  renderBag();
})();
