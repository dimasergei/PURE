(()=>{
 'use strict';
 const promotionsPaused=document.documentElement.hasAttribute('data-promotions-paused');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=(n,currency='USD')=>new Intl.NumberFormat('en-US',{style:'currency',currency,currencyDisplay:currency==='CAD'?'narrowSymbol':'symbol'}).format((Number(n)||0)/100);
 const usd=n=>money(n,'USD');
 const view=(selector,base=document)=>base.querySelector(selector);
 const all=(selector,base=document)=>Array.from(base.querySelectorAll(selector));
 const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node};
 const COUNTRIES=new Intl.DisplayNames(['en'],{type:'region'});
 const countryOptions=codes=>codes.map(code=>({code,label:COUNTRIES.of(code)||code})).sort((a,b)=>a.label.localeCompare(b.label)).map(c=>'<option value="'+esc(c.code)+'">'+esc(c.label)+'</option>').join('');
 const stepTitles=['Shipping','Delivery','Payment'];
 const shieldIcon='<svg class="nlx-shield-svg" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3 20 6v6c0 5-3.4 8.1-8 10-4.6-1.9-8-5-8-10V6l8-3Z"/><path d="m8 12 3 3 5-6"/></svg>';
 const cartKey=items=>'ap-v2-cart-extras:'+JSON.stringify(items.map(({id,size,qty})=>({id,size,qty})));
 const protectionKey='ap-checkout-protection';
 function wantsProtection(items){
  try{
   const choice=sessionStorage.getItem(protectionKey);
   if(choice==='true'||choice==='false')return choice==='true';
   const prior=JSON.parse(sessionStorage.getItem(cartKey(items))||'null');
   // Preserve an existing US checkout choice; international carts previously had no protection control.
   if(Array.isArray(prior)&&(prior.includes('protection')||(localStorage.getItem('ap-shipping-country')||'US')==='US')){
    const selected=prior.includes('protection');sessionStorage.setItem(protectionKey,String(selected));return selected;
   }
  }catch{}
  try{sessionStorage.setItem(protectionKey,'true');}catch{}
  return true;
 }
 const terms1='I confirm that I am at least 21 years of age and am purchasing these products for research purposes only. These products are not intended for human consumption.';
 const terms2='Purchaser Responsibility & Research Use Only. By purchasing, I accept full responsibility for safe, lawful, research-only use and acknowledge that PURE bears no liability for misuse. I agree to indemnify and hold harmless PURE from any claim. I also attest that I am a qualified researcher and will only use these products for their intended use. I also acknowledge and accept the Research Use Only Agreement and Terms & Conditions.';
 const standardCheckout=window.DirectCheckout?.checkout;
 const saveCoupon=value=>['ap-checkout-coupon','ap-cart-coupon'].forEach(key=>value?localStorage.setItem(key,value):localStorage.removeItem(key));
 const initialCoupon=()=>{if(promotionsPaused){saveCoupon('');return '';}const value=(localStorage.getItem('ap-checkout-coupon')||localStorage.getItem('ap-cart-coupon')||'').trim().toUpperCase();const code=/^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(value)&&value!=='BOGO'?value:'';saveCoupon(code);return code;};
 async function checkout(root,auth,user,options={}){
  const params=new URLSearchParams(location.search);
  const guest=!user;
  const singlePage=!!document.documentElement?.hasAttribute('data-pure-finish');
  const memberStack=params.get('member_stack')==='1';
  const signIn='/account/login?returnTo='+encodeURIComponent(location.pathname+location.search);
  const savedOrderPath=(id,kind)=>{
   const reference=encodeURIComponent(id);
   if(!guest)return '/account/purchases?id='+reference;
   return kind==='interac'?'/guest-interac-pay.html?invoice='+reference:'/pay.html?invoice='+reference+'&guest=1';
  };
  if(location.pathname?.replace(/\/$/,'')==='/bulk-orders/checkout')return standardCheckout(root,auth,user,{...options,bulk:true});
  if(guest&&(params.has('plan')||params.has('period')||params.get('bulk')==='1'||params.get('balance')==='1'||memberStack)){location.assign(signIn);return;}
  if(params.has('plan')||params.has('period'))return window.PureMembershipCheckout.checkout(root,auth,user);
  if(params.get('bulk')==='1'||params.get('balance')==='1'||memberStack){
   if(!standardCheckout){root.replaceChildren(el('p','nlx-error','Checkout is unavailable.'));return;}
   return standardCheckout(root,auth,user,options);
  }
  const cart=window.AltaStore?.cart||[];
  function showEmpty(){
   if(!singlePage){root.replaceChildren(el('p','nlx-empty','Your cart is empty.'));return;}
   const empty=el('section','nlx-empty-state');
   const heading=el('h1','','Your cart is empty.');
   const link=el('a','ck-empty-cta','Explore catalog');
   link.href='/#products';empty.append(heading,link);root.replaceChildren(empty);
   if(document.activeElement===document.body){heading.tabIndex=-1;heading.focus({preventScroll:true});}
  }
  if(!cart.length){showEmpty();return;}
  let data;
  const locale=window.AltaLocale;
  const checkoutApi=body=>window.DirectCheckout.api(auth,body,guest?'guest':'customer');
  try{[data]=await Promise.all([checkoutApi(),locale?.countryReady]);}catch(err){root.replaceChildren(el('p','nlx-error',err.message));return;}
  const {paymentKind,usdcNetwork,usdcNetworkOptions}=window.DirectCheckout;
  const guestMethodIds=new Set(data.guest_methods||[]);
  const paymentMethods=(data.methods||[]).filter(m=>paymentKind(m)&&m.active!==false&&(!guest||guestMethodIds.has(m.id)));
  if(guest&&!paymentMethods.length){const link=el('a','','Sign in to check out');link.href=signIn;root.replaceChildren(el('p','nlx-error','Guest checkout is temporarily unavailable.'),link);return;}
  const preferred=paymentMethods.find(m=>m.id===(options.method||params.get('method')));
  const walletPreference=!guest&&['apple','google'].includes(params.get('wallet'))?params.get('wallet'):null;
  const availableMethods=kind=>paymentMethods.filter(m=>paymentKind(m)===kind&&Array.isArray(m.countries)&&m.countries.includes(shippingCountry()));
  const selectedMethod=()=>{
   const eligible=availableMethods(state.paymentKind);
   return state.paymentKind==='crypto'&&eligible.length>1?eligible.find(m=>m.id===state.cryptoMethodId)||null:eligible[0]||null;
  };
  const saved=user?.user_metadata?.alta_profile?.shipping||{},names=(saved.name||user?.user_metadata?.full_name||'').trim().split(/\s+/);
  const nameFirst=names.shift()||'',nameLast=names.join(' ');
  const supported=data.config.shipping_countries||['US'];
  const countries=countryOptions(supported);
  const optionsById=Object.fromEntries((data.delivery_options||[]).map(x=>[x.id,x]));
  const isActive=id=>!!optionsById[id]?.enabled&&!(id==='priority'&&data.membership?.benefits?.priority_fulfillment);
  const priorExtras=(()=>{try{return JSON.parse(sessionStorage.getItem(cartKey(cart))||'null');}catch{return null;}})();

  let stage=0,quote=null,quoteVersion=0,quoteTimer=null,onePayment=false,lastPlaced=null,orderId=crypto.randomUUID(),currentPreview=null,loadingPreview=false,sms=false;
  const trustMarkup='<div class="nlx-trust"><span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>SECURE</span><span>'+shieldIcon+'PROTECTED</span><span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/></svg>3RD PARTY TESTED</span></div>';
  const displayAddress=()=>{const a=state.shippingData||formatAddress();return '<b>'+esc(((state.firstName||nameFirst)+' '+(state.lastName||nameLast)).trim())+'</b><span>'+esc(a.line1||'')+'</span>'+(a.line2?'<span>'+esc(a.line2)+'</span>':'')+'<span>'+esc((a.city||'')+(a.region?', '+a.region:'')+(a.postal_code?' '+a.postal_code:''))+'</span>';};
  let savedAddon=null;
  if(!guest)try{
    const value=JSON.parse(sessionStorage.getItem('pure-checkout-membership-item-v1')||'null');
    if(!data.membership&&value&&['vip','elite'].includes(value.plan)&&['monthly','annual'].includes(value.period))
      savedAddon={plan:value.plan,period:value.period};
    else sessionStorage.removeItem('pure-checkout-membership-item-v1');
  }catch{sessionStorage.removeItem('pure-checkout-membership-item-v1');}
  const country=[saved.country,locale?.country,localStorage.getItem('ap-shipping-country')].find(code=>supported.includes(code))||'US';
  const savedAddress=saved.country&&saved.country!==country?{}:saved;
  const state={country,email:user?.email||'',
    membershipAddon:savedAddon,
    shipping:'economy',extras:new Set([...(Array.isArray(priorExtras)?priorExtras.filter(x=>x!=='protection'&&isActive(x)):[]),...(isActive('protection')&&wantsProtection(cart)?['protection']:[])]),
    coupon:initialCoupon(),paymentKind:walletPreference?'card':paymentKind(preferred)||'card',cryptoMethodId:paymentKind(preferred)==='crypto'?preferred.id:null,wallet:walletPreference,fxQuote:null,shippingData:null,billingData:null,billingSame:true,note:'',smsOptIn:false};
  if(guest)state.paymentKind=paymentKind(preferred?.countries?.includes(state.country)?preferred:paymentMethods.find(method=>method.countries?.includes(state.country)))||'card';
  else if(state.paymentKind==='interac'&&!preferred?.countries?.includes(state.country))state.paymentKind='card';
  root.classList.add('nlx-checkout-root');document.title='Checkout | PURE';
  const div=document.createElement('div');div.className=singlePage?'nlx-page nlx-single':'nlx-page';root.replaceChildren(div);
  div.innerHTML='<div class="nlx-heading"><h1>'+(guest?'Guest checkout':'Checkout')+'</h1><p>'+(guest?'Have an account? <a href="'+esc(signIn)+'">Sign in</a>':'Complete your order securely')+'</p></div><div class="nlx-columns">'
    +'<section class="nlx-left"><nav class="nlx-progress" aria-label="Checkout steps">'+stepTitles.map((s,i)=>'<button type="button" data-nlx-step="'+i+'"><span>'+(i+1)+'</span>'+s+'</button>').join('')+'</nav><form id="nlx-form" novalidate></form></section>'
    +'<aside class="nlx-right" id="nlx-order-summary" aria-labelledby="nlx-summary-title"><div class="nlx-summary"><div class="nlx-summary-head"><h2 id="nlx-summary-title" tabindex="-1">Order Summary</h2><span data-nlx-item-count></span></div>'
    +'<div class="nlx-protect" data-nlx-protection></div><div class="nlx-products" data-nlx-products></div>'
    +(promotionsPaused?'':'<p class="nlx-coupon-help">Use <strong>BLACKFRIDAY10</strong> for 10% off merchandise.</p><div class="nlx-coupon"><input aria-label="Coupon code" name="sidebar_coupon" placeholder="BLACKFRIDAY10" maxlength="40"><button type="button" data-nlx-coupon>APPLY</button><button type="button" data-nlx-remove-coupon hidden>REMOVE</button></div><p data-nlx-coupon-status role="status" aria-live="polite"></p>')
    +'<div class="nlx-total-rows" data-nlx-totals></div><div class="nlx-points" data-nlx-points></div><p class="nlx-quote-note" data-nlx-quote-note></p><div data-pure-membership-offer></div></div></aside></div>';
  const form=view('#nlx-form',div),detail=view('.nlx-summary',div),columns=view('.nlx-columns',div);
  if(singlePage){
   view('.nlx-progress',div).remove();
   view('.nlx-heading h1',div).textContent='Checkout';
   if(!guest)view('.nlx-heading p',div).remove();
   if(!promotionsPaused){
    const coupon=document.createElement('details');
    coupon.className='nlx-coupon-group';
    coupon.open=!!state.coupon;
    const caption=el('summary','','Promo code');
    coupon.append(caption);
    const help=view('.nlx-coupon-help',detail),controls=view('.nlx-coupon',detail);
    help.before(coupon);coupon.append(help,controls,view('[data-nlx-coupon-status]',detail));
   }
   view('[data-nlx-products]',detail).after(view('[data-nlx-protection]',detail));
  }
  const summary=detail.parentElement,summaryTitle=view('#nlx-summary-title',summary);
  const summaryHome=document.createComment('Order summary desktop position');summary.before(summaryHome);
  const dock=el('div','nlx-mobile-dock');dock.hidden=true;columns.append(dock);
  const mobileLayout=window.matchMedia?.('(max-width: 770px)');
  const isMobile=()=>!!mobileLayout?.matches;
  const actionTotal='<button class="nlx-mobile-summary-toggle" type="button" data-nlx-action-total aria-expanded="false" aria-controls="nlx-order-summary" hidden><span>Order Summary <span class="nlx-summary-chevron" aria-hidden="true"></span></span><span class="nlx-mobile-total" aria-live="polite"><strong data-nlx-action-amount></strong> <small data-nlx-action-currency></small></span></button>';
  let stepActions=null,actionsHome=null,summaryOpen=false;
  const summaryToggle=()=>stepActions&&view('[data-nlx-action-total]',stepActions);
  function updateActionTotal(){
   if(!stepActions||!isMobile())return;
   view('[data-nlx-action-currency]',stepActions).textContent=paymentCurrency();
   view('[data-nlx-action-amount]',stepActions).textContent=currentPreview?currentMoney(currentPreview.total_cents):loadingPreview?'Calculating…':'—';
  }
  function setSummaryOpen(open,focus=false){
   summaryOpen=open;
   const toggle=summaryToggle();
   if(focus&&!open)toggle?.focus({preventScroll:true});
   toggle?.setAttribute('aria-expanded',String(open));
   summary.hidden=isMobile()&&!open;
   if(focus&&open){summary.scrollTop=0;summaryTitle.focus({preventScroll:true});}
  }
  dock.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&summaryOpen){event.preventDefault();setSummaryOpen(false,true);}
  });
  // Use one action block to preserve the form binding and reading order.
  function positionActions(){
   if(!stepActions||!actionsHome)return;
   const mobile=isMobile(),toggle=summaryToggle();
   stepActions.classList.toggle('nlx-mobile-actions',mobile);
   toggle.hidden=!mobile;
   if(mobile){
    dock.hidden=false;
    if(summary.parentElement!==dock)dock.prepend(summary);
    if(stepActions.parentElement!==dock)dock.append(stepActions);
   }else{
    if(summary.parentElement===dock)summaryHome.after(summary);
    actionsHome.after(stepActions);dock.hidden=true;summaryOpen=false;
   }
   setSummaryOpen(summaryOpen);
   updateActionTotal();
  }
  function restoreActions(){if(stepActions&&actionsHome?.parentNode)actionsHome.after(stepActions);stepActions=null;actionsHome=null;}
  function attachActions(){
   stepActions=view('.nlx-next,.nlx-payment-controls',form);
   if(!stepActions)return;
   view('.nlx-primary',stepActions).setAttribute('form',form.id);
   summaryToggle().addEventListener('click',()=>setSummaryOpen(!summaryOpen,true));
   actionsHome=document.createComment('Checkout action desktop position');stepActions.before(actionsHome);positionActions();
  }
  function layoutChanged(){
   if(!div.isConnected){mobileLayout?.removeEventListener?.('change',layoutChanged);return;}
   if(singlePage){positionActions();updatePayment();return;}
   if(isMobile()&&stage===1){
    state.note=form.elements.note?.value.trim()||'';
    showStep(0,false);
    return;
   }
   updateProgress();
   syncInlineDelivery();
   positionActions();
   if(singlePage||stage===2)updatePayment();
  }
  mobileLayout?.addEventListener?.('change',layoutChanged);
  const status=()=>view('[data-nlx-status]',div);
  const note=(message,error=false)=>{const target=status();if(target){target.textContent=message;target.classList.toggle('nlx-error',error);}};
  const snapshotCart=()=>window.AltaStore?.cart||[];
  const checkoutItems=()=>snapshotCart().map(({id,size,qty})=>{
   if(!Number.isSafeInteger(qty)||qty<1||qty>100)throw Error('Choose 1 to 100 units per item.');
   return {id,size,qty};
  });
  let pickup=false,pickupAt='',pickupAvailability=null;
  const shippingCountry=()=>pickup?'CA':form.elements.country?.value||state.shippingData?.country||state.country;
  const paymentCurrency=()=>state.paymentKind==='interac'?'CAD':'USD';
  const currentMoney=value=>Number.isSafeInteger(value)&&currentPreview?.currency===paymentCurrency()?money(value,paymentCurrency()):'Calculating…';
  function usdDisplay(value){
   if(paymentCurrency()==='USD')return usd(value);
   const rate=currentPreview?.currency==='CAD'?currentPreview.pricing?.fx_ppm:null;
   return Number.isSafeInteger(value)&&Number.isSafeInteger(rate)&&rate>0?money(Math.round(value*rate/1000000),'CAD'):'Calculating…';
  }
  function extraDisplay(id){const quoted=currentPreview?.pricing?.delivery?.extras?.find(item=>item.id===id);return quoted?currentMoney(quoted.amount_cents):usdDisplay(optionsById[id]?.price_cents);}
  function deliveryDisplay(id,amount){
   const delivery=currentPreview?.pricing?.delivery;
   if(data.membership?.benefits?.free_shipping&&shippingCountry()==='US'&&['economy','standard','express'].includes(id))return 'Included';
   if(delivery?.selection?.shipping===id)return currentMoney(delivery.shipping_cents);
   return usdDisplay(amount);
  }
  function syncCurrencyDisplays(){
   const rates=data.shipping_zones?.[shippingCountry()]||data.shipping_zones?.OTHER||{};
   all('[name=delivery_speed]',form).forEach(input=>{
    const card=input.closest('.nlx-delivery-card'),id=input.value,amount=rates[id];
    const eligible=optionsById[id]?.enabled&&Number.isSafeInteger(amount);
    const free=['economy','standard'].includes(id)&&['US','CA'].includes(shippingCountry())&&currentPreview?.free_shipping_remaining_cents===0;
    input.disabled=!eligible||onePayment||!!lastPlaced;
    input.checked=state.shipping===id;
    card.classList.toggle('nlx-chosen',input.checked);
    card.classList.toggle('nlx-disabled',!eligible);
    view('.nlx-delivery-price',card).textContent=!eligible?'Unavailable':free?'FREE':deliveryDisplay(id,amount);
   });
   all('[data-nlx-extra-price]',form).forEach(target=>target.textContent=extraDisplay(target.dataset.nlxExtraPrice));
   all('[data-nlx-cross-sell-price]',form).forEach(target=>target.textContent=usdDisplay(Number(target.dataset.nlxCrossSellPrice)));
   const shipping=view('[data-nlx-confirm-shipping-price]',form);if(shipping)shipping.textContent=currentMoney(currentPreview?.pricing?.delivery?.shipping_cents);
   updateActionTotal();
  }
  const shipSelection=()=>({shipping:state.shipping,extras:[...state.extras].sort()});
  const selection=()=>pickup?{shipping:'pickup',extras:[],pickup_at:pickupAt}:shipSelection();
  const formatAddress=()=>state.shippingData||{
   line1:savedAddress.line1||'',line2:savedAddress.line2||'',city:savedAddress.city||'',region:savedAddress.region||'',
   postal_code:savedAddress.postal_code||'',country:state.country
  };
  function keepShipping(){
   const c=form.elements;
   state.shippingData={line1:c.line1.value.trim(),line2:c.line2.value.trim(),city:c.city.value.trim(),
    region:c.region.value.trim(),postal_code:c.postal_code.value.trim(),country:c.country.value};
   state.firstName=c.first_name.value.trim();state.lastName=c.last_name.value.trim();state.phone=c.phone.value.trim();
   if(guest)state.email=c.email.value.trim();
   state.country=c.country.value;state.billingSame=c.billing_same.checked;
   state.smsOptIn=c.sms_opt.checked;
   state.billingData=!state.billingSame?{
    line1:c.billing_line1.value.trim(),city:c.billing_city.value.trim(),region:c.billing_region.value.trim(),
    postal_code:c.billing_postal.value.trim(),country:c.billing_country.value}:null;
   form.dataset.shipName=(state.firstName+' '+state.lastName).trim();
   form.dataset.shipAddress=[state.shippingData.line1,state.shippingData.line2,state.shippingData.city,state.shippingData.region,state.shippingData.postal_code,state.country].filter(Boolean).join(' · ');
  }

  const draft=consent=>({
    id:orderId,kind:'goods',items:checkoutItems(),
    name:((state.firstName||nameFirst)+' '+(state.lastName||nameLast)).trim(),
    phone:state.phone||'',email:state.email,organization:'',
    ...(pickup?{country:'CA',...(state.billingData?{billing_address:state.billingData}:{})}:{address:formatAddress()}),research_use:!!form.elements.ruo?.checked,consent:!!consent,
    sms_opt_in:state.smsOptIn,billing_same:!pickup&&state.billingSame,
    note:state.note,method_id:selectedMethod()?.id,
    points:0,credit_cents:0,coupon:state.coupon,
    delivery:selection(),checkout_version:data.config.version,...(state.membershipAddon?{membership_addon:state.membershipAddon}:{}),
    ...(state.paymentKind==='interac'&&state.fxQuote?{fx_quote:state.fxQuote}:{})
  });
  async function fetchPreview(coupon,current,availabilityOnly=false){
   const addr=shippingCountry();
   const s=guest?null:await auth.auth.getSession(),token=s?.data?.session?.access_token;
   if(current!==quoteVersion||onePayment||lastPlaced)return null;
   if(recoverEmptyCart())return null;
   const res=await fetch('/api/customer-config?checkout=cart',{method:'POST',cache:'no-store',credentials:'same-origin',
     headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
     body:JSON.stringify({items:checkoutItems(),
       ...(guest?{guest:true}:{}),
       method_id:selectedMethod()?.id||null,coupon,delivery:availabilityOnly?{shipping:'economy',extras:[]}:selection(),country:addr,...(state.membershipAddon?{membership_addon:state.membershipAddon}:{}),
       ...(state.paymentKind==='interac'&&state.fxQuote?{fx_quote:state.fxQuote}:{})})});
   const result=await res.json().catch(()=>null);
   if(current!==quoteVersion||onePayment||lastPlaced)return null;
   if(recoverEmptyCart())return null;
   if(!res.ok||!Number.isSafeInteger(result?.total_cents))throw Object.assign(Error(result?.error||'Could not calculate final total.'),{status:res.status});
   if(singlePage){
    pickupAvailability=result.pickup_available||null;
    if(pickupAt&&(!pickupAvailability?.eligible||!pickupAvailability.slots?.some(slot=>slot.start===pickupAt)))pickupAt='';
    syncFulfillment();
   }
   if(availabilityOnly)return result;
   if(pickup&&!matchesPickup(result))throw Error('Pickup availability changed. Choose an available pickup time.');
   if(result.currency!==paymentCurrency()||result.request_only===true||state.paymentKind==='interac'&&(!result.fx_quote||!Number.isSafeInteger(result.pricing?.fx_ppm)||result.pricing.fx_ppm<=0))throw Error('The payment currency could not be verified. Refresh your order total.');
   if(state.paymentKind==='interac')state.fxQuote=result.fx_quote;
   state.coupon=promotionsPaused?'':result.requested_coupon||(result.automatic_partner_offer?'':result.pricing?.affiliate_code||result.pricing?.coupon_code||'');saveCoupon(state.coupon);
   currentPreview=result;return result;
  }
  function moneyLines(){
   const p=currentPreview;
   const subtotal=p?.pricing?.subtotal_cents??snapshotCart().reduce((n,x)=>n+Math.round(x.price*100)*x.qty,0);
   const savings=Math.max(0,p?.pricing?.coupon_discount_cents||0),cryptoSavings=Math.max(0,p?.pricing?.crypto_discount_cents||0);
   const delivery=p?.pricing?.delivery||{};
   const ships=p?.shipping_cents??0,shipBase=delivery.shipping_cents??0;
   const fees=delivery.extras||[];
   const counts=[['Subtotal',subtotal]];
   if(!guest&&p?.pricing?.membership_discount_cents>0)counts.push([(p.pricing.membership_name||'Membership')+' savings',-p.pricing.membership_discount_cents]);
   if(savings)counts.push([p?.pricing?.affiliate_code?'Partner savings':'Coupon savings',-savings]);
   if(p?.pricing?.second_unit_discount_cents>0)counts.push(['Second-unit savings',-p.pricing.second_unit_discount_cents]);
    if(p?.pricing?.quantity_discount_cents>0)counts.push(['Quantity savings',-p.pricing.quantity_discount_cents]);
   if(cryptoSavings)counts.push(['Crypto discount (5%)',-cryptoSavings]);
   if(!guest&&p?.pricing?.membership_addon)counts.push([p.pricing.membership_addon.name+' — '+(p.pricing.membership_addon.period==='monthly'?'first month':'annual'),p.pricing.membership_addon.fee_cents]);
   counts.push([pickup?'Pickup in Waterloo':'Shipping',shipBase]);
   for(const x of fees)counts.push([x.label,x.amount_cents]);
   if(!p&&ships&&!fees.length)counts.push(['Shipping and add-ons',ships]);
   if(p?.tax_cents)counts.push(['Tax',p.tax_cents]);
   counts.push(['Total ('+paymentCurrency()+')',p?.total_cents??(subtotal-savings-cryptoSavings+ships)]);
   return counts;
  }
  function wireDisclosures(scope){
   all('button[data-nlx-info]',scope).forEach(button=>button.addEventListener('click',()=>{
    const id=button.getAttribute('aria-controls'),panel=id&&scope.querySelector('#'+id);
    if(!panel)return;
    const open=button.getAttribute('aria-expanded')==='true';
    button.setAttribute('aria-expanded',String(!open));panel.hidden=open;
   }));
  }
  function shippingCrossSell(){
   const items=snapshotCart();
   const picks=(window.AltaStore?.catalog||[]).filter(x=>!items.some(line=>line.id===x.id)&&Array.isArray(x.variants)&&x.variants.length).slice(0,2);
   if(!picks.length)return '';
   return '<section class="nlx-cross-sell" data-nlx-cross-sell><h3>Recommended for your research</h3><div>'+picks.map(item=>{
    const variant=item.variants[0],photo=window.AltaStore?.image?.(item,variant.size)||'';
    const price=Math.round(Number(variant.price)*100);
    return '<article><img src="'+esc(photo)+'" alt=""><span><strong>'+esc(item.name)+'</strong><small>'+esc(variant.size)+' · <span data-nlx-cross-sell-price="'+price+'">'+usdDisplay(price)+'</span></small></span><button type="button" data-nlx-cross-sell-add="'+esc(item.id)+'" data-size="'+esc(variant.size)+'">Add</button></article>';
   }).join('')+'</div></section>';
  }
  function optionalProducts(){
   const options=shippingCrossSell();
   return options?'<details class="nlx-related"><summary>Add another product</summary>'+options+'</details>':'';
  }
  function renderSummary(){
   const focused=document.activeElement;
   const wasEditing=singlePage&&detail.contains(focused);
   const items=snapshotCart();
   view('.nlx-summary-head h2',detail).textContent='Order Summary · '+paymentCurrency();
   const bonuses=currentPreview?.pricing?.bogo_campaign?.free_units||[];
   const gifts=currentPreview?.pricing?.bundled_items||[];
   let itemCount=gifts.reduce((sum,gift)=>sum+(gift.qty||1),0);
   view('[data-nlx-protection]',detail).innerHTML=!pickup&&isActive('protection')?'<div class="nlx-protection-body"><span class="nlx-shield">'+shieldIcon+'</span><div class="nlx-protection-copy"><strong><span class="nlx-protection-lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>Shipping Protection</strong><button type="button" class="nlx-disclosure-trigger" data-testid="protection-disclosure" data-nlx-info="protection" aria-controls="nlx-protection-detail" aria-expanded="false">Read more</button><div class="nlx-disclosure" id="nlx-protection-detail" data-testid="protection-disclosure-panel" data-nlx-panel hidden><p>'+esc(optionsById.protection.description||'Optional protection for eligible shipments.')+'</p><a href="/shipping-protection.html">Full shipping protection policy</a></div></div><span class="nlx-protection-price">'+extraDisplay('protection')+'</span><label class="nlx-mini-check"><input type="checkbox" data-nlx-extra="protection" '+(state.extras.has('protection')?'checked':'')+' aria-label="Shipping protection"></label></div>':'';
   view('[data-nlx-products]',detail).innerHTML='<div class="nlx-product-head"><span>PRODUCT</span><span>SUBTOTAL</span></div>'+items.map(x=>{
    const image=window.AltaStore?.image?.(window.AltaStore.product(x.id),x.size)||'';
    const line=currentPreview?.pricing?.lines?.find(item=>item.id===x.id&&item.size===x.size&&item.qty===x.qty);
    const amount=currentPreview?.currency===paymentCurrency()&&Number.isSafeInteger(line?.gross_cents)?currentMoney(line.gross_cents):paymentCurrency()==='USD'?usd(Math.round(x.price*100)*x.qty):'Calculating…';
    const freeQuantity=bonuses.find(bonus=>bonus.id===x.id&&bonus.size===x.size)?.qty||0;
    itemCount+=x.qty+freeQuantity;
    const freeBadge=freeQuantity?'<span class="nlx-promo-free">+'+esc(freeQuantity)+' FREE</span>':'';
    return '<div class="nlx-product"><button type="button" class="nlx-remove" data-nlx-remove="'+esc(x.key)+'" aria-label="Remove '+esc(x.name)+'">×</button><img src="'+esc(image)+'" alt=""><div class="nlx-product-name"><strong>'+esc(x.name)+'</strong><div class="nlx-size-line"><small>'+esc(x.size)+'</small></div><div class="nlx-product-quantity"><div class="nlx-qty"><button data-nlx-qty="-1" data-key="'+esc(x.key)+'" aria-label="Decrease quantity">−</button><span>'+x.qty+'</span><button data-nlx-qty="1" data-key="'+esc(x.key)+'" aria-label="Increase quantity">+</button></div>'+freeBadge+'</div></div><strong class="nlx-product-price">'+amount+'</strong></div>';
   }).join('');
   view('[data-nlx-item-count]',detail).textContent=itemCount+(itemCount===1?' item':' items');
   for(const gift of gifts){
     view('[data-nlx-products]',detail).insertAdjacentHTML('beforeend','<div class="nlx-product"><div class="nlx-product-name"><strong>'+esc(gift.name)+'</strong><small>'+esc(gift.size)+'</small></div><strong class="nlx-product-price">'+currentMoney(0)+'</strong></div>');
   }
   if(!guest&&currentPreview?.pricing?.membership_addon){
     const member=currentPreview.pricing.membership_addon;
     view('[data-nlx-products]',detail).insertAdjacentHTML('beforeend','<div class="nlx-product nlx-membership-line"><button type="button" class="nlx-remove" data-nlx-remove-membership aria-label="Remove membership">×</button><div class="nlx-product-name"><strong>'+esc(member.name)+'</strong><span class="nlx-membership-period">'+esc(member.period==='monthly'?'First month':'Annual')+'</span></div><strong class="nlx-product-price">'+currentMoney(member.fee_cents)+'</strong></div>');
   }
   const totals=view('[data-nlx-totals]',detail);
   const keepTotals=singlePage&&!pickup&&!currentPreview&&totals.dataset.currency===paymentCurrency()&&totals.querySelector('.nlx-grand');
   if(!keepTotals){
    totals.innerHTML=currentPreview?moneyLines().map(([n,v])=>'<div class="'+(n==='Total ('+paymentCurrency()+')'?'nlx-grand':'')+'"><span>'+esc(n)+'</span><strong>'+(pickup&&n==='Pickup in Waterloo'&&v===0?'Free':currentMoney(v))+'</strong></div>').join(''):'<p role="status">Calculating your order total…</p>';
    totals.dataset.currency=currentPreview?.currency||'';
   }
   if(singlePage)totals.setAttribute('aria-busy',String(!currentPreview));

   if(!guest)window.PureMembershipCheckout?.offer(view('[data-pure-membership-offer]',detail),currentPreview,data.terms?.conversion,{
     onAdd:addon=>{
      state.membershipAddon=addon;
      sessionStorage.setItem('pure-checkout-membership-item-v1',JSON.stringify(addon));
      invalidate();renderSummary();void refresh();
     }
   });
   const removeMember=view('[data-nlx-remove-membership]',detail);
   if(removeMember)removeMember.onclick=()=>{state.membershipAddon=null;sessionStorage.removeItem('pure-checkout-membership-item-v1');invalidate();renderSummary();void refresh();};
   const balances=view('[data-nlx-points]',detail),hasBalance=!guest&&((data.balances?.points||0)>0||(data.balances?.credit_cents||0)>0);balances.hidden=!hasBalance;balances.innerHTML=hasBalance?'<span>Available: '+Math.max(0,data.balances.points||0)+' points · '+usd(data.balances.credit_cents||0)+' store credit.</span>'+(state.paymentKind==='interac'?'<span>USD points and store credit cannot be applied to an Interac payment. Choose Card or Crypto to use these balances.</span>':'<a href="/checkout?balance=1">Use existing balance →</a>'):'';
   view('[data-nlx-quote-note]',detail).textContent=keepTotals?'Updating total…':'';
   if(!promotionsPaused){
    view('[data-nlx-remove-coupon]',detail).hidden=!state.coupon;
    const coupon=view('[name=sidebar_coupon]',detail);if(document.activeElement!==coupon)coupon.value=state.coupon;
   }
   wireDisclosures(detail);
   all('[data-nlx-extra="protection"]',detail).forEach(x=>x.addEventListener('change',()=>{
    if(onePayment||lastPlaced)return;
    x.checked?state.extras.add('protection'):state.extras.delete('protection');
    try{sessionStorage.setItem(protectionKey,String(x.checked));}catch{}
    schedule();refresh();
   }));
   all('[data-nlx-remove]',detail).forEach(b=>b.addEventListener('click',()=>{
    if(onePayment||lastPlaced)return;
    const item=snapshotCart().find(x=>x.key===b.dataset.nlxRemove);
    if(!item)return;
    if(window.AltaStore?.removeItem?.(item.key)!==true)return;
    invalidate();renderSummary();refresh();
   }));
   all('[data-nlx-qty]',detail).forEach(b=>b.addEventListener('click',()=>{
    if(onePayment||lastPlaced)return;
    const before=snapshotCart().find(x=>x.key===b.dataset.key);
    if(!before)return;
    if(Number(b.dataset.nlxQty)>0&&before.qty>=100)return;
    window.AltaStore?.adjustQuantity?.(before.key,Number(b.dataset.nlxQty));
    invalidate();
    renderSummary();refresh();
   }));
   syncCurrencyDisplays();if(onePayment||lastPlaced)lockCheckout();
   if(wasEditing&&!focused.isConnected){
    const controls=all('button,input',detail);
    const target=controls.find(control=>control.tagName===focused.tagName&&
     ['nlxQty','key','nlxRemove','nlxExtra','nlxInfo','nlxRemoveMembership'].some(key=>key in focused.dataset)&&
     Object.keys(focused.dataset).every(key=>control.dataset[key]===focused.dataset[key]));
    (target||summaryTitle).focus({preventScroll:true});
   }
  }
  function invalidate(){if(lastPlaced||onePayment)return;sessionStorage.setItem(cartKey(snapshotCart()),JSON.stringify([...state.extras]));quoteVersion++;loadingPreview=false;view('[data-nlx-place]',div)?.setAttribute('disabled','');quote=null;currentPreview=null;orderId=crypto.randomUUID();updateActionTotal();}
  function recoverEmptyCart(){
   if(snapshotCart().length||onePayment||lastPlaced)return false;
   clearTimeout(quoteTimer);quoteVersion++;quote=null;currentPreview=null;loadingPreview=false;
   mobileLayout?.removeEventListener?.('change',layoutChanged);
   window.removeEventListener('storage',checkStoredCart);
   showEmpty();return true;
  }
  function checkStoredCart(event){
   if(!div.isConnected){window.removeEventListener('storage',checkStoredCart);return;}
   if(event.key==='pp-cart')recoverEmptyCart();
  }
  window.addEventListener('storage',checkStoredCart);
  const refresh=async(candidate=state.coupon,action='refresh')=>{
   if(lastPlaced||onePayment||recoverEmptyCart())return;
   const apply=view('[data-nlx-coupon]',detail),remove=view('[data-nlx-remove-coupon]',detail),message=view('[data-nlx-coupon-status]',detail);
   const version=++quoteVersion;
   const isCurrent=()=>version===quoteVersion&&!lastPlaced&&!onePayment;
   loadingPreview=true;if(apply){apply.disabled=true;remove.disabled=true;}updateActionTotal();if(pickup)syncFulfillment();
   if(message&&action!=='refresh')message.textContent=action==='remove'?'Removing coupon…':'Checking coupon…';
   // On a rejected edit, retain a previously confirmed code if it still applies.
   // A rejected saved code is cleared only when a regular-price quote succeeds.
   const candidates=new Set(action==='apply'?[candidate,state.coupon,'']:[candidate,'']);
   let rejection='';
   try{
    if(pickup&&!pickupAt){
     await fetchPreview('',version,true);
     if(!isCurrent())return;
     loadingPreview=false;syncFulfillment();renderSummary();updatePayment();
     view('[data-nlx-totals]',detail).textContent=pickupAvailability?.eligible?'Choose a pickup time to see your total.':'Choose shipping to see your total.';
     return;
    }
    for(const code of candidates){
     try{
      const preview=await fetchPreview(code,version);
      if(!preview||!isCurrent())return;
     }catch(error){
      if(!isCurrent())return;
      if(!code||(error.status!==400&&!(guest&&error.status===403)))throw error;
      rejection=error.message;continue;
     }
     break;
    }
    loadingPreview=false;renderSummary();
    window.PureFunnel?.mark('checkout');
    let feedback=rejection;
    if(!feedback&&state.coupon){
     const applied=currentPreview.pricing;
     const winningCode=applied?.coupon_discount_cents>0?(applied.affiliate_code||applied.coupon_code):'';
     feedback=winningCode===state.coupon?state.coupon+' applied.':'A better eligible offer was applied. Your code is saved.';
    }
    if(!guest&&!feedback&&currentPreview.automatic_partner_offer)feedback='First-order partner savings applied.';
    if(singlePage&&state.coupon)view('.nlx-coupon-group',detail).open=true;
    if(!feedback&&action==='remove')feedback=currentPreview.pricing?.crypto_discount_cents?'Coupon removed. The 5% crypto discount applies.':'Coupon removed. Regular prices restored.';
    if(message)message.textContent=feedback;
    syncCurrencyDisplays();
    if(singlePage||stage===2)updatePayment();else note('');
   }catch(error){
    if(!isCurrent())return;
    if(pickup&&pickupAt&&[400,409].includes(error.status)){
     try{await fetchPreview('',version,true);}catch{if(isCurrent()){pickupAvailability=null;pickupAt='';syncFulfillment();}}
     if(!isCurrent())return;
    }
    loadingPreview=false;currentPreview=null;quote=null;
    if(pickup)syncFulfillment();
    renderSummary();syncCurrencyDisplays();
    view('[data-nlx-totals]',detail).textContent='';
    view('[data-nlx-quote-note]',detail).textContent=error.message;
    note(error.message,true);if(singlePage||stage===2)updatePayment();
   }finally{if(apply&&isCurrent()){apply.disabled=false;remove.disabled=false;}}
  };
  function schedule(){if(lastPlaced||onePayment)return;invalidate();clearTimeout(quoteTimer);quoteTimer=setTimeout(refresh,180);}
  function updateProgress(){
   const mobile=isMobile();
   all('[data-nlx-step]',div).forEach((button,index)=>{
    button.hidden=mobile&&index===1;
    button.firstElementChild.textContent=String(mobile&&index===2?2:index+1);
    button.lastChild.textContent=mobile&&index===0?'Contact & delivery':stepTitles[index];
    button.classList.toggle('nlx-step-active',index===stage);
    button.classList.toggle('nlx-step-done',index<stage);
    button.setAttribute('aria-current',index===stage?'step':'false');
   });
  }
  function showStep(i,scroll=true){
   if(lastPlaced||onePayment){note('This order is already saved. Check its payment status before making a new order.',true);return;}
   const editingDelivery=isMobile()&&i===1;
   stage=editingDelivery?0:i;
   summaryOpen=false;
   renderStep();
   if(scroll&&isMobile()){
    const section=editingDelivery?view('[data-nlx-inline-delivery]',form):view('.nlx-left',div);
    const heading=view('h2',section);
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
    section.scrollIntoView?.({behavior:'auto',block:'start'});
   }
  }
  function checkRequired(selector){const input=all(selector,form).find(x=>!x.checkValidity());if(input){input.reportValidity();input.focus();return false;}return true;}
  function goNext(){
   if(stage===0){
     if(!checkRequired('[data-nlx-shipping] input[required], [data-nlx-shipping] select[required]'))return;
     if(!supported.includes(shippingCountry()))return note('Select a supported destination.',true);
     keepShipping();
     if(form.elements.note)state.note=form.elements.note.value.trim();
   }
   if(stage===1||stage===0&&isMobile()){
    if(stage===1)state.note=form.elements.note?.value.trim()||'';
     if(!currentPreview){refresh();return;}
   }
   if(stage<2)showStep(isMobile()?2:stage+1);
  }
  // Estimated dates use US Eastern calendar days and skip weekends.
  // Friday orders begin at Monday handoff; holidays/carrier exceptions are excluded.
  function arrivalDate(id,now=new Date()){
    const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
    const n=k=>Number(p.find(x=>x.type===k)?.value);
    const date=new Date(Date.UTC(n('year'),n('month')-1,n('day'),12));
    if(date.getUTCDay()===5)date.setUTCDate(date.getUTCDate()+3);
    else if(date.getUTCDay()===6)date.setUTCDate(date.getUTCDate()+2);
    else if(date.getUTCDay()===0)date.setUTCDate(date.getUTCDate()+1);
    let days={economy:6,standard:3,express:2,next_day:1}[id]||6;
    while(days>0){date.setUTCDate(date.getUTCDate()+1);if(![0,6].includes(date.getUTCDay()))days--;}
    return date;
  }
  const arrivalFormatter=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});
  function arrivalMarkup(id){
   if(id==='next_day')return 'Next business day after dispatch';
   const date=arrivalDate(id);
   return 'Estimated arrival <time class="nlx-arrival-date" datetime="'+date.toISOString().slice(0,10)+'">'+esc(arrivalFormatter.format(date))+'</time>';
  }
  function deliveryCards(){
   const rates=data.shipping_zones||{};
   const country=shippingCountry();const map=rates[country]||rates.OTHER||{};
   const options=['economy','standard','express','next_day'].map((id,i)=>{const x=optionsById[id];if(!x)return'';
    const regularAmount=map[id],eligible=x.enabled&&Number.isSafeInteger(regularAmount);const amount=['economy','standard'].includes(id)&&['US','CA'].includes(country)&&currentPreview?.free_shipping_remaining_cents===0?0:regularAmount;
    return '<label class="nlx-delivery-card '+(state.shipping===id?'nlx-chosen':'')+(eligible?'':' nlx-disabled')+'"><input type="radio" name="delivery_speed" value="'+id+'" '+(state.shipping===id?'checked ':'')+(eligible?'':'disabled')+'><span class="nlx-delivery-desc"><strong>'+esc(x.label)+'</strong><small>'+arrivalMarkup(id)+'</small></span><span class="nlx-delivery-price">'+(eligible?deliveryDisplay(id,amount):'Unavailable')+'</span></label>';
   }).join('');
   const extra=(data.membership?.benefits?.priority_fulfillment?[]:['priority']).map(id=>{const x=optionsById[id];if(!x)return'';
    const target='nlx-disclose-priority';
    return '<div class="nlx-extra-box nlx-extra-'+id+'"><div><span class="nlx-extra-icon">◷</span><div><strong>'+esc(x.label)+'</strong><button type="button" class="nlx-disclosure-trigger" data-nlx-info="'+id+'" data-testid="priority-disclosure" aria-expanded="false" aria-controls="'+target+'">Read more</button><div id="'+target+'" data-testid="priority-disclosure-panel" data-nlx-panel class="nlx-disclosure" hidden><p>'+esc(x.description)+'</p><p>Optional service; pricing is included only when selected in the final quote.</p></div></div></div><span data-nlx-extra-price="'+id+'">'+extraDisplay(id)+'</span><label class="nlx-extra-check"><input type="checkbox" aria-label="'+esc(x.label)+'" data-nlx-extra="'+id+'" '+(state.extras.has(id)?'checked':'')+(x.enabled?'':' disabled')+'></label></div>';
   }).join('');
   return '<h2>Delivery speed</h2><div class="nlx-delivery-list">'+options+'</div><div class="nlx-addons">'+extra+'</div>';
  }
  function matchesPickup(value){
   const record=value?.pricing?.pickup;
   return Boolean(pickupAt&&record?.scheduled_at===pickupAt&&value.pricing.delivery?.shipping_cents===0&&!value.pricing.delivery.extras?.length);
  }
  function fulfillmentFields(){
   return '<fieldset class="nlx-fulfillment"><legend>Fulfillment</legend><label><input type="radio" name="fulfillment" value="shipping" checked><span>Ship</span></label><label><input type="radio" name="fulfillment" value="pickup"><span>Free pickup</span></label></fieldset>';
  }
  function wireFulfillment(){
   const delivery=view('.nlx-step-delivery',form);
   const slot=document.createElement('section');
   slot.className='nlx-pickup-slot';slot.hidden=true;
   slot.innerHTML='<h2>Waterloo pickup</h2><p data-pickup-address></p><label>Pickup time (Toronto)<select name="pickup_at" required></select></label><p data-pickup-status role="status"></p>';
   delivery.prepend(slot);
   form.elements.pickup_at.addEventListener('change',()=>{
    pickupAt=form.elements.pickup_at.value;invalidate();renderSummary();void refresh();
   });
   for(const radio of form.elements.fulfillment)radio.addEventListener('change',()=>{
    if(onePayment||lastPlaced)return;
    pickup=radio.value==='pickup';
    if(!availableMethods(state.paymentKind).length){
     state.paymentKind=paymentKind(paymentMethods.find(method=>method.countries?.includes(shippingCountry())))||'card';
     state.wallet=null;
    }
    state.fxQuote=null;
    restoreActions();renderSinglePayment();attachActions();
    syncFulfillment();invalidate();renderSummary();void refresh();
   });
  }
  function syncFulfillment(){
   const slot=view('.nlx-pickup-slot',form);
   if(!slot)return;
   const address=view('[data-nlx-address]',form);
   address.hidden=pickup;address.disabled=pickup;
   const section=slot.parentElement;
   for(const panel of section.querySelectorAll(':scope > h2,.nlx-delivery-list,.nlx-addons'))panel.hidden=pickup;
   view('#nlx-contact-heading',form).textContent=pickup?'Contact':'Contact & address';
   const billing=form.elements.billing_same;
   billing.parentElement.lastChild.textContent=pickup?'Use billing details from payment':'Billing address same as shipping';
   slot.hidden=!pickup;
   const select=form.elements.pickup_at;
   const slots=pickupAvailability?.eligible?pickupAvailability.slots||[]:[];
   select.disabled=!pickup||!slots.length;
   if(!pickup)return;
   view('[data-pickup-address]',slot).textContent=pickupAvailability?.address||'';
   const options='<option value="">Select a pickup time</option>'+slots.map(item=>'<option value="'+esc(item.start)+'">'+esc(item.label)+'</option>').join('');
   if(select.innerHTML!==options)select.innerHTML=options;
   select.value=pickupAt;
   const unavailable=pickupAvailability?.unavailable||[];
   const names=unavailable.map(item=>{const line=snapshotCart().find(row=>row.id===item.id&&row.size===item.size);return (line?.name||window.AltaStore?.product?.(item.id)?.name||item.id)+' '+item.size;});
   const message=!pickupAvailability?(loadingPreview?'Checking local availability…':'Pickup availability could not be confirmed. Choose shipping or try pickup again.'):names.length?'Shipping required for '+names.join(', ')+'.':!slots.length?'No pickup times are currently available. Choose shipping to continue.':'';
   view('[data-pickup-status]',slot).textContent=message;
  }
  function deliveryFields(){
   return deliveryCards()+'<details class="nlx-order-note"><summary>Add order notes (optional)</summary><textarea name="note" rows="3" maxlength="1000" placeholder="Special handling instructions">'+esc(state.note)+'</textarea></details>';
  }
  function wireDelivery(scope){
   all('[name=delivery_speed]',scope).forEach(input=>input.addEventListener('change',()=>{
    state.shipping=input.value;
    schedule();renderSummary();
   }));
   all('[data-nlx-extra]',scope).forEach(input=>input.addEventListener('change',()=>{
    input.checked?state.extras.add(input.dataset.nlxExtra):state.extras.delete(input.dataset.nlxExtra);
    schedule();renderSummary();
   }));
   wireDisclosures(scope);
  }
  function syncInlineDelivery(){
   const section=view('[data-nlx-inline-delivery]',form);
   if(!section)return;
   section.hidden=!isMobile();
   if(isMobile()&&!section.firstElementChild){
    section.innerHTML=deliveryFields();
    wireDelivery(section);
   }
   if(isMobile())syncCurrencyDisplays();
   const next=view('[data-nlx-next]',div);
   if(next)next.textContent=isMobile()?'Continue to payment':'Continue';
  }
  function lockCheckout(){all('input,select,textarea,button:not([data-nlx-action-total])',div).forEach(control=>control.disabled=true);}
  function updatePayment(){
   const button=view('[data-nlx-place]',div);if(!button)return;
   const method=selectedMethod();
   all('.nlx-payment-choice',form).forEach(row=>{const chosen=row.querySelector('[name=payment_choice]').value===state.paymentKind;row.querySelector('.nlx-payment-choice-body').hidden=!chosen;row.classList.toggle('nlx-selected',chosen);});
   const network=view('[data-nlx-crypto-network]',form);
   if(network)network.disabled=state.paymentKind!=='crypto'||onePayment||!!lastPlaced;
   button.disabled=!(method&&currentPreview&&!loadingPreview&&!onePayment&&!lastPlaced&&form.elements.ruo?.checked&&form.elements.responsibility?.checked);
   const walletName=state.wallet==='apple'?'APPLE PAY':state.wallet==='google'?'GOOGLE PAY':null;
   const action=method?(state.paymentKind==='interac'?'PLACE ORDER':state.paymentKind==='card'?'CONTINUE TO '+(walletName||'CARD PAYMENT'):'CONTINUE TO CRYPTO PAYMENT'):state.paymentKind==='crypto'&&network?'SELECT A CRYPTO NETWORK':'PAYMENT UNAVAILABLE';
   const compactAction=state.paymentKind==='interac'?'Place order':walletName?'Continue to '+(state.wallet==='apple'?'Apple Pay':'Google Pay'):'Continue to payment';
   button.textContent=(singlePage&&method?compactAction:action)+(isMobile()?'':' · '+currentMoney(currentPreview?.total_cents)+' '+paymentCurrency());
   const card=paymentMethods.find(m=>paymentKind(m)==='card'&&m.countries?.includes(shippingCountry()));
   // The payment-page Card route has no wallet shortcuts: hide them rather than promise a wallet that is not wired up.
   const pageCard=card?.native_provider==='pure_gateway';
   all('.nlx-express-label,[data-nlx-wallets],.nlx-divider',form).forEach(element=>{if(guest||pageCard)element.style.setProperty('display','none','important');else element.style.removeProperty('display');});
   if(pageCard&&state.wallet)state.wallet=null;
   all('[data-nlx-wallet]',form).forEach(control=>{control.disabled=!card||pageCard||onePayment||!!lastPlaced;control.setAttribute('aria-pressed',String(state.paymentKind==='card'&&state.wallet===control.dataset.nlxWallet));});
   const amount=view('[data-nlx-wallet-amount]',form);if(amount)amount.textContent=state.paymentKind==='interac'?'Card payments in USD':usd(currentPreview?.total_cents||0);
     }
  function paymentLayout(){
   const paymentKinds=guest?[...new Set(paymentMethods.filter(method=>method.countries?.includes(shippingCountry())).map(paymentKind))]:['card','crypto',...(paymentMethods.some(m=>paymentKind(m)==='interac')?['interac']:[])];
   const rows=paymentKinds.map(key=>{
    const eligible=availableMethods(key),available=eligible.length>0,method=eligible[0]||paymentMethods.find(m=>paymentKind(m)===key);
    const network=key==='crypto'?usdcNetwork(method?.native_provider):null;
    const networkChoice=network&&eligible.length>1?'<label>USDC network<select data-nlx-crypto-network>'+usdcNetworkOptions(eligible,state.cryptoMethodId)+'</select></label>':'';
    const description=key==='interac'?'Pay in Canadian dollars by Interac e-Transfer. Your final CAD total is shown before you place the order. Receiving details and your payment reference appear immediately afterward.':key==='card'&&method?.native_provider==='pure_gateway'
     ? 'Pay securely by card on our encrypted payment page. Your order is confirmed once the payment clears.'
     : key==='card'
     ? 'Secure card-to-crypto checkout. The provider displays its fees, conversion rate and final charge before you pay. Available cards and digital wallets depend on your country, device and provider eligibility.'
     : networkChoice?'Pay native USDC from a compatible browser wallet. Use USDC and the gas token for your selected network.'
     : network?'Pay USDC directly on '+network.label+' from a compatible browser wallet. You need USDC and '+network.gas+' for gas. Review the exact amount, recipient and authorization before you sign; payment is confirmed on chain before fulfillment.'
     :'Direct USDC on Polygon is being configured. No wallet transfer is requested until the receiving address and on-chain payment confirmation are verified.';
    return '<div class="nlx-payment-choice'+(!available?' nlx-payment-pending':'')+'"><label class="nlx-payment-option"><input type="radio" name="payment_choice" value="'+key+'" '+(state.paymentKind===key?'checked ':'')+(!available?'disabled ':'')+'><span>'+(key==='interac'?'Interac e-Transfer (CAD)':key==='card'?(method?.native_provider==='pure_gateway'?'Credit/Debit card':'Card'):'Crypto')+'</span><span class="nlx-payment-state">'+(available?(key==='interac'?'CAD PAYMENT':key==='crypto'?(promotionsPaused?'USDC':'EXTRA 5% OFF'):'SECURE CHECKOUT'):method?'UNAVAILABLE FOR DESTINATION':'SETUP PENDING')+'</span></label><div class="nlx-payment-choice-body" '+(state.paymentKind===key?'':'hidden')+'><p>'+description+'</p>'+networkChoice+(key==='crypto'&&!promotionsPaused?'<small>Save an extra 5% on merchandise after any applied coupon. Shipping, tax and fees, including protection, are excluded.</small>':'')+'</div></div>';
   }).join('');
   return '<section class="nlx-payment"><h2>Choose how to pay</h2><div class="nlx-express-label"><strong>DIGITAL WALLET</strong><span data-nlx-wallet-amount>'+(state.paymentKind==='interac'?'Card payments in USD':usd(currentPreview?.total_cents||0))+'</span></div>'
    +'<div class="nlx-wallets" data-nlx-wallets><button type="button" class="nlx-wallet-button nlx-apple-pay" data-nlx-wallet="apple" aria-label="Choose Apple Pay" aria-pressed="false"><span class="nlx-wallet-lockup"><img class="nlx-wallet-symbol nlx-apple-symbol" src="/assets/payment-brands/apple-mark-clean.svg" alt="" aria-hidden="true" width="20" height="24"><span class="nlx-wallet-wordmark">Pay</span></span></button><span class="nlx-or">or</span><button type="button" class="nlx-wallet-button nlx-google-pay" data-nlx-wallet="google" aria-label="Choose Google Pay" aria-pressed="false"><span class="nlx-wallet-lockup"><img class="nlx-wallet-symbol nlx-google-symbol" src="/assets/payment-brands/google-g-clean.svg" alt="" aria-hidden="true" width="22" height="22"><span class="nlx-wallet-wordmark">Pay</span></span></button></div>'
    +'<div class="nlx-divider"><span>OR PAY ANOTHER WAY</span></div><div class="nlx-payment-rows">'+(rows||'<p class="nlx-error">No payment methods are available for this shipping address.</p>')+'</div>'
    +'<div class="nlx-terms"><label><input type="checkbox" name="ruo" required><span>'+esc(terms1)+'</span></label><label><input type="checkbox" name="responsibility" required><span>'
    +(singlePage?'I accept the Purchaser Responsibility &amp; Research Use Only Agreement and Terms &amp; Conditions.':esc(terms2))+'</span></label>'
    +(singlePage?'<details class="nlx-agreement"><summary>Read full agreement</summary><p>'+esc(terms2)+'</p><div class="nlx-agreement-links"><a href="/research-use-policy" target="_blank" rel="noopener">Research use policy</a><a href="/terms-and-conditions" target="_blank" rel="noopener">Terms &amp; conditions</a></div></details>':'')+'</div>'
    +'<div class="nlx-payment-controls"><div class="nlx-status" data-nlx-status role="status" aria-live="polite"></div>'+actionTotal+'<button type="'+(singlePage?'submit':'button')+'" class="nlx-primary" data-nlx-place disabled>CONTINUE TO PAYMENT</button></div>'+(singlePage?'':trustMarkup)+'</section>';
  }
  function renderStep(){
   restoreActions();
   if(stage===0){
    const shippingStart=singlePage?'<section class="nlx-step-shipping nlx-flow-section" data-nlx-shipping aria-labelledby="nlx-contact-heading"><h2 id="nlx-contact-heading">Contact &amp; address</h2>':'<div class="nlx-step-shipping" data-nlx-shipping><h2>Where should it ship?</h2><h3>YOUR INFORMATION</h3>';
    form.innerHTML=shippingStart+(singlePage?fulfillmentFields():'')
      +'<div class="nlx-two"><label>First name *<input name="first_name" autocomplete="given-name" required maxlength="60" value="'+esc(state.firstName??nameFirst)+'" placeholder="First name"></label><label>Last name *<input name="last_name" required maxlength="60" autocomplete="family-name" value="'+esc(state.lastName??nameLast)+'" placeholder="Last name"></label></div>'
      +(guest?'<label>Email address *<input name="email" type="email" autocomplete="email" required maxlength="254" value="'+esc(state.email)+'"></label><p class="nlx-email-help">We’ll send your order confirmation and tracking updates here.</p>':'')
      +'<label>Phone number *<input name="phone" type="tel" required minlength="7" maxlength="30" autocomplete="tel" placeholder="Phone number" value="'+esc(state.phone||saved.phone||'')+'"></label>'+(singlePage?'<fieldset class="nlx-address-fields" data-nlx-address>':'')+'<h3>SHIPPING ADDRESS</h3>'
      +'<label>Country / Region *<select name="country" autocomplete="country" required>'+countries+'</select></label>'
      +'<label>Street address *<input name="line1" required maxlength="180" autocomplete="shipping address-line1" placeholder="Street address" value="'+esc(state.shippingData?.line1??savedAddress.line1)+'"></label>'
      +'<label>Suite, building, unit (optional)<input name="line2" maxlength="180" autocomplete="shipping address-line2" placeholder="Suite, building, unit" value="'+esc(state.shippingData?.line2??savedAddress.line2)+'"></label>'
      +'<div class="nlx-two"><label>City *<input name="city" required maxlength="80" autocomplete="shipping address-level2" placeholder="City" value="'+esc(state.shippingData?.city??savedAddress.city)+'"></label><label>State / Province / Region *<input name="region" required maxlength="80" autocomplete="shipping address-level1" placeholder="State or region" value="'+esc(state.shippingData?.region??savedAddress.region)+'"></label></div>'
      +'<label>Postal / ZIP code *<input name="postal_code" required minlength="2" maxlength="20" autocomplete="shipping postal-code" placeholder="Postal or ZIP code" value="'+esc(state.shippingData?.postal_code??savedAddress.postal_code)+'"></label>'
      +(singlePage?'</fieldset>':'')
      +(!guest?'<label>Email (optional)<input name="email" type="email" readonly value="'+esc(state.email)+'"></label><p class="nlx-email-help">Order confirmation and tracking go here. Leave blank to use your account email.</p>':'')
      +(singlePage?'<details class="nlx-preferences"><summary>Billing &amp; text preferences</summary>':'')
      +'<label class="nlx-small-check nlx-sms"><input type="checkbox" name="sms_opt" '+(state.smsOptIn?'checked':'')+'><span><strong>Text me order updates and offers.</strong><small>By providing your phone number you agree to receive informational and marketing text messages from PURE. Consent is not a condition of purchase. Message frequency will vary. Msg &amp; data rates may apply. Reply HELP for help or STOP to cancel. <a href="/terms-and-conditions.html">Terms</a> &amp; <a href="/privacy-policy.html">Privacy</a>.</small></span></label>'
      +'<label class="nlx-small-check"><input type="checkbox" name="billing_same" '+(state.billingSame?'checked':'')+'>Billing address same as shipping</label>'
      +'<div class="nlx-billing-other" hidden><h3>BILLING ADDRESS</h3>'
      +'<label>Billing street *<input name="billing_line1" maxlength="180" placeholder="Billing street address"></label>'
      +'<div class="nlx-two"><label>Billing city *<input name="billing_city" maxlength="80"></label><label>Billing state / region *<input name="billing_region" maxlength="80"></label></div>'
      +'<div class="nlx-two"><label>Billing postal code *<input name="billing_postal" maxlength="20"></label><label>Billing country *<select name="billing_country">'+countries+'</select></label></div></div>'
      +(singlePage?'</details></section><section class="nlx-step-delivery nlx-flow-section" aria-label="Delivery">'+deliveryFields()+optionalProducts()+'</section><section class="nlx-step-payment nlx-flow-section" aria-label="Payment"></section>':('<section data-nlx-inline-delivery hidden></section>'+shippingCrossSell()+'<div class="nlx-next"><div class="nlx-status" data-nlx-status role="status" aria-live="polite"></div>'+actionTotal+'<button type="button" class="nlx-primary" data-nlx-next>Continue</button></div>'+trustMarkup+'</div>'));
    form.elements.country.value=state.country;form.elements.billing_country.value=state.billingData?.country||state.country;
    if(!state.billingSame){
     const b=state.billingData||{};for(const [k,v] of Object.entries({billing_line1:b.line1,billing_city:b.city,billing_region:b.region,billing_postal:b.postal_code})){
      if(form.elements[k])form.elements[k].value=v||'';
     }
     view('.nlx-billing-other',form).hidden=false;all('input',view('.nlx-billing-other',form)).forEach(x=>x.required=true);
    }
    if(singlePage)wireFulfillment();
    form.elements.country.addEventListener('change',()=>{
     state.country=shippingCountry();
     if(!availableMethods(state.paymentKind).length&&(guest||state.paymentKind==='interac')){
      state.paymentKind=(guest?paymentKind(paymentMethods.find(method=>method.countries?.includes(state.country))):null)||'card';
      state.wallet=null;
     }
     localStorage.setItem('ap-shipping-country',state.country);
     const rates=data.shipping_zones?.[state.country]||data.shipping_zones?.OTHER||{};
     if(!Number.isSafeInteger(rates[state.shipping]))state.shipping='economy';
     if(singlePage){
      state.cryptoMethodId=null;state.fxQuote=null;
      restoreActions();renderSinglePayment();attachActions();
     }
     schedule();syncCurrencyDisplays();
    });
    const other=view('.nlx-billing-other',form);form.elements.billing_same.addEventListener('change',()=>{
      other.hidden=form.elements.billing_same.checked;all('input',other).forEach(x=>x.required=!other.hidden);
    });
    all('[data-nlx-cross-sell-add]',form).forEach(button=>button.addEventListener('click',()=>{
     try{
      if(typeof window.AltaStore?.addItems!=='function')throw Error('The cart is unavailable.');
      window.AltaStore.addItems([{id:button.dataset.nlxCrossSellAdd,size:button.dataset.size,qty:1}]);
      if(singlePage){
       button.textContent='Added';button.disabled=true;invalidate();renderSummary();void refresh();return;
      }
      if(isMobile())state.note=form.elements.note?.value.trim()||'';
      keepShipping();invalidate();renderStep();refresh();
     }catch(error){view('[data-nlx-quote-note]',detail).textContent=error.message;}
    }));
    if(singlePage){
     wireDelivery(view('.nlx-step-delivery',form));syncFulfillment();
     renderSinglePayment();
    }else view('[data-nlx-next]',form).addEventListener('click',goNext);
   }else if(stage===1){
    form.innerHTML='<div class="nlx-step-delivery"><div class="nlx-address-confirm"><div class="nlx-address-lines">'+displayAddress()+'<span>'+esc(state.phone||'')+'</span><span>'+esc(state.email)+'</span></div><button type="button" data-nlx-back-edit>Edit</button></div>'+deliveryFields()
      +'<div class="nlx-next"><div class="nlx-status" data-nlx-status role="status" aria-live="polite"></div>'+actionTotal+'<button type="button" class="nlx-primary" data-nlx-next>Continue to payment</button></div>'+trustMarkup+'</div>';
    view('[data-nlx-back-edit]',form).addEventListener('click',()=>{state.note=form.elements.note?.value||'';showStep(0);});
    view('[data-nlx-next]',form).addEventListener('click',goNext);
    wireDelivery(form);
   }else{
    const ship=state.shippingData||formatAddress(),bill=state.billingData||ship;
    const hidden=Object.entries({name:((state.firstName||nameFirst)+' '+(state.lastName||nameLast)).trim(),
      line1:ship.line1,city:ship.city,region:ship.region,postal_code:ship.postal_code,country:ship.country,
      billing_line1:bill.line1,billing_city:bill.city,billing_region:bill.region,billing_postal:bill.postal_code,
      billing_country:bill.country,billing_same:state.billingSame?'true':'false'})
      .map(([k,v])=>'<input type="hidden" name="'+esc(k)+'" value="'+esc(v||'')+'">').join('');
    const phone=state.phone?'<span>'+esc(state.phone)+'</span>':'';
    const shippingName=esc(optionsById[state.shipping]?.label||'Standard delivery');
    const shippingPrice=currentMoney(currentPreview?.pricing?.delivery?.shipping_cents);
    const protection=state.extras.has('protection')?'<span class="nlx-protection-confirm"><span aria-hidden="true">✓</span> Shipping Protection</span>':'';
    form.innerHTML=hidden+`<div class="nlx-step-payment"><div class="nlx-confirm">
      <div><strong>CONTACT</strong><div class="nlx-confirm-details"><span>${esc(state.email)}</span>${phone}</div><button type="button" data-nlx-edit="0" aria-label="Edit contact">Edit</button></div>
      <div><strong>SHIP TO</strong><div class="nlx-confirm-details nlx-address-lines">${displayAddress()}</div><button type="button" data-nlx-edit="0" aria-label="Edit shipping address">Edit</button></div>
      <div><strong>DELIVERY</strong><div class="nlx-confirm-details">
        <b>${shippingName} <span class="nlx-confirm-price">· <span data-nlx-confirm-shipping-price>${shippingPrice}</span></span></b>
        <span class="nlx-arrival-confirm">${arrivalMarkup(state.shipping)}</span>${protection}
      </div><button type="button" data-nlx-edit="1" aria-label="Edit delivery">Edit</button></div>
    </div>${paymentLayout()}</div>`;
    all('[data-nlx-edit]',form).forEach(x=>x.addEventListener('click',()=>showStep(Number(x.dataset.nlxEdit))));
    bindPayment();
    updatePayment();
   }
   updateProgress();attachActions();syncInlineDelivery();renderSummary();
  }
  function renderSinglePayment(){
   const target=view('.nlx-step-payment',form);
   const agreementOpen=!!view('.nlx-agreement',target)?.open;
   const accepted=['ruo','responsibility'].filter(name=>form.elements[name]?.checked);
   target.innerHTML=paymentLayout();
   view('.nlx-agreement',target).open=agreementOpen;
   for(const name of accepted)form.elements[name].checked=true;
   view('.nlx-payment h2',target).textContent='Payment';
   bindPayment();updatePayment();
  }
  function bindPayment(){
    all('[name=payment_choice]',form).forEach(control=>control.addEventListener('change',()=>{
     if(control.disabled||onePayment||lastPlaced)return;state.paymentKind=control.value;state.wallet=null;invalidate();updatePayment();renderSummary();void refresh();
    }));
    const network=view('[data-nlx-crypto-network]',form);
    network?.addEventListener('change',()=>{
     if(network.disabled||onePayment||lastPlaced)return;
     state.cryptoMethodId=network.value;invalidate();updatePayment();renderSummary();void refresh();
    });
    all('[data-nlx-wallet]',form).forEach(control=>control.addEventListener('click',()=>{
     if(control.disabled||onePayment||lastPlaced)return;
     const changed=state.paymentKind!=='card';state.wallet=control.dataset.nlxWallet;state.paymentKind='card';
     const cardControl=view('[name=payment_choice][value=card]',form);if(cardControl)cardControl.checked=true;
     if(changed){invalidate();renderSummary();void refresh();}
     updatePayment();
    }));
    all('[name=ruo],[name=responsibility]',form).forEach(control=>control.addEventListener('change',updatePayment));
    if(!singlePage)view('[data-nlx-place]',form).addEventListener('click',submitPayment);
  }
  async function submitPayment(){
     const method=selectedMethod();
     if(!method||!currentPreview||loadingPreview||onePayment||lastPlaced||!form.elements.ruo?.checked||!form.elements.responsibility?.checked)return;
     if(singlePage){
      const invalid=form.querySelector(':invalid');
      const disclosure=invalid?.closest('details:not([open])');
      if(disclosure)disclosure.open=true;
      if(!form.reportValidity()){invalid?.focus();return;}
      if(!supported.includes(shippingCountry())){note('Choose a supported shipping destination.',true);return;}
      keepShipping();
      state.note=form.elements.note.value.trim();
     }
     onePayment=true;quoteVersion++;lockCheckout();
     try{
      const body={...draft(true),method_id:method.id,research_use:true,consent:true};
      note('Verifying your order total…');
      const q=await checkoutApi({...body,action:'quote'});
      if(!snapshotCart().length||pickup&&!matchesPickup(q)||!q?.quote||q.total_cents!==currentPreview.total_cents||q.currency!==currentPreview.currency||!!q.request_only!==!!currentPreview.request_only||state.paymentKind==='interac'&&q.pricing?.fx_ppm!==currentPreview.pricing?.fx_ppm)throw Error('Your total changed. Review the updated order before continuing.');
      if(state.paymentKind==='interac'&&(q.request_only===true||q.currency!=='CAD'||!q.fx_quote))throw Error('Your CAD total could not be verified. Refresh checkout before placing the order.');
      if(state.paymentKind==='interac')body.fx_quote=q.fx_quote;
      lastPlaced=body.id;note('Saving your order…');
      const cohort=window.PureFunnel?.cohort();
      const result=await checkoutApi({...body,action:'place',quote:q.quote,...(cohort?{funnel_day:cohort}:{})});
      if(result?.id!==lastPlaced)throw Error('The saved order reference could not be verified.');
      if(state.paymentKind==='interac'&&(result.currency!=='CAD'||result.manual_transfer!==true||result.total_cents!==q.total_cents||result.request_only===true||result.status!=='accepted'&&!(result.replayed===true&&['paid','processing','shipped','delivered','void','refunded'].includes(result.status))))throw Error('The Interac order could not be verified. Check its status before trying again.');
      let destination=savedOrderPath(lastPlaced,state.paymentKind);
      if(state.paymentKind==='interac')note('Your order is saved. Opening Interac payment details…');
      else if(q.total_cents>0){
       note(state.paymentKind==='card'?'Opening secure card payment…':'Opening USDC wallet payment…');
       if(typeof window.DirectCheckout.openHostedPayment!=='function')throw Error('Open your saved order to continue payment.');
       const payment=await window.DirectCheckout.openHostedPayment(auth,lastPlaced,q.total_cents,q.currency,method,{country:state.billingData?.country||formatAddress().country},guest);
       if(!payment.paid)destination=payment.url;
      }
      const current=snapshotCart().map(({id,size,qty})=>({id,size,qty}));
      if(!['void','refunded'].includes(result.status)&&JSON.stringify(current)===JSON.stringify(body.items))localStorage.removeItem('pp-cart');
      if(!guest){sessionStorage.removeItem('ap-checkout-id');sessionStorage.removeItem('ap-checkout-fingerprint');sessionStorage.removeItem('pure-checkout-membership-item-v1');}
      location.assign(destination);
     }catch(error){
      if(lastPlaced){
       note('Your order reference is '+lastPlaced+'. '+error.message+' Check its status before starting another order.',true);
       const link=el('a','nlx-view-order','CHECK SAVED ORDER');link.href=savedOrderPath(lastPlaced,state.paymentKind);status().append(document.createTextNode(' '),link);
      }else{
       onePayment=false;all('input,select,textarea,button',div).forEach(control=>control.disabled=false);
       all('[name=payment_choice]',form).forEach(control=>{control.disabled=!paymentMethods.some(m=>paymentKind(m)===control.value&&Array.isArray(m.countries)&&m.countries.includes(shippingCountry()));});
       syncFulfillment();await refresh();updatePayment();note(error.message,true);
      }
     }
  }

  if(singlePage)form.addEventListener('submit',event=>{
   event.preventDefault();
   void submitPayment();
  });
  const changeCoupon=(candidate,action)=>{if(lastPlaced||onePayment)return;clearTimeout(quoteTimer);invalidate();renderSummary();void refresh(candidate,action);};
  view('[data-nlx-coupon]',detail)?.addEventListener('click',()=>changeCoupon(view('[name=sidebar_coupon]',detail).value.trim().toUpperCase(),'apply'));
  view('[data-nlx-remove-coupon]',detail)?.addEventListener('click',()=>changeCoupon('','remove'));
  view('[name=sidebar_coupon]',detail)?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();view('[data-nlx-coupon]',detail).click();}});
  all('[data-nlx-step]',div).forEach(b=>b.addEventListener('click',()=>{const s=Number(b.dataset.nlxStep);if(s<stage)showStep(s);}));
  renderStep();refresh();
 }
 const current=window.DirectCheckout;
 if(current){current.checkout=checkout;window.AltaCheckoutReference={checkout};}
})();
