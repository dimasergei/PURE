'use strict';
function body(page) {
 return `<div class="fc-cart ${page?'fc-page':'fc-drawer'}" data-fc-root="${page?'page':'drawer'}">
  <header class="fc-head"><h${page?'1':'2'} tabindex="-1">Your cart<span data-fc-count></span></h${page?'1':'2'}>
  ${page?'<a href="/shop">Continue shopping</a>':'<button class="fc-close" type="button" data-fc-close aria-label="Close cart">×</button>'}</header>
  <div class="fc-content"><section class="fc-selection" aria-label="Cart items"><div data-fc-lines></div><div data-fc-bump></div></section>
  <section class="fc-receipt" aria-label="Order estimate" data-fc-receipt hidden>
   <h2>Order estimate</h2><div data-fc-totals></div><div class="fc-shipping"><p data-fc-benefit></p><progress data-fc-progress aria-label="Free shipping progress" value="0" max="100" hidden></progress></div>
   <details class="fc-disclosure"><summary>Promotion code</summary><form data-fc-coupon><label class="fs-sr" for="fc-code-${page?'page':'drawer'}">Promotion code</label><input id="fc-code-${page?'page':'drawer'}" name="code" maxlength="24" autocapitalize="characters" autocomplete="off" placeholder="Enter code"><button type="submit">Apply</button><button type="button" data-fc-clear hidden>Remove</button></form></details>
   <p data-fc-message aria-live="polite"></p><button type="button" class="fc-text" data-fc-retry hidden>Recalculate total</button>
   <a href="/account/login?returnTo=%2Fcheckout" class="fc-text" data-fc-partner hidden>Sign in to check your partner offer</a>
   <div data-fc-wallets hidden><a href="/checkout?wallet=apple">Apple Pay</a><a href="/checkout?wallet=google">Google Pay</a></div>
  </section></div>
  <footer class="fc-purchase" data-fc-footer hidden><div><span>Estimated total</span><strong data-fc-total>Calculating…</strong></div><a href="/checkout">Checkout</a></footer>
 </div>`;
}
module.exports={drawer:()=>body(false),cartPage:()=>'<main id="fs-cart-page">'+body(true)+'</main>'};
