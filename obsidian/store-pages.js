(() => {
  'use strict';
  if (!document.body.classList.contains('ob-product-page')) return;
  function finishProductPage() {
    const bar = document.querySelector('main .ap-mobile-purchase');
    const controls = bar?.querySelector('.ap-mobile-controls');
    const add = controls?.querySelector('[data-action="detail-add"]');
    const quantity = document.querySelector('.nl-purchase .ap-quantity');
    if (add && quantity && !controls.querySelector('#ap-mobile-quantity')) {
      const mobileQuantity = quantity.cloneNode(true);
      mobileQuantity.querySelector('input').id = 'ap-mobile-quantity';
      controls.replaceChildren(mobileQuantity, add);
      bar.replaceChildren(controls);
    }
    for (const price of document.querySelectorAll('main .ap-detail-price')) {
      if (price.querySelector('[data-ob-product-currency]')) continue;
      const label = document.createElement('span');
      label.className = 'ob-product-currency';
      label.setAttribute('data-ob-product-currency', '');
      label.innerHTML = '<span data-display-currency="code">USD</span><span class="ob-product-estimate">estimate</span>';
      price.insertBefore(label, price.querySelector('.ap-fine'));
      window.AltaLocale?.refreshPrices(label);
    }
  }
  function syncMobileQuantity() {
    const primary = document.getElementById('ap-detail-quantity');
    const mobile = document.getElementById('ap-mobile-quantity');
    if (primary && mobile && mobile.value !== primary.value) mobile.value = primary.value;
  }
  document.addEventListener('input', event => {
    if (event.target.id === 'ap-detail-quantity') syncMobileQuantity();
    if (event.target.id === 'ap-mobile-quantity') {
      const primary = document.getElementById('ap-detail-quantity');
      primary.value = event.target.value;
      primary.dispatchEvent(new Event('input', {bubbles:true}));
    }
  });
  document.addEventListener('click', event => {
    if (event.target.closest('[data-action="detail-quantity"]')) syncMobileQuantity();
  });
  window.addEventListener('pure:storefront-view', finishProductPage);
  finishProductPage();
})();
