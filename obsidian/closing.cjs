'use strict';

const { partner } = require('../config/conversion.json');
const { affiliateMinimum } = require('../lib/order-thresholds');
const { site } = require('../config/site.ts');

const dollars = cents => '$' + (cents / 100).toLocaleString('en-US');
const percentage = basisPoints => basisPoints / 100 + '%';

function workflowLink(url, label, className = '') {
  return `<a data-commerce-open href="${url}" class="${className}">${label}</a>`;
}

function salesSlider(key, title, amount, rate) {
  return `<label class="obc-slider">
    <span class="obc-slider-label"><span>${title}</span><output for="obc-${key}-sales" data-obc-value="${key}">${dollars(amount * 100)}</output></span>
    <input id="obc-${key}-sales" name="${key}" type="range" min="0" max="10000" step="50"
      value="${amount}" data-obc-rate="${rate}" aria-label="${title}, US dollars" aria-valuetext="${dollars(amount * 100)} USD">
  </label>`;
}

module.exports = function closing() {
  const start = { first: 1000, repeat: 500 };
  const commission = (start.first * partner.first_order_bps + start.repeat * partner.repeat_order_bps) / 100;
  const tel = site.company.phone.replace(/\D/g, '');
  const email = site.support.email;
  return `
<section id="partner" class="obc obc-partner" aria-labelledby="obc-partner-title">
  <div class="obc-shell">
    <div class="obc-intro">
      <div><p class="obc-kicker">Partner program</p><h2 id="obc-partner-title">Introduce a lab.</h2></div>
      <p>Refer a research organization to PURE. Earn on its first qualifying order and the orders that follow.</p>
    </div>
    <div class="obc-bento">
      <div class="obc-card">
        <div class="obc-card-stage" aria-hidden="true"><div class="obc-card-object"></div><div class="scene-media" data-scene="card"></div></div>
        <div class="obc-card-caption"><h3>Your referral code.</h3><p>Free enrollment. A personal link and a dashboard to track your commissions.</p>
        ${workflowLink('/account/partner', 'Join the program <span aria-hidden="true">↗</span>', 'obc-button')}</div>
      </div>
      <div class="obc-calculator" aria-labelledby="obc-calc-title">
        <div class="obc-calc-top"><h3 id="obc-calc-title">Commission estimate</h3><span>USD</span></div>
        <div class="obc-rates">
          <div><strong>${percentage(partner.first_order_bps)}</strong><span>First qualifying order</span></div>
          <div><strong>${percentage(partner.repeat_order_bps)}</strong><span>Repeat qualifying order</span></div>
        </div>
        <div class="obc-sliders">
          ${salesSlider('first', 'Eligible first-order sales', start.first, partner.first_order_bps)}
          ${salesSlider('repeat', 'Eligible repeat sales', start.repeat, partner.repeat_order_bps)}
        </div>
        <div class="obc-estimate"><span>Estimated commission</span><output for="obc-first-sales obc-repeat-sales" data-obc-estimate>${dollars(commission)}</output></div>
      </div>
    </div>
    <details class="obc-partner-terms"><summary>Commission and payout details<span aria-hidden="true"></span></summary>
      <div><p>Estimates use eligible paid merchandise after discounts, points and store credit. Shipping, taxes, membership fees and self-referrals are excluded. Returns and chargebacks can reverse commissions.</p>
      <p>Your first valid referral link is remembered for ${partner.cookie_days} days. A signed-in new customer can save ${percentage(partner.customer_discount_bps)} with your code on a qualifying first order of ${dollars(affiliateMinimum)} USD or more in merchandise after discounts.</p>
      <p>Delivered orders become eligible on the first day of the following month (UTC). Monthly payouts start at ${dollars(partner.minimum_payout_cents)} USD. Choose bank transfer or native USDC on Polygon in your Wallet.</p>
      ${workflowLink('/partner-terms.html', 'Read partner terms ↗', 'obc-text-link')}</div>
    </details>
  </div>
</section>
<section id="contact" class="obc obc-contact" aria-labelledby="obc-contact-title">
  <div class="obc-shell obc-contact-layout">
    <div class="obc-contact-head">
      <p class="obc-kicker">Contact us</p><h2 id="obc-contact-title">Speak with <br>PURE.</h2>
      <address><a href="mailto:${email}">${email}</a><a href="tel:+1${tel}">+1 ${site.company.phone}</a></address>
    </div>
    <form class="obc-form" id="obc-inquiry" method="post">
      <div class="obc-fields">
        <label>Your name<input type="text" name="name" autocomplete="name" maxlength="120" required></label>
        <label>Email address<input type="email" name="email" autocomplete="email" maxlength="254" required></label>
      </div>
      <label>Subject<select name="topic" required>
        <option>General inquiry</option><option>Order support</option><option>Bulk orders</option><option>Subscriptions</option><option>Partner program</option><option>Documentation</option>
      </select></label>
      <label>Message<textarea name="message" rows="3" minlength="10" maxlength="4000" required></textarea></label>
      <div hidden aria-hidden="true"><label>Website<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>
      <label class="obc-check"><input type="checkbox" name="consent" required><span>I agree to be contacted about this inquiry.</span></label>
      <button class="obc-button obc-send" type="submit" disabled>Send inquiry <span aria-hidden="true">↗</span></button>
      <p class="obc-status" role="status" aria-live="polite" aria-atomic="true"></p>
      <noscript><p>Email <a href="mailto:${email}">${email}</a> to send your inquiry.</p></noscript>
    </form>
  </div>
</section>
<footer class="obc obc-footer">
  <div class="obc-shell">
    <div class="obc-foot-main"><a href="#hero" class="obc-foot-mark" aria-label="PURE home"><img src="/assets/pure-wordmark-white.png" width="180" height="58" alt="PURE" loading="lazy"></a>
      <a class="obc-catalog-link" href="#products">Explore catalog <span aria-hidden="true">↗</span></a></div>
    <nav aria-label="Store resources" class="obc-foot-links">
      <details><summary>Customer services</summary><div>${[
        ['/my-account', 'Account'], ['/track-order', 'Track an order'], ['/coas', 'Certificates of analysis'],
        ['/gift-cards', 'Gift cards'], ['/memberships', 'Memberships'], ['/faq', 'FAQs']
      ].map(([url,label]) => workflowLink(url, label)).join('')}</div></details>
      <details><summary>Policies &amp; terms</summary><div>${[
        ['/shipping-policy.html', 'Shipping'], ['/refund-policy.html', 'Refunds'], ['/payment-options.html', 'Payments'],
        ['/privacy-policy.html', 'Privacy'], ['/terms-and-conditions.html', 'Terms &amp; conditions'],
        ['/research-use-policy.html', 'Research use'], ['/membership-terms.html', 'Membership terms'], ['/partner-terms.html', 'Partner terms']
      ].map(([url,label]) => workflowLink(url, label)).join('')}</div></details>
      <a href="#hero" class="obc-to-top">Back to top <span aria-hidden="true">↑</span></a>
    </nav>
    <div class="obc-colophon"><span>© ${new Date().getUTCFullYear()} PURE</span><span>${site.ruo}</span></div>
  </div>
</footer>`;
};
