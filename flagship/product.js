(() => {
  'use strict';
  const root=document.querySelector('[data-fd-product]');
  const store=window.Flagship;
  if(!root||!store||root.dataset.mounted)return;
  const product=store.product(root.dataset.fdProduct);
  if(!product)return;
  root.dataset.mounted='true';
  const get=selector=>root.querySelector(selector);
  const all=selector=>Array.from(root.querySelectorAll(selector));
  const sizeInput=get('.fd-strength'),modes=get('.fd-offers'),quantity=get('#fd-quantity');
  const status=get('[data-fd-status]'),inline=get('.fd-config [data-fd-submit]');
  const pricing=window.PureQuantityPricing;
  const key='ap-bulk-draft-v2',bulkMinimum=Number(modes.querySelectorAll('input')[1].value);
  let variant=product.variants.find(v=>v.size===new URLSearchParams(location.search).get('size'))||product.variants[0];
  let bulk=false,busy=false;
  const text=(selector,value)=>all(selector).forEach(el=>{el.textContent=value;});
  function draft() {
    const rows=JSON.parse(localStorage.getItem(key)||'[]');
    if(!Array.isArray(rows))throw Error('Your saved bulk order could not be read. Review it on the Bulk Orders page.');
    const valid=new Map();
    for(const row of rows){
      if(!store.product(row?.id)?.variants.some(v=>v.size===row.size)||!Number.isSafeInteger(row.qty)||row.qty<1||row.qty>100)throw Error('Review your saved bulk order on the Bulk Orders page before adding another selection.');
      const id=row.id+':'+row.size;
      const previous=valid.get(id);
      if(previous)previous.qty+=row.qty;
      else valid.set(id,{id:row.id,size:row.size,qty:row.qty});
      if(valid.get(id).qty>100)throw Error('Review the quantity in your saved bulk order.');
    }
    return [...valid.values()];
  }
  function validQty() {
    const qty=quantity.valueAsNumber,min=bulk?bulkMinimum:1;
    return Number.isInteger(qty)&&qty>=min&&qty<=100?qty:null;
  }
  function existingUnits(){
    if(!bulk)return 0;
    try{return draft().filter(row=>row.id===product.id).reduce((sum,row)=>sum+row.qty,0);}
    catch{return 0;}
  }
  function totals() {
    const qty=validQty(),unit=Math.round(variant.price*100);
    const existing=existingUnits(),gross=qty===null?null:unit*qty;
    const saved=bulk&&qty!==null&&pricing?pricing.bulkDiscountCents(gross,existing+qty):0;
    const net=qty===null?null:gross-saved;
    return {qty,net,saved,existing};
  }
  function draw() {
    const {qty,net,saved,existing}=totals();
    const fmt=store.money,available=qty!==null&&(!bulk||!!pricing);
    text('[data-fd-list]',fmt(variant.price));
    text('[data-fd-strength]',variant.size);
    text('[data-fd-total], [data-fd-dock-total]',available?fmt(net/100):'—');
    text('[data-fd-total-label]',bulk?'Bulk item total':'Item total');
    text('[data-fd-dock-strength]',variant.size+' · '+(qty===null?'Set quantity':qty+' '+(qty===1?'unit':'units')));
    text('[data-fd-breakdown]',available?(bulk?'Average per unit · ':'Per unit · ')+fmt(net/qty/100):'Enter a whole quantity from '+quantity.min+' to 100.');
    const saving=get('[data-fd-saving]');saving.hidden=!available||!saved;
    if(saved)saving.textContent='Save '+fmt(saved/100)+' on this selection'+(existing?' with '+existing+' '+(existing===1?'unit':'units')+' already in your bulk order.':'.');
    get('[data-fd-bulk-note]').hidden=!bulk;
    text('[data-fd-cta-label]',bulk?'Review bulk order':'Add to cart');
    for(const button of all('[data-fd-submit]'))button.disabled=!available||busy;
    get('[data-fd-step="-1"]').disabled=qty!==null&&qty<=Number(quantity.min);
    get('[data-fd-step="1"]').disabled=qty===100;
    for(const el of all('[data-fd-related-price]'))el.textContent=fmt(Number(el.dataset.fdRelatedPrice));
    if(!pricing&&bulk)status.textContent='Bulk pricing is currently unavailable. Review your selection on the Bulk Orders page.';
  }
  function chooseSize(size,changeUrl=false){
    variant=product.variants.find(v=>v.size===size)||product.variants[0];
    for(const input of all('[name=fd-strength]'))input.checked=input.value===variant.size;
    for(const img of all('[data-fd-image]')){
      const next=store.image(product,variant.size);
      if(img.getAttribute('src')!==next)img.src=next;
      img.alt=product.name+' '+variant.size+(img.closest('.fd-label')?', label detail':', full product view');
    }
    for(const link of all('[data-fd-coa]'))link.href='/coas?'+new URLSearchParams({product:product.id,size:variant.size});
    if(changeUrl){const next=new URL(location.href);next.searchParams.set('size',variant.size);history.replaceState(history.state,'',next);}
    store.selections[product.id]=variant.size;
    draw();
    window.dispatchEvent(new CustomEvent('pure:storefront-view',{detail:{id:product.id,size:variant.size}}));
  }
  function updateTier(){
    if(!bulk)return;
    const qty=validQty();if(qty===null)return;
    const thresholds=all('[name=fd-mode]').map(input=>Number(input.value)).filter(n=>n>1&&n<=qty);
    const current=Math.max(...thresholds);
    for(const input of all('[name=fd-mode]'))input.checked=Number(input.value)===current;
  }
  sizeInput.addEventListener('change',event=>{status.textContent='';chooseSize(event.target.value,true);});
  modes.addEventListener('change',event=>{
    const count=Number(event.target.value);
    bulk=count>1;quantity.min=String(bulk?bulkMinimum:1);quantity.value=String(count);status.textContent='';draw();
  });
  quantity.addEventListener('input',()=>{status.textContent='';updateTier();draw();});
  async function addBulk(qty){
    const save=()=>{
      const rows=draft(),line=rows.find(row=>row.id===product.id&&row.size===variant.size);
      if(line&&line.qty+qty>100)throw Error('Your bulk order already has '+line.qty+' of this size. Each size can have up to 100 units.');
      if(!line&&rows.length>=60)throw Error('A bulk order can hold up to 60 different items.');
      if(line)line.qty+=qty;
      else rows.push({id:product.id,size:variant.size,qty});
      localStorage.setItem(key,JSON.stringify(rows));
    };
    if(navigator.locks?.request)await navigator.locks.request('pure-bulk-order',save);else save();
    location.assign('/bulk-orders?'+new URLSearchParams({product:product.id,size:variant.size}));
  }
  root.addEventListener('click',async event=>{
    const step=event.target.closest('[data-fd-step]');
    if(step){
      const min=Number(quantity.min),current=Number.isInteger(quantity.valueAsNumber)?quantity.valueAsNumber:min;
      quantity.value=String(Math.max(min,Math.min(100,current+Number(step.dataset.fdStep))));updateTier();status.textContent='';draw();return;
    }
    if(event.target.closest('[data-fd-edit]')){
      event.preventDefault();sizeInput.scrollIntoView({block:'center'});sizeInput.querySelector(':checked')?.focus({preventScroll:true});return;
    }
    if(event.target.closest('[data-fd-show-case]')){
      event.preventDefault();showSlide(2);get('.fd-stage').scrollIntoView({block:'center'});return;
    }
    if(!event.target.closest('[data-fd-submit]')||busy)return;
    const qty=validQty();
    if(!qty){quantity.focus();return;}
    status.textContent='';busy=true;draw();
    try{
      if(bulk){await addBulk(qty);return;}
      store.add({id:product.id,size:variant.size,qty},{open:true});
    }catch(error){
      const message=error instanceof Error&&error.name!=='SecurityError'&&error.name!=='QuotaExceededError'&&!(error instanceof SyntaxError)?error.message:'Your selection could not be saved. Check browser storage and try again.';
      status.textContent=message;store.toast(message);
    }
    busy=false;draw();
  });
  const gallery=get('.fd-gallery'),slides=all('[data-fd-slide]');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const packaging=get('#fd-packaging'),film=get('[data-fd-film]'),filmToggle=get('[data-fd-film-toggle]');
  let filmVisible=false,manualPlay=false,manualPause=false;
  function playFilm(){
    if(!film.hasAttribute('src'))film.src=film.dataset.fdFilm;
    film.muted=true;
    film.play().catch(()=>{});
  }
  function updateFilm(){
    const allow=manualPlay||(!reduced.matches&&!navigator.connection?.saveData&&!manualPause);
    if(filmVisible&&!document.hidden&&allow)playFilm();
    else film.pause();
  }
  function filmLabel(){
    filmToggle.textContent=film.paused?'Play film':'Pause film';
    filmToggle.setAttribute('aria-label',film.paused?'Play packaging film':'Pause packaging film');
  }
  filmToggle.hidden=false;
  filmToggle.addEventListener('click',()=>{
    manualPlay=film.paused;manualPause=!manualPlay;
    if(manualPlay)playFilm();else film.pause();
  });
  film.addEventListener('play',filmLabel);
  film.addEventListener('playing',()=>{packaging.dataset.filmReady='true';});
  film.addEventListener('pause',filmLabel);
  film.addEventListener('error',()=>{
    delete packaging.dataset.filmReady;
    filmToggle.hidden=true;
  });
  if('IntersectionObserver' in window){
    const visibility=new IntersectionObserver(([entry])=>{
      filmVisible=entry.intersectionRatio>=.5;
      if(!filmVisible)manualPlay=false;
      updateFilm();
    },{threshold:[0,.5]});
    visibility.observe(packaging);
  }
  reduced.addEventListener('change',()=>{manualPlay=false;updateFilm();});
  navigator.connection?.addEventListener?.('change',()=>{manualPlay=false;updateFilm();});
  document.addEventListener('visibilitychange',updateFilm);
  window.addEventListener('pagehide',()=>film.pause());
  function activeSlide(){return Math.max(0,Math.min(slides.length-1,Math.round(gallery.scrollLeft/Math.max(1,gallery.clientWidth))));}
  function showSlide(index){gallery.scrollTo({left:gallery.clientWidth*index,behavior:reduced.matches?'auto':'smooth'});}
  slides.forEach((button,i)=>button.addEventListener('click',()=>showSlide(i)));
  let frame=0;
  gallery.addEventListener('scroll',()=>{
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;slides.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===activeSlide())));});
  },{passive:true});
  gallery.addEventListener('keydown',event=>{
    const directions={ArrowRight:1,ArrowLeft:-1};if(!Object.hasOwn(directions,event.key))return;
    event.preventDefault();showSlide(Math.max(0,Math.min(slides.length-1,activeSlide()+directions[event.key])));
  });
  if('IntersectionObserver' in window){
    const header=getComputedStyle(document.documentElement).getPropertyValue('--fs-header');
    const observer=new IntersectionObserver(([entry])=>{root.dataset.inlineVisible=String(entry.intersectionRatio>=.98);},{threshold:[0,.98,1],rootMargin:'-'+(parseFloat(header)||56)+'px 0px -1px 0px'});
    observer.observe(inline);
  }
  window.AltaLocale?.onChange?.(draw);
  window.addEventListener('storage',event=>{if(!event.key||event.key===key)draw();});
  window.addEventListener('pageshow',()=>{busy=false;draw();});
  chooseSize(variant.size);
})();
