/* Customer-editable contact information is never used as payment or entitlement authority. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const field=(label,name,value='',auto='',extra='')=>`<label>${label}<input name="${name}" value="${esc(value)}" autocomplete="${auto}" ${extra}></label>`;
 const notice=(el,text,error=false)=>{el.textContent=text;el.className=error?'account-error':'account-message';};
 function addressFields(kind,a={}){return `<fieldset class="ae-panel"><legend>${kind==='shipping'?'Shipping address':'Billing address'}</legend><p class="account-muted">${kind==='shipping'?'Used to fill your delivery details at checkout.':'Saved for your billing records.'}</p><div class="ae-fields">${field('Recipient name',kind+'_name',a.name,'section-'+kind+' name','maxlength="120"')}${field('Company / laboratory',kind+'_organization',a.organization,'section-'+kind+' organization','maxlength="180"')}${field('Street address',kind+'_line1',a.line1,'section-'+kind+' address-line1','maxlength="180"')}${field('Apartment, suite, etc. (optional)',kind+'_line2',a.line2,'section-'+kind+' address-line2','maxlength="180"')}${field('City',kind+'_city',a.city,'section-'+kind+' address-level2','maxlength="80"')}${field('State / province',kind+'_region',a.region,'section-'+kind+' address-level1','maxlength="80"')}${field('ZIP / postal code',kind+'_postal_code',a.postal_code,'section-'+kind+' postal-code','maxlength="20"')}${field('Country code',kind+'_country',a.country,'section-'+kind+' country','maxlength="2" pattern="[A-Za-z]{2}" placeholder="US"')}</div></fieldset>`;}
 function profilePayload(values){
  const text=(key,max)=>String(values[key]||'').trim().slice(0,max);
  const full_name=text('full_name',120);if(full_name.length<2)throw Error('Enter a display name of at least two characters.');
  const address=kind=>Object.fromEntries(['name','organization','line1','line2','city','region','postal_code','country'].map(k=>[k,k==='country'?text(kind+'_'+k,2).toUpperCase():text(kind+'_'+k,k==='name'?120:k==='organization'||k.startsWith('line')?180:k==='postal_code'?20:80)]));
  return {full_name,first_name:text('first_name',60),last_name:text('last_name',60),alta_profile:{phone:text('phone',40),organization:text('organization',180),shipping:address('shipping'),billing_same_as_shipping:values.billing_same==='on',billing:values.billing_same==='on'?address('shipping'):address('billing')}};
 }
 async function profile(root,auth,user,callbackUrl=path=>new URL(path,location.origin).href){
  try{const result=await auth.auth.getUser();if(result.error||!result.data?.user)throw Error('Please sign in again.');user=result.data.user;}catch(e){root.textContent=e.message;return;}
  const meta=user.user_metadata||{},p=meta.alta_profile||{};
  root.innerHTML=`<form id="ae-profile" class="ae-form"><section class="ae-panel"><h2>Contact details</h2><p class="account-muted">Keep your contact information and delivery addresses up to date.</p><div class="ae-fields">${field('First name','first_name',meta.first_name,'given-name','maxlength="60"')}${field('Last name','last_name',meta.last_name,'family-name','maxlength="60"')}${field('Display name','full_name',meta.full_name,'nickname','required minlength="2" maxlength="120"')}${field('Phone number','phone',p.phone,'tel','type="tel" maxlength="40"')}${field('Company / laboratory','organization',p.organization,'organization','maxlength="180"')}</div></section>${addressFields('shipping',p.shipping)}<label class="ap-checkbox-label ae-billing-check"><input type="checkbox" name="billing_same" ${p.billing_same_as_shipping?'checked':''}> Billing address is the same as shipping</label><div id="ae-billing">${addressFields('billing',p.billing)}</div><div class="ae-actions"><button class="ap-button" type="submit">Save profile and addresses</button><p role="status" aria-live="polite"></p></div></form><section class="ae-panel ae-security"><h2>Sign-in &amp; security</h2><form id="ae-email" class="ae-form"><div class="ae-fields">${field('Email address','email',user.email,'email','required type="email" maxlength="254"')}</div><p class="account-muted">Changing your sign-in email requires email confirmation. Earlier guest orders are linked by the email used at purchase; contact support if you need help finding them after a change.</p><button class="ap-button ap-button-secondary" type="submit">Update email address</button><p role="status" aria-live="polite"></p></form><hr><h3>Password</h3><p>Use a secure email link to set or change your password.</p><button id="ae-password" type="button" class="ap-button ap-button-secondary">Send password change link</button><p id="ae-password-status" role="status" aria-live="polite"></p></section>`;
  const form=root.querySelector('#ae-profile'),billing=root.querySelector('#ae-billing');
  const toggle=()=>{billing.hidden=form.elements.billing_same.checked;for(const el of billing.querySelectorAll('input'))el.disabled=form.elements.billing_same.checked;};
  form.elements.billing_same.onchange=toggle;toggle();
  form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button'),out=form.querySelector('[role="status"]');button.disabled=true;try{const payload=profilePayload(Object.fromEntries(new FormData(form)));const result=await auth.auth.updateUser({data:payload});if(result.error)throw result.error;notice(out,'Your profile and addresses are saved. Existing orders keep their original delivery details.');}catch(e){notice(out,e.message||'Your profile could not be saved.',true);}finally{button.disabled=false;}};
  const emailForm=root.querySelector('#ae-email');emailForm.onsubmit=async e=>{e.preventDefault();const email=emailForm.elements.email.value.trim(),button=emailForm.querySelector('button'),out=emailForm.querySelector('[role="status"]');if(email.toLowerCase()===String(user.email).toLowerCase())return notice(out,'This is already your sign-in email.');button.disabled=true;try{const result=await auth.auth.updateUser({email},{emailRedirectTo:callbackUrl('/account')});if(result.error)throw result.error;notice(out,'Email change requested. Follow the confirmation instructions sent to your email addresses before using the new sign-in address.');}catch(e){notice(out,e.message||'Email change could not be requested.',true);}finally{button.disabled=false;}};
  root.querySelector('#ae-password').onclick=async e=>{const button=e.currentTarget,out=root.querySelector('#ae-password-status');button.disabled=true;try{const result=await auth.auth.resetPasswordForEmail(user.email,{redirectTo:callbackUrl('/account/reset-password')});if(result.error)throw result.error;notice(out,'Check your account email for the secure password change link.');}catch(e){notice(out,e.message||'The email could not be sent. Please try again.',true);}finally{button.disabled=false;}};
 }
 async function reviewRequest(auth, body) {
  const {data}=await auth.auth.getSession();
  if(!data.session)throw Error('Sign in to continue.');
  const response=await fetch('/api/customer-config?reviews=credit',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body)});
  const result=await response.json();
  if(!response.ok)throw Error(result.error || 'Reviews are temporarily unavailable.');
  return result;
 }

 async function productReview(root,auth,productId) {
  const panel=document.createElement('section');
  panel.className='ae-panel';
  const title=document.createElement('h2');
  title.textContent='Review your product';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.textContent='Checking your purchase…';
  panel.append(title,status);root.prepend(panel);
  const messages={
   pending:'Your product review is awaiting moderation.',
   approved:'Your review has been published.',
   rejected:'Your review was not published.',
   ineligible:'Product reviews open seven days after a verified order has been marked delivered.'
  };
  try {
   const result=await reviewRequest(auth,{action:'product_eligibility',product_id:productId});
   title.textContent='Review '+result.name;
   const link=document.createElement('a');
   link.href='/product/'+encodeURIComponent(productId)+'#reviews';
   link.textContent='View product reviews';
   panel.append(link);
   if(result.status!=='eligible'){
    status.textContent=messages[result.status] || 'Review eligibility is unavailable.';
    return;
   }
   status.textContent='Share your experience with the product, packaging or documentation. Product feedback is voluntary. The separate order review has its own reward terms.';
   const form=document.createElement('form');
   form.className='ae-form';
   form.innerHTML='<label>Rating<select name="rating" required><option value="">Select a rating</option><option value="5">5 out of 5</option><option value="4">4 out of 5</option><option value="3">3 out of 5</option><option value="2">2 out of 5</option><option value="1">1 out of 5</option></select></label><label>Public feedback<textarea name="feedback" rows="4" maxlength="1500" required></textarea></label><p>Leave out contact details and order numbers. Approved feedback appears with a verified purchase label.</p><button class="ap-button" type="submit">Submit for review</button>';
   panel.insertBefore(form,link);
   form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    button.disabled=true;
    try{
     await reviewRequest(auth,{action:'submit_product',product_id:productId,rating:Number(form.elements.rating.value),feedback:form.elements.feedback.value});
     form.remove();status.textContent=messages.pending;
    }catch(error){status.textContent=error.message;button.disabled=false;}
   };
  }catch(error){status.textContent=error.message || 'Reviews are temporarily unavailable.';}
 }
 async function orders(root,auth,user,legacyApi,legacyCard){
  await window.AltaLocale?.countryReady;
  const usMarket=window.AltaLocale?.country==='US';
  const query=new URLSearchParams(location.search),view=['history','tracking','pending'].includes(query.get('view'))?query.get('view'):'all';
  root.innerHTML=`<nav class="ae-subnav ae-order-views" aria-label="Order views">${[['all','All orders'],['tracking','Tracking'],['pending','Awaiting payment'],['history','Earlier orders']].map(([id,label])=>`<a href="/account/purchases${id==='all'?'':'?view='+id}" ${id===view?'aria-current="page"':''}>${label}</a>`).join('')}</nav><div class="ae-order-tools"><label>Search orders<input id="ae-order-search" type="search" placeholder="Order number, product or carrier"></label><a class="ap-button ap-button-secondary" href="/shop">Continue shopping</a></div><p id="ae-search-count" role="status"></p><section id="ae-current-orders"></section><section id="ae-earlier-orders"></section>`;
  const productId=query.get('product_review');
  const review=query.get('review');
  if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(review||'')){
   const panel=document.createElement('section');panel.className='ae-panel';
   panel.innerHTML='<h2>Review your order</h2><p>Share an honest rating. '+(usMarket?'Eligible customers receive US$50 store credit regardless of rating, once every 90 days.':'Eligible customers can receive account credit regardless of rating, once every 90 days. <a href="/rewards">Read reward eligibility and redemption terms.</a>')+'</p><form class="ae-form"><label>Rating <select name="rating" required><option value="">Select a rating</option><option value="5">5 out of 5</option><option value="4">4 out of 5</option><option value="3">3 out of 5</option><option value="2">2 out of 5</option><option value="1">1 out of 5</option></select></label><button class="ap-button">Submit review</button></form><p role="status"></p>';
   root.prepend(panel);
   const form=panel.querySelector('form'),status=panel.querySelector('[role=status]');
   form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('button');submit.disabled=true;
    try{
     const result=await reviewRequest(auth,{action:'submit',invoice_id:review,rating:Number(form.elements.rating.value)});
     form.hidden=true;status.textContent='Review submitted.';
     if(result.code&&!result.redeemed){
      const redeem=document.createElement('button');redeem.className='ap-button';redeem.type='button';redeem.textContent=usMarket?'Redeem US$50 store credit':'Claim account credit';
      panel.append(redeem);
      redeem.onclick=async()=>{redeem.disabled=true;try{await reviewRequest(auth,{action:'redeem',code:result.code});status.textContent=usMarket?'US$50 store credit added to your account.':'Account credit added. It is currently unavailable for checkout in your location.';redeem.remove();}catch(error){status.textContent=error.message;redeem.disabled=false;}};
     }
    }catch(error){status.textContent=error.message;submit.disabled=false;}
   };
  }
  const current=root.querySelector('#ae-current-orders'),earlier=root.querySelector('#ae-earlier-orders');
  const tasks=[];
  if(/^[a-z0-9][a-z0-9-]{0,79}$/.test(productId||''))tasks.push(productReview(root,auth,productId));
  if(view!=='history')tasks.push(window.DirectCheckout.orders(current,auth,user,{view}));
  if(view!=='pending'&&!query.get('id'))tasks.push((async()=>{try{const result=await legacyApi(),rows=(result.orders||[]).filter(o=>view!=='tracking'||o.tracking_number||o.tracking_url);earlier.innerHTML='<h2>Earlier orders</h2>'+(rows.length?rows.map(legacyCard).join(''):'<p class="account-muted">'+(view==='tracking'?'No earlier orders have tracking yet.':'No earlier orders are linked to this email.')+'</p>');}catch(e){earlier.innerHTML='<p role="alert">Earlier orders could not be loaded. Please refresh to try again.</p>';}})());
  await Promise.all(tasks);
  const input=root.querySelector('#ae-order-search');input.oninput=()=>{const term=input.value.trim().toLowerCase();let count=0;for(const card of root.querySelectorAll('article')){card.hidden=!!term&&!card.textContent.toLowerCase().includes(term);if(!card.hidden)count++;}root.querySelector('#ae-search-count').textContent=term?count+' matching order'+(count===1?'':'s'):'';};
 }
 async function rewards(root,auth,path){root.innerHTML=`<nav class="ae-subnav" aria-label="Rewards views"><a href="/account/points" ${path.endsWith('points')?'aria-current="page"':''}>Points</a><a href="/account/store-credit" ${path.endsWith('store-credit')?'aria-current="page"':''}>Store credit</a></nav><div id="ae-balance"></div>`;await window.DirectCheckout.balance(root.querySelector('#ae-balance'),auth,path);}
 window.AccountExperience={profile,profilePayload,orders,rewards};
})();
