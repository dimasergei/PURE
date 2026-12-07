(() => {
  'use strict';
  const origin = 'https://getpurelabs.com';
  const measurementOrigin = 'https://measure.getpurelabs.com';
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const pendingKey = id => 'pure.purchase.pending.' + id;
  const inFlight = new Set();

  function eligible() {
    return location.origin === origin && navigator.globalPrivacyControl !== true &&
      navigator.doNotTrack !== '1' && window.doNotTrack !== '1';
  }
  function begin(id, coupon) {
    if (!eligible() || !uuid.test(id) || String(coupon || '').toUpperCase() === 'CARDTEST') return;
    try { sessionStorage.setItem(pendingKey(id), '1'); } catch {}
  }
  async function confirmed({id, status, cents, currency}, live) {
    if (!live || !eligible() || inFlight.has(id) || !uuid.test(id) ||
        !['paid','processing','shipped','delivered'].includes(status) ||
        !Number.isSafeInteger(cents) || cents <= 0 || !['USD','CAD'].includes(currency)) return;
    try {
      const key = pendingKey(id);
      if (sessionStorage.getItem(key) !== '1') return;
      inFlight.add(id);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('PURE-purchase:' + id));
      const transaction = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (!eligible()) { inFlight.delete(id); return; }
      // The third-party tag can neither read the payment document nor access its origin storage.
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox','allow-scripts allow-same-origin');
      frame.referrerPolicy = 'no-referrer';
      frame.hidden = true;
      frame.title = 'Purchase measurement';
      frame.src = measurementOrigin + '/merchant-landing.html';
      frame.onload = () => {
        if (!eligible()) return;
        frame.contentWindow.postMessage({
          type:'pure-merchant-purchase', transaction_id:transaction, value:cents / 100, currency
        }, measurementOrigin);
      };
      function acknowledged(event) {
        if (event.source !== frame.contentWindow || event.origin !== measurementOrigin ||
            event.data?.type !== 'pure-merchant-purchase-queued' || event.data.transaction_id !== transaction) return;
        window.removeEventListener('message',acknowledged);
        try { sessionStorage.removeItem(key); } catch {}
        // Leave the frame alive for queued network requests.
      }
      window.addEventListener('message',acknowledged);
      document.body.append(frame);
    } catch { inFlight.delete(id); }
  }
  window.PurePurchase = {begin, confirmed};
})();
