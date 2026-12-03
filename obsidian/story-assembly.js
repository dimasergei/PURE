(() => {
  'use strict';

  const story = document.querySelector('#ob-main .ob-story');
  const hero = story?.querySelector('.ob-hero');
  const showcase = story?.querySelector('.ob-showcase');
  const orbit = showcase?.querySelector('.ob-orbit');
  const heroPhoto = hero?.querySelector('.ob-hero-vial');
  const heroProp = heroPhoto?.parentElement;
  const heroMedia = hero?.querySelector('.ob-hero-art');
  const firstVial = orbit?.querySelector('[data-specimen="0"]');
  if (!story || !heroProp || !heroMedia || !firstVial) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const header = document.getElementById('ob-header');
  const layer = document.createElement('div');
  layer.className = 'ob-story-art';
  layer.hidden = true;
  layer.setAttribute('aria-hidden', 'true');

  const canvas = document.createElement('canvas');
  canvas.className = 'ob-story-field';
  const context = canvas.getContext('2d', { alpha: true });
  const vial = document.createElement('div');
  vial.className = 'ob-story-vial';
  const photo = heroPhoto.cloneNode();
  photo.className = 'ob-story-photo';
  photo.removeAttribute('fetchpriority');
  const joints = {
    cap: [-58, -29, -25, .08, .48, .53, .78],
    neck: [64, -13, 19, .15, .53, .58, .84],
    body: [-5, 10, -5, .10, .46, .51, .82],
  };
  const parts = [...firstVial.querySelectorAll('[data-part]')].map(source => {
    const part = source.cloneNode();
    part.className = 'ob-story-part';
    part.removeAttribute('style');
    part.style.clipPath = `url(#ob-${part.dataset.part}-cut)`;
    part.style.visibility = 'hidden';
    return part;
  });
  vial.append(photo, ...parts);
  layer.append(canvas, vial);
  story.prepend(layer);

  const clamp = value => Math.min(1, Math.max(0, value));
  const mix = (from, to, weight) => from + (to - from) * weight;
  function smooth(from, to, value) {
    const t = clamp((value - from) / (to - from));
    return t * t * (3 - 2 * t);
  }

  let frame = 0;
  let fieldTime = 0;
  let fieldClock = 0;
  let active = false;
  let suspended = false;
  let box;
  let pixels = [];
  let lastPosition = NaN;
  let lastFieldRatio = 0;
  let lastCanvasWidth = 0;
  let lastCanvasHeight = 0;
  let browseStart = null;

  function resizeField(width, height, mobile) {
    if (!context) return;
    const ratio = Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.5);
    if (width === lastCanvasWidth && height === lastCanvasHeight && ratio === lastFieldRatio) return;
    lastCanvasWidth = width;
    lastCanvasHeight = height;
    lastFieldRatio = ratio;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    pixels = [];
    const rows = mobile ? 61 : 78;
    const columns = mobile ? 18 : 23;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        pixels.push({
          along: row / (rows - 1) * 2 - 1,
          across: column / (columns - 1) * 2 - 1,
          taper: Math.sin(column / (columns - 1) * Math.PI),
        });
      }
    }
    fieldTime = 0;
  }

  function measure() {
    const root = story.getBoundingClientRect();
    const width = story.clientWidth;
    const height = window.innerHeight;
    const mobile = width <= 760;
    const headerHeight = header?.offsetHeight || 0;
    const artWidth = heroMedia.clientWidth;
    const artHeight = heroMedia.clientHeight;
    // Keep the handoff on the original camera placement in depth-hero.js.
    const artScale = mobile ? Math.max(artWidth / 1344, artHeight / 752) : Math.min(artWidth / 1344, artHeight / 752);
    const mediaReady = heroMedia.classList.contains('ob-has-media') || hero.dataset.depthReady === 'true';
    const heroHeight = mediaReady ? 604 * artScale : Math.min(heroPhoto.offsetHeight, heroPhoto.offsetWidth * 863 / 365);
    const finalHeight = Math.min(firstVial.offsetHeight, firstVial.offsetWidth * 863 / 365);
    const showcaseTop = showcase.getBoundingClientRect().top - root.top;
    if (!width || !heroHeight || !finalHeight) return;
    box = {
      top: root.top + window.scrollY,
      width, height, mobile, headerHeight,
      shortLandscape: width > height && height <= 540,
      heroHeight, finalHeight,
      startX: hero.offsetLeft + (mediaReady ? 242 * artScale : heroProp.offsetLeft + heroProp.offsetWidth / 2),
      startY: hero.offsetTop + (mediaReady ? (artHeight - 752 * artScale) / 2 + 362 * artScale : heroProp.offsetTop + heroProp.offsetHeight / 2),
      endY: showcaseTop + orbit.offsetTop + orbit.offsetHeight / 2,
      travel: Math.max(1, showcaseTop - headerHeight + root.top + window.scrollY),
    };
    layer.style.setProperty('--ob-story-vial-width', `${heroHeight * 365 / 863}px`);
    layer.style.setProperty('--ob-story-vial-height', `${heroHeight}px`);
    layer.style.setProperty('--ob-story-field-height', `${height}px`);
    resizeField(width, height, mobile);
    lastPosition = NaN;
    requestPaint();
  }

  function drawField(x, y, progress, fade) {
    const { width, height, mobile } = box;
    const phase = fieldClock * .83;
    const spread = smooth(.24, .75, progress);
    const angle = .48 + Math.sin(phase * .46) * .37 + progress * 1.24;
    const scale = Math.min(width * (mobile ? .53 : .31), height * .43);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const tracks = [[], [], [], []];
    context.clearRect(0, 0, width, height);
    for (const { along, across, taper } of pixels) {
      const twist = along * 3.2 + phase;
      const curl = along * 2.25 + phase * .7;
      const ribbonX = Math.sin(twist) * .55 + across * Math.cos(curl) * .38;
      const ribbonY = along * 1.17;
      const ribbonZ = Math.cos(twist) * .44 + across * Math.sin(curl) * .42;
      const waveX = along * 1.75;
      const waveY = Math.sin(along * 3.5 + phase) * .25 + across * Math.cos(curl) * .31;
      const waveZ = across * .93 + Math.cos(twist) * .32;
      const fx = mix(ribbonX, waveX, spread);
      const fy = mix(ribbonY, waveY, spread);
      const fz = mix(ribbonZ, waveZ, spread);
      const z = fz * ca - fx * sa;
      const perspective = 3.6 / (3.6 + z);
      const px = x + (fx * ca + fz * sa) * scale * perspective;
      const py = y + fy * scale * perspective;
      if (px < 0 || px > width || py < 0 || py > height) continue;
      const radius = (mobile ? .85 : 1.05) * perspective * (.74 + taper * .36);
      const brightness = clamp((.78 - z) / 2.1) * .68 + taper * .32;
      tracks[Math.min(3, Math.floor(brightness * 4))].push(px, py, radius);
    }
    for (const [index, points] of tracks.entries()) {
      context.fillStyle = `rgba(222, 228, 241, ${(.07 + index * .13) * fade})`;
      context.beginPath();
      for (let i = 0; i < points.length; i += 3) {
        const x = points[i], y = points[i + 1], radius = points[i + 2];
        context.moveTo(x + radius, y);
        context.arc(x, y, radius, 0, Math.PI * 2);
      }
      context.fill();
    }
  }

  function paint(time) {
    frame = 0;
    if (!active || !box || document.hidden) return;
    const position = Math.min(box.travel, Math.max(0, window.scrollY));
    const progress = clamp(position / box.travel);
    if (browseStart !== null && position < Math.max(0, browseStart - box.travel * .20)) browseStart = null;
    const browsing = browseStart !== null;
    const crossing = !browsing && progress > 0 && progress < 1;
    const legacyOut = smooth(.035, .105, progress);
    const assemblyIn = smooth(.098, .155, progress);
    const storyOut = smooth(.87, .936, progress);
    const productIn = smooth(.92, .99, progress);
    const fieldFade = browsing ? 0 : (1 - smooth(.80, .98, progress)) * .93;
    const camera = smooth(.05, .96, progress);
    const lift = Math.sin(Math.PI * camera);
    const viewTop = Math.max(0, position + box.headerHeight - box.top);
    const compactness = box.shortLandscape ? smooth(.08, .36, progress) * (1 - smooth(.69, .91, progress)) : 0;
    const x = mix(box.startX, box.width / 2, camera) + lift * box.width * (box.mobile ? .025 : .09);
    const naturalY = mix(box.startY, box.endY, progress) + box.height * (box.mobile ? .06 : -.03) * lift;
    const naturalScale = mix(1, box.finalHeight / box.heroHeight, camera) + lift * (box.mobile ? .13 : .18);
    const y = mix(naturalY, viewTop + (box.height - box.headerHeight) * .54, compactness);
    const scale = mix(naturalScale, Math.min(naturalScale, box.height * .54 / box.heroHeight), compactness);
    const yaw = -8 * (1 - camera) - lift * 24;
    const roll = -8 * (1 - camera) + lift * 20;

    if (position !== lastPosition) {
      lastPosition = position;
      layer.hidden = browsing || progress >= 1;
      story.toggleAttribute('data-story-crossing', crossing);
      story.style.setProperty('--ob-story-legacy', (1 - legacyOut).toFixed(3));
      story.style.setProperty('--ob-story-carousel', productIn.toFixed(3));
      vial.style.opacity = (assemblyIn * (1 - storyOut)).toFixed(3);
      vial.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) perspective(850px) rotateY(${yaw.toFixed(2)}deg) rotateZ(${roll.toFixed(2)}deg) scale(${scale.toFixed(4)}) translate(-50%, -50%)`;
      canvas.style.transform = `translate3d(0, ${viewTop.toFixed(2)}px, 0)`;
      let separated = false;
      for (const part of parts) {
        const [x, y, turn, start, split, join, end] = joints[part.dataset.part];
        const gap = smooth(start, split, progress) * (1 - smooth(join, end, progress));
        separated ||= gap > .001;
        part.style.visibility = 'visible';
        part.style.transform = `translate3d(${(gap * x).toFixed(2)}%, ${(gap * y).toFixed(2)}%, 0) rotate(${(gap * turn).toFixed(2)}deg)`;
      }
      if (!separated) for (const part of parts) part.style.visibility = 'hidden';
      photo.style.visibility = separated ? 'hidden' : 'visible';
    }

    if (!context || fieldFade < .01) {
      canvas.hidden = true;
      fieldTime = 0;
      return;
    }
    canvas.hidden = false;
    if (!fieldTime || time - fieldTime >= 31) {
      fieldClock += fieldTime ? Math.min((time - fieldTime) / 1000, .06) : 0;
      fieldTime = time;
      drawField(x, y - viewTop, progress, fieldFade);
    }
    requestPaint();
  }

  function requestPaint() {
    if (!frame && active && !document.hidden) frame = requestAnimationFrame(paint);
  }

  function reconcile() {
    const next = !suspended && !reduce.matches && !connection?.saveData && photo.naturalWidth > 0;
    if (next === active) return;
    active = next;
    story.toggleAttribute('data-story-motion', active);
    if (active) measure();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
      fieldTime = 0;
      layer.hidden = true;
      browseStart = null;
      story.removeAttribute('data-story-crossing');
      story.style.removeProperty('--ob-story-legacy');
      story.style.removeProperty('--ob-story-carousel');
    }
  }

  photo.addEventListener('load', reconcile);
  heroMedia.querySelector('.ob-scene-poster')?.addEventListener('load', () => { if (active) measure(); });
  hero.addEventListener('pure:depth-change', event => { if (active && event.detail.ready && window.scrollY < 30) measure(); });
  function handOverToShowcase(event) {
    if (!box || browseStart !== null || !event.target.closest('.ob-orbit, .ob-stage-controls, .ob-stage-details, .ob-stage-top a')) return;
    browseStart = Math.min(box.travel, window.scrollY);
    lastPosition = NaN;
    requestPaint();
  }
  showcase.addEventListener('pointerdown', handOverToShowcase, { passive: true });
  showcase.addEventListener('focusin', handOverToShowcase);
  reduce.addEventListener('change', reconcile);
  connection?.addEventListener?.('change', reconcile);
  addEventListener('scroll', requestPaint, { passive: true });
  addEventListener('resize', () => { if (active) measure(); }, { passive: true });
  if ('ResizeObserver' in window) {
    const sizes = new ResizeObserver(() => { if (active) measure(); });
    sizes.observe(hero);
    sizes.observe(orbit);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) requestPaint();
    else fieldTime = 0;
  });
  addEventListener('pagehide', () => { suspended = true; reconcile(); });
  addEventListener('pageshow', () => { suspended = false; reconcile(); });
  reconcile();
})();
