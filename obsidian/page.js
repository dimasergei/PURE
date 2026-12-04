(() => {
  'use strict';
  const header = document.querySelector('#ob-header');
  if (!header) return;
  const menu = header.querySelector('.ob-menu');
  const panel = header.querySelector('#ob-menu-panel');
  const navLinks = [...header.querySelectorAll('[data-ob-nav]')];
  const sections = [...new Set(navLinks.map(link => document.getElementById(link.dataset.obNav)))].filter(Boolean);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function closeMenu(restoreFocus = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    menu.setAttribute('aria-expanded','false');
    menu.setAttribute('aria-label','Open menu');
    if (restoreFocus) menu.focus({preventScroll:true});
  }
  menu.addEventListener('click', () => {
    if (!panel.hidden) return closeMenu();
    panel.hidden = false;
    menu.setAttribute('aria-expanded','true');
    menu.setAttribute('aria-label','Close menu');
  });
  const accountMenu = header.querySelector('.ob-account');
  accountMenu?.addEventListener('pointerdown', () => closeMenu());
  accountMenu?.addEventListener('focusin', () => closeMenu());
  window.matchMedia('(min-width:761px)').addEventListener('change',()=>closeMenu());
  document.addEventListener('pointerdown',event=>{ if (!header.contains(event.target)) closeMenu(); });
  header.addEventListener('focusout',e=>{ if(e.relatedTarget && !header.contains(e.relatedTarget)) closeMenu(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeMenu(true); });
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    if (!link || e.defaultPrevented || e.button || e.metaKey || e.shiftKey || e.ctrlKey || e.altKey) return;
    const destination = document.getElementById(link.hash.slice(1));
    if (!destination) return;
    e.preventDefault();
    closeMenu();
    if (location.hash !== link.hash) history.pushState(null,'',link.hash);
    destination.scrollIntoView({behavior:motion.matches?'instant':'smooth',block:'start'});
    if (!destination.hasAttribute('tabindex')) destination.tabIndex = -1;
    destination.focus({preventScroll:true});
  });
  let scheduled = false;
  let currentId;
  function updateNav() {
    scheduled=false;
    const top=header.offsetHeight+Math.min(innerHeight*.25,170);
    let active='';
    for(const section of sections) if(section.getBoundingClientRect().top<=top) active=section.id;
    if(active!==currentId){
      currentId=active;
      for(const link of navLinks) {
        if (link.dataset.obNav===active) link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      }
    }
  }
  function requestNav(){
    if(!scheduled){scheduled=true;requestAnimationFrame(updateNav);}
  }
  addEventListener('scroll',requestNav,{passive:true});
  addEventListener('resize',requestNav,{passive:true});
  const main = document.querySelector('#ob-main') || document.querySelector('main');
  if (main) new ResizeObserver(requestNav).observe(main);
  updateNav();
  const hero = document.querySelector('.ob-hero-art');
  const featured = document.querySelector('.oc-featured .oc-grid');
  if (!hero || !featured || motion.matches || !window.IntersectionObserver) return;
  let entrance;
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (motion.matches) return;
    const target = featured.querySelector('.oc-photo');
    const object = target?.querySelector('.oc-object');
    const from = hero.getBoundingClientRect();
    if (from.bottom <= 0 || !object?.animate) return;
    const to = target.getBoundingClientRect();
    const dx = from.left + from.width / 2 - to.left - to.width / 2;
    const dy = from.bottom - to.top - to.height / 2;
    target.dataset.handoff = '';
    entrance = object.animate([
      {transform:`translate(${dx}px, ${dy}px)`, opacity:0},
      {transform:'translate(0, 0)', opacity:1}
    ], {duration:320, easing:'ease-out'});
    entrance.onfinish = entrance.oncancel = () => { delete target.dataset.handoff; };
  }, {threshold:.1});
  observer.observe(featured);
  motion.addEventListener('change', () => {
    if (motion.matches) { observer.disconnect(); entrance?.cancel(); }
  });
})();
