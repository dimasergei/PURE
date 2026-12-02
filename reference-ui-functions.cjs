'use strict';
// These views reuse the storefront's catalog, cart, inquiry, and checkout handlers.
function bulkPage() {
 return `
  <div id="pure-volume">
  <section class="vol-hero"><div class="volume-hero">
    <div class="volume-lead">
      <span class="volume-label">PURE / BULK ORDERS</span>
      <h1>VOLUME <br>ORDERS.</h1>
      <p>Choose a compound, combine its strengths and price your order by the unit. U.S. bulk orders include free 2-day express delivery after dispatch.</p>
      <a class="volume-enter" href="#ap-bulk-catalog">Build your order <span aria-hidden="true">↓</span></a>
    </div>
    <div class="vol-benefits" aria-label="Bulk order discount schedule">
      <p class="volume-label">QUANTITY / RETAIL DISCOUNT</p>
      <article class="vol-benefit" data-bulk-threshold="10"><span class="volume-units">10–49 units</span><strong class="vol-benefit-rate">50<span>%</span></strong><span class="vol-benefit-copy">Off every unit at 10+</span></article>
      <article class="vol-benefit" data-bulk-threshold="50"><span class="volume-units">50+ units</span><strong class="vol-benefit-rate">60<span>%</span></strong><span class="vol-benefit-copy">Off every unit at 50+</span></article>
      <small>Each compound qualifies independently.</small>
    </div>
  </div></section>
  <div class="vol-layout" id="ap-bulk-catalog">
   <div class="volume-worksheet">
    <header class="volume-worksheet-head"><span class="volume-label">PRODUCTS / QUANTITIES</span><h2>Order worksheet</h2></header>
    <div class="vol-toolbar">
     <label class="ap-sr" for="ap-bulk-query">Search products</label>
     <input id="ap-bulk-query" type="search" maxlength="120" value="${esc(bulkQuery)}" placeholder="Search compounds or categories">
    </div>
    <div class="vol-categories" role="group" aria-label="Product categories">${A.shopCategories.map(g=>`<button type="button" data-action="bulk-category" data-group="${esc(g)}" aria-pressed="${g===bulkGroup}">${esc(g==='All'?'All Products':g)}</button>`).join('')}</div>
    <div id="ap-bulk-rows" class="vol-grid"></div>
   </div>
   <aside class="vol-summary" aria-label="Your bulk order"><div id="ap-bulk-summary"></div></aside>
  </div>
  <button class="vol-mobile-bar" type="button" data-action="bulk-open-summary" aria-haspopup="dialog" aria-controls="nl-bulk-sheet" aria-expanded="false">
   <span><strong data-bulk-bar-total>Bulk order</strong><small data-bulk-bar-detail>10+ units per product · up to 60% off</small></span><span aria-hidden="true">⌃</span>
  </button>
  <dialog id="nl-bulk-sheet" class="nl-bulk-sheet" aria-label="Your bulk order"><button type="button" class="vol-close" data-action="bulk-close-summary" aria-label="Close bulk order" autofocus>×</button></dialog>
  <section class="ap-container vol-faq">
   <div class="vol-faq-intro"><h2>Bulk order FAQs</h2><p>Volume pricing, eligible quantities and delivery.</p><a href="/contact">Contact us <span aria-hidden="true">↗</span></a></div>
   <div class="vol-faq-list">
    <details><summary>How are prices calculated?</summary><p>At 10 units of a compound, every unit of that compound is 50% off. At 50 units, the 60% discount applies to every unit of that compound.</p></details>
    <details><summary>Can I combine strengths or compounds?</summary><p>Strengths of the same compound count together. Different compounds can go in one order, and each compound reaches its own tier.</p></details>
    <details><summary>Can I apply other offers to bulk pricing?</summary><p>The bulk tier is your merchandise discount. Buy-one-get-one offers, coupon and partner codes, membership discounts and Crypto savings are available on eligible retail orders.</p></details>
    <details><summary>How is shipping calculated?</summary><p>US bulk orders include free two-day express shipping after dispatch. Other destinations show available delivery options and rates at checkout.</p></details>
    <details><summary>How do I complete my order?</summary><p>Choose your strengths and quantities, then select Checkout to review the order.</p></details>
   </div>
  </section></div>`;
}
function contactPage(businessContact){return `<div class="pure-contact-page"><section class="pure-contact-hero"><div class="ap-container pure-contact-hero-inner"><span class="pure-contact-kicker">PURE / CONTACT</span><h1>LET'S TALK.<br><em>MAKE IT PURE.</em></h1><p>Questions about orders, documentation or your research program? Get in touch with our team.</p><div class="pure-contact-chips"><span>ORDER SUPPORT</span><span>DOCUMENTATION</span><span>PARTNERSHIPS</span></div><div class="pure-contact-watermark" aria-hidden="true">PURE</div></div></section><section class="ap-container pure-contact-main">${businessContact}<aside class="pure-contact-side"><span class="pure-contact-caption">DIRECT SUPPORT / 001</span><h2>HERE TO<br>HELP.</h2><p>For an existing order, include the order number from your PURE email and the email address you used at checkout. For documentation questions, include the product and strength.</p><a class="pure-contact-email" href="mailto:support@getpurelabs.com">support@getpurelabs.com <span aria-hidden="true">↗</span></a><div class="pure-contact-links"><a href="/track-order"><span><b>01</b><strong>Order status & tracking</strong></span><span aria-hidden="true">↗</span></a><a href="/coas"><span><b>02</b><strong>Certificates of Analysis</strong></span><span aria-hidden="true">↗</span></a><a href="/bulk-orders"><span><b>03</b><strong>Bulk orders</strong></span><span aria-hidden="true">↗</span></a></div><small class="pure-contact-motto">PURE — RESEARCH, RECONSIDERED.</small></aside><section class="pure-contact-form-card" aria-labelledby="pure-contact-form-title"><span class="pure-contact-caption">SEND A REQUEST / 002</span><h2 id="pure-contact-form-title">How can we help?</h2><p>Tell us what you need and we'll route your message to the right team.</p>${inquiryForm('contact')}</section></section><div class="ap-container pure-contact-outro"><span>EXPLORE <a href="/shop">PRODUCTS ↗</a></span><span>REVIEW <a href="/coas">DOCUMENTATION ↗</a></span></div></div>`;}
function partnerPage(){return `<div class="pure-partner-page"><section class="pure-partner-hero"><div class="ap-container pure-partner-hero-inner"><div class="pure-partner-hero-copy"><span class="pure-partner-kicker">PURE / THE PARTNER NETWORK</span><h1>PARTNER WITH<br><em>PURE.</em></h1><p>Thoughtful collaborations. Clear communication. A direct connection to our research community.</p><a class="pure-partner-hero-link" href="#pure-partner-inquiry">START A CONVERSATION <span aria-hidden="true">↗</span></a></div><span class="pure-partner-watermark" aria-hidden="true">PURE</span></div></section><section class="ap-container pure-partner-content"><div class="pure-partner-steps"><div class="pure-partner-intro"><span class="pure-partner-small">01 / HOW IT WORKS</span><h2>Simple to start.<br>Built on clarity.</h2><p>Tell us about your audience, organization, or proposed collaboration. We’ll review the details and explain the next steps.</p></div><div class="pure-partner-step-list"><article class="pure-partner-step"><b>01</b><div><h3>Introduce yourself</h3><p>Share your website, audience and proposed collaboration using the form.</p></div></article><article class="pure-partner-step"><b>02</b><div><h3>Agree on your terms</h3><p>Referral rates, attribution and payouts are confirmed individually before activation.</p></div></article><article class="pure-partner-step"><b>03</b><div><h3>Stay connected</h3><p>Manage your profile and partnership inquiries in your account.</p><a href="/account/partner">Open partner dashboard <span aria-hidden="true">↗</span></a></div></article></div></div><section class="pure-partner-form" id="pure-partner-inquiry" aria-labelledby="pure-partner-form-title"><span class="pure-partner-small">02 / GET IN TOUCH</span><h2 id="pure-partner-form-title">Start your partnership inquiry.</h2><p>Introduce your research community or business and let us know how you’d like to work together.</p>${inquiryForm('partner')}</section></section><section class="ap-container pure-partner-outro"><span>EXPLORE <a href="/shop">THE CATALOG ↗</a></span><span>NEED SUPPORT? <a href="/contact">CONTACT PURE ↗</a></span></section></div>`;}
module.exports={store:{},workspace:{contactPage,partnerPage,bulkPage}};
