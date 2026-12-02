(()=>{
 'use strict';
 const host=document.querySelector('[data-fx-host]');if(!host)return;
 const F=window.Flagship,C=window.FlagshipCommerce,D=window.DirectCheckout,e=C.esc;
 const find=(selector,scope=host)=>scope.querySelector(selector),params=new URLSearchParams(location.search);
 const signIn='/account/login?returnTo='+encodeURIComponent(location.pathname+location.search);
 const pendingKey='pure-checkout-pending-order-v2',memberKey='pure-checkout-membership-item-v1';
 const consent1='I confirm that I am at least 21 years of age and am purchasing these products for research purposes only. These products are not intended for human consumption.';
 const consent2='Purchaser Responsibility & Research Use Only. By purchasing, I accept full responsibility for safe, lawful, research-only use and acknowledge that PURE bears no liability for misuse. I agree to indemnify and hold harmless PURE from any claim. I also attest that I am a qualified researcher and will only use these products for their intended use. I also acknowledge and accept the Research Use Only Agreement and Terms & Conditions.';
 function stored(k){try{return JSON.parse(C.read(sessionStorage,k)||'null');}catch{return null;}}
 function empty(){host.innerHTML='<section class="fx-state"><h2>Your cart is empty.</h2><a class="fx-black" href="/shop">Explore the collection</a></section>';}
 function orderPath(id,kind,guest){return guest?(kind==='interac'?'/guest-interac-pay.html?invoice=':'/pay.html?guest=1&invoice=')+encodeURIComponent(id):'/account/purchases?id='+encodeURIComponent(id);}
 function recover(record,note){
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(record?.id||''))return false;
  host.innerHTML='<section class="fx-state"><h2>Check your order</h2><p>'+e(note||'Check your recent checkout attempt before starting another order.')+'</p><p>Order reference <strong>'+e(record.id)+'</strong></p><a class="fx-black" href="'+e(orderPath(record.id,record.kind,record.guest))+'">View order and payment</a><details><summary>Start another checkout</summary><p>Continue only after checking the existing order.</p><button type="button" data-fx-new>Start a separate checkout</button></details></section>';
  find('[data-fx-new]').onclick=()=>{C.put(sessionStorage,pendingKey,null);location.reload();};return true;
 }
 const regions=new Intl.DisplayNames(['en'],{type:'region'});
 const dropdown=(all,selected)=>all.map(c=>[c,regions.of(c)]).sort((a,b)=>a[1].localeCompare(b[1])).map(([c,label])=>'<option value="'+e(c)+'" '+(selected===c?'selected':'')+'>'+e(label)+'</option>').join('');
 const field=(label,name,autocomplete,value='',attrs='')=>'<label class="fx-field"><span>'+e(label)+'</span><input name="'+name+'" autocomplete="'+autocomplete+'" value="'+e(value)+'" '+attrs+'></label>';
 function sameQuote(a,b){const shape=q=>JSON.stringify([q.currency,q.total_cents,q.subtotal_cents,q.discount_cents,q.shipping_cents,q.tax_cents,!!q.request_only,q.method_id,q.pricing?.fx_ppm,q.pricing?.delivery?.shipping_cents,(q.pricing?.delivery?.extras||[]).map(x=>[x.id,x.amount_cents]),(q.pricing?.lines||[]).map(x=>[x.id,x.size,x.qty,x.gross_cents,x.line_total_cents]),q.pricing?.bogo_campaign?.free_units||[],q.pricing?.bundled_items||[]]);return a&&b&&shape(a)===shape(b);}
 async function boot(){
  const previous=stored(pendingKey);
  if(previous?.phase==='handed-off'&&F.lines().length)C.put(sessionStorage,pendingKey,null);
  else if(recover(previous))return;
  if(!F.lines().length){empty();return;}
  host.innerHTML='<p role="status">Loading checkout…</p>';
  try{
   const [s]=await Promise.all([C.session(),window.AltaLocale?.countryReady,window.PurePartnerVisit]);
   const conf=s.user?await D.api(s.auth):await C.publicConfig();
   if(!s.user&&!conf.guest_methods?.length){host.innerHTML='<section class="fx-state"><h2>Guest checkout is unavailable.</h2><a class="fx-black" href="'+e(signIn)+'">Sign in to check out</a></section>';return;}
   mount(conf,s);
  }catch(err){host.innerHTML='<section class="fx-state"><h2>Checkout unavailable</h2><p role="alert">'+e(err.message)+'</p><button type="button">Retry checkout</button></section>';find('button').onclick=boot;}
 }
 function mount(conf,s){
  const guest=!s.user,countries=conf.config.shipping_countries||['US'],dest=C.country(conf,s.user);
  const methods=(conf.methods||[]).filter(m=>D.paymentKind(m)&&m.active!==false&&(!guest||conf.guest_methods.includes(m.id)));
  const saved=s.user?.user_metadata?.alta_profile?.shipping||{},addr=!saved.country||saved.country===dest?saved:{};
  const names=(saved.name||s.user?.user_metadata?.full_name||'').trim().split(/\s+/),first=names.shift()||'';
  const options=conf.delivery_options||[],balance=conf.balances||{};
  let member=guest||conf.membership?null:stored(memberKey);if(member&&(!['vip','elite'].includes(member.plan)||!['monthly','annual'].includes(member.period)))member=null;
  const state={country:dest,shipping:'economy',extras:C.extras(conf).filter(id=>id!=='priority'||!conf.membership?.benefits?.priority_fulfillment),method:'',code:C.coupon(),fx:null,member};
  let quote=null,revision=0,locked=false,lastCart=C.key();
  const method=()=>methods.find(m=>m.id===state.method&&m.countries?.includes(state.country));
  const kind=()=>D.paymentKind(method()),currency=()=>kind()==='interac'?'CAD':'USD';
  const eligible=()=>methods.filter(m=>m.countries?.includes(state.country));
  const delivery=()=>({shipping:state.shipping,extras:state.extras.slice().sort()});
  host.innerHTML='<form id="fx-form"><div class="fx-columns"><div class="fx-fields">'
   +'<section class="fx-section"><div class="fx-section-title"><h2>Contact</h2>'+(guest?'<a href="'+e(signIn)+'">Sign in</a>':'<span>Account checkout</span>')+'</div>'
   +field('Email address','email','email',s.user?.email||'','type="email" required maxlength="254"'+(guest?'':' readonly'))+field('Phone number','phone','tel',addr.phone||'','type="tel" required minlength="7" maxlength="30"')+'</section>'
   +'<section class="fx-section"><h2>Shipping address</h2><div class="fx-pair">'+field('First name','first','shipping given-name',first,'required maxlength="60"')+field('Last name','last','shipping family-name',names.join(' '),'required maxlength="60"')+'</div><label class="fx-field">Country or region<select name="country" autocomplete="shipping country" required>'+dropdown(countries,dest)+'</select></label>'
   +field('Street address','line1','shipping address-line1',addr.line1,'required maxlength="180"')+'<details class="fx-disclosure" '+(addr.line2?'open':'')+'><summary>Apartment, suite or unit</summary>'+field('Apartment, suite or unit','line2','shipping address-line2',addr.line2,'maxlength="180"')+'</details>'
   +field('City','city','shipping address-level2',addr.city,'required maxlength="80"')+'<div class="fx-pair">'+field('State / province','region','shipping address-level1',addr.region,'required maxlength="80"')+field('Postal / ZIP code','postal','shipping postal-code',addr.postal_code,'required minlength="2" maxlength="20"')+'</div>'
   +'<label class="fx-check"><input type="checkbox" name="billing_same" checked><span>Billing address is the same as shipping</span></label><div data-fx-billing hidden>'+field('Billing street','billing_line1','billing address-line1','','maxlength="180"')+field('Billing city','billing_city','billing address-level2','','maxlength="80"')+'<div class="fx-pair">'+field('Billing region','billing_region','billing address-level1','','maxlength="80"')+field('Billing postal code','billing_postal','billing postal-code','','maxlength="20"')+'</div><label class="fx-field">Billing country<select name="billing_country" autocomplete="billing country">'+dropdown(countries,dest)+'</select></label></div>'
   +'<details class="fx-disclosure"><summary>Order notes and text updates</summary><label class="fx-field">Order notes (optional)<textarea name="note" rows="2" maxlength="1000"></textarea></label><label class="fx-check"><input type="checkbox" name="sms"><span>Send me order updates and offers by text.</span></label><p>Consent is optional. Message frequency varies. Message and data rates may apply. Reply STOP to cancel or HELP for help. <a href="/terms-and-conditions">Terms</a> · <a href="/privacy-policy">Privacy</a>.</p></details></section>'
   +'<section class="fx-section"><h2>Delivery</h2><div data-fx-rates></div><div data-fx-extras></div></section><section class="fx-section"><h2>Payment</h2><div data-fx-methods></div><p class="fx-muted" data-fx-method-note></p></section>'
   +'<section class="fx-section"><h2>Purchase terms</h2><label class="fx-check"><input type="checkbox" name="ruo" required><span>'+e(consent1)+'</span></label><label class="fx-check"><input type="checkbox" name="responsibility" required><span>'+e(consent2)+'</span></label><p><a href="/research-use-policy">Research use agreement</a> · <a href="/terms-and-conditions">Terms</a></p></section></div>'
   +'<aside class="fx-aside">'+(!guest&&(balance.points>0||balance.credit_cents>0)?'<a class="fx-balance" href="/checkout?balance=1"><span>Use points or store credit</span><small>'+e([balance.points>0?balance.points+' points':'',balance.credit_cents>0?C.money(balance.credit_cents)+' USD credit':''].filter(Boolean).join(' · '))+'</small></a>':'')+'<details class="fx-summary" data-fx-summary open><summary><strong>Order summary</strong><span data-fx-count></span></summary><div class="fx-summary-inner"><div data-fx-lines></div><div data-fx-totals></div><details class="fx-disclosure"><summary>Promotion code</summary><div class="fx-code"><input aria-label="Promotion code" name="coupon" maxlength="24" autocomplete="off" autocapitalize="characters"><button type="button" data-fx-apply>Apply</button><button type="button" data-fx-clear hidden>Remove</button></div><p data-fx-coupon-status role="status"></p></details><div data-fx-membership></div>'+'<p class="fx-muted" data-fx-currency></p></div></details>'
   +'<div class="fx-pay"><button type="button" class="fx-show-summary" data-fx-open-summary><span>Order total</span><strong data-fx-total></strong></button><button class="fx-black" type="submit" data-fx-place disabled>Place order</button><p role="status" data-fx-status></p><button type="button" data-fx-refresh hidden>Retry pricing</button></div></aside></div></form>';
  const form=find('#fx-form'),input=form.elements,summary=find('[data-fx-summary]'),submit=find('[data-fx-place]'),status=find('[data-fx-status]');
  const layout=window.matchMedia('(max-width:760px)'); summary.open=!layout.matches;
  function resizeSummary(){if(form.isConnected)summary.open=!layout.matches;else layout.removeEventListener('change',resizeSummary);}
  layout.addEventListener('change',resizeSummary);
  const viewport=window.visualViewport;
  function sizeKeyboard(){
   if(!form.isConnected){viewport?.removeEventListener('resize',sizeKeyboard);viewport?.removeEventListener('scroll',sizeKeyboard);return;}
   const inset=viewport?Math.max(0,innerHeight-viewport.height-viewport.offsetTop):0;
   host.classList.toggle('fx-typing',!!(layout.matches&&inset>140&&viewport.scale===1&&form.contains(document.activeElement)&&document.activeElement.matches('input:not([type=radio]):not([type=checkbox]),textarea')));
  }
  viewport?.addEventListener('resize',sizeKeyboard);viewport?.addEventListener('scroll',sizeKeyboard);
  form.addEventListener('focusin',sizeKeyboard);form.addEventListener('focusout',()=>queueMicrotask(sizeKeyboard));
  find('[data-fx-open-summary]').onclick=()=>{summary.open=true;summary.scrollIntoView({block:'start'});find('summary',summary).focus({preventScroll:true});};
  input.coupon.value=state.code;
  function selectMethod(preferred){
   const choices=eligible(),wallet=['apple','google'].includes(params.get('wallet'));
   state.method=choices.find(m=>m.id===preferred)?.id||(!guest&&wallet?choices.find(m=>m.native_provider==='rampex'&&m.rampex_provider==='hosted')?.id:null)||choices[0]?.id||'';state.fx=null;
  }
  function availableShipping(){
   const rates=conf.shipping_zones?.[state.country]||conf.shipping_zones?.OTHER||{},available=options.filter(o=>o.kind==='shipping'&&o.enabled&&Number.isSafeInteger(rates[o.id]));
   if(!available.find(o=>o.id===state.shipping))state.shipping=available[0]?.id||'';return {available,rates};
  }
  function amount(usd){const fx=quote?.pricing?.fx_ppm;return currency()==='USD'?C.money(usd):Number.isSafeInteger(fx)?C.money(Math.round(usd*fx/1e6),'CAD'):'Quoted in CAD';}
  function drawDelivery(){
   const {available,rates}=availableShipping();
   find('[data-fx-rates]').innerHTML=available.map(o=>{
    const selected=o.id===state.shipping,cost=quote?.pricing?.delivery?.shipping_cents;
    const free=['US','CA'].includes(state.country)&&['economy','standard'].includes(o.id)&&quote?.free_shipping_remaining_cents===0;
    const price=selected&&Number.isSafeInteger(cost)?C.money(cost,currency()):free?C.money(0,currency()):amount(rates[o.id]);
    return '<label class="fx-option"><input type="radio" name="shipping" value="'+e(o.id)+'" '+(selected?'checked':'')+'><span>'+e(o.label)+'</span><strong>'+e(price)+'</strong></label>';
   }).join('')||'<p>No delivery service is available for this destination.</p>';
   find('[data-fx-extras]').innerHTML=options.filter(o=>o.kind==='extra'&&o.enabled&&!(o.id==='priority'&&conf.membership?.benefits?.priority_fulfillment)).map(o=>'<div class="fx-extra"><label class="fx-option"><input type="checkbox" data-extra="'+e(o.id)+'" '+(state.extras.includes(o.id)?'checked':'')+'><span>'+e(o.label)+'</span><strong>'+e(amount(o.price_cents))+'</strong></label>'+(o.description?'<details><summary>Details</summary><p>'+e(o.description)+'</p></details>':'')+'</div>').join('');
  }
  function renderMethods(){
   const label=m=>D.paymentKind(m)==='crypto'?'USDC · '+(D.usdcNetwork(m.native_provider)?.label||m.label):D.paymentKind(m)==='interac'?'Interac e-Transfer':m.native_provider==='rampex'?'Card and eligible wallets':'Credit / debit card';
   find('[data-fx-methods]').innerHTML=eligible().map(m=>'<label class="fx-option"><input type="radio" name="method" value="'+e(m.id)+'" '+(m.id===state.method?'checked':'')+'><span>'+e(label(m))+'</span><strong>'+e(D.paymentKind(m)==='interac'?'CAD':'USD')+'</strong></label>').join('')||'<p>No payment method is available for this destination.</p>';
   find('[data-fx-method-note]').textContent=kind()==='interac'?'Receiving details and your payment reference appear after you place your order.':kind()==='crypto'?'Review the USDC amount and network in your wallet before signing.':method()?.native_provider==='rampex'?'The hosted provider displays conversion fees and the final charge before payment. Eligible wallets depend on your device and destination.':kind()==='card'?'Continue to the payment provider after reviewing your total.':'';
  }
  function summaryLines(){
   const items=F.lines(),free=quote?.pricing?.bogo_campaign?.free_units||[];
   find('[data-fx-count]').textContent=items.reduce((n,x)=>n+x.qty,0)+' selected';
   find('[data-fx-lines]').innerHTML=items.map(x=>{const line=quote?.pricing?.lines?.find(v=>v.id===x.id&&v.size===x.size&&v.qty===x.qty),bonus=free.find(v=>v.id===x.id&&v.size===x.size);
    return '<div class="fx-item"><img src="'+e((F.thumbnail||F.image)(F.product(x.id),x.size))+'" alt="" width="46" height="58"><span><strong>'+e(x.name)+'</strong><small>'+e(x.size)+' · Qty '+x.qty+(bonus?' + '+e(bonus.qty)+' free':'')+'</small></span><b>'+e(Number.isSafeInteger(line?.gross_cents)?C.money(line.gross_cents,currency()):amount(Math.round(x.price*100)*x.qty))+'</b></div>';}).join('')+(quote?.pricing?.bundled_items||[]).map(x=>'<div class="fc-row"><span>'+e(x.name)+' '+e(x.size)+'</span><strong>Included</strong></div>').join('')+'<a class="fx-edit" href="/cart">Edit items</a>';
   find('[data-fx-totals]').innerHTML=quote?C.rows(quote,v=>C.money(v,currency())):'';
   find('[data-fx-total]').textContent=quote?C.money(quote.total_cents,currency())+' '+currency():'Calculating…';
   find('[data-fx-currency]').textContent='Checkout amounts are in '+currency()+'.';find('[data-fx-clear]').hidden=!state.code;
   const p=quote?.membership_offer?.plans?.vip,plan=conf.terms?.conversion?.plans?.vip;
   find('[data-fx-membership]').innerHTML=state.member?'<button type="button" data-fx-member-remove>Remove '+e(quote?.pricing?.membership_addon?.name||'membership')+'</button>':!guest&&p&&plan&&conf.terms?.conversion?.memberships_enabled?'<details class="fx-disclosure"><summary>'+e(plan.name)+' membership</summary><p>'+e(p.total_savings_cents>0?'Membership saves '+C.money(p.total_savings_cents,currency())+' on this order.':'Optional monthly membership.')+'</p><button type="button" data-fx-member-add>Add '+e(plan.name)+' · '+e(amount(plan.monthly_cents))+' / month</button></details>':'';
   submit.disabled=locked||!quote||!method()||!state.shipping;
   submit.textContent=kind()==='card'?'Continue to card payment':kind()==='crypto'?'Continue to wallet':'Place order';
  }
  async function refresh(candidate=state.code,edited=false){
   if(locked)return;
   if(!F.lines().length){revision++;empty();return;}
   const turn=++revision,fingerprint=C.key(),current=()=>!locked&&turn===revision&&fingerprint===C.key()&&form.isConnected;
   quote=null;submit.disabled=true;status.textContent='';find('[data-fx-coupon-status]').textContent='';find('[data-fx-refresh]').hidden=true;drawDelivery();summaryLines();
   if(!state.method||!state.shipping){find('[data-fx-total]').textContent='Unavailable';return;}
   const payload={items:C.rawLines(),country:state.country,method_id:state.method,delivery:delivery(),...(guest?{guest:true}:{}),...(state.member?{membership_addon:state.member}:{}),...(kind()==='interac'&&state.fx?{fx_quote:state.fx}:{})};
   const request=coupon=>C.preview({...payload,coupon},s);
   try{
    let q,feedback='';
    try{q=await request(candidate);}catch(err){
     if(!candidate||![400,403].includes(err.status))throw err;
     feedback=err.message;const fallback=edited&&state.code!==candidate?state.code:'';
     try{q=await request(fallback);}catch(second){if(!fallback||![400,403].includes(second.status))throw second;q=await request('');}
    }
    if(!current())return;
    if(q.currency!==currency()||q.request_only===true||kind()==='interac'&&(!q.fx_quote||!(q.pricing?.fx_ppm>0)))throw Error('The payment currency could not be verified.');
    quote=q;state.fx=kind()==='interac'?q.fx_quote:null;state.code=C.qcode(q);C.saveCoupon(state.code);input.coupon.value=state.code;
    find('[data-fx-coupon-status]').textContent=feedback||(edited?(state.code?'Your best eligible offer is included.':'Code removed.'):'');
    drawDelivery();summaryLines();window.PureFunnel?.mark('checkout');
   }catch(err){if(current()){quote=null;submit.disabled=true;status.textContent=err.message;find('[data-fx-total]').textContent='Unavailable';find('[data-fx-refresh]').hidden=false;}}
  }
  form.addEventListener('change',event=>{
   const t=event.target;if(locked)return;
   if(t===input.billing_same){const box=find('[data-fx-billing]');box.hidden=t.checked;box.querySelectorAll('input,select').forEach(n=>{n.required=!t.checked;n.disabled=t.checked;});return;}
   if(t===input.country){state.country=t.value;C.put(localStorage,'ap-shipping-country',t.value);selectMethod(state.method);renderMethods();}
   else if(t.name==='method'){state.method=t.value;state.fx=null;renderMethods();}
   else if(t.name==='shipping')state.shipping=t.value;
   else if(t.dataset.extra){state.extras=t.checked?[...new Set([...state.extras,t.dataset.extra])]:state.extras.filter(id=>id!==t.dataset.extra);C.saveExtras(state.extras);}
   else return;
   void refresh();
  });
  form.addEventListener('click',ev=>{
   const t=ev.target.closest('button');if(!t||locked)return;
   if(t.hasAttribute('data-fx-apply'))void refresh(input.coupon.value.trim().toUpperCase(),true);
   else if(t.hasAttribute('data-fx-clear'))void refresh('',true);
   else if(t.hasAttribute('data-fx-refresh'))void refresh();
   else if(t.hasAttribute('data-fx-member-add')||t.hasAttribute('data-fx-member-remove')){state.member=t.hasAttribute('data-fx-member-add')?{plan:'vip',period:'monthly'}:null;C.put(sessionStorage,memberKey,state.member?JSON.stringify(state.member):null);void refresh();}
  });
  input.coupon.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();find('[data-fx-apply]').click();}});
  const cartChanged=()=>{if(!form.isConnected){window.removeEventListener('flagship:cart',cartChanged);return;}if(C.key()===lastCart||locked)return;lastCart=C.key();if(!F.lines().length){revision++;empty();}else void refresh();};
  window.addEventListener('flagship:cart',cartChanged);
  function lock(on){locked=on;for(const n of form.querySelectorAll('input,button,select,textarea'))n.disabled=on;form.setAttribute('aria-busy',String(on));if(!on){find('[data-fx-billing]').querySelectorAll('input,select').forEach(x=>x.disabled=input.billing_same.checked);submit.disabled=!quote;}}
  form.addEventListener('submit',async ev=>{
   ev.preventDefault();if(locked||!quote||!method()||!state.shipping)return;
   if(!input.ruo.checked||!input.responsibility.checked||!form.reportValidity())return;
   if(!/^[0-9+(). -]{7,30}$/.test(input.phone.value.trim())){input.phone.setCustomValidity('Enter a valid telephone number.');input.phone.reportValidity();input.phone.setCustomValidity('');return;}
   if(!input.billing_same.checked&&kind()==='card'&&!method().countries.includes(input.billing_country.value)){status.textContent='This payment method does not support the billing country.';return;}
   const shown=quote,payment=method(),paymentKind=kind(),fingerprint=C.key(),id=crypto.randomUUID();
   const val=k=>input[k].value.trim(),billingCountry=input.billing_same.checked?state.country:val('billing_country');
   const order={id,kind:'goods',items:C.rawLines(),name:val('first')+' '+val('last'),email:val('email'),phone:val('phone'),organization:'',address:{line1:val('line1'),line2:val('line2'),city:val('city'),region:val('region'),postal_code:val('postal'),country:state.country},research_use:true,consent:true,billing_same:input.billing_same.checked,sms_opt_in:input.sms.checked,note:val('note'),method_id:payment.id,points:0,credit_cents:0,coupon:state.code,delivery:delivery(),checkout_version:conf.config.version,...(state.member?{membership_addon:state.member}:{}),...(paymentKind==='interac'?{fx_quote:state.fx}:{})};
   const record={id,kind:paymentKind,guest,phase:'placing'};let submitted=false;
   const api=body=>D.api(s.auth,body,guest?'guest':'customer');
   lock(true);status.textContent='Verifying your total…';
   try{
    const final=await api({...order,action:'quote'});
    if(!final.quote||!sameQuote(shown,final)||fingerprint!==C.key()||paymentKind==='interac'&&(!final.fx_quote||final.currency!=='CAD'))throw Error('Your order changed. Review the updated total before continuing.');
    if(paymentKind==='interac')order.fx_quote=final.fx_quote;
    C.put(sessionStorage,pendingKey,JSON.stringify(record));submitted=true;status.textContent='Saving your order…';
    const cohort=window.PureFunnel?.cohort();
    const result=await api({...order,action:'place',quote:final.quote,...(cohort?{funnel_day:cohort}:{})});
    if(result?.id!==id||['void','refunded'].includes(result.status))throw Error('Check the status of your existing order before trying again.');
    if(paymentKind==='interac'&&(result.currency!=='CAD'||result.manual_transfer!==true||result.total_cents!==final.total_cents||result.request_only===true||!['accepted','paid','processing','shipped','delivered'].includes(result.status)))throw Error('The transfer details could not be verified.');
    let url=orderPath(id,paymentKind,guest);
    if(paymentKind!=='interac'&&final.total_cents>0){status.textContent='Opening payment…';const redirect=await D.openHostedPayment(s.auth,id,final.total_cents,final.currency,payment,{country:billingCountry},guest);if(!redirect.paid)url=redirect.url;}
    if(fingerprint===C.key())C.put(localStorage,'pp-cart',null);
    if(!guest){for(const k of ['ap-checkout-id','ap-checkout-fingerprint',memberKey])C.put(sessionStorage,k,null);}
    C.put(sessionStorage,pendingKey,JSON.stringify({...record,phase:'handed-off'}));location.assign(url);
   }catch(err){if(submitted){recover(record,err.message);return;}lock(false);state.fx=null;await refresh();status.textContent=err.message;}
  });
  selectMethod(params.get('method'));renderMethods();void refresh();
 }
 void boot();
})();
