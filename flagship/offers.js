(() => {
  'use strict';
  const store = window.Flagship;
  const slot = document.querySelector('[data-fo-slot]');
  if (!store || !slot) return;
  const codes = ['bogo', 'second-unit'];
  const knownKeys = new Set(store.catalog.flatMap(product => product.variants.map(v => product.id + ':' + v.size)));
  let eligible = {bogo:new Set(), 'second-unit':new Set()};
  let phase = 'loading', percent = 0, deadline = '', expires = 0, clock, pending, lastCheck = -Infinity;
  const offerFromURL = () => {
    const code = new URLSearchParams(location.search).get('offer');
    return codes.includes(code) ? code : '';
  };
  const title = code => code === 'bogo' ? 'Buy one, get one free' : percent + '% off the second unit';
  const shortTitle = code => code === 'bogo' ? 'Buy 1, get 1 free' : 'Second unit −' + percent + '%';
  const details = code => code === 'bogo'
    ? 'Receive one extra unit of the same product and strength for every unit in your standard order.'
    : 'Order a pair of the same product and strength. Checkout applies the better eligible discount.';
  const filterLink = code => {
    const query = slot.dataset.foSlot === 'shop' ? new URLSearchParams(location.search) : new URLSearchParams();
    if (code) query.set('offer',code); else query.delete('offer');
    return '/shop' + (query.size ? '?' + query : '');
  };
  function node(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }
  function link(label, code) {
    const anchor = node('a',label);
    anchor.href = filterLink(code);
    return anchor;
  }
  function matching(product, code) {
    if (!code) return product.variants;
    return product.variants.filter(v => eligible[code]?.has(product.id + ':' + v.size));
  }
  function forVariant(id, size) {
    return codes.filter(code => eligible[code].has(id + ':' + size));
  }
  function endLabel() {
    return new Intl.DateTimeFormat('en-US', {month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Toronto',timeZoneName:'short'}).format(new Date(deadline));
  }
  function drawHome(active) {
    const sections = active.map(code => {
      const part = document.createElement('div');
      const label = node('strong',title(code));
      const copy = node('p',details(code));
      if (code === 'bogo') copy.append(' Ends ', node('time',endLabel()), '.');
      const time = copy.querySelector('time');
      if (time) time.dateTime = deadline;
      part.append(label,copy,link('Shop eligible strengths',code));
      return part;
    });
    const coupon = slot.dataset.foCode, rate = Number(slot.dataset.foRate);
    if (coupon && rate > 0 && rate < 100) {
      const part = document.createElement('div');
      part.append(node('strong',rate + '% off with ' + coupon),node('p','Enter the code at checkout on eligible standard orders.'));
      sections.push(part);
    }
    slot.replaceChildren(...sections);
    slot.hidden = !sections.length;
  }
  function drawProduct() {
    const product = slot.closest('[data-fd-product]');
    const size = product.querySelector('[name="fd-strength"]:checked')?.value;
    const standard = product.querySelector('[name="fd-mode"]:checked')?.value === '1';
    const offers = standard ? forVariant(product.dataset.fdProduct,size) : [];
    slot.replaceChildren(...offers.map(code => {
      const part = document.createElement('div');
      part.append(node('strong',title(code)),node('p',details(code)));
      return part;
    }));
    slot.hidden = !offers.length;
  }
  function drawShop(active) {
    const current = offerFromURL();
    const links = active.filter(code => code !== current).map(code => link(shortTitle(code),code));
    if (current) links.push(link('Clear offer',''));
    slot.replaceChildren(...links);
    slot.hidden = !links.length;
    for (const card of document.querySelectorAll('[data-fs-item]')) {
      const codes = forVariant(card.dataset.fsItem,card.querySelector('[data-quick-add]').dataset.size);
      const code = codes.includes(current) ? current : codes[0];
      let badge = card.querySelector('.fo-marker');
      if (!code || card.hidden) {badge?.remove();continue;}
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'fo-marker';
        card.querySelector('.fs-item-media').after(badge);
      }
      badge.textContent = shortTitle(code);
    }
  }
  function draw() {
    const active = codes.filter(code => eligible[code].size);
    if (slot.dataset.foSlot === 'home') drawHome(active);
    if (slot.dataset.foSlot === 'product') drawProduct();
    if (slot.dataset.foSlot === 'shop') drawShop(active);
  }
  function broadcast() {
    window.dispatchEvent(new Event('flagship:offers'));
    if (slot.dataset.foSlot !== 'shop') draw();
  }
  function expire() {
    clearTimeout(clock);
    if (!expires) return;
    const remaining = expires - performance.now();
    if (remaining > 0) {clock = setTimeout(expire, Math.min(remaining,2147483647));return;}
    eligible.bogo.clear();
    expires = 0;
    broadcast();
  }
  function verifiedKeys(keys) {
    return new Set(Array.isArray(keys) ? keys.filter(key => knownKeys.has(key)) : []);
  }
  async function refresh() {
    if (pending) return pending;
    lastCheck = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),6500);
    pending = (async () => {
      try {
        const response = await fetch('/api/customer-config?campaign=window',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!data || typeof data !== 'object') throw Error();
        const remaining = Date.parse(data.ends_at) - Date.parse(data.server_time);
        deadline = data.ends_at;
        expires = Number.isFinite(remaining) && remaining > 0 ? lastCheck + remaining : 0;
        const rate = data.second_unit?.discount_bps;
        percent = Number.isInteger(rate) && rate > 0 && rate < 10000 ? rate / 100 : 0;
        eligible = {
          bogo:expires > performance.now() ? verifiedKeys(data.eligible_variants) : new Set(),
          'second-unit':percent ? verifiedKeys(data.second_unit.eligible_variants) : new Set()
        };
        phase = 'ready';
      } catch {
        eligible = {bogo:new Set(), 'second-unit':new Set()};
        phase = 'unavailable'; expires = 0;
      } finally {
        pending = null;
        clearTimeout(timeout);
        expire();
        broadcast();
      }
    })();
    return pending;
  }
  window.FlagshipOffers = {variants:matching, get phase(){return phase;}};
  window.addEventListener('pure:storefront-view',draw);
  window.addEventListener('flagship:listing',draw);
  document.addEventListener('change',event => {if (event.target.matches('[name="fd-mode"]')) draw();});
  function resume() {
    expire();
    if (!document.hidden && performance.now() - lastCheck >= 60000) refresh();
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('online',refresh);
  refresh();
})();
