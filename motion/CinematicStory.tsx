'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import FeaturedStage from './FeaturedStage';
import { motionTiming } from './motion-language';

type Selection = { id: string; name: string; size: string; src: string; direction: number };
type Product = { id: string; name: string; variants: { size: string }[] };
type Store = { catalog: Product[]; image: (p: Product, size: string) => string };
type Report = { product_id: string; size: string; report_id: string; lab_name: string; scope: string };
type Offer = { hero: HTMLElement; product: Selection; offer: boolean; terms: string; href: string; clip: string };
const names = ['arrival','motion','evidence','featured'] as const;
const stops = [0,.32,.64,.98];
const hasPlates = process.env.NEXT_PUBLIC_STUDIO_POSTERS === '1';
const hasDetail = process.env.NEXT_PUBLIC_STUDIO_DETAIL === '1';

const tightBpc = '/motion-media/bpc-157-5mg.webp';
const quietQuery = '(prefers-reduced-motion: reduce), (max-height: 460px)';
const wideStageQuery = '(min-width: 800px)';
const initialDataMode = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

function productArt(product: Selection) {
  return product.id === 'bpc-157' && product.size === '5mg' ? tightBpc : product.src;
}

function restoreOriginal(event: SyntheticEvent<HTMLImageElement>, product: Selection) {
  const image = event.currentTarget;
  if (image.getAttribute('src') !== tightBpc || product.src === tightBpc) return false;
  image.src = product.src;
  return true;
}

function InkLine({children}: {children: ReactNode}) {
  return <span className="cs-line"><span className="cs-ink">{children}</span></span>;
}

function readOffer(hero: HTMLElement): Offer | null {
  const api=(window as Window & {AltaStore?: Store}).AltaStore;
  if (!api) return null;
  const offer=hero.classList.contains('pure-bogo-home');
  const img=hero.querySelector<HTMLImageElement>('.pure-bogo-vial img')?.getAttribute('src');
  let selected: Selection | undefined;
  for (const p of api.catalog) {
    for (const v of p.variants) {
      const src=api.image(p,v.size);
      if (offer ? src===img : p.id==='bpc-157') {
        selected={id:p.id,name:p.name,size:v.size,src,direction:0};break;
      }
    }
    if (selected) break;
  }
  const clip=hero.querySelector('clipPath path')?.getAttribute('d');
  if (!selected || !clip) return null;
  return {hero,product:selected,offer,clip,terms:hero.querySelector(offer?'.pure-bogo-copy > p':'.nl-hero-description')?.textContent?.trim()||'',
    href:hero.querySelector<HTMLAnchorElement>(offer?'.pure-bogo-cta':'.nl-primary')?.getAttribute('href')||'/shop'};
}

function Stage({source}:{source:Offer}) {
  const root=useRef<HTMLElement>(null);
  const [index,setIndex]=useState(0);
  const [quiet,setQuiet]=useState(()=>matchMedia(quietQuery).matches);
  const [wide,setWide]=useState(()=>matchMedia(wideStageQuery).matches);
  const [lite,setLite]=useState(initialDataMode);
  const [approachingDetail,setApproachingDetail]=useState(false);
  const [detailReady,setDetailReady]=useState(false);
  const specimen=useRef<HTMLVideoElement>(null);
  const keyboardAdvance=useRef(false);
  const [report,setReport]=useState<Report|null>(null);
  const [choice,setChoice]=useState<Selection>(source.product);
  const [lost,setLost]=useState(false);
  const seek=useRef<(n:number)=>void>(()=>{});
  const refreshChoice=useCallback((v:Selection)=>setChoice(old=>old.id===v.id&&old.size===v.size&&old.src===v.src?old:v),[]);
  const selected=index===3&&!quiet?choice:source.product;
  const still=productArt(selected);
  const original=productArt(source.product);
  const lightPositions: Record<string,number> = {'bpc-157':0,retatrutide:8,'ghk-cu':-9,nad:5};
  const lightAngle = index===3 ? lightPositions[choice.id] || 0 : 0;
  const art=useRef<HTMLImageElement>(null),swap=useRef<HTMLDivElement>(null),previous=useRef<HTMLImageElement>(null);
  const prior=useRef(original),generation=useRef(0);
  useLayoutEffect(()=>{
    const hero=source.hero;
    hero.setAttribute('data-cs-original','');
    const main=hero.closest('main');
    main?.setAttribute('data-cs-present','');
    const seen=new IntersectionObserver(e=>main?.toggleAttribute('data-cs-in-view',e.some(s=>s.isIntersecting)));
    if(root.current)seen.observe(root.current);
    return ()=>{seen.disconnect();hero.removeAttribute('data-cs-original');main?.removeAttribute('data-cs-present');main?.removeAttribute('data-cs-in-view');};
  },[source.hero]);
  useEffect(()=>{
    const reduced=matchMedia(quietQuery);
    const desktop=matchMedia(wideStageQuery);
    const conn=(navigator as Navigator & {connection?: EventTarget & {saveData?:boolean}}).connection;
    const read=()=>{setQuiet(reduced.matches);setWide(desktop.matches);setLite(!!conn?.saveData);};
    read();reduced.addEventListener('change',read);desktop.addEventListener('change',read);conn?.addEventListener('change',read);
    return ()=>{reduced.removeEventListener('change',read);desktop.removeEventListener('change',read);conn?.removeEventListener('change',read);};
  },[]);
  useEffect(()=>{
    if(!quiet&&!approachingDetail)return;
    const abort=new AbortController();
    fetch('/data/supplier-coas.json',{signal:abort.signal}).then(r=>r.ok?r.json():null).then(data=>{
      const match=data?.reports?.find((r:Report)=>r.product_id===source.product.id&&r.size===source.product.size&&r.scope==='supplier_reference'&&r.report_id&&r.lab_name);
      if (!abort.signal.aborted) setReport(match||null);
    }).catch(()=>{});
    return ()=>abort.abort();
  },[source.product.id,source.product.size,quiet,approachingDetail]);
  useEffect(()=>{
    const video=specimen.current;
    if(!video)return;
    const sync=()=>{
      if(index===2&&!document.hidden&&!quiet&&!lite)void video.play().catch(()=>{});
      else video.pause();
    };
    sync();document.addEventListener('visibilitychange',sync);
    return ()=>{document.removeEventListener('visibilitychange',sync);video.pause();};
  },[index,quiet,lite,detailReady]);
  useEffect(()=>{
    if(keyboardAdvance.current&&index===3) {
      keyboardAdvance.current=false;
      root.current?.querySelector<HTMLElement>('[data-featured-browse]')?.focus({preventScroll:true});
    }
  },[index]);
  useLayoutEffect(()=>{
    const section=root.current;
    if(!section)return;
    const box=section.querySelector<HTMLElement>('.cs-stage')!;
    const header=document.querySelector<HTMLElement>('.ap-header');
    const view=section.querySelector<HTMLElement>('.cs-camera')!;
    const duplicate=section.querySelector<HTMLElement>('.cs-gift-motion')!;
    const panels=Array.from(section.querySelectorAll<HTMLElement>('[data-cs-chapter]'));
    const meter=section.querySelector<HTMLElement>('.cs-progress-meter')!;
    const light=section.querySelector<HTMLElement>('.cs-light')!;
    const plate=section.querySelector<HTMLElement>('.cs-plate');
    const type=section.querySelector<HTMLElement>('.cs-monogram')!;
    const cue=section.querySelector<HTMLElement>('.cs-cue')!;
    let frame=0,top=0,seen=-1,control:ScrollTrigger|undefined;
    let queuedEvidence=false,queuedDetail=false;
    function measure(){
      const style=header&&getComputedStyle(header);
      top=header?Math.ceil(header.offsetHeight+(style?parseFloat(style.top)||0:0)):0;
      section!.style.setProperty('--cs-top',top+'px');
    }
    function update(p:number){
      const chapter=p<.18?0:p<.47?1:p<.81?2:3;
      section!.dataset.storyProgress=p.toFixed(4);
      if(seen!==chapter){seen=chapter;section!.dataset.storyScene=names[chapter];setIndex(chapter);}
      if(!queuedEvidence&&p>=.13){queuedEvidence=true;setApproachingDetail(true);}
      if(!queuedDetail&&hasDetail&&p>=.40){queuedDetail=true;setDetailReady(true);}
    }
    measure();gsap.registerPlugin(ScrollTrigger);
    const ctx=gsap.context(()=>{
      if(quiet){
        update(0);section.dataset.storyScene='static';section.dataset.storyReduced='';
        seek.current=n=>panels[n]?.scrollIntoView({block:'start',behavior:'instant'});return;
      }
      delete section.dataset.storyReduced;
      const mobile=()=>section.clientWidth<800;
      const x=(f:number)=>box.clientWidth*f,y=(f:number)=>box.clientHeight*f;
      const tl=gsap.timeline({defaults:{ease:'none'},scrollTrigger:{trigger:section,start:()=>'top top+='+top,
        end:()=>'+='+Math.max(1,section.offsetHeight-box.offsetHeight),scrub:true,invalidateOnRefresh:true,onUpdate:s=>update(s.progress)}});
      control=tl.scrollTrigger;
      // Each value is tied to a position in the same reversible scroll timeline.
      tl.fromTo(view,{x:0,y:0,scale:1,rotation:-8},{x:()=>x(mobile()?.105:-.065),y:()=>y(.01),scale:1.20,rotation:4,duration:.32},0)
        .to(view,{x:()=>x(mobile()?.19:-.066),y:()=>y(.07),scale:()=>mobile()?1.63:1.78,rotation:9,duration:.31},.32)
        .to(view,{x:()=>x(mobile()?-.035:-.295),y:()=>y(mobile()?-.195:-.04),scale:()=>mobile()?.83:.87,rotation:0,duration:.34},.63);
      tl.fromTo(duplicate,{x:0,y:0,rotation:0,opacity:source.offer?.78:0},{x:()=>x(.115),y:()=>y(-.015),rotation:8,opacity:0,duration:.23},0);
      tl.fromTo(light,{xPercent:-4,yPercent:3,scale:1,opacity:.72},{xPercent:9,yPercent:0,scale:1.17,opacity:1,duration:.63},0)
        .to(light,{xPercent:-11,yPercent:3,scale:.98,opacity:.64,duration:.37},.63);
      // The wide studio is a fixed set. Only the vial, key light and foreground copy move over it.
      if(!wide){
        if(plate)tl.fromTo(plate,{scale:1.012,xPercent:0},{scale:1.08,xPercent:-1.4,duration:.63},0).to(plate,{scale:1.025,xPercent:.3,duration:.37},.63);
        tl.fromTo(type,{xPercent:0,yPercent:0,opacity:.58},{xPercent:-7,yPercent:12,opacity:.27,duration:.33},0)
          .to(type,{xPercent:-12,yPercent:20,opacity:.08,duration:.30},.33).to(type,{xPercent:-6,yPercent:17,opacity:.20,duration:.37},.63);
      }
      const [arrival, motion, evidence, featured] = panels;
      // The offer is visible immediately; type clears the baseline without blocking shopping.
      gsap.fromTo(arrival.querySelectorAll('.cs-ink'),{yPercent:109,rotation:1.5},{yPercent:0,rotation:0,
        duration:motionTiming.scene,stagger:motionTiming.stagger,ease:'expo.out',clearProps:'transform'});
      tl.to(arrival,{yPercent:-13,opacity:0,duration:.085},.10);
      // The title travels across the frame against the moving vial, then recedes with it.
      tl.fromTo(motion,{opacity:0},{opacity:1,duration:.045},.17)
        .fromTo(motion.querySelectorAll('.cs-ink'),{xPercent:-24},{xPercent:0,duration:.115,stagger:.022},.16)
        .to(motion,{xPercent:-5,opacity:0,duration:.075},.425);
      // Two trimmed lines resolve vertically as the camera reaches the label.
      tl.fromTo(evidence,{opacity:0},{opacity:1,duration:.06},.465)
        .fromTo(evidence.querySelectorAll('.cs-ink'),{yPercent:108},{yPercent:0,duration:.095,stagger:.024},.455)
        .to(evidence,{yPercent:8,opacity:0,duration:.085},.744);
      // Selection controls enter from screen right on desktop and the thumb zone on a phone.
      tl.fromTo(featured,{x:()=>mobile()?0:x(.022),y:()=>mobile()?y(.06):0,opacity:0},
        {x:0,y:0,opacity:1,duration:.13},.785);
      tl.fromTo(cue,{y:0,opacity:1},{y:15,opacity:0,duration:.07},.762);
      tl.fromTo(meter,{scaleX:0},{scaleX:1,duration:1},0);
      update(control?.progress||0);
      seek.current=n=>{if(control)window.scrollTo({top:control.start+(control.end-control.start)*stops[n],behavior:'smooth'});};
    },section);
    const resize=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{measure();control?.refresh();});};
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
    if(header)observer?.observe(header);
    window.addEventListener('orientationchange',resize);window.addEventListener('pageshow',resize);
    return ()=>{observer?.disconnect();cancelAnimationFrame(frame);window.removeEventListener('orientationchange',resize);window.removeEventListener('pageshow',resize);ctx.revert();seek.current=()=>{};delete section.dataset.storyReduced;};
  },[source.offer,quiet,wide]);
  useLayoutEffect(()=>{
    const node=art.current,carrier=swap.current,old=previous.current;
    if(!node||!carrier||!old)return;
    const token=++generation.current;
    let ctx:gsap.Context|undefined;
    const was=prior.current;
    const cancel=()=>{generation.current++;ctx?.revert();};
    if(was===still){node.src=still;return cancel;}
    const next=new Image();next.src=still;
    next.decode().then(()=>{
      if(generation.current!==token)return;
      old.src=was;node.src=still;prior.current=still;setLost(false);
      if(quiet||index!==3||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
      const dir=selected.direction||1;
      ctx=gsap.context(()=>{
        const tl=gsap.timeline();
        tl.fromTo(old,{xPercent:0,opacity:.66},{xPercent:-dir*8,opacity:0,duration:motionTiming.panel,ease:'power2.out'},0);
        tl.fromTo(carrier,{xPercent:dir*14,rotation:dir*4,scale:.94},{xPercent:0,rotation:0,scale:1,duration:motionTiming.panel,ease:'power3.out'},0);
      },root);
    }).catch(()=>{if(generation.current===token){prior.current=still;node.src=still;setLost(true);}});
    return cancel;
  },[still,selected.direction,index,quiet]);
  const evidenceHref='/coas/search?'+new URLSearchParams({product:source.product.id,size:source.product.size}).toString();
  return <section className={'cs-story'+(quiet?' cs-static':'')} data-cinematic-story="" ref={root} data-story-scene={quiet?'static':names[index]} aria-label="PURE product story">
    <div className="cs-stage">
      <div className="cs-ground" aria-hidden="true"/>
      {hasPlates&&!lite&&<picture className="cs-plate" aria-hidden="true"><source media="(min-width:800px)" srcSet="/motion-media/studio-wide.webp"/>
        <img src="/motion-media/studio-mobile.webp" width="768" height="1344" alt="" decoding="async" onError={e=>{e.currentTarget.hidden=true;}}/></picture>}
      <div className="cs-light" aria-hidden="true"/>
      <div className="cs-selection-light" aria-hidden="true" style={{transform:'translate3d('+lightAngle+'%,0,0) rotate('+lightAngle+'deg)'}}/>
      <div className="cs-monogram" aria-hidden="true">PURE</div>
      <div className="cs-topline"><span className="cs-lab">Laboratory research only</span><a href="/testing">Lab reports <span aria-hidden="true">↗</span></a></div>
      <div data-cs-chapter="arrival" className="cs-copy cs-arrival" aria-hidden={!quiet&&index!==0} inert={!quiet&&index!==0}>
        <h1><InkLine>{source.offer?'Buy one,':'Research'}</InkLine>{' '}<InkLine><em>{source.offer?'get one free.':'compounds.'}</em></InkLine></h1><p>{source.terms}</p>
      </div>
      <div data-cs-chapter="motion" className="cs-copy cs-motion" aria-hidden={!quiet&&index!==1} inert={!quiet&&index!==1}>
        <span className="cs-kicker">Product detail</span><h2><InkLine>{source.product.name}</InkLine>{' '}<span className="cs-strength"><InkLine>{source.product.size}</InkLine></span></h2>
        <p>Laboratory research only. Not for human or animal use.</p>
      </div>
      <div data-cs-chapter="evidence" className="cs-copy cs-evidence" aria-hidden={!quiet&&index!==2} inert={!quiet&&index!==2}>
        <span className="cs-kicker">Certificate of analysis</span><h2><InkLine>Read the</InkLine>{' '}<InkLine><em>report.</em></InkLine></h2>
        <p>{report?<>{report.lab_name}<br/><span className="cs-report-id">{report.report_id}</span></>:'Explore the original supplier reports.'}</p>
        <a className="cs-link" href={evidenceHref}>View sample records <span aria-hidden="true">↗</span></a>
      </div>
      <div className="cs-scene-art" data-story-product-swipe="">
        <svg className="cs-clip" width="0" height="0" aria-hidden="true"><defs><clipPath id="cs-vial-outline" clipPathUnits="objectBoundingBox"><path d={source.clip}/></clipPath></defs></svg>
        <div className="cs-camera">
          <div className="cs-companion" aria-hidden="true"><div className="cs-gift-motion">{source.offer&&<div className="cs-crop"><img src={original} alt="" width="492" height="1167" onError={e=>{restoreOriginal(e,source.product);}}/></div>}</div></div>
          <div className="cs-vial-share">
            <img className="cs-previous" ref={previous} width="1081" height="1455" alt="" aria-hidden="true"/>
            <div className="cs-vial-swap" ref={swap}><div className={'cs-crop'+(lost?' cs-image-lost':'')}>
              <img ref={art} className="cs-product-primary" src={original} alt={selected.name+' '+selected.size+' PURE vial'}
                width="492" height="1167" fetchPriority="high" onError={e=>{if(!restoreOriginal(e,selected))setLost(true);}} onLoad={()=>setLost(false)}/>
              {lost&&<span className="cs-unavailable">{selected.name}<small>{selected.size}</small></span>}
            </div></div>
          </div>
        </div>
      </div>
      {hasDetail&&!quiet&&!lite&&detailReady&&<div className="cs-texture" aria-hidden="true">
        <video muted playsInline loop preload="metadata" poster="/motion-media/studio-detail.webp" src="/motion-media/studio-detail.mp4"
          ref={specimen} onError={e=>{e.currentTarget.hidden=true;}}/>
      </div>}
      <div className="cs-cue" inert={!quiet&&index===3} aria-hidden={!quiet&&index===3}>
        <a className="cs-primary" data-story-shop="" href={source.href}>{source.offer?'Shop the sale':'Shop compounds'} <span aria-hidden="true">↗</span></a>
        {!quiet&&<button type="button" className="cs-next" onClick={event=>{keyboardAdvance.current=event.detail===0&&index===2;seek.current(Math.min(3,index+1));}} aria-label={['Explore product detail','Explore testing evidence','Browse featured compounds','Browse featured compounds'][index]}><span aria-hidden="true">↓</span></button>}
      </div>
      <div data-cs-chapter="featured" data-cs-selector="" className="cs-featured" aria-hidden={!quiet&&index!==3} inert={!quiet&&index!==3}>
        {quiet&&<div className="cs-static-vial" aria-hidden="true"><div className="cs-crop"><img src={productArt(choice)} width="492" height="1167" alt="" onError={e=>{restoreOriginal(e,choice);}}/></div></div>}
        <FeaturedStage active={quiet||index===3} initialId={source.product.id} initialSize={source.product.size} onProductChange={refreshChoice}/>
      </div>
      <div className="cs-progress" aria-hidden="true"><i className="cs-progress-meter"/></div>
    </div>
  </section>;
}

export default function CinematicStory(){
  const [mount,setMount]=useState<{node:HTMLDivElement;source:Offer}|null>(null);
  useEffect(()=>{
    const main=document.getElementById('ap-main');if(!main)return;
    const node=document.createElement('div');node.className='cs-mount';
    let current:HTMLElement|null=null,raf=0;
    const sync=()=>{
      raf=0;
      const hero=main.querySelector<HTMLElement>(':scope > [data-pure-home-hero]:not([data-pure-home-pending])');
      if(!hero){if(current){current=null;setMount(null);node.remove();}return;}
      if(hero===current&&node.isConnected)return;
      const value=readOffer(hero);if(!value)return;
      current=hero;hero.before(node);setMount({node,source:value});
    };
    const queue=()=>{if(!raf)raf=requestAnimationFrame(sync);};
    const observer=new MutationObserver(queue);observer.observe(main,{childList:true});
    window.addEventListener('pure:campaign',queue);window.addEventListener('pure:storefront-view',queue);sync();
    return ()=>{cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('pure:campaign',queue);window.removeEventListener('pure:storefront-view',queue);node.remove();};
  },[]);
  return mount?createPortal(<Stage key={mount.source.product.src+'-'+mount.source.offer} source={mount.source}/>,mount.node):null;
}
