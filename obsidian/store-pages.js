(() => {
  'use strict';
  if (!document.body.classList.contains('ob-product-page')) return;
  function labelPrices() {
    for (const price of document.querySelectorAll('main .ap-detail-price, main .ap-mobile-price')) {
      if (price.querySelector('[data-ob-product-currency]')) continue;
      const label = document.createElement('span');
      label.className = 'ob-product-currency';
      label.setAttribute('data-ob-product-currency', '');
      label.innerHTML = '<span data-display-currency="code">USD</span><span class="ob-product-estimate">estimate</span>';
      price.insertBefore(label, price.querySelector('.ap-fine'));
      window.AltaLocale?.refreshPrices(label);
    }
  }
  window.addEventListener('pure:storefront-view', labelPrices);
  labelPrices();
})();
