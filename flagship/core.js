(() => {
  'use strict';
  const catalog = window.FlagshipCatalog || [];
  const products = new Map(catalog.map(p => [p.id, p]));
  const modal = id => document.getElementById(id);
  const money = dollars => window.AltaLocale?.formatMoney(dollars) ?? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(dollars);
  const image = (p,size) => p?.variants.find(v=>v.size===size)?.image || p?.variants[0]?.image || '/assets/research-vials-pure.webp';
  const thumbnail=(p,size)=>p?.variants.find(v=>v.size===size)?.thumb || p?.variants[0]?.thumb || image(p,size);
  function lines() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem('pp-cart') || '[]'); } catch { return []; }
    const valid = new Map();
    for (const item of Array.isArray(saved) ? saved.slice(0,100) : []) {
      const p=products.get(item?.id),v=p?.variants.find(v=>v.size===item.size);
      if (!v || !Number.isSafeInteger(item.qty) || item.qty<1 || item.qty>100) continue;
      const key=p.id+':'+v.size;
      valid.set(key,{key,id:p.id,name:p.name,size:v.size,price:v.price,qty:Math.min(100,item.qty+(valid.get(key)?.qty||0))});
    }
    return [...valid.values()];
  }
  let toastTimer;
  function toast(message) {
    const box=document.querySelector('[data-fs-toast]');
    if (!box) return;
    clearTimeout(toastTimer);box.textContent=message;box.hidden=false;toastTimer=setTimeout(()=>box.hidden=true,3200);
  }
  function announceCart() {
    const items=lines(),total=items.reduce((n,x)=>n+x.qty,0);
    for(const n of document.querySelectorAll('[data-fs-count]')){n.textContent=String(total);n.hidden=!total;}
    window.dispatchEvent(new CustomEvent('flagship:cart',{detail:{items}}));
  }
  function save(items,added) {
    try {localStorage.setItem('pp-cart',JSON.stringify(items));}
    catch {throw Error('Your cart could not be saved. Allow browser storage and try again.');}
    try {localStorage.removeItem('ap-research-cart-origin-v1');} catch {}
    announceCart();
    const positive=(Array.isArray(added)?added:[added]).filter(line=>line?.qty>0);
    if(positive.length)window.dispatchEvent(new CustomEvent('pure:cart-added',{detail:positive.map(({id,name,price,qty})=>({id,name,price,qty}))}));
  }
  function openCart(){
    const d=modal('fs-cart');if(!d)return;
    for(const other of document.querySelectorAll('dialog[open]')){if(other.id==='fs-age')return;if(other!==d)other.close();}
    if(!d.open)d.showModal();
    window.dispatchEvent(new Event('flagship:cart-open'));
  }
  function addItems(selections,{open=true}={}){
    if(!Array.isArray(selections)||!selections.length)throw Error('Select an available item.');
    const items=lines(), added=[];
    for(const {id,size,qty=1} of selections){
      const product=products.get(id),variant=product?.variants.find(v=>v.size===size);
      if(!variant||!Number.isSafeInteger(qty)||qty<1||qty>100)throw Error('Select an available size and quantity.');
      const key=id+':'+size,line=items.find(x=>x.key===key);
      if(!line&&items.length>=60)throw Error('A cart can hold up to 60 distinct items.');
      if(line&&line.qty+qty>100)throw Error('A cart can hold up to 100 units of each size.');
      const selection={key,id,name:product.name,price:variant.price,size,qty};
      if(line)line.qty+=qty;else items.push({...selection});
      added.push(selection);
    }
    save(items,added);
    if(open)openCart();
    return true;
  }
  const add=(selection,options)=>addItems([selection],options);
  function setQuantity(key,qty){
    if(!Number.isSafeInteger(qty)||qty<0||qty>100)throw Error('Quantity must be between 0 and 100.');
    const items=lines(),line=items.find(x=>x.key===key);if(!line)return false;
    const added={...line,qty:qty-line.qty};line.qty=qty;
    save(items.filter(x=>x.qty>0),added);return true;
  }
  const selections={};
  const searchable=value=>String(value).toLowerCase().trim().replace(/(\d)\s+(?=(?:mg|mcg|ml|iu)\b)/g,'$1');
  const searchTerms=value=>searchable(value).split(/\s+/).filter(Boolean);
  const searchIndex=(product,variants=product.variants)=>searchable([product.name,searchable(product.name).replace(/[^a-z0-9]+/g,''),product.sku_code,product.group,...variants.map(v=>v.size)].join(' '));
  window.Flagship={catalog,lines,add,addItems,setQuantity,openCart,money,image,thumbnail,toast,selections,searchTerms,searchable,searchIndex,product:id=>products.get(id)};
  window.addEventListener('storage',e=>{if(e.key==='pp-cart'||e.key===null)announceCart();});
  window.addEventListener('pageshow',announceCart);
  function results(query=''){
    const box=modal('fs-hits');if(!box)return;
    const terms=searchTerms(query);
    const matches=catalog.filter(p=>{const text=searchIndex(p);return terms.every(t=>text.includes(t));}).slice(0,terms.length?8:4);
    box.replaceChildren();
    for(const p of matches){
      const v=p.variants.find(v=>terms.includes(searchable(v.size)))||p.variants[0];
      const a=document.createElement('a'),img=document.createElement('img'),label=document.createElement('strong'),price=document.createElement('span');
      a.href='/product/'+encodeURIComponent(p.id)+'?size='+encodeURIComponent(v.size);img.src=thumbnail(p,v.size);img.alt='';img.width=40;img.height=48;
      label.textContent=p.name;const size=document.createElement('small');size.textContent=v.size.replace(/(\d)(mg|mcg|mL|IU)/i,'$1 $2');label.append(size);price.textContent=money(v.price);a.append(img,label,price);box.append(a);
    }
    if(!matches.length){const p=document.createElement('p');p.textContent='No products match this search.';box.append(p);}
  }
  document.addEventListener('click',e=>{
    const control=e.target.closest('[data-fs-open],[data-fs-close],[data-fs-accept]');if(!control)return;
    if(control.hasAttribute('data-fs-accept')){
      const d=modal('fs-age');document.cookie='pure_age='+d.dataset.age+'-v1; Max-Age=2592000; Path=/; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');d.close();return;
    }
    if(control.hasAttribute('data-fs-close')){control.closest('dialog')?.close();return;}
    const id=control.dataset.fsOpen;if(id==='fs-cart'){openCart();return;}
    const d=modal(id);if(!d||d.open)return;
    d.showModal();
    if(id==='fs-search'){const q=modal('fs-query');results(q.value);q.focus({preventScroll:true});}
  });
  modal('fs-query')?.addEventListener('input',e=>results(e.target.value));
  for(const d of document.querySelectorAll('dialog.fs-overlay:not(#fs-age)')){
    d.addEventListener('click',e=>{if(e.target!==d)return;const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close();});
  }
  const age=modal('fs-age');
  if(age){
    const accepted=document.cookie.split(';').some(s=>s.trim()==='pure_age='+age.dataset.age+'-v1');
    let migrated=false;
    try{
      const old=JSON.parse(localStorage.getItem('ap-age-verified')||'null'),match=typeof old==='string'&&/^welcome-[12]:(?:[A-Z]{2}|unknown):(\d{2})$/.exec(old);
      if(match&&Number(match[1])>=Number(age.dataset.age)){document.cookie='pure_age='+age.dataset.age+'-v1; Max-Age=2592000; Path=/; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');localStorage.removeItem('ap-age-verified');migrated=true;}
    }catch{}
    if(!accepted&&!migrated){age.addEventListener('cancel',e=>e.preventDefault());age.showModal();age.querySelector('button')?.focus({preventScroll:true});}
  }
  const ref=new URLSearchParams(location.search).get('ref');
  if(ref && /^[A-Z0-9][A-Z0-9_-]{2,23}$/i.test(ref) && !document.querySelector('script[src*="conversion-ui.js"]')){
    const count_start=navigator.globalPrivacyControl!==true && navigator.doNotTrack!=='1' && window.doNotTrack!=='1' && navigator.webdriver!==true && !document.prerendering;
    window.PurePartnerVisit=fetch('/api/customer-config?partner=visit',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'visit',code:ref,count_start})}).catch(()=>{});
  }
  announceCart();
  window.dispatchEvent(new Event('pure:storefront-view'));
})();
