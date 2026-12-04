(() => {
  'use strict';
  const ns = 'http://www.w3.org/2000/svg';
  const stops = [32,62,92,122];
  function svg(tag, attrs) {
    const el = document.createElementNS(ns,tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    return el;
  }
  function studio() {
    const visual = svg('svg',{viewBox:'0 0 184 160',preserveAspectRatio:'none','aria-hidden':'true',class:'ps-studio'});
    const defs = svg('defs',{});
    const tinted = (id,colors) => {
      const grad = svg('linearGradient',{id,x1:'0',x2:'1',y1:'.23',y2:'.76'});
      colors.forEach(([offset,color]) => grad.append(svg('stop',{offset,'stop-color':color})));
      defs.append(grad);
    };
    tinted('ps-glass',[['0%','#181a1e'],['27%','#575b62'],['48%','#272a2f'],['76%','#383b41'],['100%','#90949c']]);
    tinted('ps-side',[['0%','#767b81'],['22%','#292b30'],['64%','#151619'],['100%','#454950']]);
    tinted('ps-deck',[['0%','#292c31'],['37%','#74777c'],['63%','#34373d'],['100%','#191b1f']]);
    visual.append(defs);
    // Slot one is physically closest to the fixed black-glass base.
    const layers = stops.map(y => {
      const layer = svg('g',{class:'ps-layer'});
      layer.append(svg('path',{d:`M14 ${y} 92 ${y-13} 148 ${y-5} 70 ${y+10} Z`,fill:'url(#ps-glass)',stroke:'#898d92','stroke-width':'.6'}),
        svg('path',{d:`M14 ${y} 70 ${y+10} 148 ${y-5} 148 ${y-.7} 70 ${y+15} 14 ${y+4.7}Z`,fill:'url(#ps-side)',stroke:'#747880','stroke-width':'.45'}),
        svg('path',{d:`M75 ${y+6}l29 -5.6`,fill:'none',stroke:'#eeeeef','stroke-width':'.6',opacity:'.68'}));
      const lead = svg('g',{class:'ps-lead'});
      lead.append(svg('path',{d:`M140 ${y-3}h10l10 -7H184`,fill:'none',stroke:'#919198','stroke-width':'.7','vector-effect':'non-scaling-stroke'}),svg('circle',{cx:'140',cy:y-3,r:'1.4',fill:'#e9e9ec'}));
      visual.append(layer,lead);
      return {layer,lead};
    });
    visual.append(svg('path',{d:'m8 147 84-15 64 10-83 16Z',fill:'url(#ps-deck)',stroke:'#85888d','stroke-width':'.6'}),svg('path',{d:'m8 147 65 11 83-16v3l-83 15-65-10Z',fill:'#32343a'}));
    return {visual,layers};
  }
  function mount() {
    const form = document.getElementById('pg-plan');
    const art = document.querySelector('.pg-sub-art');
    const region = document.getElementById('pg-plan-slots');
    if (!form || !art || !region || document.querySelector('.ps-assembly')) return;
    const side = document.createElement('div'); side.className = 'ps-side';
    art.before(side); side.append(art);
    const figure = document.createElement('figure'); figure.className = 'ps-assembly ob-glass'; figure.hidden = true;
    const caption = document.createElement('figcaption');
    const heading = document.createElement('strong'), setNumber = document.createElement('span');
    caption.append(heading,setNumber);
    const surface = document.createElement('div'); surface.className = 'ps-surface';
    const {visual,layers} = studio();
    const labels = document.createElement('ol'); labels.className = 'ps-list';
    const tags = layers.map(() => {
      const li = document.createElement('li');
      const name = document.createElement('strong'), amount = document.createElement('span');
      li.append(name,amount); labels.append(li);
      return {li,name,amount};
    });
    surface.append(visual,labels); figure.append(caption,surface);
    const compact = matchMedia('(max-width:700px)');
    const reduced = matchMedia('(prefers-reduced-motion:reduce)');
    function place() { if (compact.matches) region.after(figure); else side.append(figure); }
    place(); compact.addEventListener('change',place);
    let currentSet = 0;
    let lastSlots = [];
    function sync() {
      const slots = Array.from(region.querySelectorAll('.pg-plan-line'));
      currentSet = Math.min(currentSet,Math.max(0,Math.ceil(slots.length / 4)-1));
      const picks = slots.slice(currentSet*4,currentSet*4+4).map(line => {
        const [item,dose] = line.querySelectorAll('select');
        if (!item?.value || !dose?.value) return null;
        return {key:item.value + ':' + dose.value,name:item.selectedOptions[0].textContent,amount:dose.selectedOptions[0].textContent};
      });
      figure.hidden = !picks.some(Boolean);
      heading.textContent = form.elements.stack?.checked ? 'Member Stack' : form.elements.frequency?.value === 'monthly' ? 'Monthly set' : 'One-time set';
      const sets = Math.ceil(slots.length / 4);
      setNumber.textContent = sets > 1 ? `Set ${currentSet+1} of ${sets}` : '';
      for (let k=0;k<4;k++) {
        const pick = picks[k];
        // The selected form slot maps to the same physical tier until it is removed.
        const i = 3-k, {layer,lead} = layers[i], {li,name,amount} = tags[i];
        li.hidden = !pick;
        li.setAttribute('value',String(currentSet*4+k+1));
        layer.classList.toggle('ps-filled',!!pick); lead.classList.toggle('ps-filled',!!pick);
        name.textContent = pick?.name || ''; amount.textContent = pick?.amount || '';
        if (pick?.key && pick.key !== lastSlots[k] && !reduced.matches && typeof layer.animate === 'function') {
          for (const animation of layer.getAnimations()) animation.cancel();
          layer.animate([{transform:'translate(-4px,-9px)',opacity:.12},{transform:'translate(0,0)',opacity:1}],{duration:330,easing:'cubic-bezier(.2,.68,.2,1)'});
        }
      }
      lastSlots = picks.map(p => p?.key);
    }
    function track(event) {
      const line = event.target.closest('.pg-plan-line');
      if (line) currentSet = Math.floor(Array.from(region.children).indexOf(line)/4);
      queueMicrotask(sync);
    }
    region.addEventListener('focusin',track,true);
    form.addEventListener('change',track,true);
    new MutationObserver(sync).observe(region,{childList:true});
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{once:true}); else mount();
})();
