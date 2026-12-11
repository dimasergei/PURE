'use strict';

// Template interactions run after the server-rendered page is visible.
(() => {
  const root = document.getElementById('pure');
  if (!root) return;
  const find = selector => root.querySelector(selector);
  const all = selector => Array.from(root.querySelectorAll(selector));
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const nav = find('.ts2nav');
  const burger = nav.querySelector('.burger');
  const menu = nav.querySelector('.menu');
  const links = Array.from(menu.querySelectorAll('a'));

  function setMenu(open, restoreFocus = false) {
    nav.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-hidden', String(!open));
    menu.inert = !open;
    links.forEach(link => { link.tabIndex = open ? 0 : -1; });
    if (open) links[0]?.focus();
    else if (restoreFocus) burger.focus();
  }

  burger.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  menu.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false); });
  nav.querySelector('[data-bag-open]').addEventListener('click', () => setMenu(false));
  nav.querySelector('.logo').addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', event => {
    if (!nav.classList.contains('open')) return;
    if (event.key === 'Escape') setMenu(false, true);
    if (event.key === 'Tab' && event.shiftKey && document.activeElement === burger) {
      event.preventDefault(); links.at(-1)?.focus();
    } else if (event.key === 'Tab' && !event.shiftKey && document.activeElement === links.at(-1)) {
      event.preventDefault(); burger.focus();
    }
  });
  setMenu(false);

  const details = find('.ts2det');
  const points = Array.from(details.querySelectorAll('.hs'));
  const rows = Array.from(details.querySelectorAll('.list .row'));
  const zoom = Array.from(details.querySelectorAll('.zoom img'));
  function selectPoint(index) {
    for (const [i, row] of rows.entries()) {
      const active = i === index;
      row.classList.toggle('on', active);
      row.setAttribute('aria-expanded', String(active));
      points[i].classList.toggle('on', active);
      points[i].setAttribute('aria-pressed', String(active));
      zoom[i].classList.toggle('on', active);
    }
  }
  points.forEach((point, i) => point.addEventListener('click', () => selectPoint(i)));
  rows.forEach((row, i) => row.addEventListener('click', () => selectPoint(i)));

  const images = all('.ts2buy .thumbs button');
  const shot = find('[data-shop-image]');
  function selectShot(index) {
    const image = images[index].querySelector('img');
    images.forEach((button, i) => {
      button.classList.toggle('on', i === index);
      button.setAttribute('aria-pressed', String(i === index));
    });
    shot.toggleAttribute('data-active-image', index === 0);
    shot.src = image.getAttribute('src');
    shot.alt = image.alt;
  }
  images.forEach((button, i) => button.addEventListener('click', () => selectShot(i)));
  document.addEventListener('tesound:selection', () => selectShot(0));

  const methods = find('.ts2sil');
  const tabs = Array.from(methods.querySelectorAll('.seg button'));
  const backgrounds = Array.from(methods.querySelectorAll('.bg img'));
  const pill = methods.querySelector('.pill');
  let methodIndex = 0;
  let meterFrame = 0;
  let meterValue = Number(tabs[0].dataset.step);
  const meterNumber = methods.querySelector('.meter b');
  const meterCaption = methods.querySelector('.meter span');
  function animateMeter(target) {
    if (meterFrame && window.cancelAnimationFrame) window.cancelAnimationFrame(meterFrame);
    meterFrame = 0;
    const from = meterValue;
    const format = (n, exact = false) => (exact ? String(n) : n.toFixed(1)) + '%';
    if (reduced || !window.requestAnimationFrame || from === target) {
      meterValue = target;
      meterNumber.textContent = format(target, true);
      return;
    }
    let start;
    function frame(time) {
      if (start === undefined) start = time;
      const progress = Math.min(1, (time - start) / 480);
      meterValue = from + (target - from) * (1 - Math.pow(1-progress, 3));
      meterNumber.textContent = format(progress === 1 ? target : meterValue, progress === 1);
      meterFrame = progress < 1 ? window.requestAnimationFrame(frame) : 0;
    }
    meterFrame = window.requestAnimationFrame(frame);
  }
  function positionPill() {
    pill.style.width = tabs[methodIndex].offsetWidth + 'px';
    pill.style.transform = 'translateX('+ tabs[methodIndex].offsetLeft +'px)';
  }
  function selectMethod(index) {
    methodIndex = index;
    tabs.forEach((button, i) => {
      button.classList.toggle('on', i === index);
      button.setAttribute('aria-selected', String(i === index));
      button.tabIndex = i === index ? 0 : -1;
      backgrounds[i].classList.toggle('on', i === index);
    });
    methods.querySelector('.note').textContent = tabs[index].dataset.note;
    meterCaption.textContent = tabs[index].dataset.caption;
    animateMeter(Number(tabs[index].dataset.step));
    positionPill();
    if (reduced) paintWave(0);
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectMethod(i));
    tab.addEventListener('keydown', event => {
      const keys = {ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1};
      if (!Object.hasOwn(keys,event.key)) return;
      event.preventDefault(); selectMethod(keys[event.key]); tabs[methodIndex].focus();
    });
  });
  const canvas = methods.querySelector('canvas');
  let context = null;
  let intersects = false;
  let waveFrame = 0;
  function paintWave(time) {
    if (!context) return;
    const width = canvas.width, height = canvas.height;
    context.clearRect(0,0,width,height);
    const amplitude = [0.25,0.15,0.065][methodIndex] * height;
    for (let line=0; line<3; line++) {
      context.beginPath();
      context.strokeStyle = 'rgba(255,255,255,' + [0.68,0.27,0.15][line] + ')';
      context.lineWidth = Math.max(1, width/1200);
      for (let x=0;x<=width;x+=3) {
        const t=x/width;
        const envelope=Math.sin(t*Math.PI);
        const phase=time*0.0007 + line*.8;
        const y=height/2 + amplitude*envelope*(Math.sin(27*t+phase)*.6 + Math.sin(63*t-phase*.58)*.25 + Math.cos(9*t+phase)*.15);
        if (x===0) context.moveTo(x,y); else context.lineTo(x,y);
      }
      context.stroke();
    }
  }
  function waveLoop(time) {
    paintWave(time);
    waveFrame = !reduced && intersects && !document.hidden ? requestAnimationFrame(waveLoop) : 0;
  }
  function updateWave() {
    if (waveFrame) cancelAnimationFrame(waveFrame);
    waveFrame = 0;
    if (!intersects || document.hidden || !window.CanvasRenderingContext2D) return;
    if (!context) context = canvas.getContext('2d');
    if (!context) return;
    const rect = canvas.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1, 2);
    canvas.width=Math.max(1,Math.round(rect.width*dpr));
    canvas.height=Math.max(1,Math.round(rect.height*dpr));
    waveLoop(0);
  }
  selectMethod(0);
  if (window.ResizeObserver) new ResizeObserver(() => {positionPill(); updateWave();}).observe(methods);
  document.addEventListener('visibilitychange',updateWave);
  document.fonts?.ready.then(positionPill);

  const bar = find('.ts2bag .sbar');
  const barExclusions = ['#top', '#silence', '#buy', '#order', '#footer'].map(find);
  const words = all('.ts2stmt .w');
  const statement = find('.ts2stmt .big');
  let scheduled = false;
  function onScroll() {
    scheduled = false;
    nav.classList.toggle('scrolled', window.scrollY > 12);
    const viewport = window.innerHeight;
    const showBar = !barExclusions.some(section => {
      const {top, bottom} = section.getBoundingClientRect();
      return bottom > 0 && top < viewport - 80;
    });
    bar.classList.toggle('on', showBar);
    bar.inert = !showBar; bar.toggleAttribute('inert', !showBar);
    bar.setAttribute('aria-hidden', String(!showBar));
    const rect = statement.getBoundingClientRect();
    const filled = reduced ? words.length : Math.ceil((viewport*.85-rect.top)/(Math.max(rect.height,1)+viewport*.32)*words.length);
    words.forEach((word,i)=>word.classList.toggle('on',i<filled));
  }
  function scheduleScroll() {
    if (!scheduled) { scheduled = true; (window.requestAnimationFrame || (cb => setTimeout(cb,16)))(onScroll); }
  }
  window.addEventListener('scroll',scheduleScroll,{passive:true});
  window.addEventListener('resize',() => { if(window.innerWidth>1100 && nav.classList.contains('open')) setMenu(false); scheduleScroll(); positionPill(); });
  onScroll();
  if (window.IntersectionObserver) {
    document.documentElement.classList.add('tesound-motion');
    const reveals = new IntersectionObserver(entries => {
      for (const entry of entries) if(entry.isIntersecting || reduced) {
        entry.target.classList.add('is-in'); reveals.unobserve(entry.target);
      }
    },{rootMargin:'0px 0px -4% 0px'});
    all('.rv').forEach(node => reveals.observe(node));
    new IntersectionObserver(([entry]) => {intersects=entry.isIntersecting; updateWave();}).observe(canvas);
  }
})();
