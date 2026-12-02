// Both the full cart and its drawer use the same item controls and server quote.
(() => {
  'use strict';
  const panel = document.getElementById('pure-bag-content');
  if (!panel) return;
  function render() {
    if (!window.AltaStore || !window.AltaCartNmi?.offer) return;
    if (window.AltaStore.cart.length) window.AltaCartNmi.offer(panel);
    else window.AltaStore.renderEmptyCart(panel);
  }
  window.addEventListener('alta:cart', render);
  render();
})();
