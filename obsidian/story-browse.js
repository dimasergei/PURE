(() => {
  'use strict';

  const stage = document.querySelector('.ob-showcase');
  const glow = stage?.querySelector('.ob-stage-glow');
  const specimens = [...(stage?.querySelectorAll('[data-specimen]') || [])];
  if (!glow || specimens.length < 2) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const worlds = specimens.map(specimen => {
    const backdrop = document.createElement('div');
    backdrop.className = 'ob-browse-light';
    backdrop.dataset.compound = specimen.dataset.productId;
    glow.append(backdrop);
    return backdrop;
  });
  const count = specimens.length;
  const wrap = value => ((value % count) + count) % count;
  let lastFrame = null;

  function render({current, reveal, assembly}) {
    const packed = [current.toFixed(4), reveal.toFixed(3), assembly.toFixed(3)].join('/');
    if (lastFrame === packed) return;
    lastFrame = packed;
    specimens.forEach((specimen, index) => {
      const distance = wrap(index - current + count / 2) - count / 2;
      const side = Math.sin(distance * 2 * Math.PI / count);
      const amount = Math.max(0, 1 - Math.abs(distance));
      const foreground = amount * amount * (3 - 2 * amount);
      const recession = 1 - foreground;
      const depth = assembly * (1 - reveal);
      specimen.style.setProperty('--ob-browse-size', (1 + depth * (foreground * .12 - recession * .09)).toFixed(3));
      specimen.style.setProperty('--ob-browse-rise', (-depth * (3 + foreground * 7 + recession * 12)).toFixed(2) + 'px');
      worlds[index].style.opacity = (foreground * .92).toFixed(3);
      worlds[index].style.transform = 'translate3d(' + (distance * 13).toFixed(2) + '%,' + (recession * -4).toFixed(2) + '%,0) rotate(' + (side * 12).toFixed(2) + 'deg)';
    });
    const travel = current - Math.round(current);
    stage.style.setProperty('--ob-browse-copy', (travel * -25).toFixed(2) + 'px');
  }

  function paint(frame) {
    if (frame && stage.hasAttribute('data-browse-motion')) render(frame);
  }

  function reconcile() {
    stage.toggleAttribute('data-browse-motion', !reduced.matches && !connection?.saveData);
    lastFrame = null;
    paint(stage.pureDepthFrame);
  }

  stage.addEventListener('pure:stage-frame', event => paint(event.detail));
  reduced.addEventListener('change', reconcile);
  connection?.addEventListener?.('change', reconcile);
  reconcile();
})();
