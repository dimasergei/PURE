(()=>{
 'use strict';
 const F=window.Flagship;
 if(!F)return;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=(v,c='USD')=>Number.isSafeInteger(v)?new Intl.NumberFormat('en-US',{style:'currency',currency:c,currencyDisplay:'narrowSymbol'}).format(v/100):'—';
 const display=cents=>F.money(cents/100);
 const rawLines=()=>F.lines().map(({id,size,qty})=>({id,size,qty}));
 const key=()=>JSON.stringify(rawLines());
 function read(store,k){try{return store.getItem(k);}catch{return null;}}
 function put(store,k,v){try{if(v==null)store.removeItem(k);else store.setItem(k,v);}catch{}}
 function coupon(){const code=(read(localStorage,'ap-checkout-coupon')||read(localStorage,'ap-cart-coupon')||'').trim().toUpperCase();return /^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(code)&&code!=='BOGO'?code:'';}
 function saveCoupon(code){for(const k of ['ap-checkout-coupon','ap-cart-coupon'])put(localStorage,k,code||null);}
 function extras(settings){
  let chosen=null;try{chosen=JSON.parse(read(sessionStorage,'ap-v2-cart-extras:'+key())||'null');}catch{}
  const prior=Array.isArray(chosen)?chosen:[],available=(settings.delivery_options||[]).filter(o=>o.kind==='extra'&&o.enabled===true);
  let protection=read(sessionStorage,'ap-checkout-protection');
  if(!['false','true'].includes(protection)){protection=String(!Array.isArray(chosen)||prior.includes('protection')||read(localStorage,'ap-shipping-country')!=='US');put(sessionStorage,'ap-checkout-protection',protection);}
  return available.filter(o=>o.id==='protection'?protection==='true':prior.includes(o.id)).map(o=>o.id).sort();
 }
 function saveExtras(ids){put(sessionStorage,'ap-v2-cart-extras:'+key(),JSON.stringify(ids));put(sessionStorage,'ap-checkout-protection',String(ids.includes('protection')));}
 async function json(url,options={}){
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options});
  const body=await response.json().catch(()=>null);
  if(!response.ok||!body)throw Object.assign(Error(body?.error||'Checkout information could not be loaded. Try again.'),{status:response.status});
  return body;
 }
 let sdkPromise,authPromise,publicPromise;
 function sdk(){
  if(window.supabase?.createClient)return Promise.resolve(window.supabase);
  if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/flagship/supabase.js';s.onload=()=>window.supabase?.createClient?resolve(window.supabase):reject(Error('Account service unavailable.'));s.onerror=()=>reject(Error('Account service unavailable.'));document.head.append(s);}).catch(error=>{sdkPromise=null;throw error;});
  return sdkPromise;
 }
 async function session(){
  let saved=false;
  try{saved=Object.keys(localStorage).some(k=>/^sb-.+-auth-token$/.test(k)&&!!localStorage.getItem(k));}catch{}
  if(!saved)return {auth:null,user:null,token:null};
  if(!authPromise)authPromise=Promise.all([json('/api/customer-config'),sdk()]).then(([conf,lib])=>lib.createClient(conf.supabaseUrl,conf.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}})).catch(error=>{authPromise=null;throw error;});
  const auth=await authPromise,{data,error}=await auth.auth.getSession();
  if(error)throw error;
  return {auth,user:data.session?.user||null,token:data.session?.access_token||null};
 }
 function publicConfig(){return publicPromise||=json('/api/customer-config?checkout=public').catch(e=>{publicPromise=null;throw e;});}
 function country(conf,user){return [user?.user_metadata?.alta_profile?.shipping?.country,window.AltaLocale?.country,read(localStorage,'ap-shipping-country'),'US'].find(c=>conf.config?.shipping_countries?.includes(c))||conf.config?.shipping_countries?.[0]||'US';}
 async function preview(payload,s){
  const token=s.auth?(await s.auth.auth.getSession()).data?.session?.access_token:null;
  if(s.user&&!token)throw Error('Your account session expired. Sign in to review this order.');
  const q=await json('/api/customer-config?checkout=cart',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(payload)});
  if(!Number.isSafeInteger(q.total_cents)||q.total_cents<0||!['USD','CAD'].includes(q.currency))throw Error('We could not verify your order total.');
  return q;
 }
 function rows(q,format){
  const p=q.pricing||{},d=p.delivery||{};
  const amounts=[['Merchandise',p.subtotal_cents??q.subtotal_cents],...(p.membership_addon?[[p.membership_addon.name,p.membership_addon.fee_cents]]:[]),['Savings',-q.discount_cents],['Shipping',d.shipping_cents??q.shipping_cents],...(d.extras||[]).map(x=>[x.label,x.amount_cents]),['Tax',q.tax_cents]];
  return amounts.filter(([label,v])=>Number.isSafeInteger(v)&&(v||label==='Merchandise'||label==='Shipping')).map(([label,v])=>'<div class="fc-row"><span>'+esc(label)+'</span><strong>'+esc(format(v))+'</strong></div>').join('');
 }
 const qcode=q=>q.requested_coupon||(q.automatic_partner_offer?'':q.pricing?.affiliate_code||q.pricing?.coupon_code||'');
 const C={esc,money,display,rawLines,key,read,put,coupon,saveCoupon,extras,saveExtras,json,session,publicConfig,country,preview,rows,qcode};
 window.FlagshipCommerce=C;
 const dialog=document.getElementById('fs-cart');
 function bind(root){
  const find=s=>root.querySelector(s),page=root.dataset.fcRoot==='page';
  let version=0,viewKey='',bumpKey='';
  const visible=()=>page||dialog?.open;
  const code=find('[name=code]'),message=find('[data-fc-message]');
  function guide(items){
   const v=items.find(x=>x.key===bumpKey&&x.qty<100)||items.find(x=>x.qty<100);
   if(!v)return '';
   return '<div class="fc-bump"><div><strong>Add one more '+esc(v.name)+'</strong><span>'+esc(v.size)+' · '+esc(F.money(v.price))+' each before offers</span></div><button type="button" data-fc-plus="'+esc(v.key)+'" aria-label="Add one more '+esc(v.name)+' '+esc(v.size)+'">+1</button></div>';
  }
  function renderLines(items){
   const box=find('[data-fc-lines]'),previous=document.activeElement;
   const data=root.contains(previous)?{action:previous.dataset.fcAction,key:previous.dataset.key}:null;
   box.innerHTML=items.length?items.map(x=>'<article class="fc-line"><a class="fc-image" href="/product/'+encodeURIComponent(x.id)+'?size='+encodeURIComponent(x.size)+'" aria-label="'+esc(x.name)+' '+esc(x.size)+'"><img src="'+esc((F.thumbnail||F.image)(F.product(x.id),x.size))+'" alt="" width="76" height="92"></a><div class="fc-meta"><a href="/product/'+encodeURIComponent(x.id)+'?size='+encodeURIComponent(x.size)+'">'+esc(x.name)+'</a><span>'+esc(x.size)+'</span><div class="fc-quantity"><button type="button" data-key="'+esc(x.key)+'" data-fc-action="minus" aria-label="Decrease '+esc(x.name)+' quantity">−</button><span>'+x.qty+'</span><button type="button" data-key="'+esc(x.key)+'" data-fc-action="plus" '+(x.qty>=100?'disabled':'')+' aria-label="Increase '+esc(x.name)+' quantity">+</button></div></div><div class="fc-price"><strong>'+esc(F.money(x.price*x.qty))+'</strong><button data-key="'+esc(x.key)+'" data-fc-action="remove" type="button">Remove</button></div></article>').join(''):'<div class="fc-empty"><h3>Your cart is empty.</h3><a href="/shop">Explore the collection</a></div>';
   find('[data-fc-bump]').innerHTML=guide(items);
   find('[data-fc-count]').textContent=items.length?' ('+items.reduce((n,x)=>n+x.qty,0)+')':'';
   find('[data-fc-receipt]').hidden=find('[data-fc-footer]').hidden=!items.length;
   if(data?.action){const target=[...box.querySelectorAll('[data-fc-action]')].find(b=>b.dataset.fcAction===data.action&&b.dataset.key===data.key)||box.querySelector('a');target?.focus({preventScroll:true});}
  }
  async function update(candidate,edited=false){
   if(!visible())return;
   const request=++version,items=F.lines(),fingerprint=key();
   const active=()=>request===version&&key()===fingerprint&&visible();
   if(fingerprint!==viewKey||!find('[data-fc-lines]').firstChild){renderLines(items);viewKey=fingerprint;}
   if(!items.length)return;
   find('[data-fc-benefit]').textContent='';find('[data-fc-progress]').hidden=true;const subtotal=items.reduce((sum,x)=>sum+Math.round(x.price*100)*x.qty,0);find('[data-fc-totals]').innerHTML='<div class="fc-row"><span>Merchandise subtotal</span><strong>'+esc(display(subtotal))+'</strong></div>';find('[data-fc-total]').textContent='Calculating…';
   find('[data-fc-wallets]').hidden=true;find('[data-fc-retry]').hidden=true;find('[data-fc-partner]').hidden=true;message.textContent='';
   if(candidate===undefined)candidate=coupon();code.value=candidate;
   find('[data-fc-clear]').hidden=!candidate;
   try{
    const [conf,s]=await Promise.all([publicConfig(),session(),window.AltaLocale?.countryReady,window.PurePartnerVisit]);
    if(!active())return;
    const dest=country(conf,s.user),body={items:rawLines(),country:dest,method_id:null,coupon:candidate,delivery:{shipping:'economy',extras:extras(conf)}};
    let q,feedback='';
    try{q=await preview(body,s);}catch(e){
     if(!candidate||![400,403].includes(e.status))throw e;
     feedback=e.message;const fallback=edited&&coupon()!==candidate?coupon():'';
     try{q=await preview({...body,coupon:fallback},s);}catch(other){if(!fallback||![400,403].includes(other.status))throw other;q=await preview({...body,coupon:''},s);}
    }
    if(!active())return;
    const supply=F.product('bac-3'),variant=supply?.variants?.find(v=>Number.isFinite(v.price)&&v.price>0);
    const supplyEligible=items.length<60&&items.some(x=>F.product(x.id)?.category==='injectables')&&!items.some(x=>x.id==='bac-3'||x.id==='bac-10')&&!(q.pricing?.bundled_items||[]).some(x=>x.id==='gift-bac-3');
    const offer=find('[data-fc-bump]');offer.innerHTML=guide(items);
    if(supplyEligible&&variant){
     offer.insertAdjacentHTML('beforeend','<div class="fc-supply"><img width="42" height="52" src="'+esc((F.thumbnail||F.image)(supply,variant.size))+'" alt=""><div><strong>'+esc(supply.name)+'</strong><span>'+esc(variant.size)+' · '+esc(F.money(variant.price))+'</span></div><button type="button" data-fc-supply="'+esc(variant.size)+'" aria-label="Add '+esc(supply.name)+' '+esc(variant.size)+'">Add</button></div>');
    }
    const confirmed=qcode(q);saveCoupon(confirmed);code.value=confirmed;find('[data-fc-clear]').hidden=!confirmed;
    message.textContent=feedback||(edited?(confirmed?(q.pricing?.coupon_discount_cents?'Code applied.':'Code saved. The best eligible offer is applied.'):'Code removed.'):'');
    find('[data-fc-totals]').innerHTML=rows(q,display)+(q.pricing?.bogo_campaign?.free_units||[]).map(x=>'<div class="fc-row"><span>'+esc(F.product(x.id)?.name||x.id)+' · '+esc(x.size)+'</span><strong>+'+esc(x.qty)+' free</strong></div>').join('')+(q.pricing?.bundled_items||[]).map(x=>'<div class="fc-row"><span>'+esc(x.name)+'</span><strong>Included</strong></div>').join('');
    find('[data-fc-total]').textContent=display(q.total_cents);
    find('[data-fc-benefit]').textContent=['US','CA'].includes(dest)&&Number.isSafeInteger(q.free_shipping_remaining_cents)?q.free_shipping_remaining_cents>0?'Add '+display(q.free_shipping_remaining_cents)+' in eligible merchandise for free shipping.':'Free shipping unlocked.':'';
    const meter=find('[data-fc-progress]'),threshold=q.free_shipping_threshold_cents,remaining=q.free_shipping_remaining_cents;
    if(['US','CA'].includes(dest)&&Number.isSafeInteger(threshold)&&threshold>0&&Number.isSafeInteger(remaining)){
     meter.max=threshold;meter.value=Math.max(0,Math.min(threshold,threshold-remaining));meter.hidden=false;meter.setAttribute('aria-valuetext',find('[data-fc-benefit]').textContent);
    }
    find('[data-fc-partner]').hidden=!q.partner_offer_pending||!!s.user;
    find('[data-fc-wallets]').hidden=!s.user||!(conf.methods||[]).some(m=>m.native_provider==='rampex'&&m.rampex_provider==='hosted'&&m.active!==false&&m.countries?.includes(dest));
    window.PureFunnel?.mark('cart');
   }catch(error){if(active()){find('[data-fc-total]').textContent='At checkout';message.textContent=error.message;find('[data-fc-retry]').hidden=false;}}
  }
  root.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.hasAttribute('data-fc-close')){dialog.close();return;}
   if(b.hasAttribute('data-fc-retry')){void update();return;}
   if(b.hasAttribute('data-fc-clear')){void update('',true);return;}
   if(b.hasAttribute('data-fc-supply')){try{F.add({id:'bac-3',size:b.dataset.fcSupply,qty:1},{open:false});}catch(err){F.toast(err.message);}return;}
   const item=F.lines().find(x=>x.key===(b.dataset.fcPlus||b.dataset.key));
   if(!item)return;
   bumpKey=item.key;
   try{F.setQuantity(item.key,b.dataset.fcAction==='remove'?0:item.qty+(b.dataset.fcAction==='minus'?-1:1));}
   catch(err){F.toast(err.message);}
  });
  find('[data-fc-coupon]').addEventListener('submit',e=>{e.preventDefault();void update(code.value.trim().toUpperCase(),true);});
  window.addEventListener('flagship:cart',()=>{if(key()!==viewKey)void update();});
  window.addEventListener('flagship:cart-open',()=>{if(!page){void update();root.querySelector('h2')?.focus({preventScroll:true});}});
  window.addEventListener('pure:cart-added',event=>{const last=event.detail?.at(-1);if(last)bumpKey=last.id+':'+last.size;});
  void update();
 }
 document.querySelectorAll('[data-fc-root]').forEach(bind);
})();
