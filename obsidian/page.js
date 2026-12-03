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
  const heroScene=scenes.find(scene=>scene.dataset.scene==='hero');
  const heroVideo=heroScene?.querySelector('video');
  let filmControl, filmPausedByUser=false, filmRequestedByUser=false;
  if(heroVideo){
    filmControl=document.createElement('button');
    filmControl.type='button';
    filmControl.className='ob-film-control';
    filmControl.dataset.filmPlay='';
    filmControl.textContent='Play film';
    filmControl.setAttribute('aria-label','Play hero film');
    const heroFoot=heroScene.closest('.ob-hero').querySelector('.ob-hero-foot');
    (heroFoot?.querySelector('.ob-hero-media-controls')||heroFoot)?.append(filmControl);
  }
  function updateFilmControl(){
    if(!filmControl)return;
    filmControl.hidden=Boolean(heroVideo.error)||heroScene.closest('.ob-hero')?.dataset.depthReady==='true';
    const playing=!heroVideo.paused&&!heroVideo.ended;
    filmControl.textContent=playing?'Pause film':'Play film';
    filmControl.setAttribute('aria-label',playing?'Pause hero film':'Play hero film');
  }
  function loadVideo(scene,requested=false){
    const video=scene.querySelector('video[data-src]');
    if(!video||video.getAttribute('src')||(!requested&&(motion.matches||navigator.connection?.saveData)))return;
    video.defaultMuted=true;
    video.muted=true;
    video.playsInline=true;
    video.src=video.dataset.src;
    video.preload=scene.dataset.scene==='showcase'||requested?'auto':'metadata';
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
    if(!video || scene.dataset.scene==='showcase')return;
    const hero=scene===heroScene;
    const depthActive=hero&&scene.closest('.ob-hero')?.dataset.depthReady==='true';
    const motionAllowed=(!motion.matches&&!navigator.connection?.saveData)||(hero&&filmRequestedByUser);
    if(inView.has(scene)&&!document.hidden&&motionAllowed&&!depthActive&&!(hero&&filmPausedByUser)&&video.getAttribute('src')){
      video.play().then(updateFilmControl).catch(updateFilmControl);
    }else video.pause();
    if(hero)updateFilmControl();
  }
  filmControl?.addEventListener('click',()=>{
    if(!heroVideo.paused){
      filmPausedByUser=true;
      heroVideo.pause();
    }else{
      filmPausedByUser=false;
      filmRequestedByUser=true;
      loadVideo(heroScene,true);
      // Keep play() inside this trusted click for mobile autoplay restrictions.
      heroVideo.play().then(updateFilmControl).catch(updateFilmControl);
    }
    updateFilmControl();
  });
  if(heroVideo){
    for(const event of ['playing','pause','ended','error'])heroVideo.addEventListener(event,updateFilmControl);
    document.addEventListener('pure:depth-change',()=>play(heroScene));
    document.addEventListener('pointerdown',event=>{
      if(event.target.closest('[data-film-play],[data-depth-toggle],[data-depth-turn]'))return;
      if(!filmPausedByUser&&!motion.matches&&!navigator.connection?.saveData){
        loadVideo(heroScene);
        play(heroScene);
      }
    },{once:true,passive:true});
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
  function motionPreferencesChanged(){filmRequestedByUser=false;for(const scene of scenes){sources.unobserve(scene);sources.observe(scene);play(scene);}}
  motion.addEventListener('change',motionPreferencesChanged);
  navigator.connection?.addEventListener?.('change',motionPreferencesChanged);
  addEventListener('pageshow',()=>scenes.forEach(play));
  addEventListener('focus',()=>scenes.forEach(play));
  if(window.gsap && window.ScrollTrigger){
    gsap.registerPlugin(ScrollTrigger);
    const match=gsap.matchMedia();
    match.add('(prefers-reduced-motion:no-preference)',()=>{
      const hero=document.querySelector('.ob-hero');
      const intro=gsap.timeline({defaults:{ease:'power3.out'}});
      intro.from('.ob-hero h1 b',{yPercent:107,stagger:.095,duration:.94})
        .from('.ob-hero-description,.ob-primary',{y:14,opacity:0,stagger:.08,duration:.62},.32);
      const gate=document.querySelector('#ap-age-dialog');
      if(gate?.open && hero.getBoundingClientRect().bottom>0){
        intro.pause(0);
        gate.addEventListener('close',()=>intro.play(0),{once:true});
      }
      const exit=gsap.timeline({scrollTrigger:{trigger:hero,start:'top top',end:'bottom top',scrub:true}});
      exit.to('.ob-hero-prop',{yPercent:11,rotation:5,scale:.86,ease:'none'},0)
        .to('.ob-hero-copy',{yPercent:-9,ease:'none'},0)
        .to('.ob-hero-art',{scale:1.07,transformOrigin:'34% 65%',ease:'none'},0);
      for (const scene of scenes.filter(s=>['molecule','card'].includes(s.dataset.scene))) {
        gsap.fromTo(scene,{scale:.97,yPercent:2},{scale:1.025,yPercent:-2,ease:'none',scrollTrigger:{trigger:scene.parentElement,start:'top bottom',end:'bottom top',scrub:true}});
      }
      const card=document.querySelector('.obc-card-object');
      if(card) gsap.fromTo(card,{'--ob-sheen':'-120%'},{'--ob-sheen':'140%',ease:'none',scrollTrigger:{trigger:card.parentElement,start:'top 90%',end:'bottom 25%',scrub:true}});
      const structure=document.querySelector('.ob-molecule');
      if(structure) gsap.fromTo(structure,{rotation:-19},{rotation:13,ease:'none',scrollTrigger:{trigger:molecule.parentElement,start:'top bottom',end:'bottom top',scrub:true}});
      return ()=>intro.kill();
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
