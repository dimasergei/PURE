/* Shared controls for PURE's service pages. Domain modules retain authentication,
   report validation, monthly plan eligibility, and provider-specific payment. */
(() => {
  'use strict';
  const root=document.querySelector('[data-fs-service]');
  if (!root) return;
  const key=root.dataset.fsService;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const get=(selector,scope=root)=>scope.querySelector(selector);
  const saved=(name,otherwise)=>{try{return JSON.parse(localStorage.getItem(name))??otherwise;}catch{return otherwise;}};
  const write=(name,value)=>{try{localStorage.setItem(name,JSON.stringify(value));return true;}catch{return false;}};
  const catalog=()=>window.Flagship?.catalog||[];
  const product=id=>catalog().find(p=>p.id===id);
  const money=value=>window.Flagship?.money?.(value)??new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value);
  const image=(p,size)=>window.Flagship?.thumbnail(window.Flagship.product(p.id)||p,size)||'';
  function normalize(rows){
    const valid=new Map();
    for(const row of Array.isArray(rows)?rows:[]){
      const p=product(row?.id),v=p?.variants.find(v=>v.size===row.size);
      if(!v||!Number.isInteger(row.qty)||row.qty<=0)continue;
      const k=p.id+':'+v.size,qty=Math.min(100,(valid.get(k)?.qty||0)+row.qty);
      valid.set(k,{id:p.id,size:v.size,key:k,qty,name:p.name,price:v.price});
      if(valid.size>=60)break;
    }
    return [...valid.values()];
  }
  const store={get catalog(){return catalog();},get cart(){return normalize(window.Flagship?.lines?.()||[]);},
    product,read:saved,write,esc:escape,image,priceMarkup:v=>escape(money(v)),money,normalizeLines:normalize,
    addItems(items){return window.Flagship.addItems(items);},
    render(){},$: (s,base=document)=>base.querySelector(s),$$:(s,base=document)=>[...base.querySelectorAll(s)]};
  window.AltaStore=store;
  let clientPromise;
  function authClient(){
    if(!clientPromise)clientPromise=(async()=>{
      if(!window.supabase?.createClient)throw Error('Account service unavailable.');
      const response=await fetch('/api/customer-config',{cache:'no-store'});
      if(!response.ok)throw Error('Account service unavailable.');
      const config=await response.json();
      return window.supabase.createClient(config.supabaseUrl,config.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
    })().catch(error=>{clientPromise=null;throw error;});
    return clientPromise;
  }
  window.AltaWorkspace={
    authClient,
    get bulkCatalog(){return catalog().filter(p=>!/\bneedles?\b/i.test(p.name));},
    renderAccountPanel(path,target,auth,user){
      if(path==='/account/membership') return window.ConversionUI.mountMembership(target,auth);
      if(path==='/account/partner') return window.ConversionUI.partner(target,auth);
      return window.AccountExperience.rewards(target,auth,path);
    }
  };
  function submitRequest(form,settings){
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      const btn=get('button[type="submit"]',form),out=get('[role="status"]',form);
      if(btn.disabled)return;
      const data=Object.fromEntries(new FormData(form)),payload=settings.payload(data,form);
      btn.disabled=true;out.textContent=settings.pending;
      try{
        const response=await fetch(settings.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        const result=await response.json();
        if(!response.ok||!settings.success(result))throw Error(result.error||'The request could not be completed. Please try again.');
        out.textContent=settings.message(result);form.reset();delete form.dataset.requestId;
      }catch(error){out.textContent=error.message||'The service could not respond. Please try again.';}
      finally{btn.disabled=false;}
    });
  }
  function bulk() {
    const all=window.AltaWorkspace.bulkCatalog,draftKey='ap-bulk-draft-v2',sizeKey='ap-bulk-size-selections-v2';
    let lines=normalize(saved(draftKey,[])),selection=saved(sizeKey,{}),category='',query='';
    if(!selection||typeof selection!=='object'||Array.isArray(selection))selection={};
    const filter=get('[data-fs-bulk-search]'),list=get('[data-fs-bulk-list]'),review=get('[data-fs-bulk-review]'),jump=get('[data-fs-bulk-jump]');
    const categoryFor=p=>p.category==='supplies'?'Supplies':'Peptides';
    const categories=[...new Set(all.map(categoryFor))];
    const params=new URLSearchParams(location.search),linked=all.find(p=>p.id===params.get('product'));
    if(linked){query=linked.name.toLowerCase();filter.value=linked.name;const size=params.get('size');if(linked.variants.some(v=>v.size===size))selection[linked.id]=size;}
    const sum=(id)=>lines.reduce((total,x)=>total+(x.id===id?x.qty:0),0);
    const netCents=(unit,qty,count)=>{const gross=Math.round(unit*100)*qty;return gross-window.PureQuantityPricing.bulkDiscountCents(gross,count);};
    const current=(p)=>p.variants.find(v=>v.size===selection[p.id])||p.variants.find(v=>lines.some(x=>x.id===p.id&&x.size===v.size))||p.variants[0];
    function row(p) {
      const variant=current(p),qty=lines.find(x=>x.id===p.id&&x.size===variant.size)?.qty||0,units=sum(p.id);
      return '<article class="fs-bulk-sku" data-fs-sku="'+escape(p.id)+'"><a class="fs-sku-image" href="/product/'+encodeURIComponent(p.id)+'?size='+encodeURIComponent(variant.size)+'"><img alt="'+escape(p.name)+'" src="'+escape(image(p,variant.size))+'" width="110" height="140" loading="lazy"></a><div class="fs-sku-content"><h3><a href="/product/'+encodeURIComponent(p.id)+'?size='+encodeURIComponent(variant.size)+'">'+escape(p.name)+'</a></h3><label class="fs-select-size"><span>Strength · unit price</span><select data-fs-size aria-label="Strength and price for '+escape(p.name)+'">'+p.variants.map(v=>'<option '+(v.size===variant.size?'selected ':'')+'value="'+escape(v.size)+'">'+escape(v.size)+' · '+escape(money(netCents(v.price,1,units)/100))+'</option>').join('')+'</select></label><div class="fs-quantity"><button type="button" data-step="-1" aria-label="Decrease '+escape(p.name)+'" '+(!qty?'disabled':'')+'>−</button><input required type="number" inputmode="numeric" min="0" max="100" step="1" aria-label="Quantity for '+escape(p.name)+'" data-fs-qty value="'+qty+'"><button type="button" data-step="1" aria-label="Increase '+escape(p.name)+'" '+(qty>=100?'disabled':'')+'>+</button><button type="button" class="fs-addten" data-step="10" '+(qty>=100?'disabled':'')+'>+10</button></div></div></article>';
    }
    function results(){
      const group=get('[data-fs-bulk-categories]');
      group.innerHTML=['',...categories].map(c=>'<button type="button" data-fs-cat="'+escape(c)+'" aria-pressed="'+(c===category)+'">'+escape(c||'All')+'</button>').join('');
      const matching=all.filter(p=>(!category||categoryFor(p)===category)&&[p.name,p.group,categoryFor(p)].join(' ').toLowerCase().includes(query));
      list.innerHTML=matching.length?matching.map(row).join(''):'<p>No matching products. Try another search.</p>';
    }
    function totals(){
      const amount=lines.reduce((n,x)=>n+netCents(x.price,x.qty,sum(x.id)),0),count=lines.reduce((n,x)=>n+x.qty,0);
      const short=[...new Set(lines.map(x=>x.id))].filter(id=>sum(id)<10);
      review.innerHTML=lines.length?'<ul class="fs-review-lines">'+lines.map(x=>'<li><div><b>'+escape(x.name)+'</b><small>'+escape(x.size)+' · '+x.qty+' units</small></div><strong>'+escape(money(netCents(x.price,x.qty,sum(x.id))/100))+'</strong><button type="button" data-fs-remove="'+escape(x.key)+'" aria-label="Remove '+escape(x.name+' '+x.size)+'">×</button></li>').join('')+'</ul><dl class="fs-totals"><div><dt>Merchandise total</dt><dd>'+escape(money(amount/100))+'</dd></div></dl>'+short.map(id=>'<p>'+escape(product(id).name)+' needs '+(10-sum(id))+' more units for bulk checkout.</p>').join('')+'<button class="fs-action" data-fs-bulk-checkout '+(short.length?'disabled':'')+'>Continue to checkout</button><p class="fs-status" role="status"></p>':'<p>Select a strength and quantity to start an order.</p>';
      jump.hidden=!count;jump.textContent='Review '+count+(count===1?' unit':' units')+' · '+money(amount/100);
    }
    function quantity(id,size,value){
      const p=product(id),variant=p?.variants.find(v=>v.size===size);
      if(!variant||!Number.isInteger(value)||value<0||value>100)return;
      const kept=lines.filter(x=>x.id!==id||x.size!==size);
      if(value&&kept.length>=60){window.alert('A bulk order supports up to 60 different strengths.');return;}
      if(value)kept.push({id,size,qty:value});
      lines=normalize(kept);write(draftKey,lines.map(({id,size,qty})=>({id,size,qty})));
      totals();
    }
    function updateCard(article,focus){
      const p=product(article.dataset.fsSku),box=document.createElement('div');
      box.innerHTML=row(p);const replacement=box.firstElementChild;article.replaceWith(replacement);
      if(focus)(replacement.querySelector(focus+':not(:disabled)')||replacement.querySelector('[data-fs-qty]'))?.focus({preventScroll:true});
    }
    root.addEventListener('click',async event=>{
      const button=event.target.closest('button');if(!button)return;
      if(button.hasAttribute('data-fs-cat')){category=button.dataset.fsCat;results();[...get('[data-fs-bulk-categories]').children].find(n=>n.dataset.fsCat===category)?.focus({preventScroll:true});return;}
      if(button.hasAttribute('data-step')){
        const article=button.closest('[data-fs-sku]'),p=product(article.dataset.fsSku),v=current(p);
        const qty=lines.find(x=>x.id===p.id&&x.size===v.size)?.qty||0;
        quantity(p.id,v.size,Math.max(0,Math.min(100,qty+Number(button.dataset.step))));updateCard(article,'[data-step="'+button.dataset.step+'"]');return;
      }
      if(button.hasAttribute('data-fs-remove')){const x=lines.find(x=>x.key===button.dataset.fsRemove);if(x){quantity(x.id,x.size,0);results();(review.querySelector('button')||get('#fs-bulk-review')).focus();}return;}
      if(button.hasAttribute('data-fs-bulk-checkout')){
        if(!lines.length||lines.some(x=>sum(x.id)<10))return;
        if(!write(draftKey,lines.map(({id,size,qty})=>({id,size,qty})))){get('[role="status"]',review).textContent='Your order could not be saved on this device. Allow browser storage and try again.';return;}
        button.disabled=true;
        if(window.PurePartnerVisit){
          let timer;
          const grace=new Promise(resolve=>{timer=setTimeout(resolve,1500);});
          try{await Promise.race([window.PurePartnerVisit,grace]);}catch{}finally{clearTimeout(timer);}
        }
        location.assign('/bulk-orders/checkout');
      }
    });
    root.addEventListener('change',event=>{
      const el=event.target,article=el.closest('[data-fs-sku]');if(!article)return;
      const p=product(article.dataset.fsSku);
      if(el.hasAttribute('data-fs-size')){selection[p.id]=el.value;write(sizeKey,selection);updateCard(article,'[data-fs-size]');}
      else if(el.hasAttribute('data-fs-qty')&&el.reportValidity()){quantity(p.id,current(p).size,Number(el.value));updateCard(article,'[data-fs-qty]');}
    });
    filter.addEventListener('input',()=>{query=filter.value.trim().toLowerCase();results();});
    results();totals();
  }
  function init(){
    if(key==='bulk')bulk();
    if(key==='track')submitRequest(get('[data-fs-tracking]'),{
      url:'/api/customer-config?track_order=request',pending:'Requesting your shipment update…',payload:({order_number,email})=>({order_number,email}),success:r=>typeof r.message==='string',message:r=>r.message});
    if(key==='contact')submitRequest(get('[data-fs-contact]'),{
      url:'/api/customer-config',pending:'Sending your message…',payload:(data,form)=>({...data,type:'contact',request_id:form.dataset.requestId||=(crypto.randomUUID()),consent:data.consent==='on',items:[]}),success:r=>r.received===true,message:r=>'Message received. Reference '+r.reference+'.'});
    if(key==='faq'){
      const input=get('[data-fs-faq-search]'),rows=[...root.querySelectorAll('#fs-faq-list > details')];
      input.addEventListener('input',()=>{const q=input.value.trim().toLowerCase();let total=0;for(const row of rows){row.hidden=Boolean(q)&&!row.textContent.toLowerCase().includes(q);if(!row.hidden)total++;}get('[data-fs-faq-count]').textContent=q?(total?total+' matching question'+(total===1?'':'s'):'No matching questions. Try another search or contact support.') : '';});
    }
    if(key==='archive'){
      const params=new URLSearchParams(location.search),p=params.get('product'),size=params.get('size')||'';
      get('#ap-coa-query').value=params.get('q')||'';
      if(product(p))get('#ap-coa-product').value=p;
      get('#ap-coa-size').dataset.initialSize=size;get('[data-fs-report-filters]').open=Boolean(product(p)||size);
      window.AltaSupplierCoas?.render(get('#ap-supplier-references'),catalog());
    }
    if(key==='memberships')window.PureMemberships?.mount(get('[data-fs-membership-plans]'),window.AltaConversionConfig);
    if(key==='memberships'||key==='account'){
      const target=key==='account'?get('#account-root'):get('[data-fs-membership-plans]');
      function cards(){
        for(const group of target.querySelectorAll('.mx-card > .mx-feature-groups')){
          const details=document.createElement('details'),label=document.createElement('summary');
          label.textContent=(group.parentElement.querySelector('h3')?.textContent||'Membership')+' benefits';
          details.className='fs-tier-benefits';details.append(label);
          const choose=group.parentElement.querySelector(':scope > .mx-choose, :scope > .mx-current-note');
          group.before(details);details.append(group);if(choose)details.before(choose);
          details.open=window.matchMedia('(min-width:860px)').matches;
        }
      }
      cards();new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches('.mx-card,.mx-grid')||n.querySelector('.mx-card')))))cards();}).observe(target,{childList:true,subtree:true});
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else if(document.readyState==='interactive')window.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
