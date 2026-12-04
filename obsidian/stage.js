(() => {
  'use strict';
  const track = document.querySelector('#ob-featured-track');
  if (!track) return;
  const stage = track.closest('.ob-showcase');
  const slides = [...track.querySelectorAll('.ob-featured-slide')];
  const count = slides.length;
  const controls = stage.querySelector('.ob-featured-controls');
  const counter = controls.querySelector('[data-counter]');
  const announcement = stage.querySelector('.ob-featured-announcement');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const wrap = value => (value % count + count) % count;
  const vials = slides.map(slide => slide.querySelector('.ob-featured-vial'));
  const words = slides.map(slide => slide.querySelector('.ob-featured-word'));
  const panels = slides.map(slide => slide.querySelector('.ob-featured-details'));
  let current = 0, target = 0, active = -1;
  let width = 0, artHeight = 0, frame = 0, previousTime = 0, drag = null, wheelTimer = 0;

  function paint() {
    const nearest = wrap(Math.round(current));
    const radius = Math.min(width * .36, 363);
    slides.forEach((slide, i) => {
      const distance = wrap(i - current + count / 2) - count / 2;
      const phase = wrap(i - current) / count;
      const angle = phase * 2 * Math.PI;
      const depth = (1 - Math.cos(angle)) / 2;
      // Project the orbit towards the camera. Near and far vials exchange depth as they cross.
      const scale = .69 / (1 - .31 * Math.cos(angle));
      const x = radius * Math.sin(angle) * scale + Math.min(width * .095, 72) * depth;
      const y = artHeight * (.055 - .255 * depth);
      vials[i].style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + scale.toFixed(4) + ')';
      vials[i].style.zIndex = String(4 + Math.round(80 * (1 - depth)));
      vials[i].style.opacity = (1 - depth * .43).toFixed(3);
      // The eight-by-eight still sheet samples the glass from the original orbit.
      // Every orbital angle has a fixed lighting and tilt, including when motion stops.
      const pose = Math.round(phase * 64) % 64;
      vials[i].style.setProperty('--pose-x', -(pose % 8) * 12.5 + '%');
      vials[i].style.setProperty('--pose-y', -Math.floor(pose / 8) * 12.5 + '%');
      // Keep the active name readable even when the user holds two vials halfway across.
      words[i].style.opacity = i === nearest ? String(1 - .24 * Math.abs(distance)) : '0';
      words[i].style.transform = 'translateX(' + (Math.sin(distance * 2 * Math.PI) * 3).toFixed(2) + '%)';
    });
    if (active === nearest) return;
    const focused = panels.some(panel => panel.contains(document.activeElement));
    active = nearest;
    slides.forEach((slide, i) => {
      slide.toggleAttribute('data-selected', i === active);
      panels[i].inert = i !== active;
      slide.setAttribute('aria-hidden', String(i !== active));
    });
    if (focused) panels[active].querySelector('a').focus({preventScroll:true});
    counter.textContent = String(active + 1).padStart(2, '0') + ' / ' + String(count).padStart(2, '0');
  }

  function settle(time) {
    const elapsed = previousTime ? Math.min(64, time - previousTime) : 16;
    previousTime = time;
    current += (target - current) * (1 - Math.exp(-elapsed / 80));
    if (reduced.matches || Math.abs(target - current) < .001) current = target;
    paint();
    if (current !== target) {
      frame = requestAnimationFrame(settle);
    } else {
      frame = previousTime = 0;
      announcement.textContent = panels[active].querySelector('h3').textContent + ', ' + (active + 1) + ' of ' + count;
    }
  }
  function select(position) {
    target = position;
    if (!frame) settle(performance.now());
  }
  function measure() {
    width = track.getBoundingClientRect().width;
    artHeight = parseFloat(getComputedStyle(track).gridTemplateRows) || 0;
    paint();
  }
  for (const button of controls.querySelectorAll('[data-step]')) {
    button.addEventListener('click', () => select(Math.round(target) + Number(button.dataset.step)));
  }
  track.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const position = Math.round(target);
    const keys = {ArrowLeft:position - 1, ArrowRight:position + 1, Home:position - wrap(position), End:position + count - 1 - wrap(position)};
    if (!(event.key in keys)) return;
    event.preventDefault();
    select(keys[event.key]);
  });
  track.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('.ob-featured-details')) return;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, start:current, horizontal:false};
  });
  track.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
      drag.horizontal = true;
      track.setPointerCapture(event.pointerId);
      cancelAnimationFrame(frame);
      frame = previousTime = 0;
    }
    current = drag.start - dx / Math.max(78, Math.min(width * .32, 310));
    paint();
  });
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const gesture = drag;
    drag = null;
    if (gesture.horizontal) {
      if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
      const origin = Math.round(gesture.start);
      const delta = current - gesture.start;
      let next = Math.round(current);
      if (event.type === 'pointerup' && next === origin && Math.abs(delta) > .20) next += Math.sign(delta);
      select(next);
    } else if (event.type === 'pointerup') {
      const side = (event.clientX - track.getBoundingClientRect().left) / width - .5;
      if (Math.abs(side) > .17) select(Math.round(target) + Math.sign(side));
    }
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) track.addEventListener(type, endDrag);
  track.addEventListener('pointerleave', () => { if (drag && !drag.horizontal) drag = null; });
  track.addEventListener('wheel', event => {
    if (event.ctrlKey) return;
    const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
    if (!dx || (!event.shiftKey && Math.abs(dx) <= Math.abs(event.deltaY))) return;
    event.preventDefault();
    if (!wheelTimer) select(Math.round(target) + Math.sign(dx));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelTimer = 0; }, 160);
  }, {passive:false});

  track.classList.add('is-orbit');
  controls.hidden = false;
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(track);
  else window.addEventListener('resize', measure, {passive:true});
})();
