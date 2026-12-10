(function () {
  'use strict';
  // Replaced at build time with public sitemap paths, never account/order URLs.
  const publicPaths = new Set(/* PUBLIC_PATHS */ []);
  const googleAnalyticsId = /* GA4_MEASUREMENT_ID */ null;
  const preferenceKey = 'pure-ga4-analytics-cookies';
  const cookiePrefix = 'pure_ga4';
  function canonicalPath(value) {
    const path = value.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    return path === '/index' ? '/' : path;
  }
  function optedOut() {
    return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
  }
  function analyticsAllowed() {
    try { return !optedOut() && window.localStorage.getItem(preferenceKey) === 'yes'; }
    catch (_) { return false; }
  }
  function clearAnalyticsCookies() {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if ((!name.startsWith(cookiePrefix) && !name.startsWith('_' + cookiePrefix)) || !/^\w+$/.test(name)) continue;
      const expiry = name + '=; Max-Age=0; Path=/; Secure';
      document.cookie = expiry;
      document.cookie = expiry + '; Domain=getpurelabs.com';
    }
  }
  function showAnalyticsPreference() {
    const settings = document.querySelector('[data-ga4-settings]');
    if (!settings) return;
    const checkbox = settings.querySelector('input[type="checkbox"]');
    const status = settings.querySelector('[role="status"]');
    settings.hidden = false;
    checkbox.disabled = optedOut();
    checkbox.checked = analyticsAllowed();
    if (checkbox.disabled) status.textContent = 'Your browser privacy setting turns off Google Analytics.';
    checkbox.addEventListener('change', () => {
      if (optedOut()) { checkbox.checked = false; return; }
      const allowed = checkbox.checked;
      try {
        if (allowed) window.localStorage.setItem(preferenceKey, 'yes');
        else window.localStorage.removeItem(preferenceKey);
      } catch (_) {
        checkbox.checked = analyticsAllowed();
        status.textContent = 'This browser could not save your choice.';
        return;
      }
      if (!allowed) clearAnalyticsCookies();
      status.textContent = allowed ? 'Google Analytics is on for future public page visits.' : 'Google Analytics is off.';
    });
  }
  const pagePath = canonicalPath(location.pathname);
  if (location.origin !== 'https://getpurelabs.com' || !publicPaths.has(pagePath)) return;
  // Templates and the final publishing pass may both include this loader.
  // Initialize once so one visit never creates two page views or event handlers.
  if (window.__purePublicAnalyticsReady) return;
  window.__purePublicAnalyticsReady = true;
  const isPrivacyPage = pagePath === '/privacy-policy';
  if (googleAnalyticsId && isPrivacyPage && window.top === window) showAnalyticsPreference();
  if (optedOut()) return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', function (event) {
    // No custom events, form contents, campaign identifiers or private pages.
    if (optedOut() || event.type !== 'pageview') return null;
    try {
      const url = new URL(event.url);
      if (url.origin !== location.origin || !publicPaths.has(canonicalPath(url.pathname))) return null;
      url.search = '';
      url.hash = '';
      return { ...event, url: url.toString() };
    } catch (_) { return null; }
  });
  const script = document.createElement('script');
  script.defer = true;
  script.src = '/_vercel/insights/script.js';
  document.head.appendChild(script);

  if (!googleAnalyticsId || isPrivacyPage || window.top !== window || window.pureGA4Layer || !analyticsAllowed()) return;
  // Keep the storefront GA4 stream independent of the Merchant Center data layer.
  const dataLayer = window.pureGA4Layer = [];
  function gtag() { dataLayer.push(arguments); }
  const page = { page_location: location.origin + pagePath, page_referrer: '', page_title: pagePath };
  gtag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  });
  gtag('set', 'ads_data_redaction', true);
  gtag('set', page);
  gtag('js', new Date());
  gtag('config', googleAnalyticsId, {
    ...page,
    send_page_view: true,
    cookie_prefix: cookiePrefix,
    cookie_domain: 'getpurelabs.com',
    cookie_expires: 0,
    cookie_flags: 'SameSite=Lax;Secure',
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  window.addEventListener('storage', event => {
    if ((event.key === preferenceKey || event.key === null) && !analyticsAllowed()) {
      window['ga-disable-' + googleAnalyticsId] = true;
      gtag('consent', 'update', {analytics_storage: 'denied'});
    }
  });

  function recordPublicEvent(name, values) {
    if (!analyticsAllowed() || window['ga-disable-' + googleAnalyticsId]) return;
    gtag('event', name, { ...page, ...values });
  }
  if (pagePath === '/local') {
    window.addEventListener('pure:local-inquiry-success', event => {
      const service = event.detail?.service;
      if (!['pickup', 'delivery', 'question'].includes(service)) return;
      // This event is emitted only after the contact endpoint confirms a saved
      // request. Do not attach its identifier or any form fields.
      recordPublicEvent('generate_lead', { lead_source: 'local_inquiry', service });
    });
  }
  if (pagePath === '/research-documentation' || pagePath.startsWith('/research-documentation/')) {
    window.addEventListener('click', event => {
      if (event.button && event.button !== 0) return;
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      try {
        const destination = new URL(link.getAttribute('href'), location.origin + pagePath);
        const destinationPath = canonicalPath(destination.pathname);
        if (destination.origin !== location.origin || !publicPaths.has(destinationPath) || destinationPath === pagePath) return;
        recordPublicEvent('select_content', { content_type: 'documentation_navigation', item_id: destinationPath });
      } catch (_) { /* Non-HTTP or invalid links do not create analytics data. */ }
    });
  }

  const googleScript = document.createElement('script');
  googleScript.async = true;
  googleScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + googleAnalyticsId + '&l=pureGA4Layer';
  googleScript.referrerPolicy = 'no-referrer';
  document.head.appendChild(googleScript);
}());
