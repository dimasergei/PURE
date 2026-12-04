(() => {
  'use strict';
  const header = document.querySelector('#ob-header');
  if (!header) return;
  const menu = header.querySelector('.ob-menu');
  const panel = header.querySelector('#ob-menu-panel');
  const navLinks = [...header.querySelectorAll('[data-ob-nav]')];
  const sections = [...new Set(navLinks.map(link => document.getElementById(link.dataset.obNav)))].filter(Boolean);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const readLine = header.querySelector('.ob-readline');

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
    const range=document.documentElement.scrollHeight-innerHeight;
    readLine.style.transform='scaleX('+Math.min(1,Math.max(0,scrollY/(range||1)))+')';
  }
  function requestNav(){
    if(!scheduled){scheduled=true;requestAnimationFrame(updateNav);}
  }
  addEventListener('scroll',requestNav,{passive:true});
  addEventListener('resize',requestNav,{passive:true});
  const main = document.querySelector('#ob-main') || document.querySelector('main');
  if (main) new ResizeObserver(requestNav).observe(main);
  updateNav();
  // Account and service pages share the navigation, but not the home scenes.
  if (!document.querySelector('#ob-main')) return;
  const scenes=[...document.querySelectorAll('[data-scene]')];
  function loadVideo(scene){
    const video=scene.querySelector('video[data-src]');
    if(!video||video.getAttribute('src')||(motion.matches||navigator.connection?.saveData))return;
    video.defaultMuted=true;
    video.muted=true;
    video.playsInline=true;
    video.src=video.dataset.src;
    video.preload='metadata';
    video.load();
  }
  const molecule=document.querySelector('[data-scene="molecule"]');
  if(molecule){
    const model=document.createElement('div');
    model.className='ob-molecule';
    model.setAttribute('aria-hidden','true');
    model.innerHTML='<b class="m-b1"></b><b class="m-b2"></b><b class="m-b3"></b><b class="m-b4"></b><i class="m-a"></i><i class="m-b"></i><i class="m-c"></i><i class="m-d"></i><i class="m-e"></i>';
    molecule.prepend(model);
  }
  const sources=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting) continue;
      loadVideo(target);
    }
  },{rootMargin:'400px'});
  const inView=new Set();
  function play(scene){
    const video=scene.querySelector('video');
    if(!video)return;
    const motionAllowed=!motion.matches&&!navigator.connection?.saveData;
    if(inView.has(scene)&&!document.hidden&&motionAllowed&&video.getAttribute('src')){
      video.play().catch(()=>{});
    }else video.pause();
  }
  const playback=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting)inView.add(target);
      else inView.delete(target);
      play(target);
    }
  },{threshold:0.05});
  for(const scene of scenes){
    const img=scene.querySelector('.ob-scene-poster');
    const video=scene.querySelector('video');
    const usePoster=()=>{if(img?.naturalWidth)scene.classList.add('ob-has-media');};
    if(img){img.addEventListener('load',usePoster);img.addEventListener('error',()=>img.hidden=true);usePoster();}
    if(video){
      video.defaultMuted=true;
      video.muted=true;
      video.addEventListener('loadeddata',()=>{video.classList.add('ob-loaded');scene.classList.add('ob-has-media');play(scene);});
      video.addEventListener('error',()=>{video.classList.remove('ob-loaded');if(!img?.naturalWidth)scene.classList.remove('ob-has-media');});
      sources.observe(scene);playback.observe(scene);
    }
  }
  document.addEventListener('visibilitychange',()=>scenes.forEach(play));
  function motionPreferencesChanged(){for(const scene of scenes){sources.unobserve(scene);sources.observe(scene);play(scene);}}
  motion.addEventListener('change',motionPreferencesChanged);
  navigator.connection?.addEventListener?.('change',motionPreferencesChanged);
  addEventListener('pageshow',()=>scenes.forEach(play));
  addEventListener('focus',()=>scenes.forEach(play));
  if(window.gsap && window.ScrollTrigger){
    gsap.registerPlugin(ScrollTrigger);
    const match=gsap.matchMedia();
    match.add('(prefers-reduced-motion:no-preference)',()=>{
      for (const scene of scenes.filter(s=>s.dataset.scene==='molecule')) {
        gsap.fromTo(scene,{scale:.97,yPercent:2},{scale:1.025,yPercent:-2,ease:'none',scrollTrigger:{trigger:scene.parentElement,start:'top bottom',end:'bottom top',scrub:true}});
      }
      const card=document.querySelector('.obc-card-object');
      if(card) gsap.fromTo(card,{'--ob-sheen':'-120%'},{'--ob-sheen':'140%',ease:'none',scrollTrigger:{trigger:card.parentElement,start:'top 90%',end:'bottom 25%',scrub:true}});
      const structure=document.querySelector('.ob-molecule');
      if(structure) gsap.fromTo(structure,{rotation:-19},{rotation:13,ease:'none',scrollTrigger:{trigger:molecule.parentElement,start:'top bottom',end:'bottom top',scrub:true}});
    });
    let lastHeight = document.documentElement.scrollHeight, refreshTimer;
    const observeLayout = new ResizeObserver(()=>{
      const height=document.documentElement.scrollHeight;
      if(Math.abs(height-lastHeight)<2) return;
      lastHeight=height;
      clearTimeout(refreshTimer);
      refreshTimer=setTimeout(()=>ScrollTrigger.refresh(),140);
    });
    observeLayout.observe(document.querySelector('#ob-main'));
    document.fonts?.ready.then(()=>ScrollTrigger.refresh());
  }
})();
