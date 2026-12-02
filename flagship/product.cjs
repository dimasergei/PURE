'use strict';
const {TIERS}=require('../quantity-pricing.js');
const {free_shipping_threshold_cents:shippingMinimum}=require('../config/checkout.json');
const {esc}=require('./shell.cjs');
const images=new Map(require('../assets/products-pure/manifest.json').map(r=>[r.product_id+':'+r.size,'/'+r.file]));
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
const art=(p,v)=>v.image||images.get(p.id+':'+v.size)||'/assets/research-vials-pure.webp';
const serviceIcons={
 document:'<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6"/>',
 delivery:'<path d="M2 6h12v10H2zm12 4h4l4 5v1h-8"/> <circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
 case:'<path d="m3 8 9-5 9 5v10l-9 4-9-4zm0 0 9 5 9-5m-9 5v9"/>'
};
// The same product URL serves all strengths. Resolve a requested size as soon
// as the HTML is parsed, including when deferred application scripts are slow.
function selectInitialSize(variants){
 const size=new URLSearchParams(location.search).get('size');
 if(!size||size===variants[0].size)return;
 const v=variants.find(row=>row.size===size);
 if(!v)return;
 const root=document.currentScript.previousElementSibling;
 for(const radio of root.querySelectorAll('[name="fd-strength"]'))radio.checked=radio.value===v.size;
 for(const img of root.querySelectorAll('[data-fd-image]')){
  img.src=v.src;
  img.alt=root.querySelector('h1').textContent+' '+v.size+(img.closest('.fd-label')?', label detail':', full product view');
 }
 for(const node of root.querySelectorAll('[data-fd-list],[data-fd-total],[data-fd-dock-total]'))node.textContent=v.price;
 root.querySelector('[data-fd-strength]').textContent=v.size;
 root.querySelector('[data-fd-dock-strength]').textContent=v.size+' · 1 unit';
 root.querySelector('[data-fd-breakdown]').textContent='Per unit · '+v.price;
 for(const a of root.querySelectorAll('[data-fd-coa]')){const url=new URL(a.href);url.searchParams.set('size',v.size);a.href=url.pathname+url.search;}
}
function renderProduct({product:p,catalog=[]}) {
 const v=p.variants[0],unit=money(v.price),isSupply=p.category==='supplies';
 const sizeLabel=isSupply?'Size':'Strength',src=esc(art(p,v)),docs='/coas?product='+encodeURIComponent(p.id)+'&amp;size='+encodeURIComponent(v.size);
 const imageLabel=esc(p.name+' '+v.size);
 const related=catalog.filter(x=>x.id!==p.id&&x.group===p.group).slice(0,3);
 const bulkTiers=TIERS.filter(t=>t.bps>0).slice().reverse();
 const icon=k=>'<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+serviceIcons[k]+'</svg>';
 const facts=[
  ['document','Testing reports','Check available reports for the selected size.',docs],
  ['delivery','Tracked delivery','See delivery methods and fees at checkout.','/shipping-policy'],
  ['case','Presentation case','A fitted insert protects the vial in transit.','#fd-packaging']
 ];
 return `<article class="fd" data-fd-product="${esc(p.id)}">
  <nav class="fd-breadcrumb" aria-label="Breadcrumb"><a href="/shop">All products</a><span aria-hidden="true">/</span><span>${isSupply?'Laboratory supplies':'Research compounds'}</span></nav>
  <div class="fd-spread">
   <section class="fd-stage" aria-label="Product gallery">
    <div class="fd-gallery" tabindex="0" role="region" aria-label="${esc(p.name)} gallery">
     <figure class="fd-slide fd-vial"><div class="fd-disc" aria-hidden="true"></div><img data-fd-image src="${src}" alt="${imageLabel}, full product view" width="1081" height="1455" fetchpriority="high" decoding="async"></figure>
     <figure class="fd-slide fd-label"><img data-fd-image src="${src}" alt="${imageLabel}, label detail" width="1081" height="1455" decoding="async" loading="lazy"></figure>
     <figure class="fd-slide fd-case" id="fd-packaging"><img src="/assets/flagship/mechanism.webp" alt="Machined detail of the PURE presentation case" width="1104" height="828" loading="lazy" decoding="async"><video id="fd-packaging-film" muted playsinline loop preload="none" data-fd-film="/assets/flagship/mechanism.mp4" aria-label="Presentation case film"></video><button hidden type="button" class="fd-film-control" data-fd-film-toggle aria-controls="fd-packaging-film" aria-label="Play packaging film">Play film</button></figure>
    </div>
    <div class="fd-gallery-controls" role="group" aria-label="Choose gallery view">${['Product','Label detail','Packaging'].map((label,i)=>`<button type="button" data-fd-slide="${i}" aria-pressed="${i===0}">${label}</button>`).join('')}</div>
   </section>
   <header class="fd-heading"><p>${isSupply?'Laboratory supply':'Research compound'}</p><h1>${esc(p.name)}</h1><div class="fd-intro-price"><strong data-fd-list>${unit}</strong><span>per unit · <b data-fd-strength>${esc(v.size)}</b></span></div></header>
   <section class="fd-config" aria-labelledby="fd-order-title"><h2 class="fs-sr" id="fd-order-title">Select your order</h2>
    <fieldset class="fd-field fd-strength"><legend>${sizeLabel}</legend>
     <div>${p.variants.map((x,i)=>`<label><input type="radio" name="fd-strength" value="${esc(x.size)}" ${i===0?'checked':''}><span>${esc(x.size)}</span></label>`).join('')}</div>
    </fieldset>
    <fieldset class="fd-field fd-offers"><legend>Order size</legend>
     <div><label><input type="radio" name="fd-mode" value="1" checked><span><b>Standard</b><small>Unit price</small></span></label>
      ${bulkTiers.map(t=>`<label><input type="radio" name="fd-mode" value="${t.min}"><span><b>Bulk ${t.min}+</b><small>${t.bps/100}% off</small></span></label>`).join('')}
     </div>
    </fieldset>
    <div class="fd-quantity"><label for="fd-quantity">Quantity</label><div><button type="button" data-fd-step="-1" aria-label="Decrease quantity">−</button><input id="fd-quantity" type="number" inputmode="numeric" step="1" min="1" max="100" value="1"><button type="button" data-fd-step="1" aria-label="Increase quantity">+</button></div></div>
    <div class="fd-quote"><div><span data-fd-total-label>Item total</span><strong data-fd-total>${unit}</strong></div><p data-fd-breakdown>${unit} per unit</p><p data-fd-saving hidden></p></div>
    <button type="button" class="fd-cta" data-fd-submit><span data-fd-cta-label>Add to cart</span><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 7h14l1 14H4L5 7Zm3 0V5a4 4 0 0 1 8 0v2M9 14h6m-3-3v6"/></svg></button>
    <aside class="fo-product" data-fo-slot="product" aria-label="Current offer for your selection" hidden></aside>
    <p class="fd-bulk-note" data-fd-bulk-note hidden>Review your bulk order before checkout. Sign-in is required for bulk pricing.</p><p role="status" class="fd-status" data-fd-status></p>
    <noscript><p>Enable JavaScript to configure your order. <a href="${docs}">View testing reports</a>.</p></noscript>
   </section>
  </div>
  <section class="fd-service" aria-label="Order details">${facts.map(([key,title,copy,href])=>`<a href="${href}" ${key==='document'?'data-fd-coa':''} ${key==='case'?'data-fd-show-case':''}>${icon(key)}<div><strong>${title}</strong><span>${copy}</span></div></a>`).join('')}</section>
  <section class="fd-info"><div><h2>Product details</h2><p>${esc(p.blurb)}</p><p>Laboratory research only. Not for human or animal use.</p></div><div class="fd-faq">
   <details><summary>Which report matches my order?</summary><p>Supplier reports identify the sample that was tested. Request a matching certificate for the lot on your fulfilled order. <a data-fd-coa href="${docs}">View available reports</a></p></details>
   <details><summary>How does volume pricing work?</summary><p>Bulk quantities are counted for each product across its strengths. A bulk order earns 50% off at 10 units and 60% off at 50. Each bulk product must qualify. Bulk pricing is separate from standard-cart promotions.</p></details>
   <details><summary>When does free shipping apply?</summary><p>Standard orders qualify for free priority shipping at ${esc(money(shippingMinimum/100))} USD in eligible merchandise after discounts, before points or store credit. Delivery options and the final charge appear at checkout. <a href="/shipping-policy">Shipping policy</a></p></details>
  </div></section>
  ${related.length?`<section class="fd-related"><header><h2>In the same collection</h2><a href="/shop">Shop all</a></header><div>${related.map(x=>`<a class="fd-related-item" href="/product/${encodeURIComponent(x.id)}?size=${encodeURIComponent(x.variants[0].size)}"><img alt="" width="65" height="76" src="${esc(art(x,x.variants[0]))}" loading="lazy"><div><strong>${esc(x.name)}</strong><span>${esc(x.variants[0].size)} · <span data-fd-related-price="${x.variants[0].price}">${esc(money(x.variants[0].price))}</span></span></div></a>`).join('')}</div></section>`:''}
  <aside class="fd-dock" aria-label="Current selection"><a href="#fd-order-title" data-fd-edit><span data-fd-dock-strength>${esc(v.size)} · 1 unit</span><strong data-fd-dock-total>${unit}</strong></a><button type="button" class="fd-cta" data-fd-submit><span data-fd-cta-label>Add to cart</span></button></aside>
 </article>${p.variants.length>1?`<script>(${selectInitialSize.toString()})(${JSON.stringify(p.variants.map(x=>({size:x.size,src:art(p,x),price:money(x.price)}))).replace(/</g,'\\u003c')})</script>`:''}`;
}
module.exports={renderProduct};
