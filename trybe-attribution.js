(function () {
  'use strict';
  const owner = document.currentScript;
  const publicPages = new Set(['/', '/shop', '/shop/browse', '/cart', '/bulk-orders', '/volume-pricing', '/subscribe-and-save', '/coas', '/coas/search', '/about', '/partner-program']);
  const route = () => location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const optedOut = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
  const eligible = () => location.origin === 'https://getpurelabs.com' && !optedOut() &&
    (publicPages.has(route()) || /^\/product\/[a-z0-9_-]+$/i.test(route()));
  if (!owner || !eligible()) return;
  const config = {pixelCode: owner.dataset.pixelCode, storeId: owner.dataset.storeId, platform: 'CUSTOM', autoTracking: 'false',
    customDomain: owner.dataset.customDomain, serviceUrl: owner.dataset.serviceUrl};
  if (config.customDomain !== 'track.getpurelabs.com' || !config.pixelCode || !config.storeId) return;
  let queued = [], attempts = 0, retryTimer = null, lastProduct = null;

  function flush() {
    retryTimer = null;
    if (!eligible()) { queued = []; return; }
    const sdk = window.trybe;
    if (!sdk || typeof sdk.productViewed !== 'function' || typeof sdk.addToCart !== 'function') {
      if (queued.length && attempts++ < 6) retryTimer = setTimeout(flush, 500);
      return;
    }
    const events = queued; queued = [];
    for (const [method, data] of events) {
      try { Promise.resolve(sdk[method](data)).catch(() => {}); } catch {}
    }
  }
  function emit(method, data) {
    if (!eligible()) return;
    queued.push([method, data]);
    if (queued.length > 120) queued.shift();
    if (!retryTimer) flush();
  }
  function lineEvent(line) {
    if (!line || typeof line.id !== 'string' || typeof line.name !== 'string' || !Number.isFinite(line.price) || line.price < 0) return null;
    return {productId: line.id, productName: line.name, price: line.price, currency: 'USD'};
  }
  function productViewed() {
    if (!eligible()) { lastProduct = null; return; }
    const match = /^\/product\/([a-z0-9_-]+)$/i.exec(route());
    if (!match) { lastProduct = null; return; }
    const store = window.AltaStore, product = store?.product?.(match[1]);
    if (!product) return;
    const selected = store.selections?.[product.id] || new URLSearchParams(location.search).get('size');
    const variant = product.variants.find(value => value.size === selected) || product.variants[0];
    if (!variant) return;
    const key = product.id + ':' + variant.size;
    if (key === lastProduct) return;
    const data = lineEvent({...product, price: variant.price});
    if (!data) return;
    lastProduct = key; emit('productViewed', data);
  }
  window.addEventListener('pure:storefront-view', productViewed);
  window.addEventListener('pure:cart-added', event => {
    for (const line of Array.isArray(event.detail) ? event.detail.slice(0, 60) : []) {
      const data = lineEvent(line);
      if (data && Number.isSafeInteger(line.qty) && line.qty > 0 && line.qty <= 100)
        emit('addToCart', {...data, quantity: line.qty});
    }
  });
  // Orders use the server API as their single source. No checkout event is sent
  // from a button, redirect, private account page, or unverified browser response.
  window._trybe = config;
  if (!document.getElementById('pure-trybe-sdk')) {
    const script = document.createElement('script');
    script.id = 'pure-trybe-sdk'; script.async = true; script.src = 'https://track.getpurelabs.com/pixel.js';
    script.dataset.pixelCode = config.pixelCode; script.dataset.storeId = config.storeId;
    script.dataset.platform = 'CUSTOM'; script.dataset.autoTracking = 'false';
    script.addEventListener('load', () => { if (retryTimer) clearTimeout(retryTimer); retryTimer = null; attempts = 0; productViewed(); flush(); });
    script.addEventListener('error', () => { queued = []; if (retryTimer) clearTimeout(retryTimer); });
    document.head.appendChild(script);
  }
  productViewed();
})();
