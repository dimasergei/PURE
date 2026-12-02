/** Enhance the existing cards. Native scrolling supplies touch inertia and preserves links. */
export function productRail(rail: HTMLElement, reduceMotion: () => boolean) {
  const section = rail.closest<HTMLElement>('.nl-featured');
  if (!section) return () => {};
  const heading = section.querySelector<HTMLElement>('.ap-section-head');
  if (!heading) return () => {};
  const original = {
    id: rail.id, role: rail.getAttribute('role'), description: rail.getAttribute('aria-roledescription'),
    label: rail.getAttribute('aria-label'), tabIndex: rail.getAttribute('tabindex')
  };
  if (!rail.id) rail.id = section.classList.contains('ap-related') ? 'motion-related-products' : 'motion-featured-products';
  const label = rail.getAttribute('aria-label') || section.querySelector('h2')?.textContent || 'Products';
  rail.setAttribute('role', 'region');
  rail.setAttribute('aria-roledescription', 'carousel');
  rail.setAttribute('aria-label', label);
  rail.tabIndex = 0;

  const previousControls = heading.querySelector<HTMLElement>('.nl-carousel-controls');
  const controls = previousControls || document.createElement('div');
  if (!previousControls) {
    controls.className = 'nl-carousel-controls';
    for (const [step, name, glyph] of [[-1, 'Previous products', '‹'], [1, 'Next products', '›']] as const) {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.carousel = String(step);
      button.setAttribute('aria-label', name); button.textContent = glyph;
      controls.append(button);
    }
    heading.append(controls);
  }
  const buttons = Array.from(controls.querySelectorAll<HTMLButtonElement>('[data-carousel]'));
  for (const button of buttons) button.setAttribute('aria-controls', rail.id);

  const progress = document.createElement('div');
  progress.className = 'motion-rail-progress';
  const ticks = document.createElement('span');
  ticks.className = 'motion-rail-ticks'; ticks.setAttribute('aria-hidden', 'true');
  const slider = document.createElement('input');
  slider.type = 'range'; slider.min = '0'; slider.step = '1';
  slider.setAttribute('aria-controls', rail.id);
  slider.setAttribute('aria-label', label + ' position');
  const counter = document.createElement('span');
  counter.className = 'motion-rail-counter'; counter.setAttribute('aria-hidden', 'true');
  progress.append(ticks, slider, counter);
  rail.after(progress);

  let positions: number[] = [], names: string[] = [], index = 0, commanded: number | null = null;
  let scrollFrame = 0, settleTimer = 0;
  const events = new AbortController();
  const signal = events.signal;

  function nearest(position: number) {
    let nearestIndex = 0;
    for (let i = 1; i < positions.length; i++) {
      if (Math.abs(positions[i] - position) < Math.abs(positions[nearestIndex] - position)) nearestIndex = i;
    }
    return nearestIndex;
  }
  function indicate() {
    scrollFrame = 0;
    index = nearest(rail.scrollLeft);
    slider.value = String(index);
    slider.setAttribute('aria-valuetext', (index + 1) + ' of ' + positions.length + ', ' + (names[index] || ''));
    counter.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(positions.length).padStart(2, '0');
    for (let i = 0; i < ticks.children.length; i++) ticks.children[i].toggleAttribute('data-active', i === index);
    for (const b of buttons) b.disabled = positions.length <= 1 || (b.dataset.carousel === '-1' ? index === 0 : index === positions.length - 1);
  }
  function measure() {
    const cards = Array.from(rail.querySelectorAll<HTMLElement>(':scope > .ap-product-card'));
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const start = cards[0]?.getBoundingClientRect().left || 0;
    positions = []; names = [];
    for (const card of cards) {
      const left = Math.max(0, Math.min(max, card.getBoundingClientRect().left - start));
      if (positions.length && left - positions[positions.length - 1] < 2) continue;
      positions.push(left); names.push(card.querySelector('h3')?.textContent?.trim() || '');
    }
    if (!positions.length) positions.push(0);
    slider.max = String(positions.length - 1);
    if (ticks.children.length !== positions.length) ticks.replaceChildren(...positions.map(() => document.createElement('i')));
    progress.hidden = positions.length <= 1;
    controls.toggleAttribute('data-rail-static', positions.length <= 1);
    commanded = null;
    indicate();
  }
  function go(wanted: number, instant = false) {
    commanded = Math.min(Math.max(0, wanted), positions.length - 1);
    rail.scrollTo({left: positions[commanded], behavior: instant || reduceMotion() ? 'instant' : 'smooth'});
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => { commanded = null; }, 550);
  }
  for (const button of buttons) button.addEventListener('click', e => {
    // The original document-level handler only knows the home rail.
    e.stopPropagation();
    go((commanded ?? index) + Number(button.dataset.carousel));
  }, {signal});
  slider.addEventListener('input', () => go(Number(slider.value), true), {signal});
  rail.addEventListener('keydown', e => {
    if (e.target !== rail) return;
    const keys: Record<string,number> = {ArrowLeft:index - 1, ArrowRight:index + 1, Home:0, End:positions.length - 1};
    const dest = keys[e.key];
    if (dest !== undefined) {e.preventDefault(); go(dest);}
  }, {signal});
  rail.addEventListener('scroll', () => {if (!scrollFrame) scrollFrame = requestAnimationFrame(indicate);}, {passive:true,signal});
  rail.addEventListener('wheel', () => {commanded = null;}, {passive:true,signal});

  let drag: {id:number, x:number, left:number, previous:number, time:number, velocity:number, moved:boolean} | null = null;
  let suppressClick = false;
  rail.addEventListener('pointerdown', e => {
    commanded = null; suppressClick = false;
    if (positions.length <= 1 || e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('button,input,select,label')) return;
    drag = {id:e.pointerId,x:e.clientX,left:rail.scrollLeft,previous:e.clientX,time:e.timeStamp,velocity:0,moved:false};
  }, {signal});
  rail.addEventListener('dragstart', e => {if (drag) e.preventDefault();}, {signal});
  rail.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const delta = drag.x - e.clientX;
    if (!drag.moved && Math.abs(delta) < 7) return;
    if (!drag.moved) {rail.setPointerCapture(e.pointerId);rail.setAttribute('data-rail-dragging','');drag.moved = true;}
    drag.velocity = (drag.previous - e.clientX) / Math.max(1,e.timeStamp - drag.time);
    drag.previous = e.clientX; drag.time = e.timeStamp;
    rail.scrollLeft = drag.left + delta;
  }, {signal});
  function release(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const last = drag; drag = null;
    if (!last.moved) return;
    suppressClick = true;
    const pos = rail.scrollLeft, velocity = e.timeStamp - last.time < 95 ? last.velocity : 0;
    rail.removeAttribute('data-rail-dragging');
    if (rail.hasPointerCapture(e.pointerId)) rail.releasePointerCapture(e.pointerId);
    go(nearest(pos + Math.max(-1.8,Math.min(1.8,velocity)) * (reduceMotion() ? 0 : 170)));
  }
  rail.addEventListener('pointerup',release,{signal});
  rail.addEventListener('pointercancel',release,{signal});
  rail.addEventListener('pointerleave',() => {if (drag && !drag.moved) drag = null;},{signal});
  rail.addEventListener('click',e => {if (suppressClick) {suppressClick=false;e.preventDefault();e.stopPropagation();}}, {capture:true,signal});

  const resize = new ResizeObserver(measure);
  resize.observe(rail);
  const change = new MutationObserver(measure);
  change.observe(rail,{childList:true});
  measure();
  return () => {
    events.abort(); resize.disconnect(); change.disconnect(); cancelAnimationFrame(scrollFrame); clearTimeout(settleTimer);
    progress.remove(); rail.removeAttribute('data-rail-dragging');
    if (!previousControls) controls.remove(); else {
      controls.removeAttribute('data-rail-static');
      for (const button of buttons) {button.disabled = false;button.removeAttribute('aria-controls');}
    }
    rail.id = original.id;
    for (const [attr,val] of Object.entries({role:original.role,'aria-roledescription':original.description,'aria-label':original.label,tabindex:original.tabIndex})) {
      if (val === null) rail.removeAttribute(attr); else rail.setAttribute(attr,val);
    }
  };
}
