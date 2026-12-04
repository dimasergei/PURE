(() => {
  'use strict';
  function start() {
    const root = document.querySelector('.oc-catalog');
    const store = window.AltaStore;
    if (!root || !store || root.dataset.ocReady) return;
    root.dataset.ocReady = 'true';
    const find = selector => root.querySelector(selector);
    const cards = [...root.querySelectorAll('[data-oc-id]')];
    const detail = find('#oc-detail');
    const search = find('[data-oc-search]');
    const stage = find('.oc-spatial-stage');
    const grid = find('.oc-grid');
    const navigation = find('[data-oc-navigation]');
    const previous = find('[data-oc-previous]');
    const next = find('[data-oc-next]');
    const position = find('[data-oc-position]');
    const results = find('[data-oc-results]');
    const sizeChoices = find('[data-oc-variants]');
    const selections = new Map();
    const normalized = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g,'');
    const textById = new Map(cards.map(card => {
      const p = store.product(card.dataset.ocId);
      return [card.dataset.ocId, normalized(p && [p.name,p.group,p.sku_code,...p.variants.map(v => v.size)].join(' '))];
    }));
    let category = 'all', activeProduct, feedbackTimer;
    let matching = [], current = 0, target = 0, animation = 0, drag = null, ignoreClickUntil = 0;
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const wrap = (value, length) => length ? ((value % length) + length) % length : 0;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const cardControls = new Map(cards.map(card => [card, [...card.querySelectorAll('a,button')]]));
    root.dataset.spatialCatalogUi = 'true';
    navigation.hidden = false;
    find('.oc-more').hidden = true;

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
      root.querySelectorAll('.oc-price-currency').forEach(label => {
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
      card.querySelector('[data-oc-strength]').textContent = v.size;
      for (const link of card.querySelectorAll('a[data-oc-view]')) link.href = '/product/' + encodeURIComponent(p.id) + '?size=' + encodeURIComponent(v.size);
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
    function layout() {
      const width = stage.clientWidth || window.innerWidth || 1024;
      const height = stage.clientHeight || (width < 600 ? 560 : 620);
      const mobile = width < 600;
      const vialHeight = Math.min(mobile ? 304 : 352, height * .57);
      const gap = mobile ? width * .37 : Math.min(310, width * .245);
      const selectedIndex = wrap(Math.round(target), matching.length);
      const state = {width, height, selectedIndex, total:matching.length, items:[]};
      const visible = new Set();
      const candidates = matching.map((card, index) => {
        let distance = index - current;
        if (matching.length > 1) distance -= Math.round(distance / matching.length) * matching.length;
        return {card,index,distance};
      }).sort((a,b) => Math.abs(a.distance) - Math.abs(b.distance)).slice(0,5);
      for (const {card,index,distance} of candidates) {
        if (Math.abs(distance) > 2.55) continue;
        const p = store.product(card.dataset.ocId);
        const v = selected(p);
        const depth = Math.min(Math.abs(distance), 2.5);
        const scale = 1 / (1 + depth * .3);
        const photoHeight = vialHeight * scale;
        const x = width / 2 + distance * gap;
        const y = 38 + vialHeight / 2 - depth * 30;
        const itemWidth = mobile ? Math.min(216, width * .56) : 264;
        const selectedNow = index === selectedIndex;
        const opacity = clamp(1 - depth * .17, .35, 1);
        visible.add(card);
        card.hidden = false;
        card.dataset.ocSelected = String(selectedNow);
        card.setAttribute('role','group');
        card.setAttribute('aria-roledescription','slide');
        card.setAttribute('aria-label',`${index + 1} of ${matching.length}: ${p.name}, ${v.size}`);
        card.style.cssText = `--oc-item-width:${itemWidth}px;--oc-photo-height:${photoHeight}px;--oc-label-width:${selectedNow ? itemWidth : mobile ? 110 : 190}px;--oc-yaw:${-distance * 12}deg;--oc-roll:${distance * -3}deg;left:${x}px;top:${y - photoHeight / 2}px;opacity:${opacity};z-index:${10 - Math.round(depth * 2)};`;
        for (const control of cardControls.get(card)) {
          if (selectedNow) control.removeAttribute('tabindex');
          else control.setAttribute('tabindex','-1');
        }
        state.items.push({id:p.id,name:p.name,size:v.size,sku:p.sku_code || '',x,y,height:photoHeight,
          yaw:-distance * .24,roll:distance * -.045,opacity,selected:selectedNow});
      }
      for (const card of cards) if (!visible.has(card)) {
        card.hidden = true; card.dataset.ocSelected = 'false';
      }
      const count = matching.length;
      position.textContent = `${count ? String(selectedIndex + 1).padStart(2,'0') : '00'} / ${String(count).padStart(2,'0')}`;
      previous.disabled = next.disabled = count < 2;
      stage.hidden = !count;
      navigation.hidden = !count;
      root.pureSpatialCatalog = state;
      root.dispatchEvent(new CustomEvent('pure:catalog-frame',{bubbles:true,detail:state}));
    }
    function animate() {
      animation = 0;
      current += (target - current) * .19;
      if (Math.abs(target - current) < .003) current = target;
      layout();
      if (current !== target) animation = requestAnimationFrame(animate);
    }
    function moveTo(value, immediate = false) {
      if (!matching.length) return;
      target = Math.round(value);
      if (Math.abs(target - current) > matching.length / 2) target -= Math.round((target - current) / matching.length) * matching.length;
      const selectedIndex = wrap(target, matching.length);
      const product = store.product(matching[selectedIndex].dataset.ocId);
      results.textContent = `${selectedIndex + 1} of ${matching.length} products · ${product.name}`;
      if (immediate || motionPreference.matches || typeof requestAnimationFrame !== 'function') {
        if (animation) cancelAnimationFrame(animation);
        animation = 0; current = target; layout();
      } else if (!animation) animation = requestAnimationFrame(animate);
    }
    function selectCard(card) {
      const index = matching.indexOf(card);
      if (index < 0) return;
      let distance = index - current;
      if (matching.length > 1) distance -= Math.round(distance / matching.length) * matching.length;
      moveTo(current + distance);
    }
    function filter() {
      const terms = search.value.trim().split(/\s+/).map(normalized).filter(Boolean);
      matching = cards.filter(card => {
        const p = store.product(card.dataset.ocId);
        return p && (category === 'all' || p.category === category) && terms.every(term => textById.get(p.id).includes(term));
      });
      find('[data-oc-empty]').hidden = matching.length > 0;
      results.textContent = matching.length ? `${matching.length} ${matching.length === 1 ? 'product' : 'products'} · ${store.product(matching[0].dataset.ocId).name}` : '0 products';
      for (const button of root.querySelectorAll('[data-oc-filter]')) button.setAttribute('aria-pressed',String(button.dataset.ocFilter === category));
      if (animation) cancelAnimationFrame(animation);
      animation = 0; current = target = 0; layout();
    }
    function renderDetail() {
      const p = activeProduct;
      if (!p) return;
      const v = selected(p);
      find('[data-oc-detail-sku]').textContent = p.sku_code || '';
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
    function openDetail(p) {
      activeProduct = p;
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
    // Commerce handles product links during document capture. Resolve only
    // drag completion and neighbor selection before that handler sees a link.
    window.addEventListener('click',event => {
      if (!stage.contains(event.target)) return;
      if (performance.now() < ignoreClickUntil) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      const item = event.target.closest('[data-oc-id]');
      if (item && item.dataset.ocSelected === 'false' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault(); event.stopImmediatePropagation(); selectCard(item);
      }
    },true);
    root.addEventListener('click',event => {
      const el = event.target.closest('a,button');
      if (!el) {
        if (event.target === detail) {
          const r = detail.getBoundingClientRect();
          if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) detail.close();
        }
        return;
      }
      const p = store.product(el.closest('[data-oc-id]')?.dataset.ocId);
      if (el.hasAttribute('data-oc-view') && p) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !detail.showModal) return;
        event.preventDefault(); openDetail(p);
      } else if (el.hasAttribute('data-oc-add') && p) addItem(p,false);
      else if (el.hasAttribute('data-oc-detail-add') && activeProduct) addItem(activeProduct,true);
      else if (el.parentNode === sizeChoices && activeProduct) {
        selections.set(activeProduct.id,el.dataset.size);
        find('[data-oc-detail-status]').textContent = '';
        renderDetail(); updateCard(cards.find(card => card.dataset.ocId === activeProduct.id)); layout();
      } else if (el.hasAttribute('data-oc-close')) detail.close();
      else if (el.hasAttribute('data-commerce-open')) {
        find('.oc-feedback').hidden = true;
        if (detail.open) detail.close();
      } else if (el.hasAttribute('data-oc-filter')) {
        category = el.dataset.ocFilter; filter();
      } else if (el.hasAttribute('data-oc-reset')) {
        category = 'all'; search.value = ''; filter(); search.focus();
      } else if (el === previous) moveTo(target - 1);
      else if (el === next) moveTo(target + 1);
    });
    window.addEventListener('pure:quick-view',event => {
      const p = store.product(event.detail?.id);
      if (!p || !detail.showModal) return;
      if (p.variants.some(v => v.size === event.detail.size)) selections.set(p.id,event.detail.size);
      updateCard(cards.find(card => card.dataset.ocId === p.id)); layout();
      openDetail(p); event.preventDefault();
    });
    detail.addEventListener('close',() => { if (!detail.open) activeProduct = null; });
    search.addEventListener('input',filter);
    grid.addEventListener('keydown',event => {
      if (event.target.matches('input,textarea,select') || event.altKey || event.ctrlKey || event.metaKey) return;
      let value;
      if (event.key === 'ArrowRight') value = target + 1;
      else if (event.key === 'ArrowLeft') value = target - 1;
      else if (event.key === 'Home') value = 0;
      else if (event.key === 'End') value = matching.length - 1;
      else return;
      event.preventDefault(); moveTo(value);
      if (event.target !== grid) grid.focus({preventScroll:true});
    });
    grid.addEventListener('pointerdown',event => {
      if (matching.length < 2 || event.isPrimary === false || event.button > 0 || event.target.closest('button,.oc-item-info')) return;
      drag = {id:event.pointerId,x:event.clientX,y:event.clientY,start:current,locked:false};
    });
    grid.addEventListener('pointermove',event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.locked) {
        if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
        drag.locked = true;
        if (animation) cancelAnimationFrame(animation);
        animation = 0; grid.setPointerCapture?.(event.pointerId);
        grid.classList.add('is-dragging');
      }
      if (event.cancelable) event.preventDefault();
      const width = stage.clientWidth || window.innerWidth || 1024;
      const gap = width < 600 ? width * .37 : Math.min(310,width * .245);
      current = drag.start - dx / gap;
      target = Math.round(current); layout();
    });
    function finishDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const saved = drag; drag = null;
      grid.classList.remove('is-dragging');
      if (!saved.locked) return;
      if (grid.hasPointerCapture?.(event.pointerId)) grid.releasePointerCapture(event.pointerId);
      ignoreClickUntil = performance.now() + 400;
      const dx = event.clientX - saved.x;
      const delta = event.type === 'pointercancel' ? Math.round(current - saved.start) :
        Math.abs(dx) > 28 ? Math.sign(-dx) * Math.max(1,Math.round(Math.abs(current - saved.start))) : 0;
      moveTo(saved.start + delta);
    }
    grid.addEventListener('pointerup',finishDrag);
    grid.addEventListener('pointercancel',finishDrag);
    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
    if (resizeObserver) resizeObserver.observe(stage);
    else window.addEventListener('resize',layout,{passive:true});
    motionPreference.addEventListener?.('change',() => { if (motionPreference.matches) moveTo(target,true); });
    window.addEventListener('alta:cart',updateCount);
    window.addEventListener('pure:campaign',() => { cards.forEach(updateCard); renderDetail(); layout(); });
    window.AltaLocale?.onChange(refreshCurrencyLabels);
    cards.forEach(updateCard); filter(); updateCount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
