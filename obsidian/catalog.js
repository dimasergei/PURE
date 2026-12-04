(() => {
  'use strict';
  function start() {
    const root = document.getElementById('catalog');
    const store = window.AltaStore;
    if (!root || !store || root.dataset.ocReady) return;
    root.dataset.ocReady = 'true';
    const find = selector => root.querySelector(selector);
    const cards = [...root.querySelectorAll('[data-oc-id]')];
    const featured = document.getElementById('products')?.querySelector('.oc-grid');
    const detail = find('#oc-detail');
    const search = find('[data-oc-search]');
    const results = find('[data-oc-results]');
    const sizeChoices = find('[data-oc-variants]');
    const selections = new Map();
    for (const card of featured?.children || []) selections.set(card.dataset.ocId,card.querySelector('.oc-size').textContent);
    let category = 'all', activeProduct, quickViewTrigger, feedbackTimer;

    const documentation = find('[data-oc-documentation]');
    const fullDetails = find('[data-oc-full-detail]');

    function currencyLabel() {
      const code = window.AltaLocale?.effectiveCurrency || 'USD';
      return code === 'USD' ? code : `${code} estimate`;
    }
    function labelPrice(price, card = false) {
      if (card && !price.parentElement.classList.contains('oc-price-display')) {
        const display = document.createElement('span');
        display.className = 'oc-price-display';
        price.before(display);
        display.append(price);
      }
      let label = price.nextElementSibling;
      if (!label?.classList.contains('oc-price-currency')) {
        label = document.createElement('small');
        label.className = 'oc-price-currency';
        price.after(label);
      }
      label.textContent = currencyLabel();
    }
    function refreshCurrencyLabels() {
      const text = currencyLabel();
      document.querySelectorAll('.oc-catalog .oc-price-currency').forEach(label => {
        if (label.textContent !== text) label.textContent = text;
      });
    }

    function selected(p) { return p.variants.find(v => v.size === selections.get(p.id)) || p.variants[0]; }
    function unavailable(v) { return v.available === false || v.stock_status === 'out_of_stock'; }
    function offer(p, v) {
      const campaign = window.PureCampaign;
      if (campaign?.holiday?.eligibleVariants.includes(p.id + ':' + v.size)) return 'Buy one, get one free';
      if (campaign?.eligible?.(p.id,v.size)) return `Second unit ${campaign.discountPercent}% off`;
      return '';
    }
    function updateOffer(node,text) { node.textContent = text; node.hidden = !text; }
    function updateCard(card) {
      const p = store.product(card.dataset.ocId);
      if (!p) return;
      const v = selected(p);
      const img = card.querySelector('img');
      const src = store.image(p,v.size);
      if (img.getAttribute('src') !== src) img.src = src;
      img.alt = `${p.name} ${v.size} PURE vial`;
      card.querySelector('.oc-size').textContent = v.size;
      for (const link of card.querySelectorAll('a[data-oc-product-link]')) link.href = '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
      const price = card.querySelector('[data-oc-price]');
      price.dataset.usdCents = String(Math.round(v.price*100));
      if (window.AltaLocale?.refreshPrices) window.AltaLocale.refreshPrices(price);
      else price.textContent = store.money(v.price);
      labelPrice(price, true);
      const add = card.querySelector('[data-oc-add]');
      add.disabled = unavailable(v);
      add.firstElementChild.textContent = add.disabled ? 'Unavailable' : `Add ${v.size}`;
      add.setAttribute('aria-label',add.disabled ? `${p.name} ${v.size} unavailable` : `Add ${p.name} ${v.size} to cart`);
      updateOffer(card.querySelector('.oc-offer'),offer(p,v));
    }
    function refreshFeatured() {
      if (!featured) return;
      const section = featured.closest('section');
      const campaign = window.PureCampaign;
      if (!campaign || campaign.status === 'loading' || campaign.status === 'unavailable') {
        if (Date.parse(section.dataset.campaignEnd) <= Date.now()) section.hidden = true;
        return;
      }
      const next = [];
      for (const card of cards) {
        const p = store.product(card.dataset.ocId);
        const v = p?.variants.find(variant => offer(p,variant));
        if (v) {
          if (!offer(p,selected(p))) selections.set(p.id,v.size);
          next.push(card);
        }
        if (next.length === 3) break;
      }
      const same = next.length === featured.children.length &&
        next.every((card, index) => featured.children[index].dataset.ocId === card.dataset.ocId);
      if (!same) {
        featured.replaceChildren(...next.map(card => {
          const copy = card.cloneNode(true);
          copy.hidden = false;
          return copy;
        }));
      }
      section.hidden = !next.length;
    }
    function refreshCards() {
      refreshFeatured();
      cards.forEach(updateCard);
      for (const card of featured?.children || []) updateCard(card);
    }
    function filter() {
      const query = search.value.trim();
      let count = 0;
      for (const card of cards) {
        const p = store.product(card.dataset.ocId);
        const matches = p && (category === 'all' || p.category === category) && (!query || store.matchesSearch(p,query));
        card.hidden = !matches;
        if (matches) count++;
      }
      find('[data-oc-empty]').hidden = count > 0;
      results.textContent = `${count} ${count === 1 ? 'product' : 'products'}`;
      for (const button of root.querySelectorAll('[data-oc-filter]')) button.setAttribute('aria-pressed',String(button.dataset.ocFilter === category));
    }
    function renderDetail() {
      const p = activeProduct;
      if (!p) return;
      const v = selected(p);
      const sku = find('[data-oc-detail-sku]');
      sku.textContent = p.sku_code || '';
      sku.hidden = !p.sku_code;
      find('[data-oc-area]').textContent = p.category === 'supplies' ? 'Laboratory supply' : 'Research compound';
      find('#oc-detail-title').textContent = p.name;
      find('[data-oc-blurb]').textContent = p.blurb || '';
      const img = find('[data-oc-detail-image]');
      img.src = store.image(p,v.size); img.alt = `${p.name} ${v.size} PURE vial`;
      for (const button of sizeChoices.children) button.setAttribute('aria-pressed',String(button.dataset.size === v.size));
      find('[data-oc-detail-price]').innerHTML = store.priceMarkup(v.price,{compact:true});
      labelPrice(find('[data-oc-detail-price]'));
      documentation.href = '/coas?product=' + encodeURIComponent(p.id) + '&size=' + encodeURIComponent(v.size);
      documentation.textContent = `Testing & documentation · ${v.size} ↗`;
      documentation.setAttribute('aria-label', `View testing reports and documentation for ${p.name} ${v.size}`);
      fullDetails.href = '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
      fullDetails.setAttribute('aria-label', `View full product details for ${p.name} ${v.size}`);
      const add = find('[data-oc-detail-add]');
      add.disabled = unavailable(v);
      add.firstChild.textContent = add.disabled ? 'Unavailable ' : `Add ${v.size} to cart `;
      updateOffer(find('[data-oc-detail-offer]'),offer(p,v));
    }
    function openDetail(p, trigger) {
      activeProduct = p;
      quickViewTrigger = trigger;
      find('[data-oc-detail-status]').textContent = '';
      find('[data-oc-cart]').hidden = store.cart.length === 0;
      sizeChoices.replaceChildren(...p.variants.map(v => {
        const button = document.createElement('button');
        button.type = 'button'; button.dataset.size = v.size; button.textContent = v.size;
        return button;
      }));
      renderDetail();
      if (!detail.open) detail.showModal();
      find('[data-oc-close]').focus({preventScroll:true});
    }
    function addItem(p, fromDetail) {
      const v = selected(p);
      if (unavailable(v)) return;
      let message;
      try {
        store.addItems([{id:p.id,size:v.size,qty:1}]);
        message = `${p.name} · ${v.size} added to cart.`;
      } catch (error) { message = error.message || 'Could not add this product.'; }
      if (fromDetail) {
        find('[data-oc-detail-status]').textContent = message;
        find('[data-oc-cart]').hidden = store.cart.length === 0;
      } else {
        const feedback = find('.oc-feedback');
        find('[data-oc-feedback]').textContent = message;
        feedback.hidden = false;
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => { if (!feedback.contains(document.activeElement)) feedback.hidden = true; },4500);
      }
    }
    function updateCount() {
      const count = store.cart.reduce((sum,line) => sum + line.qty,0);
      find('[data-oc-cart-count]').textContent = count ? `(${count})` : '';
    }
    function handleClick(event) {
      const el = event.target.closest('a,button');
      if (!el) {
        if (event.target === detail) {
          const r = detail.getBoundingClientRect();
          if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) detail.close();
        }
        return;
      }
      const p = store.product(el.closest('[data-oc-id]')?.dataset.ocId);
      if (el.matches('button[data-oc-view]') && p) {
        if (!detail.showModal) return;
        event.preventDefault(); openDetail(p,el);
      } else if (el.hasAttribute('data-oc-add') && p) addItem(p,false);
      else if (el.hasAttribute('data-oc-detail-add') && activeProduct) addItem(activeProduct,true);
      else if (el.parentNode === sizeChoices && activeProduct) {
        selections.set(activeProduct.id,el.dataset.size);
        find('[data-oc-detail-status]').textContent = '';
        renderDetail();
        for (const card of [...cards,...(featured?.children || [])]) {
          if (card.dataset.ocId === activeProduct.id) updateCard(card);
        }
      } else if (el.hasAttribute('data-oc-close')) detail.close();
      else if (el.hasAttribute('data-commerce-open')) {
        find('.oc-feedback').hidden = true;
        if (detail.open) detail.close();
      } else if (el.hasAttribute('data-oc-filter')) {
        category = el.dataset.ocFilter; filter();
      } else if (el.hasAttribute('data-oc-reset')) {
        category = 'all'; search.value = ''; filter(); search.focus();
      }
    }
    root.addEventListener('click',handleClick);
    featured?.addEventListener('click',handleClick);
    window.addEventListener('pure:quick-view',event => {
      const p = store.product(event.detail?.id);
      if (!p || !detail.showModal) return;
      if (p.variants.some(v => v.size === event.detail.size)) selections.set(p.id,event.detail.size);
      openDetail(p); event.preventDefault();
    });
    detail.addEventListener('close',() => {
      if (detail.open) return;
      activeProduct = null;
      if (quickViewTrigger?.isConnected && !document.querySelector('dialog[open]')) quickViewTrigger.focus({preventScroll:true});
      quickViewTrigger = null;
    });
    search.addEventListener('input',filter);
    window.addEventListener('alta:cart',updateCount);
    window.addEventListener('pure:campaign',() => { refreshCards(); renderDetail(); });
    window.AltaLocale?.onChange(refreshCurrencyLabels);
    filter(); refreshCards(); updateCount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
