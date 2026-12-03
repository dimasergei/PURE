(() => {
  'use strict';
  const canvas = document.querySelector('canvas.mr-particle-field');
  const stage = canvas?.closest('.mr-stage'), story = stage?.closest('.mr-story');
  if (!canvas || !stage || !story) return;
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = value => Math.max(0, Math.min(1, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const smooth = (from, to, value) => {
    const amount = clamp((value - from) / (to - from));
    return amount * amount * (3 - 2 * amount);
  };
  let width = 1, height = 1, top = 0, travel = 1, progress = 0;
  let frame = 0, clock = 0, lastFrame = 0, visible = true, disposed = false;
  let points = [], mobile = false;

  function measure() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    mobile = width <= 700;
    const ratio = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    top = story.getBoundingClientRect().top + scrollY;
    travel = Math.max(1, story.offsetHeight - height);
    const rows = mobile ? 70 : 92, columns = mobile ? 24 : 34;
    points = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        points.push({
          u: row / (rows - 1) * 2 - 1,
          v: column / (columns - 1) * 2 - 1,
          edge: Math.sin(column / (columns - 1) * Math.PI),
          light: .78 + .22 * Math.sin(row * 2.31 + column * 1.57)
        });
      }
    }
    update();
  }

  function canRun() {
    return !disposed && !document.hidden && !reduced.matches && visible && progress < .9;
  }
  function schedule() {
    if (!frame && canRun()) frame = requestAnimationFrame(draw);
  }
  function update() {
    progress = clamp((scrollY - top) / travel);
    canvas.hidden = reduced.matches;
    if (!canRun()) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
      if (progress >= .9) context.clearRect(0, 0, width, height);
    } else schedule();
  }

  function draw(time) {
    frame = 0;
    if (!canRun()) return;
    // A consistent 30 fps field keeps mobile raster work small.
    if (lastFrame && time - lastFrame < 30) { schedule(); return; }
    clock += Math.min((time - (lastFrame || time)) / 1000, .06);
    lastFrame = time;
    context.clearRect(0, 0, width, height);
    const phase = clock * .42;
    const opening = smooth(.22, .64, progress);
    const form = smooth(.12, .27, progress);
    const fade = 1 - smooth(.76, .87, progress);
    const centerX = width * (mobile ? .52 : mix(mix(.27, .69, form), .5, opening));
    const centerY = height * mix(mobile ? .59 : .52, .66, opening);
    const scale = Math.min(width * (mobile ? .58 : .43), height * .38);
    const yaw = .26 + Math.sin(phase * .42) * .22 + opening * .19;
    const turn = mix(-.16, -.045, opening) + Math.sin(phase * .34) * .045;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cz = Math.cos(turn), sz = Math.sin(turn);
    const bins = Array.from({ length: 6 }, () => []);

    for (const point of points) {
      const { u, v, edge, light } = point;
      const curl = u * 2.8 + phase * .55;
      const cross = u * 2 + phase * .35;
      const ribbonX = Math.sin(curl) * .43 + v * .32 * Math.cos(cross);
      const ribbonY = u * 1.13;
      const ribbonZ = Math.cos(curl) * .40 + v * .36 * Math.sin(cross);
      const planeX = u * 1.72;
      const planeY = Math.sin(u * 3.1 + phase) * .17 + Math.sin(v * 2.2 - phase * .6) * .10;
      const planeZ = v * .88 + Math.cos(u * 2.8 + phase * .7) * .20;
      const x = mix(ribbonX, planeX, opening);
      const y = mix(ribbonY, planeY, opening);
      const z = mix(ribbonZ, planeZ, opening);
      const rx = x * cy + z * sy, rz = z * cy - x * sy;
      const perspective = 3.5 / (3.5 + rz);
      const sx = centerX + (rx * cz - y * sz) * scale * perspective;
      const syScreen = centerY + (rx * sz + y * cz) * scale * perspective;
      const depth = clamp((1.3 - rz) / 2.6);
      const alpha = (.12 + depth * .35) * (.5 + edge * .5) * light * fade;
      if (sx < -5 || sx > width + 5 || syScreen < 0 || syScreen > height) continue;
      const radius = (mobile ? .68 : .80) * perspective * (.76 + edge * .42);
      bins[Math.min(5, Math.floor(alpha * 12))].push([sx, syScreen, radius]);
    }
    for (let index = 0; index < bins.length; index++) {
      context.fillStyle = `rgba(218,225,234,${(.055 + index * .085) * fade})`;
      context.beginPath();
      for (const [x, y, radius] of bins[index]) {
        context.moveTo(x + radius, y);
        context.arc(x, y, radius, 0, Math.PI * 2);
      }
      context.fill();
    }
    schedule();
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      update();
    }, { threshold: .01 });
    observer.observe(stage);
  }
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', measure, { passive: true });
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  addEventListener('pagehide', () => { disposed = true; update(); });
  addEventListener('pageshow', () => { disposed = false; measure(); });
  measure();
})();
