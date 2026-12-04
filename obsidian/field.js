(() => {
  'use strict';

  const intro = document.querySelector('#bulk-orders .pg-bulk-intro');
  if (!intro || document.querySelector('body > .pg-field')) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {alpha:true});
  if (!ctx) return;
  canvas.className = 'pg-field';
  canvas.setAttribute('aria-hidden', 'true');
  const anchor = document.createElement('span');
  anchor.className = 'pg-field-anchor';
  anchor.setAttribute('aria-hidden', 'true');
  intro.append(anchor);
  document.body.prepend(canvas);

  const tau = 2 * Math.PI;
  const clamp = value => Math.max(0, Math.min(1, value));
  function smooth(start, end, value) {
    const t = clamp((value - start) / (end - start));
    return t * t * (3 - 2 * t);
  }
  // Keep every grain's background position and place on the ring stable when
  // someone reverses direction, opens a drawer, or expands the catalog.
  let seed = 87923;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const grains = Array.from({length:1940}, () => {
    const a = random() * tau, b = random() * tau, tube = .18 + .14 * random();
    const radius = 1 + tube * Math.cos(b);
    return {
      x:radius * Math.cos(a), y:tube * Math.sin(b), z:radius * Math.sin(a),
      u:random(), v:random(), phase:random() * tau, light:random(),
      speed:.4 + random(), size:.65 + random()
    };
  });
  const colors = ['#353639', '#65666b', '#97989e', '#bdbdc0', '#dedee0', '#fafaf8'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const staticView = () => reduce.matches || connection?.saveData;
  const wrap = value => value - Math.floor(value);
  let width = 0, height = 0, frame = 0, lastPaint = -Infinity, elapsed = 0;
  let previousTime = null;

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function resize() {
    const box = canvas.getBoundingClientRect();
    width = box.width;
    height = box.height;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1800000 / Math.max(1, width * height)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    lastPaint = -Infinity;
    schedule();
  }
  function draw(now) {
    frame = 0;
    if (document.hidden || width < 2 || height < 2) return;
    const still = staticView();
    if (!still) schedule();
    if (!still && now - lastPaint < 31) return;
    if (!still && previousTime !== null) elapsed += Math.min(now - previousTime, 100) / 1000;
    previousTime = now;
    lastPaint = now;

    const box = anchor.getBoundingClientRect();
    const center = (box.top + box.height / 2) / height;
    const approach = 1 - smooth(.63, 1.42, center);
    const release = 1 - smooth(-.18, .38, center);
    const gathered = approach * (1 - release);
    const time = still ? 0 : elapsed;
    // The outward impulse peaks as the ring opens, then fades into the drift.
    const expansion = 1 + 1.5 * Math.sin(Math.PI * release);
    const radius = Math.min(box.width * .33, box.height * .37) * expansion;
    const cx = box.left + box.width * .51, cy = box.top + box.height * .5;
    const pitch = 1.08 - .91 * release;
    const yaw = -.38 + .54 * release + time * .057;
    const roll = -.43 + .32 * release;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll), ca = Math.cos(yaw), sa = Math.sin(yaw);
    let ringX = 0, ringY = 0, depth = 0;
    function project(x, y, z) {
      const xx = x * ca + z * sa, zz = -x * sa + z * ca;
      const yy = -y * cp + zz * sp;
      depth = y * sp + zz * cp;
      const perspective = 4.9 / (4.9 - depth);
      ringX = cx + (xx * cr - yy * sr) * radius * perspective;
      ringY = cy + (xx * sr + yy * cr) * radius * perspective;
    }
    ctx.clearRect(0, 0, width, height);

    // Thin continuous reflections give the fully gathered powder its glassy rim.
    if (gathered > .4) {
      ctx.lineWidth = .8;
      for (const rim of [.77, 1.22, 1.29]) {
        ctx.beginPath();
        for (let step = 0; step <= 100; step++) {
          const a = step * tau / 100;
          project(Math.cos(a) * rim, Math.sin(2 * a + time * .18) * .035, Math.sin(a) * rim);
          if (step === 0) ctx.moveTo(ringX, ringY);
          else ctx.lineTo(ringX, ringY);
        }
        ctx.strokeStyle = 'rgba(226,227,234,' + .35 * smooth(.4, 1, gathered) + ')';
        ctx.stroke();
      }
    }

    const detail = width < 650 ? 1250 : grains.length;
    const ambient = width < 650 ? 134 : 330;
    const count = Math.ceil(ambient + (detail - ambient) * gathered);
    const buckets = colors.map(() => new Path2D());
    for (let i = 0; i < count; i++) {
      const g = grains[i];
      let x = wrap(g.u + time * .0012 * g.speed + .009 * Math.sin(g.phase + time * .18)) * (width + 6) - 3;
      let y = wrap(g.v - time * .0018 * g.speed + .007 * Math.cos(g.phase + time * .13)) * (height + 6) - 3;
      let size = .65 + g.light * .82, brightness = g.light * .43;
      if (gathered > 0) {
        project(g.x, g.y, g.z);
        x += (ringX - x) * gathered;
        y += (ringY - y) * gathered;
        const flare = Math.pow(clamp((g.z * .6 - g.x * .8 + .1) / 1.3), 4);
        brightness += gathered * (.24 + depth * .12 + .23 * flare + g.light * .15);
        size += gathered * (g.size * .58 + flare);
        // Additional grains appear progressively and disappear into the same
        // background field during the outward transition.
        if (i >= ambient) size *= clamp((count - i) / Math.max(1, (detail - ambient) * .14));
      }
      const bucket = Math.min(colors.length - 1, Math.floor(clamp(brightness) * colors.length));
      buckets[bucket].rect(x, y, size, size);
    }
    ctx.globalAlpha = .69 + .31 * gathered;
    buckets.forEach((dots, i) => { ctx.fillStyle = colors[i]; ctx.fill(dots); });
    ctx.globalAlpha = 1;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(intro);
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', resize, {passive:true});
  reduce.addEventListener('change', schedule);
  connection?.addEventListener?.('change', schedule);
  document.addEventListener('visibilitychange', () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previousTime = null;
    schedule();
  });
  resize();
})();
