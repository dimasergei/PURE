/* UI capability gates use the server's verified payment and delivery configuration. */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=(n,currency='USD',currencyDisplay='symbol')=>new Intl.NumberFormat('en-US',{style:'currency',currency:currency||'USD',currencyDisplay:currency==='CAD'?'narrowSymbol':currencyDisplay}).format((n||0)/100);
 const recordMoney=(n,currency='USD')=>money(n,currency)+(currency==='CAD'?'':' '+esc(currency||'USD'));
 const isUsMarket=()=>window.AltaLocale?.country==='US';
 const unavailableBalance='Your existing balance stays on your account. It is currently unavailable for checkout in your location.';
 const checkoutMoney=(n,currency)=>money(n,currency,'symbol');
 const empty=(title,text)=>`<div class="rd-empty"><span aria-hidden="true">◇</span><h3>${title}</h3><p>${text}</p><a class="ap-button" href="/shop">Start Shopping</a></div>`;
 function walletButtons(c={}){return `<div class="rd-wallets" aria-label="Express checkout">${[['apple_pay','Apple Pay'],['google_pay','Google Pay']].map(([key,label])=>c[key]?`<a class="rd-wallet" href="/checkout?method=${encodeURIComponent(c.card_method_id)}&wallet=${key}">${label}</a>`:`<button type="button" class="rd-wallet" disabled data-unavailable="true" aria-label="${label} — awaiting activation">${label}<small>Awaiting activation</small></button>`).join('')}</div>`;}
 const cartKey=items=>'ap-v2-cart-extras:'+JSON.stringify(items.map(({id,size,qty})=>({id,size,qty})));
 const protectionKey='ap-checkout-protection';
 function wantsProtection(items){
  try{
   const choice=sessionStorage.getItem(protectionKey);
   if(choice==='true'||choice==='false')return choice==='true';
   const prior=JSON.parse(sessionStorage.getItem(cartKey(items))||'null');
   if(Array.isArray(prior)&&(prior.includes('protection')||(localStorage.getItem('ap-shipping-country')||'US')==='US')){
    const selected=prior.includes('protection');sessionStorage.setItem(protectionKey,String(selected));return selected;
   }
  }catch{}
  try{sessionStorage.setItem(protectionKey,'true');}catch{}
  return true;
 }
 function delivery(data,cart=[],bulk=false){
  const options=data.delivery_options||[];
  return `<h3>Delivery speed</h3><p>${bulk?'US bulk orders include two-day express shipping after dispatch.':'Free standard shipping on eligible merchandise orders from <span data-cad-cents="14900" data-price-trim-whole="true">$149</span> after discounts.'}</p><div class="rd-delivery-grid">${options.filter(o=>o.kind==='shipping').map(o=>`<label class="rd-delivery ${!o.enabled?'rd-unavailable':''}"><input type="radio" name="shipping_speed" value="${esc(o.id)}" ${o.id==='economy'?'checked':''} ${!o.enabled?'disabled data-unavailable="true"':''}><strong>${esc(o.label)}</strong><span data-rd-shipping-price="${esc(o.id)}">${window.DirectCheckout.displayMoney(o.price_cents,null,{fromUsd:true})}</span><small>${esc(o.description)}</small>${!o.enabled?'<em>Not available yet</em>':''}</label>`).join('')}</div><div class="rd-delivery-extras">${options.filter(o=>o.kind==='extra').map(o=>`<label class="rd-extra ${!o.enabled?'rd-unavailable':''}"><input type="checkbox" name="delivery_extra" value="${esc(o.id)}" ${o.id==='protection'&&o.enabled&&wantsProtection(cart)?'checked ':''}${!o.enabled?'disabled data-unavailable="true"':''}><span><strong>${esc(o.label)}</strong><small>${esc(o.description)}</small>${o.id==='protection'?'<a href="/shipping-protection.html">Shipping protection terms</a>':''}${!o.enabled?'<em>Not available yet</em>':''}</span><b data-rd-extra-price="${esc(o.id)}">${window.DirectCheckout.displayMoney(o.price_cents,null,{fromUsd:true})}</b></label>`).join('')}</div>`;
 }
 function selection(form){return{shipping:form.elements.shipping_speed?.value||'economy',extras:[...form.querySelectorAll('[name=delivery_extra]:checked')].map(x=>x.value)};}
 function syncCheckoutPrices(form,aside,cart,data,quote){
  const method=(data.methods||[]).find(item=>item.id===form.elements.method_id?.value),currency=window.DirectCheckout.expectedCurrency(method);
  const current=quote?.currency===currency?quote:null;
  const currentMoney=value=>current?window.DirectCheckout.displayMoney(value,current,{method}):'Calculating…';
  const fromUsd=value=>!Number.isSafeInteger(value)?'Unavailable':currency==='CAD'&&!current?'Calculating…':window.DirectCheckout.displayMoney(value,current,{fromUsd:true,method});
  const country=form.elements.country?.value||'CA',rates=data.shipping_zones?.[country]||data.shipping_zones?.OTHER||Object.fromEntries((data.delivery_options||[]).filter(option=>option.kind==='shipping').map(option=>[option.id,option.price_cents]));
  const delivery=current?.pricing?.delivery;
  for(const target of form.querySelectorAll('[data-rd-shipping-price]')){
   const id=target.dataset.rdShippingPrice,enabled=(data.delivery_options||[]).some(option=>option.id===id&&option.enabled);
   const free=current?.free_shipping_remaining_cents===0&&(
    ['economy','standard'].includes(id)&&['US','CA'].includes(country)||id==='express'&&country==='US');
   if(!enabled||!Number.isSafeInteger(rates[id]))target.textContent='Unavailable';
   else if(delivery?.selection?.shipping===id)target.textContent=delivery.shipping_cents===0?'FREE':currentMoney(delivery.shipping_cents);
   else target.textContent=free?'FREE':fromUsd(rates[id]);
  }
  for(const target of form.querySelectorAll('[data-rd-extra-price]')){
   const id=target.dataset.rdExtraPrice,extra=delivery?.extras?.find(item=>item.id===id),configured=(data.delivery_options||[]).find(item=>item.id===id);
   target.textContent=extra?currentMoney(extra.amount_cents):fromUsd(configured?.price_cents);
  }
  for(const target of aside.querySelectorAll('[data-dc-line-price]')){
   const [id,size]=JSON.parse(target.dataset.dcLinePrice),item=cart.find(line=>line.id===id&&line.size===size),quoted=current?.pricing?.lines?.find(line=>line.id===id&&line.size===size&&line.qty===item?.qty);
   target.textContent=Number.isSafeInteger(quoted?.gross_cents)?currentMoney(quoted.gross_cents):item?fromUsd(Math.round(item.price*100)*item.qty):'Calculating…';
   if(form.dataset.bulkOrder==='true'&&Number.isSafeInteger(quoted?.line_total_cents)&&quoted.line_total_cents<quoted.gross_cents){
    const retail=document.createElement('del');
    retail.textContent=currentMoney(quoted.gross_cents);
    target.replaceChildren(retail,document.createTextNode(' '+currentMoney(quoted.line_total_cents,currency)));
   }
  }
  const heading=aside.querySelector('h2'),label=form.dataset.bulkOrder==='true'?'Bulk order summary':'Your order';
  if(heading)heading.textContent=label+(currency==='USD'?' · USD':'');
 }
 function enhanceCheckout(form,aside,auth,cart,data,onEstimate){
  // Card wallets are offered by the hosted provider when eligible; no placeholder native buttons.

  if(!cart.length||!form.elements.line1)return;
  const bulk=form.dataset.bulkOrder==='true';
  const optionsById=Object.fromEntries((data.delivery_options||[]).map(option=>[option.id,option]));
  const savedExtras=(()=>{try{return JSON.parse(sessionStorage.getItem(cartKey(cart))||'null');}catch{return null;}})();
  for(const input of form.querySelectorAll('[name=delivery_extra]')){
   input.checked=!!optionsById[input.value]?.enabled&&(input.value==='protection'?wantsProtection(cart):Array.isArray(savedExtras)&&savedExtras.includes(input.value));
  }
  let previousCountry;
  function syncDelivery(quote){
   const country=form.elements.country?.value||'CA',includedExpress=bulk&&country==='US';
   const leavingIncludedExpress=bulk&&previousCountry==='US'&&!includedExpress;
   previousCountry=country;
   const fallback=Object.fromEntries((data.delivery_options||[]).filter(o=>o.kind==='shipping').map(o=>[o.id,o.price_cents]));
   const rates=data.shipping_zones?.[country]||data.shipping_zones?.OTHER||(country==='US'?fallback:{});
   for(const input of form.querySelectorAll('[name=shipping_speed]')){
    const eligible=!!optionsById[input.value]?.enabled&&Number.isSafeInteger(rates[input.value])&&(!includedExpress||input.value==='express');
    if(bulk){
     input.closest('.rd-delivery')?.toggleAttribute('hidden',includedExpress&&input.value!=='express');
     if(includedExpress||leavingIncludedExpress)input.checked=eligible&&input.value===(includedExpress?'express':'economy');
    }
    input.disabled=!eligible;input.dataset.unavailable=String(!eligible);if(!eligible)input.checked=false;
    input.closest('.rd-delivery')?.classList.toggle('rd-unavailable',!eligible);
    const price=form.querySelector('[data-rd-shipping-price="'+input.value+'"]');
    if(price&&!eligible)price.textContent='Unavailable';
   }
   if(!form.querySelector('[name=shipping_speed]:checked')){const standard=form.querySelector('[name=shipping_speed][value=economy]:not(:disabled)');if(standard)standard.checked=true;}
   try{sessionStorage.setItem(cartKey(cart),JSON.stringify(selection(form).extras));}catch{}
   syncCheckoutPrices(form,aside,cart,data,quote);
  }
  syncDelivery();
  const estimate=aside.querySelector('.dc-totals'),input=form.elements.coupon,apply=form.querySelector('[data-dc-apply-coupon]'),remove=form.querySelector('[data-dc-remove-coupon]'),status=form.querySelector('[data-dc-coupon-status]');let timer,sequence=0;
  const keys=['ap-checkout-coupon','ap-cart-coupon'];
  function storeCoupon(value){
   form.dataset.appliedCoupon=!bulk&&value?value:'';
   if(!bulk)keys.forEach(key=>form.dataset.appliedCoupon?localStorage.setItem(key,form.dataset.appliedCoupon):localStorage.removeItem(key));
  }
  const saved=keys.map(key=>(localStorage.getItem(key)||'').trim().toUpperCase());
  storeCoupon(saved.find(value=>/^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(value)&&!['BOGO','BLACKFRIDAY10'].includes(value)));
  if(input)input.value=form.dataset.appliedCoupon;
  async function refresh(candidate=form.dataset.appliedCoupon,action='refresh'){
   const n=++sequence;form.dataset.couponPending='true';if(apply)apply.disabled=true;if(remove)remove.disabled=true;
   onEstimate?.(null,true);
   if(status&&action!=='refresh')status.textContent=action==='remove'?'Removing coupon…':'Checking coupon…';
   try{
    const session=await auth.auth.getSession(),headers={'Content-Type':'application/json'};if(session.data.session)headers.Authorization='Bearer '+session.data.session.access_token;
    const method=(data.methods||[]).find(item=>item.id===form.elements.method_id.value),interac=window.DirectCheckout.paymentKind(method)==='interac',currency=window.DirectCheckout.expectedCurrency(method);
    if(form.querySelector('[data-payment-kind="crypto"]:checked')&&!method){
     if(n===sequence){estimate.textContent='Select a USDC network to see the total.';onEstimate?.(null,false);}
     return;
    }
    const r=await fetch('/api/customer-config?checkout=cart',{method:'POST',cache:'no-store',headers,body:JSON.stringify({items:cart.map(({id,size,qty})=>({id,size,qty})),bulk_order:bulk,coupon:bulk?'':candidate,method_id:form.elements.method_id.value,country:form.elements.country?.value||'CA',delivery:selection(form),...(currency==='CAD'&&form.dataset.fxQuote?{fx_quote:form.dataset.fxQuote}:{}),...(currency==='USD'&&form.dataset.shippingFxQuote?{shipping_fx_quote:form.dataset.shippingFxQuote}:{})})}),q=await r.json();
    if(n!==sequence)return;if(!r.ok||!Number.isSafeInteger(q.total_cents))throw Error(q.error||'Could not calculate your total.');
    if(q.currency!==currency||q.request_only===true||currency==='CAD'&&(!q.fx_quote||!Number.isSafeInteger(q.pricing?.fx_ppm)||q.pricing.fx_ppm<=0))throw Error('The payment currency could not be verified. Refresh your order total.');
    if(q.currency==='USD'&&q.pricing?.shipping_policy?.version==='cad-shipping-2026-12-v1'&&
      (typeof q.shipping_fx_quote!=='string'||!q.shipping_fx_quote||!Number.isSafeInteger(q.total_cad_cents)))throw Error('The shipping amount could not be verified. Refresh your order total.');
    if(q.currency==='CAD')form.dataset.fxQuote=q.fx_quote;else delete form.dataset.fxQuote;
    if(q.currency==='USD'&&q.shipping_fx_quote)form.dataset.shippingFxQuote=q.shipping_fx_quote;else delete form.dataset.shippingFxQuote;
    const winningCode=q.pricing?.affiliate_code||q.pricing?.coupon_code||'';
    storeCoupon(q.requested_coupon||(q.automatic_partner_offer?'':winningCode));
    if(input)input.value=form.dataset.appliedCoupon;if(remove)remove.hidden=!form.dataset.appliedCoupon;
    if(status)status.textContent=form.dataset.appliedCoupon?(winningCode===form.dataset.appliedCoupon?'Coupon applied.':'A better eligible offer was applied. Your code is saved.'):action==='remove'?(q.pricing?.crypto_discount_cents>0?'Coupon removed. Your 5% Crypto discount still applies.':'Coupon removed. Regular prices restored.'):'';
    const rows=[['Subtotal',q.subtotal_cents]];
    if(bulk&&q.pricing?.quantity_discount_cents>0)rows.push(['Bulk savings',-q.pricing.quantity_discount_cents]);
    if(q.pricing?.coupon_discount_cents>0)rows.push([q.pricing.affiliate_code?'Partner savings':'Coupon savings',-q.pricing.coupon_discount_cents]);
    if(q.pricing?.crypto_discount_cents>0)rows.push(['Crypto discount (5%)',-q.pricing.crypto_discount_cents]);
    const displayCurrency=window.DirectCheckout.displayCurrency(q),cadEstimate=false;
    rows.push(['Delivery & options',q.shipping_cents]);if(q.tax_cents)rows.push(['Tax',q.tax_cents]);rows.push([displayCurrency==='USD'?'Total (USD)':'Total',q.total_cents]);
    const disclosure=window.DirectCheckout.paymentDisclosure(q,method);
    estimate.innerHTML=rows.map(([label,v],index)=>{const total=index===rows.length-1;return `<div class="dc-total-row"${total&&cadEstimate?' data-dc-cad-estimate':''}><span>${label}</span><strong>${window.DirectCheckout.displayMoney(v,q,{total,method})}</strong></div>`;}).join('')+(disclosure?'<p class="dc-note">'+esc(disclosure)+'</p>':'')+(q.pricing?.discount_source==='coupon_crypto'?'<p class="dc-note">Your coupon is applied first, then an extra 5% Crypto discount on the remaining merchandise.</p>':'')+(interac?'<p class="dc-note">Interac receiving details appear after you place the order. Points and store credit are unavailable for this payment.</p>':currency==='CAD'?'':bulk?'<p class="dc-note">Any selected points or store credit appear in your final total.</p>':'<p class="dc-note">Existing points and store credit are applied when you review the final total.</p>');
    syncDelivery(q);
    onEstimate?.(q,false);
   }catch(error){
    if(n===sequence){
     onEstimate?.(null,false);
     if(status)status.textContent=error.message;
     else estimate.textContent=error.message;
    }
   }
   finally{if(n===sequence){form.dataset.couponPending='false';if(apply)apply.disabled=false;if(remove)remove.disabled=false;}}
  }
  const change=(candidate,action)=>{clearTimeout(timer);form.dispatchEvent(new Event('input',{bubbles:true}));void refresh(candidate,action);};
  apply?.addEventListener('click',()=>change(input.value.trim().toUpperCase(),'apply'));
  remove?.addEventListener('click',()=>change('','remove'));
  input?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();apply?.click();}});
  const onDeliveryChange=event=>{
   if(!['method_id','shipping_speed','delivery_extra','country'].includes(event.target.name))return;
   if(event.target.name==='delivery_extra'&&event.target.value==='protection'){
    try{sessionStorage.setItem(protectionKey,String(event.target.checked));}catch{}
   }
   if(event.target.name==='country')localStorage.setItem('ap-shipping-country',event.target.value);
   sequence++;form.dataset.couponPending='true';onEstimate?.(null,true);syncDelivery();estimate.innerHTML='<p role="status">Calculating your order total…</p>';clearTimeout(timer);timer=setTimeout(()=>refresh(),180);
  };
  form.addEventListener('input',onDeliveryChange);
  form.addEventListener('change',onDeliveryChange);
  void refresh();
 }
 async function overview(root,auth,user){try{await window.AltaLocale?.countryReady;const [d,o]=await Promise.all([window.DirectCheckout.api(auth),window.DirectCheckout.api(auth,null,'orders')]);
  const orderTotal=order=>!Number.isSafeInteger(order.total_cents)?order.status==='requested'?'Order total pending':'Total unavailable':recordMoney(order.total_cents,order.currency);
  root.innerHTML=`<div class="rd-welcome"><small>YOUR ACCOUNT</small><h1>Hey, ${esc(user.user_metadata?.first_name||user.user_metadata?.full_name?.split(' ')[0]||'researcher')}.</h1><span>${d.membership?esc(d.membership.name)+' · Active through '+new Date(d.membership.expires_at).toLocaleDateString():'Orders, membership, saved details and balances'}</span></div><div class="rd-overview-grid"><section class="ae-panel"><h2>Your orders</h2><p>Review purchases, payment status and tracking.</p><a href="/account/purchases">View orders →</a></section><section class="ae-panel rd-points" id="rewards-and-credit" tabindex="-1" aria-label="Rewards and store credit balances"><small>REWARDS & CREDIT</small><div class="rd-balance-pair"><div><span>POINTS BALANCE</span><strong>${d.balances.points}</strong></div><div><span>STORE CREDIT</span><strong>${recordMoney(d.balances.credit_cents)}</strong></div></div><p class="rd-balance-note">${isUsMarket()?'Available at eligible checkouts.':unavailableBalance}</p></section></div><section class="ae-panel"><h2>Recent orders</h2>${o.invoices.length?'<div class="rd-table"><table><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Total</th></tr></thead><tbody>'+o.invoices.slice(0,5).map(order=>`<tr><td><a href="/account/purchases?id=${encodeURIComponent(order.id)}">ORD-${esc(order.id.slice(0,8).toUpperCase())}</a></td><td>${new Date(order.created_at).toLocaleDateString()}</td><td>${esc(order.status==='accepted'?'Awaiting payment':order.status)}</td><td>${orderTotal(order)}</td></tr>`).join('')+'</tbody></table></div>':empty('No orders yet','Your orders and tracking will appear here.')}<a href="/account/purchases">All orders, including historical purchases →</a></section><a href="/account/requests">Support requests →</a>`;
  if(location.hash==="#rewards-and-credit"){const target=root.querySelector("#rewards-and-credit");target?.scrollIntoView({block:"center"});target?.focus({preventScroll:true});}
 }catch(error){root.textContent=error.message;}}
 async function balance(root,auth,path){try{await window.AltaLocale?.countryReady;const data=await window.DirectCheckout.api(auth),points=path.endsWith('points'),rows=data.events.filter(event=>event.asset===(points?'points':'credit'));root.innerHTML=`<section class="ae-panel rd-balance"><small>EXISTING BALANCE</small><h2>${points?data.balances.points+' points':recordMoney(data.balances.credit_cents)}</h2><p>${!isUsMarket()?unavailableBalance:points?'Use your existing points at eligible checkouts. Redeem 100 points for $1; minimum 100 points.':'Use your store credit for products and delivery at eligible checkouts. You choose how much to apply.'}</p><a href="/shop">Shop products →</a></section><section class="ae-panel"><h2>${points?'Points':'Store credit'} history</h2><p>Credits, redemptions and adjustments on your account. Showing the latest ${rows.length} entries.</p>${rows.length?'<div class="rd-table"><table><thead><tr><th>Date</th><th>Detail</th><th>Amount</th></tr></thead><tbody>'+rows.map(event=>`<tr><td>${new Date(event.created_at).toLocaleDateString()}</td><td>${esc(event.reason)}</td><td>${event.delta>0?'+':''}${points?event.delta:recordMoney(event.delta)}</td></tr>`).join('')+'</tbody></table></div>':empty('No activity yet','Your credits and redemptions will appear here.')}<p class="dc-note">Redemptions are reserved when an order is placed. Cancellation of an unpaid order or a full refund restores them. Balances do not automatically expire.</p></section>`;}catch(error){root.textContent=error.message;}}
 window.ReadinessUI={walletButtons,delivery,selection,enhanceCheckout,syncCheckoutPrices,overview,balance};
})();
