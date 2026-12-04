(() => {
  'use strict';
  const track = document.querySelector('#ob-featured-track');
  if (!track) return;
  const stage = track.closest('.ob-showcase');
  const slides = [...track.querySelectorAll('.ob-featured-slide')];
  const controls = stage.querySelector('.ob-featured-controls');
  const buttons = [...controls.querySelectorAll('[data-step]')];
  const counter = controls.querySelector('[data-counter]');
  const announcement = stage.querySelector('.ob-featured-announcement');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const motionButton = controls.querySelector('.ob-featured-motion');
  const poster = '/obsidian/media/featured-glass.webp';
  const animation = '/obsidian/media/featured-glass-turn.webp';
  let active = 0, intended = 0, settleTimer;
  let inView = false, paused = false;

  function centered() {
    const rect = track.getBoundingClientRect();
    const middle = rect.left + rect.width / 2;
    let nearest = 0, distance = Infinity;
    slides.forEach((slide, index) => {
      const box = slide.getBoundingClientRect();
      const offset = Math.abs(box.left + box.width / 2 - middle);
      if (offset < distance) { nearest = index; distance = offset; }
    });
    return nearest;
  }
  function select(index) {
    intended = Math.max(0, Math.min(index, slides.length - 1));
    const rect = track.getBoundingClientRect();
    const box = slides[intended].getBoundingClientRect();
    track.scrollBy({left:box.left + box.width / 2 - rect.left - rect.width / 2, behavior:reduced.matches ? 'instant' : 'smooth'});
  }
  function sync() {
    const next = centered();
    if (next !== active) announcement.textContent = slides[next].querySelector('h3').textContent + ', ' + (next + 1) + ' of ' + slides.length;
    active = intended = next;
    counter.textContent = String(next + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
    for (const button of buttons) {
      const destination = next + Number(button.dataset.step);
      button.setAttribute('aria-disabled', String(destination < 0 || destination >= slides.length));
    }
  }
  for (const button of buttons) button.addEventListener('click', () => select(intended + Number(button.dataset.step)));
  track.addEventListener('keydown', event => {
    const keys = {ArrowLeft:intended - 1, ArrowRight:intended + 1, Home:0, End:slides.length - 1};
    if (!(event.key in keys) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    select(keys[event.key]);
  });
  track.addEventListener('scroll', () => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(sync, 110);
  }, {passive:true});
  addEventListener('resize', sync, {passive:true});
  controls.hidden = false;
  sync();

  function play() {
    const allowed = !reduced.matches && !connection?.saveData;
    motionButton.hidden = !allowed;
    const src = allowed && inView && !document.hidden && !paused ? animation : poster;
    for (const image of track.querySelectorAll('.ob-featured-vial img')) {
      if (image.getAttribute('src') !== src) image.src = src;
    }
  }
  motionButton.addEventListener('click', () => {
    paused = !paused;
    motionButton.setAttribute('aria-pressed', String(paused));
    motionButton.setAttribute('aria-label', paused ? 'Resume vial rotation' : 'Pause vial rotation');
    play();
  });
  if ('IntersectionObserver' in window) {
    const view = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; play(); });
    view.observe(track);
  } else inView = true;
  reduced.addEventListener('change', play);
  connection?.addEventListener?.('change', play);
  document.addEventListener('visibilitychange', play);
  play();
})();
