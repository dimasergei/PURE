(() => {
  'use strict';

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const store = window.AltaStore;
  if (!store) return;

  // Transparent WebP exports of the approved storefront label artwork.
  const featuredVariants = [
    ['ghk-cu', '50mg'],
    ['nad', '500mg'],
    ['glutathione', '600mg'],
    ['b-12', '10mg'],
  ];

  function mount() {
    const featured = document.querySelector('#ap-main > .nl-featured');
    if (!featured || document.getElementById('pure-motion-stage')) return;

    const products = featuredVariants.flatMap(([id, size]) => {
      const product = store.product(id);
      const variant = product?.variants.find(item => item.size === size);
      return variant ? [{ id, name: product.name, size }] : [];
    });
    if (products.length < 3) return;
    const { esc } = store;
    const stage = document.createElement('section');
    stage.id = 'pure-motion-stage';
    stage.setAttribute('aria-labelledby', 'pure-motion-title');

    stage.innerHTML = `
      <div class="motion-heading">
        <h2 id="pure-motion-title">The PURE collection</h2>
        <a href="/shop">All products <span aria-hidden="true">↗</span></a>
      </div>
      <div class="motion-scene">
        <div class="motion-light" aria-hidden="true"></div>
        <div class="motion-floor" aria-hidden="true"></div>
        <div class="motion-words" aria-hidden="true">${products.map(p => `
          <span>${esc(p.name)}</span>`).join('')}</div>
        <div class="motion-vials" aria-hidden="true">${products.map(p => `
          <div class="motion-vial"><img draggable="false" alt="" loading="lazy" decoding="async"
            width="800" height="1077" src="/assets/motion-stage/${esc(p.id)}-${esc(p.size)}.webp"></div>`).join('')}</div>
        <div class="motion-callout" aria-hidden="true"><span data-motion-strength></span></div>
      </div>
      <div class="motion-console">
        <div class="motion-product" aria-live="polite" aria-atomic="true">
          <h3 data-motion-name></h3><span data-motion-size></span>
        </div>
        <a class="motion-details">View details <span aria-hidden="true">↗</span></a>
        <div class="motion-controls" role="group" aria-label="Browse featured compounds">
          <button type="button" data-motion-step="-1" aria-label="Previous compound">←</button>
          <span class="motion-count" aria-hidden="true"></span>
          <button type="button" data-motion-step="1" aria-label="Next compound">→</button>
        </div>
      </div>
      <div class="motion-index" role="group" aria-label="Select a featured compound">
        ${products.map((p, index) => `<button type="button" data-motion-index="${index}">${esc(p.name)}</button>`).join('')}
      </div>
      <p class="motion-research">Laboratory research only. Not for human or animal use.</p>`;
    featured.before(stage);
    initialize(stage, products);
    if (location.hash === '#pure-motion-stage') stage.scrollIntoView();
  }

  function initialize(stage, products) {
    const scene = stage.querySelector('.motion-scene');
    const words = [...stage.querySelectorAll('.motion-words span')];
    const vials = [...stage.querySelectorAll('.motion-vial')];
    const buttons = [...stage.querySelectorAll('[data-motion-index]')];
    const light = stage.querySelector('.motion-light');
    const floor = stage.querySelector('.motion-floor');
    const callout = stage.querySelector('.motion-callout');
    const details = stage.querySelector('.motion-details');
    const size = stage.querySelector('[data-motion-size]');
    const name = stage.querySelector('[data-motion-name]');
    const count = stage.querySelector('.motion-count');
    const strength = stage.querySelector('[data-motion-strength]');
    const length = products.length;
    const wrap = n => ((n % length) + length) % length;
    const distance = n => wrap(n + length / 2) - length / 2;
    let target = 0;
    let position = 0;
    let velocity = 0;
    let frame = 0;
    let lastFrame = 0;
    let drag;
    let wheel = { time: 0, distance: 0, fired: false };
    let width = scene.clientWidth;
    let calloutIndex = -1;

    function paint() {
      const spread = Math.min(width * (width < 620 ? .315 : .23), 310);
      const turn = position * Math.PI / 2;
      light.style.transform = `translate3d(${Math.sin(turn) * 13}%, ${Math.cos(turn) * 4}%, 0) scale(${1 + Math.cos(turn) * .09})`;
      floor.style.transform = `translate3d(${Math.sin(turn) * -11}px,0,0) rotateX(67deg)`;
      const nearest = Math.round(position);
      callout.style.opacity = String(Math.max(0, 1 - Math.abs(nearest - position) * 2.6));
      if (calloutIndex !== wrap(nearest)) {
        calloutIndex = wrap(nearest);
        strength.textContent = products[calloutIndex].size;
      }
      for (let i = 0; i < length; i++) {
        const offset = distance(i - position);
        const depth = Math.abs(offset);
        const arc = Math.min(depth, 1.75);
        const scale = 1 - .25 * arc;
        const opacity = Math.max(0, 1 - depth * .56);
        const vial = vials[i];
        vial.style.transform = `translate3d(${Math.sin(offset * 1.1) * spread}px,${-arc * arc * 19}px,${-arc * 34}px) rotateY(${offset * -19}deg) rotateZ(${offset * 15}deg) scale(${scale})`;
        vial.style.opacity = String(opacity);
        vial.style.zIndex = i === wrap(nearest) ? '2' : '1';
        const word = words[i];
        const reveal = Math.max(0, 1 - depth);
        word.style.opacity = String(reveal);
        word.style.transform = `translate3d(${offset * 33}%,${depth * 20}%,0) scale(${1 - Math.min(depth, 1) * .11})`;
      }
    }

    function animate(now) {
      frame = 0;
      if (!stage.isConnected) return;
      // Integrate the damped spring in short steps, including on slower displays.
      let remaining = Math.min((now - (lastFrame || now - 16)) / 1000, .04);
      lastFrame = now;
      while (remaining > 0) {
        const step = Math.min(remaining, .008);
        velocity += ((target - position) * 184 - velocity * 22) * step;
        position += velocity * step;
        remaining -= step;
      }
      if (Math.abs(target - position) < .001 && Math.abs(velocity) < .01) {
        position = target;
        velocity = 0;
        lastFrame = 0;
        paint();
        return;
      }
      paint();
      frame = requestAnimationFrame(animate);
    }

    function setTarget(value) {
      target = value;
      if (motion.matches) {
        cancelAnimationFrame(frame);
        frame = lastFrame = velocity = 0;
        position = value;
        paint();
      } else if (!frame) {
        frame = requestAnimationFrame(animate);
      }
    }

    function select(value) {
      const index = wrap(value);
      const product = products[index];
      name.textContent = product.name;
      size.textContent = product.size;
      count.textContent = `${index + 1} / ${length}`;
      details.href = `/product/${encodeURIComponent(product.id)}?size=${encodeURIComponent(product.size)}`;
      details.setAttribute('aria-label', `View details for ${product.name} ${product.size}`);
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      setTarget(value);
    }

    stage.addEventListener('click', event => {
      const step = event.target.closest('[data-motion-step]');
      const choice = event.target.closest('[data-motion-index]');
      const index = Math.round(target);
      if (step) select(index + Number(step.dataset.motionStep));
      if (choice) select(index + distance(Number(choice.dataset.motionIndex) - index));
    });
    stage.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      select(Math.round(target) + (event.key === 'ArrowLeft' ? -1 : 1));
    });

    scene.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, base: position, active: false };
      scene.setPointerCapture(event.pointerId);
    });
    scene.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.active && (Math.abs(dx) < 8 || Math.abs(dy) > Math.abs(dx))) return;
      drag.active = true;
      const delta = -dx / Math.max(140, scene.clientWidth * .32);
      if (!motion.matches) setTarget(drag.base + Math.max(-1.25, Math.min(1.25, delta)));
    });
    function finishDrag(event) {
      if (drag?.id !== event.pointerId) return;
      if (drag.active) {
        const delta = (drag.x - event.clientX) / Math.max(140, scene.clientWidth * .32);
        const step = event.type !== 'pointerup' || Math.abs(delta) < .23 ? 0 : Math.sign(delta);
        select(Math.round(drag.base) + step);
      }
      drag = null;
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      scene.addEventListener(type, finishDrag);
    }
    scene.addEventListener('wheel', event => {
      if (event.ctrlKey || (!event.shiftKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY))) return;
      event.preventDefault();
      const now = performance.now();
      if (now - wheel.time > 150) wheel = { time: now, distance: 0, fired: false };
      wheel.time = now;
      wheel.distance += (event.deltaX || event.deltaY) * (event.deltaMode === 1 ? 16 : 1);
      if (!wheel.fired && Math.abs(wheel.distance) >= 24) {
        select(Math.round(target) + Math.sign(wheel.distance));
        wheel.fired = true;
      }
    }, { passive: false });

    const observer = new ResizeObserver(() => {
      if (!stage.isConnected) {
        observer.disconnect();
        return;
      }
      const nextWidth = scene.clientWidth;
      if (nextWidth === width) return;
      width = nextWidth;
      paint();
    });
    observer.observe(scene);
    select(0);
    paint();
  }

  mount();
  window.addEventListener('pure:storefront-view', mount);
})();
