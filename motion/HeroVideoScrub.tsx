import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';

export function connectHomeMotion(home:HTMLElement) {
  gsap.registerPlugin(ScrollTrigger);
  const media=gsap.matchMedia();
  const context=gsap.context(()=>{
    media.add('(prefers-reduced-motion: no-preference)',()=>{
      const hero=home.querySelector<HTMLElement>('.ah-hero')!;
      const motion = gsap.timeline({scrollTrigger:{trigger:hero,start:'top top',end:'bottom top',scrub:1.2, invalidateOnRefresh:true}});
      motion.fromTo('.ah-vial-motion',{yPercent:0,rotation:0,scale:1},{yPercent:13,rotation:-10,scale:1.08,ease:'none'},0)
        .fromTo('.ah-optics',{yPercent:0,scale:1},{yPercent:7,scale:1.025,ease:'none'},0)
        .fromTo('.ah-hero-copy',{yPercent:0},{yPercent:-8,ease:'none'},0);
      const specimen=home.querySelector<HTMLElement>('.ah-specimen');
      if(specimen) gsap.fromTo(specimen.querySelector('.ah-photograph'),{rotation:6,scale:1.12,yPercent:3},{rotation:0,scale:1,yPercent:0,ease:'none',scrollTrigger:{
        trigger:specimen,start:'top bottom',end:'center center',scrub:.65
      }});
      const pack=home.querySelector<HTMLElement>('.ah-pack figure');
      if(pack) gsap.fromTo(pack.querySelector('img'),{scale:.94,yPercent:3},{scale:1,yPercent:0,ease:'none',scrollTrigger:{
        trigger:pack,start:'top bottom',end:'65% 65%',scrub:.8,invalidateOnRefresh:true
      }});
      const rec=home.querySelector<HTMLElement>('.ah-record');
      if(rec) gsap.fromTo(rec.querySelector('.ah-macro video'),{scale:1.09,yPercent:-2},{scale:1,yPercent:0,ease:'none',scrollTrigger:{
        trigger:rec,start:'top bottom',end:'center center',scrub:.8
      }});
    });
  },home);
  return ()=>{media.revert();context.revert();};
}

export function connectMacro(video:HTMLVideoElement,signal:AbortSignal) {
  const pref=matchMedia('(prefers-reduced-motion: reduce)');
  const connection=(navigator as Navigator & {connection?:EventTarget & {saveData?:boolean}}).connection;
  let visible=false,failed=false;
  const sync=()=>{
    if (failed||!visible||document.hidden||pref.matches||connection?.saveData) {video.pause();return;}
    if (!video.hasAttribute('src')) {video.muted=true;video.src='/motion-media/studio-detail.mp4';}
    const play=video.play();
    play?.catch(()=>{ /* The poster stays visible when the browser blocks motion. */ });
  };
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();});
  observer.observe(video);
  pref.addEventListener('change',sync,{signal});
  connection?.addEventListener('change',sync,{signal});
  document.addEventListener('visibilitychange',sync,{signal});
  video.addEventListener('error',()=>{failed=true;video.removeAttribute('src');video.load();},{signal});
  return ()=>{observer.disconnect();video.pause();};
}
