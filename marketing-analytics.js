(function () {
  'use strict';
  // Replaced at build time with public sitemap paths, never account/order URLs.
  const publicPaths = new Set(/* PUBLIC_PATHS */ []);
  const googleAnalyticsId = /* GA4_MEASUREMENT_ID */ null;
  // Version the choice because source attribution adds a new disclosed field.
  const preferenceKey = 'pure-ga4-analytics-cookies-v2';
  const legacyPreferenceKey = 'pure-ga4-analytics-cookies';
  const cookiePrefix = 'pure_ga4';
  function canonicalPath(value) {
    const path = value.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    return path === '/index' ? '/' : path;
  }
  // The final design build regenerates the allowlist. Reject operational routes independently.
  const privateRoute = /^\/(?:track-order|account|my-account|admin|api|pay|invoice|checkout|cart|bulk-checkout|monthly-checkout|monthly-orders|bulk-orders\/checkout|subscribe-and-save\/checkout)(?:[-/.]|$)/i;
  function measurablePath(path) {
    // A public product record can still reveal a visitor's interest in a compound.
    return publicPaths.has(path) && !privateRoute.test(path) && !/^\/(?:ca\/)?product\//.test(path);
  }
  function contentGroup(path) {
    if (path === '/shop' || path.startsWith('/shop/') || path.startsWith('/collections/')) return 'collection';
    if (path === '/coas' || path === '/testing-process' || path === '/research-documentation' || path.startsWith('/research-documentation/')) return 'documentation';
    if (path === '/research-tools' || path.startsWith('/research-tools/')) return 'research_tool';
    return '';
  }
  function optedOut() {
    return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
  }
  function analyticsAllowed() {
    try { return !optedOut() && window.localStorage.getItem(preferenceKey) === 'yes'; }
    catch (_) { return false; }
  }
  function retireLegacyPreference() {
    // Old tabs listen for this key's removal. Retire their earlier permission
    // without clearing a valid choice made for the current disclosure.
    try { window.localStorage.removeItem(legacyPreferenceKey); }
    catch (_) { /* Blocked storage does not grant permission to this loader. */ }
  }
  function publicReferrer() {
    // Keep only recognised public services, never search terms, conversation
    // paths, private portals, usernames, or arbitrary referring addresses.
    const sources = [
      'gemini.google.com', 'copilot.microsoft.com', 'chat.openai.com',
      'chat.deepseek.com', 'search.yahoo.com', 'search.brave.com',
      'google.com', 'google.ca', 'bing.com', 'duckduckgo.com', 'ecosia.org',
      'chatgpt.com', 'perplexity.ai', 'claude.ai', 'grok.com',
      'reddit.com', 'facebook.com', 'instagram.com', 'linkedin.com',
      'youtube.com', 'tiktok.com', 'x.com', 't.co',
      'peptideslookup.com', 'thepeptideindex.org'
    ];
    try {
      const referrer = new URL(document.referrer);
      if (!['https:', 'http:'].includes(referrer.protocol) || referrer.username || referrer.password || referrer.port) return '';
      const host = referrer.hostname.toLowerCase();
      const redirects = new Map([
        ['l.facebook.com', 'facebook.com'], ['lm.facebook.com', 'facebook.com'],
        ['m.facebook.com', 'facebook.com'], ['l.instagram.com', 'instagram.com'],
        ['old.reddit.com', 'reddit.com'], ['out.reddit.com', 'reddit.com'],
        ['m.youtube.com', 'youtube.com']
      ]);
      // A service's private portals and arbitrary tenant subdomains do not
      // establish a public search or social referral. Gemini is listed separately.
      const source = sources.find(value => host === value || host === 'www.' + value) || redirects.get(host);
      return source ? 'https://' + source + '/' : '';
    } catch (_) { return ''; }
  }
  function publicCampaignSource() {
    // Accept only fixed source/medium values. Campaign names, search terms,
    // click IDs and free-form URL values are never sent to this stream.
    const sources = {
      google: ['google', 'organic'], bing: ['bing', 'organic'],
      duckduckgo: ['duckduckgo', 'organic'], yahoo: ['yahoo', 'organic'],
      chatgpt: ['chatgpt.com', 'referral'], 'chatgpt.com': ['chatgpt.com', 'referral'],
      perplexity: ['perplexity.ai', 'referral'], 'perplexity.ai': ['perplexity.ai', 'referral'],
      claude: ['claude.ai', 'referral'], gemini: ['gemini.google.com', 'referral'],
      copilot: ['copilot.microsoft.com', 'referral'], grok: ['grok.com', 'referral'],
      reddit: ['reddit', 'social'], instagram: ['instagram', 'social'],
      facebook: ['facebook', 'social'], linkedin: ['linkedin', 'social'],
      youtube: ['youtube', 'video'], tiktok: ['tiktok', 'social'],
      twitter: ['twitter', 'social'], x: ['x', 'social'],
      newsletter: ['newsletter', 'email'], email: ['email', 'email'],
      peptideslookup: ['peptideslookup.com', 'referral'],
      thepeptideindex: ['thepeptideindex.org', 'referral']
    };
    try {
      const params = new URL(location.origin + pagePath + (location.search || '')).searchParams;
      const source = params.get('utm_source')?.toLowerCase();
      if (!source || !Object.prototype.hasOwnProperty.call(sources, source)) return {};
      const medium = params.get('utm_medium')?.toLowerCase();
      if (medium && !['organic', 'social', 'organic_social', 'referral', 'email', 'video', 'cpc', 'paid_social'].includes(medium)) return {};
      return { campaign_source: sources[source][0], campaign_medium: medium || sources[source][1] };
    } catch (_) { return {}; }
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
      retireLegacyPreference();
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
  if (location.origin !== 'https://getpurelabs.com' || !measurablePath(pagePath)) return;
  retireLegacyPreference();
  // Templates and the final publishing pass may both include this loader.
  // Initialize once so one visit never creates two page views or event handlers.
  if (window.__purePublicAnalyticsReady) return;
  window.__purePublicAnalyticsReady = true;
  const isPrivacyPage = pagePath === '/privacy-policy';
  if (googleAnalyticsId && isPrivacyPage && window.top === window) showAnalyticsPreference();
  if (optedOut()) return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  let lastView;
  window.va('beforeSend', function (event) {
    // No custom events, form contents, campaign identifiers or private pages.
    if (optedOut() || event.type !== 'pageview') return null;
    try {
      const url = new URL(event.url);
      const path = canonicalPath(url.pathname);
      if (url.origin !== location.origin || !measurablePath(path) || lastView === path) return null;
      lastView = path;
      return { type: 'pageview', url: url.origin + path };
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
  const page = { page_location: location.origin + pagePath, page_referrer: publicReferrer(), page_title: pagePath };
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
    ...publicCampaignSource(),
    ...(contentGroup(pagePath) ? { content_group: contentGroup(pagePath) } : {}),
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
  if (pagePath === '/research-documentation' || pagePath.startsWith('/research-documentation/')) {
    const selected = new Set();
    window.addEventListener('click', event => {
      if (event.defaultPrevented || (event.button && event.button !== 0)) return;
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      try {
        const destination = new URL(link.getAttribute('href'), location.origin + pagePath);
        const destinationPath = canonicalPath(destination.pathname);
        if (destination.origin !== location.origin || !measurablePath(destinationPath) || destinationPath === pagePath) return;
        if (!contentGroup(destinationPath) || selected.has(destinationPath) || !analyticsAllowed()) return;
        selected.add(destinationPath);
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
