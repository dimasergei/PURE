"use client";
import {useEffect,useState} from "react";

declare global {
 interface Window { AltaLocale?: { country?:string|null; countryReady?:Promise<unknown> } }
}

export default function ResearchGate(){
 const [visible,setVisible]=useState(false);
 const [checked,setChecked]=useState(false);
 useEffect(()=>{
  let active=true;
  const check=async()=>{
   try{await window.AltaLocale?.countryReady;}catch{}
   if(!active)return;
   const required=window.AltaLocale?.country==="US";
   setVisible(required&&!sessionStorage.getItem("pure-us-age-confirmed"));
   setChecked(true);
  };
  void check();
  return()=>{active=false;};
 },[]);
 if(!checked||!visible)return null;
 return <div role="dialog" aria-modal="true" aria-labelledby="gate-title" className="fixed inset-0 z-[100] grid place-items-center bg-black/90 p-5">
  <div className="w-full max-w-md border border-white/10 bg-[#111115] p-8 text-center">
   <p className="mono text-[10px] tracking-[.2em] text-zinc-500">PURE / RESEARCH ACCESS</p>
   <h2 id="gate-title" className="mt-4 text-2xl font-bold">21+ · Research use only</h2>
   <p className="mt-4 text-sm leading-6 text-zinc-400">I confirm that I am at least 21 years old and accessing this catalog solely for lawful laboratory research. Products are not for human or animal use.</p>
   <button onClick={()=>{sessionStorage.setItem("pure-us-age-confirmed","1");setVisible(false)}} className="mt-7 w-full bg-white py-3 text-xs font-bold uppercase tracking-widest text-black">Confirm and enter</button>
  </div>
 </div>;
}
