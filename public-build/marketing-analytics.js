(function () {
  'use strict';
  // Replaced at build time with public sitemap paths, never account/order URLs.
  const publicPaths = new Set(["/","/memberships","/shop","/bulk-orders","/rewards","/coas","/about","/contact","/partner-program","/product/retatrutide","/product/tirzepatide","/product/semaglutide","/product/5-amino-1mq","/product/aod-9604","/product/cagrilintide","/product/bpc-157","/product/tb-500","/product/bpc-tb-500","/product/kpv","/product/ara-290","/product/ll-37","/product/thymosin-alpha-1","/product/ghk-cu","/product/ahk-cu","/product/glow","/product/klow","/product/snap8","/product/cjc-1295-no-dac","/product/cjc-1295-dac","/product/cjc-ipamorelin","/product/ipamorelin","/product/sermorelin","/product/tesamorelin","/product/tesa-ipa","/product/semax","/product/selank","/product/semax-selank","/product/adamax","/product/pinealon","/product/dsip","/product/nad","/product/epithalon","/product/glutathione","/product/ss-31","/product/mots-c","/product/b-12","/product/melanotan-ii","/product/melanotan-1","/product/pt-141","/product/kisspeptin","/product/oxytocin","/product/vip","/product/bac-3","/product/bac-10","/research-documentation","/privacy-policy"]);
  function permittedPath(value) {
    const path = value.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    return publicPaths.has(path === '/index' ? '/' : path);
  }
  function optedOut() {
    return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
  }
  if (location.origin !== 'https://getpurelabs.com' || !permittedPath(location.pathname) || optedOut()) return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', function (event) {
    // No custom events, form contents, campaign identifiers or private pages.
    if (optedOut() || event.type !== 'pageview') return null;
    try {
      const url = new URL(event.url);
      if (url.origin !== location.origin || !permittedPath(url.pathname)) return null;
      url.search = '';
      url.hash = '';
      return { ...event, url: url.toString() };
    } catch (_) { return null; }
  });
  const script = document.createElement('script');
  script.defer = true;
  script.src = '/_vercel/insights/script.js';
  document.head.appendChild(script);
}());
