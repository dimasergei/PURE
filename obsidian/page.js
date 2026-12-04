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
  const searchButton = header.querySelector('.ob-header-search');
  searchButton?.addEventListener('focus', () => closeMenu());
  searchButton?.addEventListener('click', () => closeMenu());
  const desktop = window.matchMedia('(min-width:768px)');
  const footerGroups = document.querySelectorAll('.obc-foot-links > details');
  function footerDefaults() { for (const group of footerGroups) group.open = desktop.matches; }
  footerDefaults();
  desktop.addEventListener('change', () => { closeMenu(); footerDefaults(); });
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
})();
