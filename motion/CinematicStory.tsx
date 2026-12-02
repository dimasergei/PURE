'use client';
import {useEffect} from 'react';
import {connectFeatured, type HomeWindow} from './FeaturedStage';
import {connectHomeMotion, connectMacro} from './HeroVideoScrub';

export default function CinematicStory(){
  useEffect(()=>{
    const home=document.querySelector<HTMLElement>('[data-atlas-home]');
    if(!home) return;
    const controller=new AbortController();
    const {signal}=controller;
    let connected=false;
    const connect=()=>{
      const store=(window as HomeWindow).AltaStore;
      if(!connected&&store){connectFeatured(home,store,signal);connected=true;}
    };
    window.addEventListener('pure:storefront-view',connect,{signal});
    connect();
    const stopMotion=connectHomeMotion(home);
    const stops=Array.from(home.querySelectorAll<HTMLVideoElement>('[data-atlas-film]')).map(video=>connectMacro(video,signal));
    const loupe=home.querySelector<HTMLButtonElement>('[data-atlas-loupe]');
    const detail=home.querySelector<HTMLElement>('#atlas-hero-detail');
    if(loupe&&detail){
      loupe.disabled=false;
      loupe.addEventListener('click',()=>{
        const opened=detail.hidden;
        detail.hidden=!opened;
        const figure=detail.closest('figure');
        figure?.classList.toggle('ah-closeup',opened);
        loupe.setAttribute('aria-pressed',String(opened));
        loupe.querySelector('[data-atlas-loupe-label]')!.textContent=opened?'Full vial':'Inspect cap';
      },{signal});
    }
    return ()=>{controller.abort();stops.forEach(stop=>stop());stopMotion();};
  },[]);
  return null;
}
