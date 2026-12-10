(function () {
  'use strict';
  const origin = 'https://getpurelabs.com';
  const measurementOrigin = 'https://measure.getpurelabs.com';
  const url = new URL(location.href);
  if (![origin, measurementOrigin].includes(url.origin) || navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === '1' || window.doNotTrack === '1' || url.hash) return;

  const clickParameters = new Set(['srsltid', 'gclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid']);
  const validClick = (key, value) => clickParameters.has(key) && /^[A-Za-z0-9_-]{1,300}$/.test(value);
  const landingFramePath = '/merchant-landing.html';
  const isolatedLanding = url.origin === measurementOrigin && window.top !== window && url.pathname === landingFramePath && !document.referrer &&
    Array.from(url.searchParams).every(([key, value]) => validClick(key, value));

  const homeTemplate = document.getElementById('pure-home-google-install');
  const referrer = document.referrer && new URL(document.referrer);
  const directHome = url.origin === origin && window.top === window && url.pathname === '/' && !url.search &&
    homeTemplate && (!referrer || (referrer.pathname === '/' && !referrer.search && !referrer.hash));

  if (!isolatedLanding && !directHome) {
    if (url.origin !== origin) return;
    // The Merchant Center container enables automatic event and user-data detection.
    // Isolate it from storefront forms, product details, and customer/account information.
    const page = url.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    const publicPages = new Set(['/', '/shop', '/bulk-orders', '/volume-pricing', '/coas', '/about']);
    const product = document.currentScript?.hasAttribute('data-product-page') &&
      /^\/product\/[a-z0-9-]+(?:\.html)?$/.test(url.pathname);
    if (window.top !== window || (!product && !publicPages.has(page))) return;
    const campaignParameters = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id']);
    const measurement = new URL(landingFramePath, measurementOrigin);
    for (const [key, value] of url.searchParams) {
      if (validClick(key, value)) measurement.searchParams.set(key, value);
      else if (!campaignParameters.has(key) && !(product && key === 'size')) return;
    }
    if (document.getElementById('pure-merchant-landing')) return;
    const frame = document.createElement('iframe');
    frame.id = 'pure-merchant-landing';
    frame.hidden = true;
    frame.title = 'Merchant Center measurement';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.setAttribute('credentialless', '');
    frame.referrerPolicy = 'no-referrer';
    frame.src = measurement.href;
    document.body.appendChild(frame);
    return;
  }

  const tagUrl = 'https://www.googletagmanager.com/gtm.js?id=GTM-P526ZF8Q';
  if (document.querySelector('script[src="' + tagUrl + '"]')) return;
  window.dataLayer = window.dataLayer || [];
  if (directHome) {
    // Merchant Center's container includes optional automatic form/interaction and first-party user-data tags.
    window.dataLayer.push({'gtm.blocklist': ['ogt_auto_events', 'ogt_1p_data_v2', 'customScripts', 'customPixels']});
  }
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  });
  window.gtag('set', 'ads_data_redaction', true);
  window.gtag('set', 'allow_enhanced_conversions', false);
  window.gtag('js', new Date());
  window.gtag('config', 'MC-EV20X6W2XL', {
    page_location: origin + '/' + url.search,
    page_referrer: '',
    allow_enhanced_conversions: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  if (isolatedLanding) {
    // The dedicated measurement origin cannot read the storefront DOM or its session storage.
    // The receipt sends only a hashed transaction identifier and the confirmed amount.
    let transactionId = '';
    window.addEventListener('message', event => {
      const purchase = event.data;
      if (event.source !== window.parent || event.origin !== origin || !purchase ||
          purchase.type !== 'pure-merchant-purchase' || typeof purchase.transaction_id !== 'string' ||
          !/^[a-f0-9]{64}$/.test(purchase.transaction_id) || !Number.isFinite(purchase.value) ||
          purchase.value < 0 || !['USD', 'CAD'].includes(purchase.currency)) return;
      if (transactionId && transactionId !== purchase.transaction_id) return;
      if (!transactionId) {
        transactionId = purchase.transaction_id;
        window.gtag('event', 'purchase', {
          transaction_id: transactionId, value: purchase.value, currency: purchase.currency,
          page_location: origin + '/purchase-confirmation.html'
        });
      }
      window.parent.postMessage({type: 'pure-merchant-purchase-queued', transaction_id: transactionId}, origin);
    });
  }
  const script = document.createElement('script');
  script.async = true;
  script.src = directHome ? homeTemplate.content.querySelector('script').src : tagUrl;
  script.referrerPolicy = 'no-referrer';
  document.head.appendChild(script);
}());
