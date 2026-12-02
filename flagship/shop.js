(() => {
  'use strict';
  const shop = document.querySelector('.fs-shop');
  if (!shop) return;
  const store = window.Flagship;
  const form = shop.querySelector('form'), query = form.elements.q;
  const filters = document.getElementById('fs-filters'), extra = filters.querySelector('form');
  const choose = document.getElementById('fs-choose'), chooseForm = choose.querySelector('form');
  const wall = shop.querySelector('#fs-products'), items = [...wall.children];
  const lookup = new Map(store.catalog.map(p => [p.id,p]));
  const rank = new Map(items.map((el,i) => [el,i]));
  const params = new URLSearchParams(location.search);
  const initial = params.get('category')?.toLowerCase() || 'all';
  let category = initial === 'supplies' || initial.includes('reconstitution') ? 'supplies' : ['compounds','peptides','injectables'].includes(initial) ? 'injectables' : 'all';
  let offer = ['bogo','second-unit'].includes(params.get('offer')) ? params.get('offer') : '';
  query.value = params.get('q') || '';
  extra.elements.group.value = params.get('group') || '';
  extra.elements.sort.value = params.get('sort') || '';
  function variants(product) {
    return offer ? window.FlagshipOffers?.variants(product,offer) || [] : product.variants;
  }
  function render(sync = false) {
    const terms = store.searchTerms(query.value), group = extra.elements.group.value, sort = extra.elements.sort.value;
    const prices = new Map();
    let count = 0;
    for (const card of items) {
      const product = lookup.get(card.dataset.fsItem);
      const choices = variants(product);
      const text = [product.name,product.sku_code,product.group,...choices.map(v => v.size)].join(' ').toLowerCase();
      const variant = choices.find(v => terms.includes(v.size.toLowerCase())) || choices[0];
      prices.set(card,variant?.price ?? Infinity);
      card.hidden = !variant || Boolean(category !== 'all' && product.category !== category || group && group !== product.group || !terms.every(t => text.includes(t)));
      if (card.hidden) continue;
      count++;
      const url = '/product/' + encodeURIComponent(product.id) + '?size=' + encodeURIComponent(variant.size);
      card.querySelectorAll('a').forEach(a => {a.href = url;});
      const img = card.querySelector('img');
      const thumbnail = variant.thumb || variant.image;
      if (img.getAttribute('src') !== thumbnail) {img.src = thumbnail;img.alt = product.name + ' ' + variant.size;}
      const amount = card.querySelector('[data-usd-cents]');
      amount.dataset.usdCents = String(Math.round(variant.price * 100));
      amount.textContent = store.money(variant.price);
      const add = card.querySelector('[data-quick-add]');
      add.dataset.size = variant.size;
      add.firstElementChild.textContent = choices.length > 1 ? 'Choose size' : 'Add · ' + variant.size;
    }
    const sorted = [...items].sort((a,b) => sort === 'az' ? lookup.get(a.dataset.fsItem).name.localeCompare(lookup.get(b.dataset.fsItem).name) : sort === 'low' ? prices.get(a)-prices.get(b) : sort === 'high' ? prices.get(b)-prices.get(a) : rank.get(a)-rank.get(b));
    if (sorted.some((node,i) => wall.children[i] !== node)) wall.append(...sorted);
    const phase = window.FlagshipOffers?.phase || 'loading';
    const checking = offer && phase === 'loading';
    const unavailable = offer && phase === 'unavailable';
    shop.querySelector('#fs-product-count').textContent = checking ? 'Checking eligible strengths…' : count + ' product' + (count === 1 ? '' : 's');
    shop.querySelector('#fs-shop-empty').hidden = count !== 0 || checking;
    shop.querySelector('#fs-shop-empty h2').textContent = unavailable ? 'Current offers are unavailable' : offer ? 'No matching offer' : 'No matches';
    const title = shop.querySelector('#fs-shop-title');
    title.firstChild.textContent = offer ? (offer === 'bogo' ? 'Buy-one-get-one offers' : 'Second-unit offers') : 'The catalog';
    shop.querySelectorAll('[data-category]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.category === category)));
    if (sync) {
      const p = new URLSearchParams(location.search);
      for (const [key,value] of Object.entries({q:query.value.trim(),category:category === 'all' ? '' : category,group,sort,offer})) {
        if (value) p.set(key,value); else p.delete(key);
      }
      history.replaceState(null,'',location.pathname + (p.size ? '?' + p : ''));
    }
    window.dispatchEvent(new Event('flagship:listing'));
  }
  query.addEventListener('input',() => render(true));
  form.addEventListener('submit',e => {e.preventDefault();render(true);query.blur();});
  shop.querySelectorAll('[data-category]').forEach(b => b.addEventListener('click',() => {
    category = b.dataset.category;offer = '';render(true);
  }));
  extra.addEventListener('submit',() => render(true));
  document.querySelectorAll('[data-fs-shop-reset]').forEach(b => b.addEventListener('click',() => {
    query.value = '';category = 'all';offer = '';extra.reset();render(true);if (filters.open) filters.close();
  }));
  function add(id,size) {
    try {store.add({id,size,qty:1},{open:true});} catch(e) {store.toast(e.message);}
  }
  wall.addEventListener('click',e => {
    const button = e.target.closest('[data-quick-add]');
    if (!button) return;
    const product = lookup.get(button.dataset.quickAdd), choices = variants(product);
    if (choices.length === 1) {add(product.id,choices[0].size);return;}
    if (!choices.length) return;
    choose.dataset.product = product.id;
    choose.querySelector('h2').textContent = product.name;
    chooseForm.elements.size.replaceChildren(...choices.map(v => new Option(v.size + ' · ' + store.money(v.price),v.size)));
    chooseForm.elements.size.value = button.dataset.size || choices[0].size;
    choose.showModal();
  });
  chooseForm.addEventListener('submit',e => {
    e.preventDefault();
    const product = lookup.get(choose.dataset.product), size = chooseForm.elements.size.value;
    if (!product || !variants(product).some(v => v.size === size)) {choose.close();return;}
    add(product.id,size);
  });
  window.addEventListener('flagship:offers',() => render());
  window.addEventListener('pure:locale',() => render());
  render();
})();
