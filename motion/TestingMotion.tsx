'use client';

import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {animate} from 'framer-motion';
import { motionSpring } from './motion-language';
import './testing.css';

// This specific revision reports a laboratory sample ID. The supplier lot is unstated.
const specimen = {
  sampleId: '202607-PRO-005',
  reportId: 'PL-COA-20260810-88DE-R5',
  source: 'https://lifelinkresearch.com/certificate/?prod=12801',
  pageOne: 'https://lifelinkresearch.com/wp-content/uploads/2026/07/73dbde81-5169-40d8-85c5-41c7554a0965-0000-scaled.png',
  pageTwo: 'https://lifelinkresearch.com/wp-content/uploads/2026/07/73dbde81-5169-40d8-85c5-41c7554a0965-0001-scaled.png'
};

function FeaturedResult({home}: {home: boolean}) {
  return <details className="mt-report mt-feature">
    <summary className="mt-summary">
      <span className="mt-summary-label">
        <strong>{home ? 'View sample results' : 'Retatrutide · 20mg'}</strong>
        {!home && <span className="mt-summary-lab">Featured supplier report · Prodigy Labs</span>}
      </span>
    </summary>
    <div className="mt-report-panel">
      <div className="mt-feature-content">
        <p className="mt-measure"><strong>99.69%</strong><span>HPLC purity of the submitted sample</span></p>
        <dl className="mt-facts">
          <div><dt>Laboratory sample ID</dt><dd>{specimen.sampleId}</dd></div>
          <div><dt>Report ID</dt><dd>{specimen.reportId}</dd></div>
          <div><dt>Report client</dt><dd>Life Link Research</dd></div>
          <div><dt>Issued</dt><dd><time dateTime="2026-08-10">August 10, 2026</time></dd></div>
        </dl>
        <p className="mt-scope">Prodigy Labs tested this supplier-submitted sample. Request your fulfilled-lot certificate with your order.</p>
        <div className="mt-sources">
          <a href={specimen.source} target="_blank" rel="noopener noreferrer">Original certificate ↗</a>
          <a href={specimen.pageOne} target="_blank" rel="noopener noreferrer">Sheet 1</a>
          <a href={specimen.pageTwo} target="_blank" rel="noopener noreferrer">Sheet 2</a>
        </div>
      </div>
    </div>
  </details>;
}

export default function TestingMotion() {
  const [slot, setSlot]=useState<{node: HTMLElement, home: boolean} | null>(null);
  useEffect(() => {
    const route=window.location.pathname.replace(/\/$/, '') || '/';
    if (!['/', '/index.html', '/coas', '/coas.html', '/coas/search', '/testing'].includes(route)) return;
    const root=document.querySelector('#ap-main, #pure-query-main') || document.body;
    const events=new AbortController();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const animations=new Map<HTMLDetailsElement, {
      stop: () => void, open: boolean, panel: HTMLElement
    }>();
    let feature: HTMLElement | null=null, host: HTMLElement | null=null;
    let intersection: IntersectionObserver | null=null, raf=0;
    let spotlight: HTMLElement | null=null, x=0, y=0;
    function mountFeature() {
      if (host?.isConnected) return;
      intersection?.disconnect();
      const home=root.querySelector<HTMLElement>('.nl-doc-art');
      const existing=home?.querySelector<HTMLElement>('.nl-doc-sheet');
      const matches=existing?.textContent?.includes(specimen.sampleId);
      const archive=root.querySelector<HTMLElement>('.pure-coa-hero-copy, [data-coa-archive] > header');
      feature=matches ? home : archive;
      if (!feature) { if (host) {host=null;setSlot(null);} return; }
      host=document.createElement('div');host.className='mt-feature-slot';
      if (matches && existing) existing.after(host); else feature.append(host);
      feature.setAttribute('data-mt-specimen','');
      setSlot({node:host,home:Boolean(matches)});
      if ('IntersectionObserver' in window) {
        intersection=new IntersectionObserver(([entry])=>{
          if (!entry?.isIntersecting) return;
          feature?.setAttribute('data-mt-seen','');
          intersection?.disconnect();
        },{threshold:.14});
        intersection.observe(feature);
      }
    }
    mountFeature();
    const observer=new MutationObserver(mountFeature);
    observer.observe(root,{childList:true,subtree:true});

    function settle(details: HTMLDetailsElement, panel: HTMLElement, open: boolean) {
      animations.delete(details);
      details.open=open;
      details.removeAttribute('data-mt-animating');
      panel.style.removeProperty('height');
      panel.style.removeProperty('overflow');
      panel.removeAttribute('inert');
    }
    // Native details handles keyboard and the no-JavaScript version. Intercept
    // its normal click only while the spring can play. Reversals start in place.
    document.addEventListener('click',e=>{
      const target=e.target;
      if (!(target instanceof Element) || reduced.matches || e.defaultPrevented) return;
      const summary=target.closest<HTMLElement>('summary.mt-summary');
      const details=summary?.parentElement;
      if (!(details instanceof HTMLDetailsElement) || !details.classList.contains('mt-report')) return;
      const panel=details.querySelector<HTMLElement>(':scope > .mt-report-panel');
      if (!panel) return;
      e.preventDefault();
      const previous=animations.get(details), open=!(previous?.open ?? details.open);
      const from=details.open ? panel.offsetHeight : 0;
      previous?.stop();
      details.open=true;
      panel.style.height='auto';
      const to=open ? panel.offsetHeight : 0;
      panel.inert=!open;
      details.setAttribute('data-mt-animating','');
      panel.style.height=from+'px';panel.style.overflow='hidden';
      const playback=animate(from,to,{...motionSpring.disclosure,
        onUpdate:height=>{panel.style.height=Math.max(0,height)+'px';}
      });
      const current={stop:()=>playback.stop(),open,panel};
      animations.set(details,current);
      playback.then(()=>{if(animations.get(details)===current) settle(details,panel,open);});
    },{signal:events.signal});

    function clearSpotlight() {
      cancelAnimationFrame(raf);raf=0;
      spotlight?.removeAttribute('data-mt-lit');spotlight=null;
    }
    document.addEventListener('pointermove',e=>{
      if(reduced.matches || e.pointerType!=='mouse' || !(e.target instanceof Element))return;
      const next=e.target.closest<HTMLElement>('.mt-summary, .nl-doc-art[data-mt-specimen]');
      if(spotlight!==next){clearSpotlight();spotlight=next;}
      if(!next)return;
      x=e.clientX;y=e.clientY;
      if(raf)return;
      raf=requestAnimationFrame(()=>{
        raf=0;if(!spotlight?.isConnected)return;
        const box=spotlight.getBoundingClientRect();
        spotlight.style.setProperty('--mt-x',x-box.left+'px');
        spotlight.style.setProperty('--mt-y',y-box.top+'px');
        spotlight.setAttribute('data-mt-lit','');
      });
    },{passive:true,signal:events.signal});
    document.addEventListener('pointerleave',clearSpotlight,{signal:events.signal});
    function finish() {
      clearSpotlight();
      for(const [details,a] of animations){a.stop();settle(details,a.panel,a.open);}
    }
    reduced.addEventListener('change',finish,{signal:events.signal});
    return ()=>{events.abort();observer.disconnect();intersection?.disconnect();finish();
      host?.remove();feature?.removeAttribute('data-mt-specimen');feature?.removeAttribute('data-mt-seen');
    };
  },[]);
  return slot ? createPortal(<FeaturedResult home={slot.home}/>,slot.node) : null;
}
