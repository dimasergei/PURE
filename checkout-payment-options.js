(() => {
 'use strict';const root=document.getElementById('payment-options-live');if(!root)return;
 const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
 (async()=>{try{const r=await fetch('/api/customer-config?checkout=public',{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error('Payment availability could not be checked.');root.replaceChildren();
  const available=key=>(d.payment_options||[]).find(option=>option.key===key&&option.status==='available');
  const currency=key=>(d.methods||[]).find(m=>m.id===available(key)?.method_id)?.currency;
  const card=currency('card'),notes=[];
  if(card==='CAD'||card==='USD')notes.push('Card payments are in '+card+'.');
  if(currency('crypto')==='USD')notes.push('USDC payments are quoted in USD.');
  if(available('interac'))notes.push('Pay by Interac e-Transfer in CAD with a Canadian shipping address.');
  notes.push('Your final total is shown before you place the order.');
  root.append(make('p',notes.join(' ')));
  for(const option of d.payment_options||[]){const c=make('article','');c.className='ap-panel';c.append(make('h2',option.key==='interac'?'Interac e-Transfer (CAD)':option.name),make('p',option.description));
   if(option.discount_policy)c.append(make('p',option.discount_policy));
   if(option.status==='available'){const a=make('a','CONTINUE TO CHECKOUT');a.href='/checkout?method='+encodeURIComponent(option.method_id);a.className='ap-button';c.append(a);}
   else c.append(make('p','SETUP PENDING'));
   root.append(c);
  }
  const stamp=document.getElementById('payment-options-updated');if(stamp)stamp.textContent='Availability checked '+new Date().toLocaleString();
 }catch(e){root.replaceChildren(make('p',e.message));}})();
})();
