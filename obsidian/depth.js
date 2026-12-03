(() => {
  'use strict';
  const main=document.querySelector('#ob-main');
  if(!main||main.dataset.depthBound)return;
  main.dataset.depthBound='true';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const fine=matchMedia('(hover: hover) and (pointer: fine)');
  const connection=navigator.connection;
  const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value));
  let suspended=false;
  const allowed=()=>!suspended&&!reduced.matches&&!connection?.saveData;
  const capable=()=>typeof WebGL2RenderingContext!=='undefined'&&typeof ResizeObserver!=='undefined'&&typeof IntersectionObserver!=='undefined';
  const scenes=[
    {kind:'hero',host:main.querySelector('.ob-hero'),load:()=>import('/obsidian/depth-hero.js'),method:'mountDepthHero'},
    {kind:'stage',host:main.querySelector('.ob-showcase'),load:()=>import('/obsidian/depth-stage.js'),method:'mountDepthStage'}
  ].filter(scene=>scene.host).map(scene=>({...scene,near:false,failed:false,requested:scene.kind!=='hero',version:0,loading:false,controller:null,dispose:null,announced:null}));

  const heroScene=scenes.find(scene=>scene.kind==='hero');
  const controls=heroScene?.host.querySelector('.ob-depth-controls');
  const toggle=controls?.querySelector('[data-depth-toggle]');
  const rotation=controls?.querySelector('.ob-depth-rotation');
  const status=controls?.querySelector('.ob-depth-status');
  function updateControls(){
    if(!controls||!heroScene)return;
    const ready=heroScene.host.dataset.depthReady==='true';
    controls.hidden=!allowed()||!capable();
    toggle.setAttribute('aria-pressed',String(ready));
    toggle.textContent=ready?'View film':heroScene.requested?'Cancel 3D':'Explore in 3D';
    toggle.setAttribute('aria-busy',String(heroScene.requested&&!ready));
    rotation.hidden=!ready;
  }

  function announce(scene,force=false){
    const ready=scene.host.dataset.depthReady==='true';
    if(scene.kind==='hero'){
      delete scene.host.dataset.depthPending;
      updateControls();
      if(status&&ready)status.textContent='Interactive vial. Drag horizontally or use the rotation buttons.';
    }
    if(!force&&scene.announced===ready)return;
    scene.announced=ready;
    scene.host.dispatchEvent(new CustomEvent('pure:depth-change',{bubbles:true,detail:{kind:scene.kind,ready}}));
  }
  function fallback(scene){
    if(scene.kind==='hero'){
      delete scene.host.dataset.depthPending;
      if(scene.failed){scene.requested=false;if(status)status.textContent='The interactive view is unavailable. The film is still available.';}
      updateControls();
    }
    announce(scene,true);
  }
  function disposeScene(scene){
    scene.version++;
    scene.controller?.abort();scene.controller=null;scene.loading=false;
    const dispose=scene.dispose;scene.dispose=null;
    try{dispose?.();}catch{}
    delete scene.host.dataset.depthReady;
    scene.host.querySelectorAll('.ob-depth-'+scene.kind).forEach(canvas=>canvas.remove());
    fallback(scene);
  }
  async function mount(scene){
    if(!allowed()||!capable()||!scene.requested||document.hidden||!scene.near||scene.failed||scene.loading||scene.dispose)return;
    const version=++scene.version,controller=new AbortController();
    scene.controller=controller;scene.loading=true;
    if(scene.kind==='hero'){scene.host.dataset.depthPending='true';updateControls();}
    try{
      const module=await scene.load();
      if(version!==scene.version||controller.signal.aborted)return;
      if(!allowed()||!scene.requested||document.hidden||!scene.near){controller.abort();fallback(scene);return;}
      const dispose=await module[scene.method](scene.host,{signal:controller.signal});
      if(version!==scene.version||controller.signal.aborted||!allowed()){
        if(typeof dispose==='function')dispose();
        return;
      }
      if(typeof dispose!=='function'){scene.failed=true;controller.abort();fallback(scene);return;}
      scene.dispose=dispose;
      // The renderer announces success only after an actual first frame.
      if(scene.host.dataset.depthReady==='true')announce(scene);
    }catch(error){
      console.warn('PURE interactive scene could not load:',scene.kind,error);
      if(version!==scene.version)return;
      scene.failed=true;controller.abort();
      delete scene.host.dataset.depthReady;
      scene.host.querySelectorAll('.ob-depth-'+scene.kind).forEach(canvas=>canvas.remove());
      fallback(scene);
    }finally{
      if(version===scene.version){scene.loading=false;if(!scene.dispose)scene.controller=null;updateControls();}
    }
  }
  const readiness=new MutationObserver(records=>{
    for(const {target} of records){const scene=scenes.find(item=>item.host===target);if(scene)announce(scene);}
  });
  for(const scene of scenes){
    readiness.observe(scene.host,{attributes:true,attributeFilter:['data-depth-ready']});
    if(scene.kind==='hero')fallback(scene);
  }
  toggle?.addEventListener('click',()=>{
    if(!heroScene||!allowed()||!capable())return;
    heroScene.requested=!heroScene.requested;
    if(heroScene.requested){
      heroScene.failed=false;
      if(status)status.textContent='Opening interactive vial.';
      void mount(heroScene);
    }else{
      disposeScene(heroScene);
      if(status)status.textContent='Film view.';
    }
    updateControls();
  });
  controls?.addEventListener('click',event=>{
    const button=event.target.closest('[data-depth-turn]');
    if(button&&heroScene?.host.dataset.depthReady==='true')heroScene.host.dispatchEvent(new CustomEvent('pure:hero-turn',{detail:{direction:Number(button.dataset.depthTurn)}}));
  });
  const proximity='IntersectionObserver' in window?new IntersectionObserver(entries=>{
    for(const entry of entries){
      const scene=scenes.find(item=>item.host===entry.target);if(!scene)continue;
      scene.near=entry.isIntersecting;if(scene.near)void mount(scene);
    }
  },{rootMargin:'350px 0px'}):null;
  for(const scene of scenes){if(proximity)proximity.observe(scene.host);else fallback(scene);}

  // Move only artwork. Passive touch handlers never capture a gesture or cancel
  // native clicks/scrolls; a scroll-sized movement immediately releases pressure.
  const surfaces=[...main.querySelectorAll('.oc-photo,.obc-card-stage')].map(surface=>({
    surface,target:surface.matches('.obc-card-stage')?surface.closest('.obc-card')||surface:surface,
    box:null,pointer:null,x:0,y:0,pressed:false,active:false
  }));
  const changes=new Set();let surfaceFrame=0;
  function writeSurface(item){
    const {surface,x,y,pressed,active}=item;
    surface.style.setProperty('--ob-surface-x',(50+x*32).toFixed(2)+'%');
    surface.style.setProperty('--ob-surface-y',(42+y*32).toFixed(2)+'%');
    surface.style.setProperty('--ob-surface-rx',(-y*(pressed?2.1:3.1)).toFixed(2)+'deg');
    surface.style.setProperty('--ob-surface-ry',(x*(pressed?2.7:4.2)).toFixed(2)+'deg');
    surface.style.setProperty('--ob-surface-scale',pressed?'.978':'1');
    surface.style.setProperty('--ob-surface-light',pressed?'.11':active?'.075':'.025');
    surface.toggleAttribute('data-depth-pressed',pressed);
  }
  function paintSurfaces(){surfaceFrame=0;for(const item of changes)writeSurface(item);changes.clear();}
  function queueSurface(item){changes.add(item);if(!surfaceFrame&&!document.hidden&&!suspended)surfaceFrame=requestAnimationFrame(paintSurfaces);}
  function resetSurface(item,immediate=false){
    item.pointer=null;item.box=null;item.x=0;item.y=0;item.pressed=false;item.active=false;
    if(immediate)writeSurface(item);else queueSurface(item);
  }
  function pointAt(item,event){
    item.box||=item.target.getBoundingClientRect();
    item.x=clamp((event.clientX-item.box.left)/Math.max(1,item.box.width)*2-1,-1,1);
    item.y=clamp((event.clientY-item.box.top)/Math.max(1,item.box.height)*2-1,-1,1);
  }
  for(const item of surfaces){
    const {target,surface}=item;surface.dataset.depthSurface='true';
    target.addEventListener('pointerenter',event=>{
      if(!allowed()||!fine.matches||event.pointerType==='touch')return;
      item.box=target.getBoundingClientRect();item.active=true;pointAt(item,event);queueSurface(item);
    },{passive:true});
    target.addEventListener('pointermove',event=>{
      if(!allowed())return;
      if(event.pointerType==='touch'){
        if(item.pointer?.id!==event.pointerId)return;
        if(Math.hypot(event.clientX-item.pointer.x,event.clientY-item.pointer.y)>10)resetSurface(item);
        return;
      }
      if(!fine.matches)return;
      item.active=true;pointAt(item,event);queueSurface(item);
    },{passive:true});
    target.addEventListener('pointerdown',event=>{
      if(!allowed()||!event.isPrimary||event.button!==0)return;
      item.box=target.getBoundingClientRect();item.pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
      item.pressed=true;item.active=true;pointAt(item,event);queueSurface(item);
    },{passive:true});
    target.addEventListener('pointerleave',()=>resetSurface(item),{passive:true});
    target.addEventListener('focusout',()=>resetSurface(item));
    target.addEventListener('keydown',event=>{
      if(!allowed()||event.repeat||!['Enter',' '].includes(event.key))return;
      item.x=0;item.y=.12;item.pressed=true;item.active=true;queueSurface(item);
    });
    target.addEventListener('keyup',event=>{if(['Enter',' '].includes(event.key))resetSurface(item);});
  }
  function releasePointer(event){for(const item of surfaces)if(item.pointer?.id===event.pointerId)resetSurface(item);}
  addEventListener('pointerup',releasePointer,{passive:true});
  addEventListener('pointercancel',releasePointer,{passive:true});

  // These short heading/material transitions supplement the existing GSAP
  // choreography without taking ownership of any GSAP-managed transform.
  const scrollTargets=[['.oc-catalog','catalog'],['.obc-partner','partner']]
    .map(([selector,kind])=>({node:main.querySelector(selector),kind,last:''})).filter(item=>item.node);
  const activeScroll=new Set();let scrollFrame=0;
  function paintScroll(){
    scrollFrame=0;if(!allowed()||document.hidden)return;
    const viewport=innerHeight;
    for(const item of activeScroll){
      const box=item.node.getBoundingClientRect();
      const entry=clamp((viewport-box.top)/Math.max(1,viewport*.85));
      const progress=clamp((viewport-box.top)/Math.max(1,viewport+box.height));
      const rise=((1-entry)*14).toFixed(2),sweep=(18+progress*64).toFixed(2),key=rise+':'+sweep;
      if(key===item.last)continue;item.last=key;
      item.node.style.setProperty('--ob-depth-rise',rise+'px');
      item.node.style.setProperty('--ob-depth-sweep',sweep+'%');
      item.node.style.setProperty('--ob-depth-reveal',(.65+entry*.35).toFixed(3));
    }
  }
  function requestScroll(){if(allowed()&&!document.hidden&&!scrollFrame&&activeScroll.size)scrollFrame=requestAnimationFrame(paintScroll);}
  const scrollObserver='IntersectionObserver' in window?new IntersectionObserver(entries=>{
    for(const entry of entries){
      const item=scrollTargets.find(row=>row.node===entry.target);if(!item)continue;
      if(entry.isIntersecting)activeScroll.add(item);else activeScroll.delete(item);
    }
    requestScroll();
  },{rootMargin:'100px 0px'}):null;
  for(const item of scrollTargets){item.node.dataset.depthScroll=item.kind;scrollObserver?.observe(item.node);}
  addEventListener('scroll',()=>{
    for(const item of surfaces){item.box=null;if(item.pointer?.id!==undefined)resetSurface(item);}
    requestScroll();
  },{passive:true});
  addEventListener('resize',()=>{for(const item of surfaces)item.box=null;requestScroll();},{passive:true});

  function reconcile(){
    main.toggleAttribute('data-depth-motion',allowed());
    if(!allowed()){
      if(heroScene)heroScene.requested=false;
      scenes.forEach(disposeScene);surfaces.forEach(item=>resetSurface(item,true));
      if(surfaceFrame)cancelAnimationFrame(surfaceFrame);if(scrollFrame)cancelAnimationFrame(scrollFrame);
      surfaceFrame=scrollFrame=0;changes.clear();
    }else{scenes.forEach(scene=>{void mount(scene);});requestScroll();}
    updateControls();
  }
  reduced.addEventListener('change',reconcile);
  connection?.addEventListener?.('change',reconcile);
  fine.addEventListener('change',()=>surfaces.forEach(item=>resetSurface(item,true)));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      surfaces.forEach(item=>resetSurface(item,true));
      if(surfaceFrame)cancelAnimationFrame(surfaceFrame);if(scrollFrame)cancelAnimationFrame(scrollFrame);
      surfaceFrame=scrollFrame=0;changes.clear();
    }else reconcile();
  });
  addEventListener('pagehide',()=>{suspended=true;reconcile();});
  addEventListener('pageshow',event=>{
    suspended=false;if(event.persisted)scenes.forEach(scene=>{scene.failed=false;});
    for(const item of scrollTargets)item.last='';reconcile();
  });
  reconcile();
})();
