(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const openWorkflow = (url, title) => window.dispatchEvent(new CustomEvent('pure:commerce', {detail:{url, title}}));
  const makeOption = (label, value) => new Option(label, value);
  const variant = (p, size) => p?.variants.find(v => v.size === size && Number.isFinite(v.price) && v.price > 0);
  const sizes = p => (p?.variants || []).filter(v => Number.isFinite(v.price) && v.price > 0);
  const storageNote = 'Allow browser storage so your selections can carry over to checkout.';

  function incomingSelection(store, section, allowed) {
    if (location.hash !== '#' + section) return null;
    const params = new URLSearchParams(location.search);
    const id = params.get('product');
    if (!id || !allowed.has(id)) return null;
    const product = store.product(id);
    const selected = params.has('size') ? variant(product, params.get('size')) : sizes(product)[0];
    return selected ? {id, size:selected.size} : null;
  }

  function setupBulk(store, pricing) {
    const form = $('#pg-bulk-form');
    const {compound, strength, quantity} = form.elements;
    const readout = $('#pg-bulk-qty-readout');
    const guidance = $('#pg-bulk-guidance');
    const status = $('#pg-bulk-status');
    const key = 'ap-bulk-draft-v2';
    const packed = ({id, size, qty}) => ({id, size, qty});
    const saved = store.normalizeLines(store.read(key, [])).filter(line => Array.from(compound.options).some(o => o.value === line.id));
    const tiers = pricing.TIERS.filter(t => t.bps > 0).sort((a,b) => a.min-b.min);
    const minimum = tiers[0].min;
    const incoming = incomingSelection(store, 'bulk-orders', new Set(Array.from(compound.options, option => option.value)));
    const matching = incoming ? saved.findIndex(line => line.id === incoming.id && line.size === incoming.size) : -1;
    const restored = incoming ? matching >= 0 ? saved.splice(matching,1)[0] : {...incoming,qty:minimum} : saved.pop();
    let extra = saved.map(packed);
    let order = [];
    let validOrder = false;
    let inFlight = false;
    const validQuantity = () => Number.isSafeInteger(quantity.valueAsNumber) && quantity.valueAsNumber >= 1 && quantity.valueAsNumber <= 100;
    const active = () => compound.value && validQuantity() ? {id:compound.value, size:strength.value, qty:Number(quantity.value)} : null;
    function setQuantity(value) {
      quantity.value = value;
      quantity.removeAttribute('aria-invalid');
      quantity.setCustomValidity('');
    }
    function showQuantity(total, showMinimum) {
      if (!compound.value) readout.value = '—';
      else if (!validQuantity()) readout.value = 'Enter 1–100';
      else if (showMinimum) {
        const progress = Math.min(total, minimum);
        readout.value = total + ' units · ' + progress + ' of ' + minimum + ' toward the compound minimum';
      } else readout.value = total + ' units';
    }
    function fillStrengths(selected) {
      const list = sizes(store.product(compound.value));
      strength.replaceChildren(...list.map(v => makeOption(v.size, v.size)));
      if (list.some(v => v.size === selected)) strength.value = selected;
      strength.disabled = !list.length;
    }
    if (restored) {
      compound.value = restored.id;
      setQuantity(restored.qty);
      fillStrengths(restored.size);
    }
    compound.insertBefore(makeOption('Choose another compound', ''), compound.firstChild);
    if (!restored) compound.selectedIndex = Array.from(compound.options).findIndex(o => o.defaultSelected);
    if (!compound.value) compound.selectedIndex = 1;
    fillStrengths(restored?.size);

    function estimate() {
      const line = active();
      order = extra.map(packed);
      const same = line && order.find(item => item.id === line.id && item.size === line.size);
      if (same) same.qty += line.qty;
      else if (line) order.push(line);
      validOrder = Boolean(order.length) && (!compound.value || validQuantity()) && order.length <= 60 && order.every(row => row.qty <= 100);
      const counts = new Map();
      for (const row of order) counts.set(row.id, (counts.get(row.id) || 0) + row.qty);
      const gross = order.reduce((sum,row) => sum + Math.round(variant(store.product(row.id),row.size).price * 100) * row.qty, 0);
      const savings = order.reduce((sum,row) => {
        const amount = Math.round(variant(store.product(row.id),row.size).price * 100) * row.qty;
        return sum + pricing.bulkDiscountCents(amount,counts.get(row.id));
      }, 0);
      const units = [...counts.values()].reduce((a,b) => a+b, 0);
      $('#pg-bulk-total').innerHTML = compound.value && !validQuantity() ? '—' : store.priceMarkup((gross-savings)/100);
      $('#pg-bulk-saving').innerHTML = compound.value && !validQuantity() ? '' : validOrder ? (savings ? `Save ${store.priceMarkup(savings/100)} on ${units} units.` : `Volume pricing starts at ${minimum} units per compound.`) : order.length ? 'Use up to 100 units per strength and 60 order lines.' : 'Choose a compound to begin.';
      showQuantity(counts.get(compound.value) || 0, false);
      $('#pg-add-line').disabled = !line || !validOrder || order.length >= 60;
      const underMinimum = [...counts.entries()].filter(([,units]) => units < minimum);
      form.querySelector('[type="submit"]').disabled = !validOrder || underMinimum.length > 0 || inFlight;
      guidance.textContent = compound.value && !validQuantity() ? 'Enter a whole quantity from 1 to 100.' : underMinimum.length ? underMinimum.map(([id,units]) => `Add ${minimum-units} more ${store.product(id).name} ${minimum-units === 1 ? 'unit' : 'units'} to reach the ${minimum}-unit minimum.`).join(' ') : '';
      quantity.disabled = !compound.value;
      for (const button of form.querySelectorAll('[data-pg-qty-step]')) {
        button.disabled = !compound.value || validQuantity() && (Number(button.dataset.pgQtyStep) < 0 ? Number(quantity.value) <= 1 : Number(quantity.value) >= 100);
      }
      const selectedRate = line ? pricing.bulkRate(counts.get(line.id)) : 0;
      document.querySelectorAll('[data-pg-tier]').forEach(button => button.setAttribute('aria-pressed', String(pricing.bulkRate(Number(button.dataset.pgTier)) === selectedRate)));
      $('#pg-inquiry-selection').textContent = order.length ? `Your inquiry includes ${order.map(item => item.qty+' × '+store.product(item.id).name+' '+item.size).join(', ')}.` : 'Choose at least one item in the estimator.';
      const list = $('#pg-bulk-lines');
      list.hidden = !extra.length;
      list.replaceChildren(...extra.map((row, i) => {
        const li = document.createElement('li');
        li.append(`${row.qty} × ${store.product(row.id).name} · ${row.size}`);
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = 'Remove'; button.setAttribute('aria-label', `Remove ${store.product(row.id).name} ${row.size}`);
        button.addEventListener('click', () => { extra.splice(i,1); update(true); (list.querySelector('button') || compound).focus(); });
        li.append(button); return li;
      }));
    }
    function update(persist) {
      estimate();
      if (persist && validOrder && !store.write(key,order)) status.textContent = storageNote;
      if (persist && !order.length) store.write(key,[]);
    }
    for (const button of document.querySelectorAll('[data-pg-tier]')) button.addEventListener('click', () => {
      if (!compound.value) {compound.selectedIndex = 1; fillStrengths();}
      setQuantity(button.dataset.pgTier); update(true);
    });
    compound.addEventListener('change', () => {fillStrengths(); update(true);});
    strength.addEventListener('change', () => update(true));
    quantity.addEventListener('input', () => {
      const valid = validQuantity();
      quantity.setAttribute('aria-invalid', String(!valid));
      quantity.setCustomValidity(valid ? '' : 'Enter a whole quantity from 1 to 100.');
      update(true);
    });
    quantity.addEventListener('blur', () => {
      const total = order.reduce((sum,row) => sum + (row.id === compound.value ? row.qty : 0), 0);
      showQuantity(total, true);
    });
    for (const button of form.querySelectorAll('[data-pg-qty-step]')) button.addEventListener('click', () => {
      setQuantity(Math.max(1, Math.min(100, Math.trunc(Number(quantity.value)) + Number(button.dataset.pgQtyStep))));
      update(true);
    });
    $('#pg-add-line').addEventListener('click', () => {
      if (!validOrder || !active()) return;
      extra = order.map(packed); compound.value = ''; setQuantity(minimum); fillStrengths(); update(true); compound.focus();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (inFlight || form.querySelector('[type="submit"]').disabled || !validOrder) return;
      if (!store.write(key,order)) {status.textContent = storageNote; return;}
      inFlight = true; estimate();
      if (window.PurePartnerVisit) {
        let timer;
        await Promise.race([window.PurePartnerVisit, new Promise(resolve => {timer = setTimeout(resolve,1500);})]).catch(() => {});
        clearTimeout(timer);
      }
      openWorkflow('/bulk-orders/checkout','Bulk checkout'); inFlight = false; estimate();
    });
    const inquiry = $('#pg-bulk-inquiry');
    let lastBody, requestId;
    inquiry.addEventListener('submit', async event => {
      event.preventDefault();
      const out = $('.pg-status',inquiry), button = $('[type="submit"]',inquiry);
      if (button.disabled || !inquiry.reportValidity()) return;
      if (!validOrder) {out.textContent = 'Choose a valid quantity and compound in the estimator first.';return;}
      const {name,email,organization,message,consent} = inquiry.elements;
      const body = {type:'bulk',name:name.value.trim(),email:email.value.trim(),organization:organization.value.trim(),country:'',topic:'Bulk order quote',message:message.value.trim(),website:'',consent:consent.checked,items:order.map(packed)};
      if (body.message.length < 10 || !body.name) {out.textContent='Enter your name and a message of at least 10 characters.';return;}
      const signature = JSON.stringify(body);
      if (signature !== lastBody) {lastBody=signature; requestId=crypto.randomUUID();}
      button.disabled=true; out.textContent='Sending inquiry…';
      try {
        const result = await store.inquiry({...body,request_id:requestId});
        out.textContent=`Inquiry received. Reference ${result.reference}.`; inquiry.reset(); lastBody=null;
      } catch (error) {out.textContent=error.message;} finally {button.disabled=false;}
    });
    update(false);
    return estimate;
  }

  function setupPlan(store) {
    const form=$('#pg-plan'), region=$('#pg-plan-slots'), out=$('#pg-plan-status');
    const stack=form.elements.stack;
    const continueButton=$('#pg-plan-continue'), addSet=$('#pg-add-set'), removeSet=$('#pg-remove-set');
    const template=$('#pg-eligible-products');
    const approved = new Set(Array.from(template.content.querySelectorAll('option')).map(o=>o.value).filter(Boolean));
    const saved=store.read('pure-subscribe-plan-v1',[]);
    const checked = Array.isArray(saved) ? saved.filter(row=>approved.has(row?.id) && variant(store.product(row.id),row.size)).slice(0,60) : [];
    let ordinarySlots=checked.map(({id,size})=>({id,size}));
    const incoming = incomingSelection(store, 'subscribe', approved);
    if (incoming) {
      const matching = ordinarySlots.findIndex(row => row.id === incoming.id && row.size === incoming.size);
      if (matching >= 0) ordinarySlots.splice(matching,1);
      else if (ordinarySlots.length) ordinarySlots.shift();
      ordinarySlots.unshift(incoming);
    }
    const savedStack=store.read('pure-member-stack-v1',{});
    let stackSlots=Array.isArray(savedStack?.lines) ? savedStack.lines.filter((row,i,list)=>approved.has(row?.id) && variant(store.product(row.id),row.size) && list.findIndex(r=>r?.id===row.id)===i).slice(0,4) : [];
    let monthlyState='loading';
    const rows=()=>stack.checked?stackSlots:ordinarySlots;
    const valid=()=>rows().filter(row=>row?.id && variant(store.product(row.id),row.size));
    const month=()=>form.elements.frequency.value==='monthly';
    function fillRows() {const slots=rows();const total=Math.max(4,Math.ceil(slots.length/4)*4);while(slots.length<total)slots.push(null);}
    function persist() {
      const chosen=valid().map(({id,size})=>({id,size}));
      const ok=stack.checked ? store.write('pure-member-stack-v1',{lines:chosen.map(row=>({...row,qty:1}))}) : store.write('pure-subscribe-plan-v1',chosen);
      if(!ok) out.textContent=storageNote;
      return ok;
    }
    function renderRows(focusIndex) {
      fillRows();const slots=rows();
      region.replaceChildren(...slots.map((row,index)=>{
        const line=document.createElement('div');line.className='pg-plan-line';
        const label=document.createElement('span');label.className='pg-slot-num';label.textContent=String(index+1).padStart(2,'0');label.setAttribute('aria-hidden','true');
        const item=document.createElement('select');item.setAttribute('aria-label','Compound for selection '+(index+1));item.append(template.content.cloneNode(true));item.value=row?.id||'';
        if(stack.checked)for(const option of item.options) {option.disabled=Boolean(option.value)&&slots.some((p,i)=>i!==index && p?.id===option.value);}
        const strength=document.createElement('select');strength.setAttribute('aria-label','Strength for selection '+(index+1));
        const current=sizes(store.product(row?.id));strength.append(...(current.length?current.map(v=>makeOption(v.size,v.size)):[makeOption('Strength','')]));strength.disabled=!current.length;if(row)strength.value=row.size;
        line.append(label,item,strength);
        item.addEventListener('change',()=>{const id=item.value;slots[index]=id?{id,size:sizes(store.product(id))[0].size}:null;persist();renderRows(index);summary();});
        strength.addEventListener('change',()=>{slots[index].size=strength.value;persist();summary();});
        return line;
      }));
      if(Number.isInteger(focusIndex)) region.children[focusIndex]?.querySelector('select')?.focus({preventScroll:true});
    }
    function summary() {
      const chosen=valid(), complete=chosen.length===rows().length;
      const monthly=month(),member=stack.checked;
      const sum=chosen.reduce((s,row)=>{const cents=Math.round(variant(store.product(row.id),row.size).price*100);return s+(monthly?Math.round(cents*.6):cents);},0);
      $('#pg-plan-count').textContent=chosen.length+' / '+rows().length;
      $('#pg-plan-total-label').textContent=monthly?'Estimated monthly subtotal':member?'Retail value before member pricing':'Merchandise subtotal';
      $('#pg-plan-total').innerHTML=chosen.length?store.priceMarkup(sum/100):'—';
      $('#pg-plan-terms').textContent=monthly?'Save 40% on each selected vial. Each set includes 3 mL Reconstitution Solution. Express shipping is included to the US and Canada.':member?'Verified members choose four different compounds for a one-time US delivery. PURE WHITE saves 20% on the set. PURE BLACK saves 40%. Membership is verified before checkout.':'Build a single delivery at regular catalog prices. Your cart shows eligible offers and checkout confirms delivery.';
      $('#pg-sub-summary').textContent=monthly?'Four selections per set. Three monthly deliveries. One invoice at a time.':member?'Four different compounds. One delivery with verified member pricing.':'Four selections per set. One delivery, paid at checkout.';
      $('#pg-plan-commitment').textContent=monthly?'Three monthly deliveries, with each invoice paid separately. The plan ends after delivery three. Change future selections after your first shipment; contact support for early cancellation.':member?'A one-time set for verified PURE WHITE or PURE BLACK members, with delivery in the United States.':'A single order, paid once at checkout.';
      $('#pg-plan-terms-link').hidden=!monthly;
      continueButton.firstChild.textContent=monthly?'Review monthly delivery ':member?'Review Member Stack ':'Add set to cart ';
      continueButton.disabled=!complete || (monthly && monthlyState!=='available');
      addSet.hidden=member || !complete || rows().length>=60;
      removeSet.hidden=member || rows().length<=4;
      const remaining=rows().length-chosen.length;
      out.textContent=monthly && monthlyState==='unavailable'?'Monthly checkout is currently unavailable. Choose One time to build a regular order.':remaining?`Choose ${remaining} more ${remaining === 1 ? 'selection' : 'selections'} to complete ${rows().length > 4 ? 'your sets' : 'your set'}.`:monthly && monthlyState==='loading'?'Checking monthly checkout availability…':'';
    }
    function switchMode() {out.textContent='';renderRows();summary();}
    for(const radio of form.querySelectorAll('[name="frequency"]')) radio.addEventListener('change',()=>{if(month()) stack.checked=false;switchMode();});
    stack.addEventListener('change',()=>{
      if(stack.checked){form.elements.frequency.value='once';if(!stackSlots.some(Boolean)){const unique=validOrdinary();stackSlots=unique.map(row=>({...row}));}}
      switchMode();
    });
    function validOrdinary(){return ordinarySlots.filter((row,i,all)=>row&&all.findIndex(other=>other?.id===row.id)===i).slice(0,4);}
    addSet.addEventListener('click',()=>{if(stack.checked || rows().length>=60)return;const index=ordinarySlots.length;ordinarySlots.push(null,null,null,null);renderRows(index);summary();});
    removeSet.addEventListener('click',()=>{
      if(stack.checked || ordinarySlots.length<=4)return;
      ordinarySlots.splice(-4);persist();renderRows();summary();region.children[ordinarySlots.length-1].querySelector('select')?.focus({preventScroll:true});
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();if(continueButton.disabled || !form.reportValidity())return;
      if(!persist())return;
      const chosen=valid().map(({id,size})=>({id,size})), merged=new Map();
      for(const p of chosen){const k=p.id+':'+p.size;const row=merged.get(k)||{...p,qty:0};row.qty++;merged.set(k,row);}
      const items=[...merged.values()];
      if(month()){
        try{sessionStorage.setItem('pure-monthly-builder',JSON.stringify(items));sessionStorage.setItem('pure-monthly-builder-order',JSON.stringify(chosen));}catch{out.textContent=storageNote;return;}
        openWorkflow('/subscribe-and-save/checkout','Monthly delivery checkout');
      }else if(stack.checked){openWorkflow('/checkout?member_stack=1&source=storefront','Member Stack checkout');}
      else {try{store.addItems(items);openWorkflow('/cart','Your cart');out.textContent='Set added to your cart.';}catch(error){out.textContent=error.message;}}
    });
    renderRows();summary();
    fetch('/api/customer-config?repeat_orders=status',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(data=>{monthlyState=data?.available===true?'available':'unavailable';summary();}).catch(()=>{monthlyState='unavailable';summary();});
    return summary;
  }

  function mount() {
    const store=window.AltaStore, pricing=window.PureQuantityPricing;
    if(!$('#pg-bulk-form') || !$('#pg-plan')) return;
    if(!store || !pricing) {$('#pg-bulk-status').textContent='Ordering tools could not load. Refresh to try again.';$('#pg-bulk-form [type="submit"]').disabled=true;return;}
    const recalcBulk=setupBulk(store,pricing), recalcPlan=setupPlan(store);
    window.AltaLocale?.onChange?.(()=>{recalcBulk();recalcPlan();});
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',mount,{once:true}); else mount();
})();
