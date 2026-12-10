/* Bulk-list ordering, documentation, and account workspaces. */
(() => {
 'use strict';
 function renderCoaShell(catalog,params=new URLSearchParams()){
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const selectedProduct=catalog.find(p=>p.id===params.get('product'))?.id||'',selectedSize=params.get('size')||'';
  return `<div class="pure-coa-page"><section class="ap-coa-hero"><div class="ap-container ap-coa-hero-inner"><div class="pure-coa-hero-copy"><span class="ap-eyebrow">PURE / CERTIFICATES OF ANALYSIS</span><h1>FIND YOUR PRODUCT<br><em>DOCUMENTATION.</em></h1><p>Search original reports by compound, strength, laboratory, lot or report ID. <a href="/research-documentation">Read the laboratory documentation guides</a>.</p></div><div class="pure-coa-hero-art" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><g fill="currentColor" transform="matrix(1 0 -0.3333333333 1 10.6666666667 7)"><rect x="0" y="4" width="4" height="10"/><rect x="6" y="0" width="4" height="18"/><rect x="12" y="2" width="4" height="14"/></g></svg><span class="pure-wordmark">PURE</span></div></div></section><section class="ap-container ap-coa-library" id="coa-library" aria-label="Search certificates of analysis"><div class="ap-coa-search-panel"><label class="ap-coa-search-label" for="ap-coa-query">Search COAs</label><div class="ap-coa-search-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input class="ap-input" id="ap-coa-query" type="search" maxlength="120" value="${esc(params.get('q')||'')}" placeholder="Product, strength, laboratory, lot or report ID" autocomplete="off" aria-controls="ap-supplier-references"></div><div class="ap-coa-controls"><label for="ap-coa-product">Product<select class="ap-input" id="ap-coa-product" aria-controls="ap-supplier-references"><option value="">All products</option>${[...catalog].sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.id)}" ${p.id===selectedProduct?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><label for="ap-coa-size">Strength<select class="ap-input" id="ap-coa-size" data-initial-size="${esc(selectedSize)}" aria-controls="ap-supplier-references"><option value="">All strengths</option></select></label><label for="ap-coa-lab">Laboratory<select class="ap-input" id="ap-coa-lab" aria-controls="ap-supplier-references"><option value="">All laboratories</option></select></label><button id="ap-coa-reset" class="ap-button ap-button-secondary" type="button">Clear filters</button></div></div><div class="ap-coa-results-heading"><p id="ap-coa-count" role="status" aria-live="polite" aria-atomic="true">Loading COA reports…</p><a class="ap-text-link" href="/contact">Request a lot-specific COA ↗</a></div><div id="ap-supplier-references" aria-busy="true"></div></section></div>`;
 }
 if(typeof module==='object'&&module.exports){module.exports={renderCoaShell};return;}
 const A=window.AltaStore;if(!A)return;
 let contactPage,partnerPage;
 const {$,$$,esc,t,money,product,image,heading,bulkAmounts,bulkMoney}=A;
 const priceMarkup=(value,options={})=>A.priceMarkup?A.priceMarkup(value,options):esc(money(value));
 const bulkCatalog=A.catalog.filter(p=>!/\bneedles?\b/i.test(p.name));
 const isVolumeRoute = path => path === '/volume-pricing' || path === '/bulk-orders';
 const bulkKey='ap-bulk-draft-v2';
 let bulk=A.normalizeLines(A.read(bulkKey,[]),{bulk:true}).filter(x=>bulkCatalog.some(p=>p.id===x.id));
 let bulkQuery='',bulkGroup='All',initialized=false,linkedVariant;
 const bulkSizeKey='ap-bulk-size-selections-v2';let bulkSizes=A.read(bulkSizeKey,{});if(!bulkSizes||typeof bulkSizes!=='object'||Array.isArray(bulkSizes))bulkSizes={};
 let authPromise;
 function supplierReferences(){
  const root=$('#ap-supplier-references');if(!root)return;
  if(window.AltaSupplierCoas)return window.AltaSupplierCoas.render(root,A.catalog);
  if(!root.hasAttribute('data-static-coa-count'))root.textContent='COA report viewer is unavailable. Please reload the page.';
 }
 function coaPage(){return renderCoaShell(A.catalog,new URLSearchParams(location.search));}

 const simpleLines=lines=>lines.map(({id,size,qty})=>({id,size,qty}));
 const total=lines=>lines.reduce((n,x)=>n+x.qty*x.price,0);
 function empty(title,body,href,label){return `<div class="ap-empty"><h3>${esc(title)}</h3><p>${esc(body)}</p>${href?`<a class="ap-button ap-button-secondary" href="${href}">${esc(label)} ↗</a>`:''}</div>`;}
 async function authClient(){if(!authPromise)authPromise=(async()=>{if(!window.supabase?.createClient)throw Error('Account service unavailable.');const response=await fetch('/api/customer-config',{cache:'no-store'});if(!response.ok)throw Error('Account service unavailable.');const config=await response.json();return window.supabase.createClient(config.supabaseUrl,config.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});})();return authPromise;}
 function inquiryForm(type){return '<form class="ap-inquiry-form" data-inquiry-type="'+esc(type)+'"><div class="ap-form-grid"><label>Name<input name="name" autocomplete="name" required maxlength="120"></label><label>Email<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label>Organization<input name="organization" autocomplete="organization" maxlength="160"></label><label>Country<input name="country" autocomplete="country-name" maxlength="100"></label><label class="ap-form-wide">Topic<input name="topic" value="'+(type==='bulk'?'Bulk order quote':'General inquiry')+'" maxlength="160"></label><label class="ap-form-wide">Message<textarea name="message" required maxlength="5000" rows="5"></textarea></label><label class="ap-honeypot" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><label class="ap-form-consent"><input type="checkbox" name="consent" required> PURE may use these details to respond to my inquiry.</label></div><button class="ap-button" type="submit">Send inquiry →</button><p class="ap-form-status" role="status" aria-live="polite"></p></form>';}
 function bulkPage(){return heading('Bulk orders','Build a bigger order.<br>Keep the details simple.','Choose quantities across exact product sizes. Review a bulk-list estimate, export your list, or send a bulk quote request to the team.')+`<div class="ap-container ap-workspace-layout"><div><div class="ap-toolbar"><label class="ap-sr" for="ap-bulk-query">Search products or sizes</label><input id="ap-bulk-query" type="search" maxlength="120" value="${esc(bulkQuery)}" placeholder="Search products, sizes, or categories"></div><p class="ap-result-count">${A.catalog.reduce((n,p)=>n+p.variants.length,0)} exact product/size combinations · quantities stay saved on this device</p><div class="ap-bulk-table-wrap"><table class="ap-bulk-table"><thead><tr><th>Compound</th><th>Size</th><th>Bulk list price</th><th>Qty</th><th>Line total</th></tr></thead><tbody id="ap-bulk-rows"></tbody></table></div><section id="ap-bulk-inquiry" class="ap-panel" hidden style="margin-top:25px"><span class="ap-eyebrow">SEND YOUR SELECTIONS</span><h2>Request a bulk quote.</h2><p class="ap-fine">The selected products and quantities will be sent with your inquiry. Submission does not place an order.</p>${inquiryForm('bulk')}</section></div><aside class="ap-summary"><span class="ap-eyebrow">YOUR BULK REQUEST</span><h2>Every size.<br>Every quantity.</h2><div id="ap-bulk-summary"></div></aside></div>`;}
 function bulkUnits(id){return bulk.filter(x=>x.id===id).reduce((n,x)=>n+x.qty,0);}
 function bulkPriceInfo(price,units,qty){
  const minimum=10;
  // Preview a minimum order until this strength has a qualifying line.
  const count=units>=minimum&&qty ? qty : minimum;
  const {unitCents,netCents,discountCents}=bulkAmounts(price,count,Math.max(units,minimum));
  return `<strong>${bulkMoney(netCents,{divisor:count})}<small> / unit</small></strong>${discountCents?`<del aria-label="Bulk list price">${bulkMoney(unitCents)}</del>`:''}`;
 }
 function bulkImageBadge(units){
  const rate=window.PureQuantityPricing?.bulkRate(units)||0;
  return rate?rate/100+'% off bulk list':'';
 }
 function tierProgress(units){
  if(units>=50)return '60% off bulk list applied';
  if(units>=10)return '50% off bulk list applied. Add '+(50-units)+' more for 60% off bulk list.';
  if(units)return 'Add '+(10-units)+' more to reach the 10-unit minimum.';
  return '50% off bulk list from 10 units';
 }
 function bulkUpdateCard(id){
  const card=$$('[data-bulk-product]').find(x=>x.dataset.bulkProduct===id);if(!card)return;
  const input=card.querySelector('[data-bulk-id]'),size=input.dataset.bulkSize;
  const qty=bulk.find(x=>x.id===id&&x.size===size)?.qty||0,units=bulkUnits(id);
  for(const row of card.querySelectorAll('[data-action="bulk-size"]')){
   const variant=product(id).variants.find(x=>x.size===row.dataset.size);
   const quantity=bulk.find(x=>x.id===id&&x.size===variant.size)?.qty;
   row.querySelector('.nl-bulk-prices').innerHTML=bulkPriceInfo(variant.bulk_price??variant.price,units,quantity);
  }
  const badge=card.querySelector('[data-bulk-photo-discount]');
  badge.textContent=bulkImageBadge(units);
  badge.hidden=!badge.textContent;
  card.dataset.selected=String(qty>0);
  input.value=qty;
  card.querySelectorAll('[data-action="bulk-qty"]').forEach(button=>{button.disabled=Number(button.dataset.delta)<0?qty<=0:qty>=100;});
 }
 function setBulkQuantity(id,size,value){const p=product(id),v=p?.variants.find(x=>x.size===size),qty=Math.max(0,Math.min(100,Math.trunc(Number(value)||0)));if(!p||!v)return;bulk=bulk.filter(x=>!(x.id===id&&x.size===size));if(qty)bulk=A.normalizeLines([...bulk,{id,size,qty}],{bulk:true});A.write(bulkKey,simpleLines(bulk));bulkUpdateCard(id);bulkSummary();}
 function bulkResults(){
  const root=$('#ap-bulk-rows');if(!root)return;
  const list=bulkCatalog.filter(p=>(bulkGroup==='All'||A.categoryOf(p)===bulkGroup)&&(p.name+' '+p.group+' '+A.categoryOf(p)).toLowerCase().includes(bulkQuery.toLowerCase()));
  root.innerHTML=list.map(bulkCard).join('')||empty('No matching products','Try a different name or category.');
 }
 function bulkCard(p){
   const existing=bulk.filter(x=>x.id===p.id);
   const saved=bulkSizes[p.id],hint=linkedVariant?.id===p.id?linkedVariant.size:undefined;
   const size=(p.variants.some(x=>x.size===saved)?saved:existing[0]?.size)||hint;
   const v=p.variants.find(x=>x.size===size)||p.variants[0],qty=existing.find(x=>x.size===v.size)?.qty||0,units=bulkUnits(p.id);
   const variants=p.variants.slice().sort((a,b)=>(parseFloat(a.size)-parseFloat(b.size))||a.size.localeCompare(b.size));
   const badge=bulkImageBadge(units);
   return `<article class="nl-bulk-product" data-bulk-product="${esc(p.id)}" data-selected="${qty>0}">
    <a class="nl-bulk-image" href="/product/${encodeURIComponent(p.id)}?size=${encodeURIComponent(v.size)}"><img src="${esc(image(p,v.size))}" alt="${esc(p.name+' '+v.size)}" loading="lazy"><span class="nl-bulk-photo-discount" data-bulk-photo-discount ${badge?'':'hidden'}>${badge}</span></a>
    <div class="nl-bulk-product-body"><h3><a href="/product/${encodeURIComponent(p.id)}?size=${encodeURIComponent(v.size)}">${esc(p.name)}</a></h3><span class="ap-eyebrow">${esc(p.group)}</span>
    <div class="nl-bulk-sizes" role="group" aria-label="Choose a strength for ${esc(p.name)}">${variants.map(x=>`<button type="button" data-action="bulk-size" data-id="${esc(p.id)}" data-size="${esc(x.size)}" aria-pressed="${x.size===v.size}"><span>${esc(x.size)}</span><span class="nl-bulk-prices">${bulkPriceInfo(x.bulk_price??x.price,units,existing.find(line=>line.size===x.size)?.qty)}</span></button>`).join('')}</div>
    <div class="nl-bulk-product-foot"><div class="nl-bulk-quantity-controls">${quantityControls(p.id,v.size,qty,p.name,true)}</div></div></article>`;
 }
 function quantityControls(id,size,qty,name,addTen=false){
  return `<button type="button" class="nl-bulk-qty-step" data-action="bulk-qty" data-id="${esc(id)}" data-size="${esc(size)}" data-delta="-1" aria-label="Decrease ${esc(name+' '+size)}" ${qty<=0?'disabled':''}>−</button>
   <input type="number" min="0" max="100" step="1" value="${qty}" data-bulk-id="${esc(id)}" data-bulk-size="${esc(size)}" aria-label="Quantity for ${esc(name+' '+size)}">
   <button type="button" class="nl-bulk-qty-step" data-action="bulk-qty" data-id="${esc(id)}" data-size="${esc(size)}" data-delta="1" aria-label="Increase ${esc(name+' '+size)}" ${qty>=100?'disabled':''}>+</button>
   ${addTen?`<button type="button" class="nl-bulk-plus-ten" data-action="bulk-qty" data-id="${esc(id)}" data-size="${esc(size)}" data-delta="10" aria-label="Add 10 units of ${esc(name+' '+size)}" ${qty>=100?'disabled':''}><span class="nl-bulk-add-label">+ Add 10 units</span><span class="nl-bulk-short-label">+10</span></button>`:`<button type="button" class="nl-bulk-menu-remove" data-action="bulk-qty" data-id="${esc(id)}" data-size="${esc(size)}" data-delta="-100" aria-label="Remove ${esc(name+' '+size)}">×</button>`}`;
 }
 function bulkSummary(){
  const root=$('#ap-bulk-summary');if(!root)return;
  const priced=bulk.map(x=>({...x,...bulkAmounts(x.price,x.qty,bulkUnits(x.id))}));
  const units=bulk.reduce((n,x)=>n+x.qty,0),subtotal=priced.reduce((n,x)=>n+x.grossCents,0),
   canCheckout=units>0&&bulk.every(x=>bulkUnits(x.id)>=10),
   tierSavingsCents=priced.reduce((n,x)=>n+x.discountCents,0),
   tierNet=subtotal-tierSavingsCents,ids=[...new Set(bulk.map(x=>x.id))];
  const rates=new Set(ids.map(id=>window.PureQuantityPricing?.bulkRate(bulkUnits(id))||0));
  for(const badge of $$('[data-bulk-threshold]')){
   const active=rates.has(Number(badge.dataset.bulkThreshold)===10?5000:6000);
   badge.dataset.tierActive=String(active);
  }
  const focused=root.contains(document.activeElement)?document.activeElement:null;
  const listScroll=root.querySelector('.nl-bulk-summary-scroll')?.scrollTop||0;
  const barTitle=$('[data-bulk-bar-total]'),barDetail=$('[data-bulk-bar-detail]');
  if(barTitle)barTitle.innerHTML=units?`${units} ${units===1?'unit':'units'} · ${bulkMoney(tierNet)}`:'Bulk order';
  if(barDetail)barDetail.innerHTML=units?(tierSavingsCents?`You save ${bulkMoney(tierSavingsCents)} · View order`:'View order'):'10+ units per product · up to 60% off bulk list';
  root.dataset.empty=String(units===0);
  const bulkList=bulkMoney(subtotal);
  const savings=tierSavingsCents>0?`<div class="nl-bulk-tier-savings"><span>Bulk savings</span><strong>−${bulkMoney(tierSavingsCents)}</strong></div>`:'';
  const shipping=canCheckout?'<div class="nl-bulk-included-shipping"><span>Carrier shipping</span><strong>Calculated at checkout</strong></div>':'';
  const selection=ids.length?ids.map(id=>{
   const p=product(id),lines=priced.filter(x=>x.id===id),count=bulkUnits(id);
   const rate=window.PureQuantityPricing?.bulkRate(count)||0;
   const lineItems=lines.map((x,index)=>{
    const gross=x.grossCents,saved=x.discountCents,net=x.netCents;
    return `<div class="nl-bulk-menu-line">
      <div class="nl-bulk-menu-controls">
       <span class="nl-bulk-menu-variant">${esc(x.size)} · ${bulkMoney(net,{divisor:x.qty})}/unit</span>
       <div class="nl-bulk-quantity-controls">${quantityControls(x.id,x.size,x.qty,x.name)}</div>
      </div>
      <div class="nl-bulk-menu-line-footer">
       ${index===lines.length-1?`<small class="nl-bulk-progress">${tierProgress(count)}</small>`:''}
       <div class="nl-bulk-menu-line-price"><strong>${bulkMoney(net)}</strong>${saved?`<del>${bulkMoney(gross)}</del>`:''}</div>
      </div>
     </div>`;
   }).join('');
   return `<section class="nl-bulk-menu-product" data-tier-qualified="${rate>0}"><header class="nl-bulk-menu-product-head"><img src="${esc(image(p,lines[0].size))}" alt=""><span><strong>${esc(p.name)}</strong><small>${count} ${count===1?'unit':'units'}</small></span>${rate?`<b class="nl-bulk-rate-badge">${rate/100}% off bulk list</b>`:''}</header>${lineItems}</section>`;
  }).join(''):'<div class="nl-bulk-menu-empty">Select product quantities for your order.</div>';
  root.innerHTML=`<div class="nl-bulk-summary-heading"><h2>Your bulk order</h2><span class="nl-bulk-total-units">${units} units</span></div>
   ${units?'':'<button type="button" class="ap-button nl-bulk-add-products" data-action="bulk-add-products">ADD PRODUCTS</button>'}
   <div class="nl-bulk-summary-scroll" aria-label="Selected products">${selection}</div>
   <div class="nl-bulk-totals"><div class="nl-bulk-estimate-total"><span>Bulk list subtotal</span><strong>${tierSavingsCents>0?`<del>${bulkList}</del>`:bulkList}</strong></div>${savings}${shipping}${tierSavingsCents>0?`<div class="nl-bulk-net"><span>Merchandise total (<span data-display-currency="code">${esc(window.AltaLocale?.effectiveCurrency||'USD')}</span>)</span><strong>${bulkMoney(tierNet)}</strong></div>`:''}</div>
   ${units?`<div class="nl-bulk-tier-key"><span data-tier-active="${rates.has(5000)}">10+ units · 50%</span><span data-tier-active="${rates.has(6000)}">50+ units · 60%</span><p class="nl-bulk-tier-help">Discounts apply to the bulk list price per compound. Combine strengths of the same compound to meet the minimum for either tier.</p></div>`:''}
   <button class="ap-button" data-action="bulk-checkout" ${canCheckout?'':'disabled'}>Checkout · ${bulkMoney(tierNet)}</button>`;
  const scroll=root.querySelector('.nl-bulk-summary-scroll');
  if(scroll)scroll.scrollTop=listScroll;
  if(focused){
   const data=focused.dataset;
   const replacement=[...root.querySelectorAll('button,input')].find(el=>el.tagName===focused.tagName&&
    ['action','id','size','delta','bulkId','bulkSize'].every(key=>el.dataset[key]===data[key])&&!el.disabled);
   (replacement||$('#nl-bulk-sheet[open] .nl-bulk-close'))?.focus({preventScroll:true});
  }
 }
 function trackOrder(){
  return `<div class="pure-track-page">
   <header class="pure-track-intro">
    <h1>Track Your Order</h1>
    <p>Enter your order details below to get the latest shipment update by email.</p>
   </header>
   <form method="post" class="pure-track-form" id="ap-track-order-form" aria-label="Request an order update">
    <p class="pure-track-instructions">Enter your order ID and the email you used at checkout. We send status and carrier tracking details to the checkout address.</p>
    <label>Order ID<input name="order_number" type="text" required minlength="4" maxlength="40" pattern="[A-Za-z0-9\\-]{4,40}" autocapitalize="characters" spellcheck="false" autocomplete="off" placeholder="Found in your order confirmation"></label>
    <label>Billing email<input name="email" type="email" required maxlength="254" autocomplete="email" placeholder="Email you used during checkout"></label>
    <button type="submit">Track</button>
    <p class="pure-track-status" role="status" aria-live="polite" aria-atomic="true"></p>
   </form>
   <ul class="pure-track-help" aria-label="Order tracking help">
    <li>
     <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>
     <div><h2>Check your email</h2><p>Your order ID is in your confirmation email. You can also <a href="/account/purchases">view orders in your account</a>.</p></div>
    </li>
    <li>
     <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 2 8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5z"/><path d="m8 12 3 3 5-6"/></svg>
     <div><h2>Shipment protection</h2><p>Added protection at checkout? <a href="/shipping-protection.html">See coverage and claims</a> for loss or damage in transit.</p></div>
    </li>
    <li>
     <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4z"/></svg>
     <div><h2>Need help?</h2><p>Email <a href="mailto:support@getpurelabs.com">support@getpurelabs.com</a> or <a href="/contact">contact support</a>.</p></div>
    </li>
   </ul>
  </div>`;
 }
 async function requestTracking(form){
  if(!form.reportValidity())return;
  const values=new FormData(form),submit=$('button[type="submit"]',form),status=$('[role="status"]',form);
  if(submit.disabled)return;
  submit.disabled=true;
  status.textContent='Requesting an order update…';
  try{
   const response=await fetch('/api/customer-config?track_order=request',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({order_number:values.get('order_number'),email:values.get('email')})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Tracking is temporarily unavailable. Please contact support.');
   status.textContent=result.message;
   form.reset();
  }catch(error){status.textContent=error.message||'Tracking is temporarily unavailable. Please contact support.';}
  finally{submit.disabled=false;}
 }
 function render(path,root){
  if(!root)return;
  const pageFallback=(title,copy,href,label)=>()=>'<div class="pure-simple-page">'+heading('PURE',title,copy)+'<section class="ap-container ap-section"><a class="ap-button ap-button-secondary" href="'+href+'">'+label+' →</a></section></div>';
  const routes={
   '/bulk-orders':bulkPage,'/volume-pricing':bulkPage,
   '/rewards':pageFallback('Points & Credit','Sign in to view your issued points and store credit.','/account#rewards-and-credit','View your balance'),
   '/coas':coaPage,
   '/contact':contactPage,'/partner-program':partnerPage,
   '/about':pageFallback('About PURE','Research compounds and product documentation for laboratory teams.','/shop','Explore the catalog'),
   '/track-order':trackOrder
  };
  if(isVolumeRoute(path)&&!initialized){
   initialized=true;
   const params=new URLSearchParams(location.search),p=bulkCatalog.find(item=>item.id===params.get('product'));
   if(p){
    bulkQuery=p.name;
    const variant=p.variants.find(item=>item.size===params.get('size'));
    if(variant)linkedVariant={id:p.id,size:variant.size};
   }
  }
  const reference=root.querySelector('[data-workspace-reference]');
  const staticCoas=path==='/coas'&&root.querySelector('[data-coa-static]');
  const renderPage=routes[path];
  if(!staticCoas)root.innerHTML=renderPage?renderPage():heading('PURE','This page could not be found.','Explore the current catalog.');
  if(reference&&!reference.isConnected)root.append(reference);
  if(staticCoas){
   const params=new URLSearchParams(location.search),selected=product(params.get('product'))?.id||'';
   const productSelect=$('#ap-coa-product');if(productSelect)productSelect.value=selected;
   const sizeSelect=$('#ap-coa-size');if(sizeSelect)sizeSelect.dataset.initialSize=params.get('size')||'';
   const query=$('#ap-coa-query');if(query)query.value=params.get('q')||'';
  }
  if(isVolumeRoute(path)){
   bulkResults();bulkSummary();
   const sheet=$('#nl-bulk-sheet'),bar=$('[data-action="bulk-open-summary"]'),layout=$('#ap-bulk-catalog');
   if(sheet&&bar&&layout){
    const home=$('.nl-bulk-summary',layout);
    const restore=()=>{if(home.parentNode===sheet)layout.append(home);bar.setAttribute('aria-expanded','false');};
    sheet.addEventListener('close',restore);
    sheet.addEventListener('click',event=>{if(event.target===sheet)sheet.close();});
    bar.addEventListener('click',()=>{if(sheet.open)return;sheet.append(home);sheet.showModal();bar.setAttribute('aria-expanded','true');});
   }
  }
  if(path==='/coas')supplierReferences();
  if(!document.querySelector('link[rel=canonical]'))document.title=({'/bulk-orders':'Volume Pricing','/volume-pricing':'Volume Pricing','/rewards':'Points & Credit','/coas':'COA Library','/contact':'Contact','/about':'About','/partner-program':'Partner Program','/track-order':'Track Your Order'}[path]||'PURE')+' | PURE';
 }
 async function renderAccountPanel(path,root,auth,user){await window.AltaLocale?.countryReady;root.innerHTML='<p class="ap-muted">Loading your workspace…</p>';let fresh=user;try{const result=await auth.auth.getUser();if(result.data?.user)fresh=result.data.user;}catch{}const commerce=fresh.app_metadata?.alta_commerce;const data=commerce&&typeof commerce==='object'?commerce:{};
  if(path==='/account/points'||path==='/account/store-credit'){const isPoints=path.endsWith('points'),record=isPoints?data.rewards:data.store_credit;const value=isPoints?record?.points:record?.balance_cents;const valid=Number.isSafeInteger(value)&&value>=0;root.innerHTML=`<div class="ap-panel"><span class="ap-eyebrow">${isPoints?'REWARD POINTS':'ISSUED STORE CREDIT'}</span><div class="ap-plan-price">${valid?(isPoints?String(value):new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100)+' USD'):'—'}</div><p>${valid?(window.AltaLocale?.country==='US'?'Your existing balance can be applied at eligible checkouts.':'Your existing balance stays on your account. It is currently unavailable for checkout in your location.'):'No issued '+(isPoints?'rewards':'store-credit')+' record is available for your account. A missing record is not displayed as an earned balance.'}</p></div><div class="ap-panel" style="margin-top:20px"><h3>Activity</h3>${Array.isArray(record?.events)&&record.events.length?record.events.slice(0,50).map(e=>`<p>${esc(typeof e.description==='string'?e.description:'Account adjustment')} · ${esc(typeof e.date==='string'?e.date:'')}</p>`).join(''):'<p>No issued activity to display.</p>'}</div>`;return;}
  if(path==='/account/partner'){root.innerHTML=`<div class="ap-panel"><span class="ap-eyebrow">PARTNER WORKSPACE</span><h3>${data.partner?.status==='approved'?'Partner record available':'Start a partnership conversation.'}</h3><p>${data.partner?.status==='approved'?'Your account has an approved partner status. Refer to your written agreement for terms.':'No approved partner enrollment is recorded here. Send an inquiry to discuss your organization and proposed collaboration.'}</p><a class="ap-button" href="/partner-program">Open partner program ↗</a></div>`;return;}
  root.innerHTML=empty('Workspace information unavailable','Try reloading your account.');
 }
 document.addEventListener('click',async event=>{const button=event.target.closest('[data-action]');if(!button)return;const action=button.dataset.action;
  if(action==='bulk-close-summary'){$('#nl-bulk-sheet')?.close();return;}
  if(action==='bulk-add-products'){const sheet=$('#nl-bulk-sheet');if(sheet?.open)sheet.close();const query=$('#ap-bulk-query');if(query){query.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});query.focus({preventScroll:true});}return;}
  if(action==='bulk-qty'){const current=bulk.find(x=>x.id===button.dataset.id&&x.size===button.dataset.size)?.qty||0;setBulkQuantity(button.dataset.id,button.dataset.size,current+Number(button.dataset.delta));}
  if(action==='bulk-size'){
   const p=product(button.dataset.id),v=p?.variants.find(x=>x.size===button.dataset.size);
   if(!v||button.getAttribute('aria-pressed')==='true')return;
   const card=button.closest('[data-bulk-product]'),scroll=button.parentElement.scrollTop;
   bulkSizes[p.id]=v.size;
   A.write(bulkSizeKey,bulkSizes);
   card.outerHTML=bulkCard(p);
   const replacement=$$('[data-bulk-product]').find(node=>node.dataset.bulkProduct===p.id);
   const strengths=replacement.querySelector('.nl-bulk-sizes');
   strengths.scrollTop=scroll;
   strengths.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }
  if(action==='bulk-category'){bulkGroup=button.dataset.group||'All';$$('[data-action="bulk-category"]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.group===bulkGroup)));bulkResults();}
  if(action==='bulk-export')A.exportLines(bulk,'PURE-bulk-request.csv',{bulk:true});
  if(action==='bulk-cart'){try{A.addItems(simpleLines(bulk));}catch(e){A.toast(e.message);}}
  if(action==='bulk-clear'){bulk=[];A.write(bulkKey,bulk);bulkResults();bulkSummary();}
  if(action==='bulk-checkout'){
   if(!bulk.length||bulk.some(x=>bulkUnits(x.id)<10)){A.toast('Select at least 10 units per compound.');return;}
   if(button.disabled)return;
   button.disabled=true;
   if(window.PurePartnerVisit){
    let timer;
    const grace=new Promise(resolve=>{timer=setTimeout(resolve,1500);});
    await Promise.race([window.PurePartnerVisit,grace]).catch(()=>{});
    clearTimeout(timer);
   }
   if(!A.write(bulkKey,simpleLines(bulk))){
    button.disabled=false;A.toast('Unable to save your selection. Allow browser storage and try again.');return;
   }
   location.assign('/bulk-orders/checkout');
  }
  if(action==='bulk-inquiry'){const panel=$('#ap-bulk-inquiry');panel.hidden=false;panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});$('input[name="name"]',panel).focus({preventScroll:true});}
 });
 document.addEventListener('input',event=>{const el=event.target;
  if(el.id==='ap-bulk-query'){bulkQuery=el.value;bulkResults();}

  if(el.matches('[data-bulk-id]')){const qty=Number(el.value);if(!Number.isInteger(qty)||qty<0||qty>100){el.setCustomValidity('Enter a whole number from 0 to 100.');return;}el.setCustomValidity('');setBulkQuantity(el.dataset.bulkId,el.dataset.bulkSize,qty);}
 });
 document.addEventListener('change',event=>{const el=event.target;if(el.id==='ap-bulk-group'){bulkGroup=el.value;bulkResults();}});
 document.addEventListener('submit',async event=>{const form=event.target;if(form.id==='ap-track-order-form'){event.preventDefault();await requestTracking(form);return;}if(!form.matches('.ap-inquiry-form'))return;event.preventDefault();if(!form.reportValidity())return;const data=new FormData(form),type=form.dataset.inquiryType,button=$('button[type="submit"]',form),out=$('.ap-form-status',form);if(type==='bulk'&&!bulk.length){out.textContent='Choose products and quantities first.';return;}button.disabled=true;out.textContent='Sending your request…';if(!form.dataset.requestId)form.dataset.requestId=crypto.randomUUID();try{const result=await A.inquiry({type,request_id:form.dataset.requestId,name:data.get('name'),email:data.get('email'),organization:data.get('organization'),country:data.get('country'),topic:data.get('topic'),message:data.get('message'),website:data.get('website'),consent:data.get('consent')==='on',items:type==='bulk'?simpleLines(bulk):[]});out.textContent='Request saved. Reference: '+result.reference+'. Team notification: '+(result.notification||'queued')+'. View account responses under My account → Requests. No order was placed.';form.reset();delete form.dataset.requestId;}catch(e){out.textContent=e.message;}finally{button.disabled=false;}});
 window.addEventListener('pageshow',event=>{
  if(event.persisted&&isVolumeRoute(A.route())){
   bulk=A.normalizeLines(A.read(bulkKey,[]),{bulk:true}).filter(line=>bulkCatalog.some(p=>p.id===line.id));
   bulkResults();bulkSummary();
  }
 });
 window.AltaLocale?.onChange?.(()=>{
  if(!isVolumeRoute(A.route()))return;
  for(const p of bulkCatalog)bulkUpdateCard(p.id);
  bulkSummary();
 });
 window.AltaWorkspace={render,renderAccountPanel,authClient,bulkCatalog};
 if($('#ap-main')&&!['/','/index','/shop'].includes(A.route())&&!A.route().startsWith('/product/'))render(A.route(),$('#ap-main'));
})();
