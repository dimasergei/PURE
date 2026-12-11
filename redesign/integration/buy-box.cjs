'use strict';

const {site} = require('../../config/site.ts');
const {storefrontStock,stockText} = require('../../lib/product-availability.cjs');
const {publicPriceMarkup} = require('../../lib/public-price-markup.cjs');
const quantity = require('../../quantity-pricing.js');
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function breadcrumbs(document, route) {
  const main=document.querySelector('main');
  if (!main || !/^\/(?:shop(?:\/|$)|collections\/|(?:ca\/)?product\/)/.test(route)) return;
  const title=main.querySelector('h1')?.textContent.trim();
  if (!title) return;
  let nav=main.querySelector('nav[aria-label*="breadcrumb" i],.breadcrumbs,.merch-crumbs,.pure-collection-breadcrumb,.ed-crumbs');
  if(!nav) {
    nav=document.createElement('nav');
    nav.className='breadcrumbs';
    main.prepend(nav);
  }
  if(nav.localName!=='nav')nav.setAttribute('role','navigation');
  nav.setAttribute('aria-label','Breadcrumb');
  const separator='<span aria-hidden="true">/</span>';
  if(!nav.querySelector('[aria-current="page"]')) {
    nav.innerHTML='<a href="/">Home</a>'+separator+(route==='/shop'?'':'<a href="/shop">Shop</a>'+separator)+'<span aria-current="page">'+escape(title)+'</span>';
  } else if(!nav.querySelector('a[href="/"]')) {
    nav.insertAdjacentHTML('afterbegin','<a href="/">Home</a>'+separator);
  }
  if (route.startsWith('/shop/') && !nav.querySelector('a[href="/shop"]')) {
    nav.querySelector('[aria-current="page"]').insertAdjacentHTML('beforebegin','<a href="/shop">Shop</a>'+separator);
  }
}

function sizePicker(document,detail,product) {
  const picker=detail.querySelector('.size-picker');
  const select=detail.querySelector('#detail-size');
  if (!picker || !select) return;
  const fieldset=document.createElement('fieldset');
  fieldset.hidden=true;
  fieldset.className='size-picker pure-size-options';
  fieldset.innerHTML='<legend>Size</legend>';
  for(const variant of product.variants){
    const {stock}=storefrontStock(product.id,variant);
    const blocked=!!stock && stock!=='in_stock';
    const option=Array.from(select.options).find(item=>item.value===variant.size);
    if(option)option.disabled=blocked;
    const gallery=Array.from(detail.querySelectorAll('[data-gallery-choice]')).find(item=>item.dataset.galleryChoice===variant.size);
    if(gallery)gallery.disabled=blocked;
    const group=document.createElement('div');
    const label=document.createElement('label');
    const radio=document.createElement('input');
    radio.type='radio';radio.name='pure-buy-size';radio.value=variant.size;
    radio.dataset.sizeChoice=variant.size;
    radio.defaultChecked=select.value===variant.size;radio.disabled=blocked;
    const text=document.createElement('span');
    text.textContent=variant.size+(blocked?' · '+stockText(stock):'');
    label.append(radio,text);group.append(label);
    if(blocked){
      const link=document.createElement('a');
      link.href='mailto:'+site.support.email+'?subject='+encodeURIComponent('Notify me when available — '+product.name+' '+variant.size);
      link.setAttribute('aria-label','Notify me about '+product.name+' '+variant.size+' by email');
      link.textContent='Notify me by email';
      group.append(link);
    }
    fieldset.append(group);
  }
  picker.replaceWith(fieldset);
}

function relatedProducts(document,detail,context,route) {
  const payload=document.getElementById('pure-commerce-data');
  if(!payload)return;
  const data=JSON.parse(payload.textContent);
  if(!Array.isArray(data.products))throw Error('Product page requires inline order records.');
  const cad=route.startsWith('/ca/');
  const cards=[];
  for(const id of ['bac-3','bpc-tb-500','tb-500']){
    const product=context.byId.get(id);
    if(!product)continue;
    const v=product.variants[0], cents=Math.round(v.price*100);
    const stock=storefrontStock(id,v);
    const path=(cad?'/ca':'')+'/product/'+id;
    if(!data.products.some(row=>row.id===id)){
      data.products.push({id,name:product.name,group:product.group,variants:product.variants.map(variant=>({
        size:variant.size,usdCents:Math.round(variant.price*100),...storefrontStock(id,variant)
      }))});
    }
    const name=escape(product.name),size=escape(v.size);
    cards.push('<li data-shop-card="'+id+'" data-pure-size="'+size+'" class="pure-pair">'+
      '<div class="product-body"><h3><a href="'+path+'">'+name+'</a></h3>'+
      '<small>'+size+' · <span class="card-money">'+publicPriceMarkup(cents,{currency:cad?'CAD':'USD'})+'</span> <span data-pure-currency-label>'+(cad?'CAD':'USD')+'</span></small></div>'+
      (stock.stock==='in_stock'?'<button type="button" data-quick-add disabled aria-label="Add '+name+' '+size+' to cart">Add</button>':'<span class="card-stock">'+escape(stockText(stock.stock))+'</span>')+
      '<p class="card-feedback" role="status" hidden></p></li>');
  }
  if(!cards.length)return;
  payload.textContent=JSON.stringify(data).replaceAll('<','\\u003c');
  detail.insertAdjacentHTML('afterend','<section class="pure-pairs" aria-labelledby="pure-pair-title"><h2 id="pure-pair-title">Related catalog items</h2><ul>'+cards.join('')+'</ul></section>');
  for(const id of ['bac-3','bpc-tb-500','tb-500'])document.querySelector('.shop-related [data-shop-card="'+id+'"]')?.remove();
}

function enhanceCommerce(document, route, context) {
  breadcrumbs(document,route);
  const detail=document.querySelector('[data-detail-product]');
  if(!detail || detail.hasAttribute('data-buy-box'))return;
  const product=context.byId.get(detail.dataset.detailProduct);
  if(!product)throw Error('Missing product '+route);
  detail.dataset.buyBox='';
  sizePicker(document,detail,product);
  const bulk=detail.querySelector('[data-detail-bulk]');
  const volume=bulk?.querySelector('[data-volume-link]');
  if(volume){
    const tiers=[10,50].map(n=>'<span><strong>'+n+'+</strong> '+quantity.bulkRate(n)/100+'% off</span>').join('');
    bulk.insertAdjacentHTML('afterbegin','<div class="pure-volume-preview"><a data-volume-link href="'+escape(volume.getAttribute('href'))+'">Volume pricing →</a>'+tiers+'<small>Per compound, off bulk list prices in the builder.</small></div>');
    const summary=bulk.querySelector('summary');
    if(summary)summary.textContent='See estimated unit prices';
  }
  const icons={
    '/payment-options':'M3 5h18v14H3z M3 10h18 M7 15h4',
    '/shipping-policy':'M2 5h12v11H2z M14 9h4l4 4v3h-8 M4 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M16 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    '/coas':'M5 2h10l4 4v16H5z M9 13l2 2 5-5'
  };
  for(const link of detail.querySelectorAll('.purchase-facts a')){
    const path=(link.getAttribute('href')||'').split('?')[0],icon=icons[path];
    if(!icon)continue;
    link.querySelectorAll(':scope > span[aria-hidden]').forEach(span=>span.remove());
    link.classList.add('pure-buy-assurance');
    link.insertAdjacentHTML('afterbegin','<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="'+icon+'"/></svg>');
  }
  if(product.id==='bpc-157'&&!detail.classList.contains('pure-minimal-detail'))relatedProducts(document,detail,context,route);
}

module.exports={enhanceCommerce};
