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
    const exact = $('#pg-bulk-exact');
    const guidance = $('#pg-bulk-guidance');
    const status = $('#pg-bulk-status');
    const key = 'ap-bulk-draft-v2';
    const packed = ({id, size, qty}) => ({id, size, qty});
    const saved = store.normalizeLines(store.read(key, [])).filter(line => Array.from(compound.options).some(o => o.value === line.id));
    const tiers = pricing.TIERS.filter(t => t.min > 1).sort((a,b) => a.min-b.min);
    const minimum = tiers[0].min;
    const incoming = incomingSelection(store, 'bulk-orders', new Set(Array.from(compound.options, option => option.value)));
    const matching = incoming ? saved.findIndex(line => line.id === incoming.id && line.size === incoming.size) : -1;
    const restored = incoming ? matching >= 0 ? saved.splice(matching,1)[0] : {...incoming,qty:minimum} : saved.pop();
    let extra = saved.map(packed);
    let order = [];
    let validOrder = false;
    let inFlight = false;
    const validQuantity = () => exact.value.trim() !== '' && Number.isSafeInteger(Number(exact.value)) && Number(exact.value) >= 1 && Number(exact.value) <= 100;
    const active = () => compound.value && validQuantity() ? {id:compound.value, size:strength.value, qty:Number(quantity.value)} : null;
    function syncQuantity() {
      exact.value = quantity.value;
      exact.removeAttribute('aria-invalid');
      exact.setCustomValidity('');
    }
    function fillStrengths(selected) {
      const list = sizes(store.product(compound.value));
      strength.replaceChildren(...list.map(v => makeOption(v.size, v.size)));
      if (list.some(v => v.size === selected)) strength.value = selected;
      strength.disabled = !list.length;
    }
    if (restored) {
      compound.value = restored.id;
      quantity.value = restored.qty;
      fillStrengths(restored.size);
    }
    compound.insertBefore(makeOption('Choose another compound', ''), compound.firstChild);
    if (!restored) compound.selectedIndex = Array.from(compound.options).findIndex(o => o.defaultSelected);
    if (!compound.value) compound.selectedIndex = 1;
    fillStrengths(restored?.size);
    syncQuantity();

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
      $('#pg-bulk-total').innerHTML = compound.value && !validQuantity() ? '—' : store.priceMarkup(gross/100);
      $('#pg-bulk-qty-readout').textContent = validQuantity() ? quantity.value + ' units' : 'Enter 1–100';
      $('#pg-add-line').disabled = !line || !validOrder || order.length >= 60;
      const underMinimum = [...counts.entries()].filter(([,units]) => units < minimum);
      form.querySelector('[type="submit"]').disabled = !validOrder || underMinimum.length > 0 || inFlight;
      guidance.textContent = compound.value && !validQuantity() ? 'Enter a whole quantity from 1 to 100.' : underMinimum.length ? underMinimum.map(([id,units]) => `Add ${minimum-units} more ${store.product(id).name} ${minimum-units === 1 ? 'unit' : 'units'} to reach the ${minimum}-unit minimum.`).join(' ') : '';
      exact.disabled = quantity.disabled = !compound.value;
      for (const button of form.querySelectorAll('[data-pg-qty-step]')) {
        button.disabled = !compound.value || validQuantity() && (Number(button.dataset.pgQtyStep) < 0 ? Number(quantity.value) <= 1 : Number(quantity.value) >= 100);
      }
      const selectedUnits = line && counts.get(line.id);
      document.querySelectorAll('[data-pg-tier]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.pgTier) === selectedUnits)));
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
      quantity.value = button.dataset.pgTier; syncQuantity(); update(true);
    });
    compound.addEventListener('change', () => {fillStrengths(); update(true);});
    strength.addEventListener('change', () => update(true));
    quantity.addEventListener('input', () => {syncQuantity(); update(true);});
    exact.addEventListener('input', () => {
      const valid = validQuantity();
      exact.setAttribute('aria-invalid', String(!valid));
      exact.setCustomValidity(valid ? '' : 'Enter a whole quantity from 1 to 100.');
      if (valid) quantity.value = exact.value;
      update(true);
    });
    for (const button of form.querySelectorAll('[data-pg-qty-step]')) button.addEventListener('click', () => {
      quantity.value = Math.max(1, Math.min(100, Number(quantity.value) + Number(button.dataset.pgQtyStep)));
      syncQuantity(); update(true);
    });
    $('#pg-add-line').addEventListener('click', () => {
      if (!validOrder || !active()) return;
      extra = order.map(packed); compound.value = ''; quantity.value = minimum; syncQuantity(); fillStrengths(); update(true); compound.focus();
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
    update(false);
    return estimate;
  }

  function setupPlan(store) {
    const form=$('#pg-plan'), region=$('#pg-plan-slots'), out=$('#pg-plan-status');
    const continueButton=$('#pg-plan-continue'), addSet=$('#pg-add-set'), removeSet=$('#pg-remove-set');
    const template=$('#pg-eligible-products');
    const approved = new Set(Array.from(template.content.querySelectorAll('option')).map(o=>o.value).filter(Boolean));
    const saved=store.read('pure-subscribe-plan-v1',[]);
    const checked = Array.isArray(saved) ? saved.filter(row=>approved.has(row?.id) && variant(store.product(row.id),row.size)).slice(0,60) : [];
    const slots=checked.map(({id,size})=>({id,size}));
    const incoming = incomingSelection(store, 'subscribe', approved);
    if (incoming) {
      const matching = slots.findIndex(row => row.id === incoming.id && row.size === incoming.size);
      if (matching >= 0) slots.splice(matching,1);
      else if (slots.length) slots.shift();
      slots.unshift(incoming);
    }
    let monthlyState='loading';
    const valid=()=>slots.filter(row=>row?.id && variant(store.product(row.id),row.size));
    function fillRows() {const total=Math.max(4,Math.ceil(slots.length/4)*4);while(slots.length<total)slots.push(null);}
    function persist() {
      const ok=store.write('pure-subscribe-plan-v1',valid().map(({id,size})=>({id,size})));
      if(!ok) out.textContent=storageNote;
      return ok;
    }
    function renderRows(focusIndex) {
      fillRows();
      region.replaceChildren(...slots.map((row,index)=>{
        const line=document.createElement('div');line.className='pg-plan-line';
        const label=document.createElement('span');label.className='pg-slot-num';label.textContent=String(index+1).padStart(2,'0');label.setAttribute('aria-hidden','true');
        const item=document.createElement('select');item.setAttribute('aria-label','Compound for selection '+(index+1));item.append(template.content.cloneNode(true));item.value=row?.id||'';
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
      const chosen=valid(), remaining=slots.length-chosen.length;
      const cents=chosen.reduce((sum,row)=>sum+Math.round(variant(store.product(row.id),row.size).price*100),0);
      $('#pg-plan-count').textContent=chosen.length+' / '+slots.length;
      $('#pg-plan-total').innerHTML=chosen.length?store.priceMarkup(cents/100):'—';
      continueButton.disabled=remaining!==0 || monthlyState!=='available';
      addSet.hidden=remaining!==0 || slots.length>=60;
      removeSet.hidden=slots.length<=4;
      out.textContent=monthlyState==='unavailable'?'Monthly checkout is currently unavailable.':remaining?`Choose ${remaining} more ${remaining === 1 ? 'selection' : 'selections'} to complete ${slots.length > 4 ? 'your sets' : 'your set'}.`:monthlyState==='loading'?'Checking monthly checkout availability…':'';
    }
    addSet.addEventListener('click',()=>{if(slots.length>=60 || valid().length!==slots.length)return;const index=slots.length;slots.push(null,null,null,null);renderRows(index);summary();});
    removeSet.addEventListener('click',()=>{
      if(slots.length<=4)return;
      slots.splice(-4);persist();renderRows();summary();region.children[slots.length-1].querySelector('select')?.focus({preventScroll:true});
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();if(monthlyState!=='available' || valid().length!==slots.length || !form.reportValidity())return;
      if(!persist())return;
      const chosen=valid().map(({id,size})=>({id,size})), merged=new Map();
      for(const p of chosen){const k=p.id+':'+p.size;const row=merged.get(k)||{...p,qty:0};row.qty++;merged.set(k,row);}
      const items=[...merged.values()];
      try{sessionStorage.setItem('pure-monthly-builder',JSON.stringify(items));sessionStorage.setItem('pure-monthly-builder-order',JSON.stringify(chosen));}catch{out.textContent=storageNote;return;}
      openWorkflow('/subscribe-and-save/checkout','Monthly delivery checkout');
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
