/* Optional product motion, with native scrolling and static fallbacks. */
(()=>{'use strict';
if(window.PureArt){window.PureArt.refresh();return;}
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),connection=navigator.connection;
const stages=new WeakSet(),galleries=new WeakSet(),stories=new Map();
const allowed=()=>!reduced.matches&&!connection?.saveData;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let frame=0;
function stage(root){
 if(stages.has(root))return;stages.add(root);
 const buttons=[...root.querySelectorAll('[data-art-select]')];
 const scenes=[...root.querySelectorAll('[data-art-scene]')];
 const links=[...root.querySelectorAll('[data-art-product-link]')];
 let selected=0,start=null;
 const choose=index=>{
  const previousFocus=document.activeElement;
  selected=(index+buttons.length)%buttons.length;
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
  scenes.forEach((s,i)=>{s.hidden=i!==selected;if(s.hidden)s.querySelector('video')?.pause();});
  links.forEach((a,i)=>a.hidden=i!==selected);
  const count=root.querySelector('[data-art-slide-count]');
  if(count)count.textContent=String(selected+1).padStart(2,'0')+' / '+String(buttons.length).padStart(2,'0');
  const status=root.querySelector('[data-art-stage-status]');
  if(status)status.textContent=buttons[selected]?.getAttribute('aria-label')?.replace(/^Show /,'')||'';
  root.dataset.artActive=String(selected);
  if(root.contains(previousFocus)&&previousFocus.closest('[hidden]'))buttons[selected]?.focus({preventScroll:true});
 };
 buttons.forEach((b,i)=>b.addEventListener('click',()=>choose(i)));
 root.addEventListener('keydown',event=>{
  if(!event.target.closest('.pa-hero-selection')||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
  event.preventDefault();
  if(event.key==='Home')choose(0);
  else if(event.key==='End')choose(buttons.length-1);
  else choose(selected+(event.key==='ArrowRight'?1:-1));
  buttons[selected]?.focus({preventScroll:true});
 });
 root.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!e.target.closest('button,a'))start={x:e.clientX,y:e.clientY};},{passive:true});
 root.addEventListener('pointerup',e=>{if(!start)return;const x=e.clientX-start.x,y=e.clientY-start.y;start=null;if(Math.abs(x)>50&&Math.abs(x)>Math.abs(y)*1.4)choose(selected+(x<0?1:-1));},{passive:true});
 root.addEventListener('pointercancel',()=>start=null,{passive:true});
}
function gallery(root){
 if(galleries.has(root))return;galleries.add(root);
 const wrap=root.closest('.pa-gallery-wrap')||root.parentElement;
 const buttons=[...wrap.querySelectorAll('[data-art-gallery-index]')];
 const go=i=>root.scrollTo({left:root.clientWidth*i,behavior:allowed()?'smooth':'auto'});
 buttons.forEach((b,i)=>b.addEventListener('click',()=>go(i)));
 let pending=0;
 root.addEventListener('scroll',()=>{if(pending)return;pending=requestAnimationFrame(()=>{pending=0;const index=Math.round(root.scrollLeft/Math.max(1,root.clientWidth));buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));});},{passive:true});
 wrap.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const focused=buttons.indexOf(document.activeElement),current=focused>=0?focused:Math.round(root.scrollLeft/Math.max(1,root.clientWidth)),i=e.key==='Home'?0:e.key==='End'?buttons.length-1:clamp(current+(e.key==='ArrowRight'?1:-1),0,buttons.length-1);go(i);buttons[i]?.focus({preventScroll:true});});
}
function showChapter(root,index){
 root.querySelectorAll('[data-art-chapter]').forEach((el,i)=>el.hidden=i!==index);
 root.querySelectorAll('[data-art-story-step]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
 root.dataset.artChapter=String(index);
}
function seek(state){
 const v=state.video;
 if(!v||!state.ready||!allowed()||v.seeking||!Number.isFinite(v.duration)||v.duration<=0)return;
 const target=state.progress*Math.max(0,v.duration-.05);
 if(Math.abs(v.currentTime-target)>.075)try{v.currentTime=target;}catch{}
}
function storyCanScroll(root,sticky){return allowed()&&sticky&&getComputedStyle(sticky).position==='sticky'&&root.offsetHeight>sticky.offsetHeight+1;}
function loadStory(state){if(state.loaded||!state.video)return;state.loaded=true;state.video.src=state.video.dataset.src;state.video.preload='auto';state.video.load();}
function paint(){
 frame=0;
 for(const [root,state] of stories){
  if(!root.isConnected){observer?.unobserve(root);stories.delete(root);continue;}
  if(!allowed())continue;
  const bounds=root.getBoundingClientRect(),sticky=root.querySelector('.pa-assembly-sticky');
  if(!storyCanScroll(root,sticky))continue;
  if(bounds.bottom>-300&&bounds.top<window.innerHeight+300)loadStory(state);
  const top=parseFloat(getComputedStyle(sticky).top)||0;
  state.progress=clamp((top-bounds.top)/Math.max(1,bounds.height-sticky.offsetHeight),0,1);
  const chapter=Math.min(2,Math.floor(state.progress*3));
  if(root.dataset.artChapter!==String(chapter))showChapter(root,chapter);
  root.style.setProperty('--pa-story-scale',String(1.02+state.progress*.045));seek(state);
 }
}
function schedule(){if(!frame)frame=requestAnimationFrame(paint);}
const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>entries.forEach(entry=>{
 const state=stories.get(entry.target);
 if(!state||!entry.isIntersecting||!storyCanScroll(entry.target,entry.target.querySelector('.pa-assembly-sticky')))return;
 loadStory(state);
}),{rootMargin:'300px 0px'}):null;
function story(root){
 if(stories.has(root))return;
 const video=root.querySelector('[data-art-scrub]');
 const state={video,ready:false,loaded:false,progress:0};stories.set(root,state);showChapter(root,0);
 if(video){
  video.addEventListener('loadeddata',()=>{state.ready=true;root.dataset.videoReady='true';schedule();});
  video.addEventListener('seeked',()=>seek(state));
  video.addEventListener('error',()=>{state.ready=false;root.dataset.videoReady='false';video.removeAttribute('src');});
 }
 root.querySelectorAll('[data-art-story-step]').forEach((button,i)=>button.addEventListener('click',()=>{
  showChapter(root,i);state.progress=i/2;
  const sticky=root.querySelector('.pa-assembly-sticky');
  if(storyCanScroll(root,sticky)){
   const top=parseFloat(getComputedStyle(sticky).top)||0;
   window.scrollTo({top:window.scrollY+root.getBoundingClientRect().top-top+(root.offsetHeight-sticky.offsetHeight)*(i===2?.98:i/2),behavior:'smooth'});
  }
 }));
 observer?.observe(root);
}
function refresh(){
 document.body.dataset.artMotion=allowed()?'on':'off';
 document.querySelectorAll('[data-art-hero]').forEach(stage);
 document.querySelectorAll('[data-art-gallery]').forEach(gallery);
 document.querySelectorAll('[data-art-story]').forEach(story);schedule();
}
window.addEventListener('scroll',schedule,{passive:true});
window.addEventListener('resize',schedule,{passive:true});
window.addEventListener('pure:storefront-view',refresh);
window.addEventListener('pageshow',refresh);
reduced.addEventListener?.('change',refresh);connection?.addEventListener?.('change',refresh);
window.PureArt={refresh};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refresh,{once:true});else refresh();
})();
