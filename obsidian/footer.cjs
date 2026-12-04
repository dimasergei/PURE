'use strict';

const { site } = require('../config/site.ts');

module.exports = function footer({ home = true } = {}) {
  const prefix = home ? '' : '/';
  const workflowLink = (url, label) => `<a data-commerce-open href="${url}">${label}</a>`;
  return `<footer class="obc obc-footer">
  <div class="obc-shell">
    <div class="obc-foot-main"><a href="${prefix}#hero" class="obc-foot-mark" aria-label="PURE home"><img src="/assets/pure-wordmark-white.png" width="180" height="58" alt="PURE" loading="lazy"></a>
      <a class="obc-catalog-link" href="${prefix}#catalog">Explore catalog</a></div>
    <nav aria-label="Store resources" class="obc-foot-links">
      <details open><summary>Customer services</summary><div>${[
        ['/my-account', 'Account'], ['/account/purchases?view=tracking', 'Track an order'], ['/coas', 'Certificates of analysis'],
        ['/gift-cards', 'Gift cards'], ['/memberships', 'Memberships'], ['/faq', 'FAQs']
      ].map(([url,label]) => workflowLink(url, label)).join('')}</div></details>
      <details open><summary>Policies &amp; terms</summary><div>${[
        ['/shipping-policy.html', 'Shipping'], ['/refund-policy.html', 'Refunds'], ['/payment-options.html', 'Payments'],
        ['/privacy-policy.html', 'Privacy'], ['/terms-and-conditions.html', 'Terms &amp; conditions'],
        ['/research-use-policy.html', 'Research use'], ['/membership-terms.html', 'Membership terms'], ['/partner-terms.html', 'Partner terms']
      ].map(([url,label]) => workflowLink(url, label)).join('')}</div></details>
      <a href="${prefix}#hero" class="obc-to-top">Back to top</a>
    </nav>
    <div class="obc-colophon"><span>© ${new Date().getUTCFullYear()} PURE</span><span>${site.ruo}</span></div>
  </div>
</footer>`;
};
