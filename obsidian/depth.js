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
      surfaces.forEach(item=>resetSurface(item,true));
      if(surfaceFrame)cancelAnimationFrame(surfaceFrame);if(scrollFrame)cancelAnimationFrame(scrollFrame);
      surfaceFrame=scrollFrame=0;changes.clear();
    }else requestScroll();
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
  addEventListener('pageshow',()=>{
    suspended=false;
    for(const item of scrollTargets)item.last='';reconcile();
  });
  reconcile();
})();
