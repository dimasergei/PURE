"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ShoppingBag,X,ArrowUpRight} from "lucide-react";
import {useLocaleMoney} from "@/lib/use-locale";

type CartLine={key:string;id:string;name:string;size:string;price:number;qty:number};
declare global { interface Window { AltaLocale?:{formatMoney?:(amount:number)=>string;effectiveCurrency?:string;currency?:string} } }
const readCart=():CartLine[]=>{
 try{
  const value=JSON.parse(localStorage.getItem("pp-cart")||"[]");
  if(!Array.isArray(value))return[];
  return value.filter((x):x is CartLine=>x&&typeof x.id==="string"&&typeof x.name==="string"&&typeof x.size==="string"&&Number.isFinite(x.price)&&Number.isSafeInteger(x.qty)&&x.qty>0);
 }catch{return[];}
};
export default function CartDrawer(){
 const {formatMoney,formatCadMoney,convertUsdAmount,currency}=useLocaleMoney();
 const [open,setOpen]=useState(false);
 const [lines,setLines]=useState<CartLine[]>([]);
 const refresh=useCallback(()=>setLines(readCart()),[]);
 useEffect(()=>{
  refresh();
  const onChange=()=>refresh();
  const onOpen=()=>{refresh();setOpen(true);};
  window.addEventListener("storage",onChange);
  window.addEventListener("alta:cart",onChange);
  window.addEventListener("pure:cart-added",onChange);
  window.addEventListener("pure:open-cart",onOpen);
  return()=>{window.removeEventListener("storage",onChange);window.removeEventListener("alta:cart",onChange);window.removeEventListener("pure:cart-added",onChange);window.removeEventListener("pure:open-cart",onOpen);};
 },[refresh]);
 const money=formatMoney;
 const subtotal=useMemo(()=>lines.reduce((s,x)=>s+x.price*x.qty,0),[lines]);
 const grouped=useMemo(()=>lines.reduce<Record<string,number>>((acc,x)=>{acc[x.id]=(acc[x.id]||0)+x.qty;return acc;},{}),[lines]);
 const shippingThreshold=currency==="CAD"?149:100;
 const displayedSubtotal=convertUsdAmount(subtotal);
 const remaining=Math.max(0,shippingThreshold-displayedSubtotal);
 const progress=Math.min(100,displayedSubtotal/shippingThreshold*100);
 const formatShippingAmount=(amount:number)=>currency==="CAD"?formatCadMoney(amount):formatMoney(amount);
 const count=lines.reduce((s,x)=>s+x.qty,0);
 function updateQty(key:string,delta:number){
  const next=lines.map(x=>x.key===key?{...x,qty:Math.max(0,Math.min(100,x.qty+delta))}:x).filter(x=>x.qty>0);
  localStorage.setItem("pp-cart",JSON.stringify(next));setLines(next);window.dispatchEvent(new CustomEvent("alta:cart",{detail:{count:next.length}}));
 }
 function remove(key:string){
  const next=lines.filter(x=>x.key!==key);localStorage.setItem("pp-cart",JSON.stringify(next));setLines(next);window.dispatchEvent(new CustomEvent("alta:cart",{detail:{count:next.length}}));
 }
 return <Dialog.Root open={open} onOpenChange={v=>{setOpen(v);if(v)refresh();}}>
  <Dialog.Trigger asChild><button aria-label={`Open cart, ${count} items`} className="flex items-center gap-2 text-[9px] uppercase tracking-[.1em] sm:text-[10px]"><ShoppingBag size={17}/><span>Cart</span><span className="mono text-violet-300">{count}</span></button></Dialog.Trigger>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70"/>
   <Dialog.Content className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#111115] p-5 shadow-2xl">
    <div className="flex items-center justify-between border-b border-white/10 pb-4"><div><p className="mono text-[10px] uppercase tracking-widest text-zinc-500">PURE / CART</p><Dialog.Title className="mt-1 text-xl font-bold">Your cart</Dialog.Title></div><Dialog.Close aria-label="Close cart" className="rounded p-2 hover:bg-white/5"><X/></Dialog.Close></div>
    <div className="border-b border-white/10 py-4">
     <div className="mb-2 flex items-center justify-between text-xs"><span className="text-zinc-400">Free shipping progress</span><span className="mono">{progress.toFixed(0)}%</span></div>
     <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-400 transition-all" style={{width:progress+"%"}}/></div>
     <p className="mt-2 text-[10px] text-zinc-500">{remaining>0?formatShippingAmount(remaining)+" away from free shipping": "Free-shipping threshold reached; final eligibility is confirmed at checkout."}</p>
    </div>
    <div className="flex-1 overflow-y-auto">
     {lines.length===0?<div className="py-14 text-center"><p className="text-sm text-zinc-400">Your cart is empty.</p><Dialog.Close asChild><a href="#compounds" className="mt-4 inline-block text-xs text-violet-300 underline">Browse compounds</a></Dialog.Close></div>:lines.map(line=>{
      const units=grouped[line.id]||line.qty;
      const tier=units>=50?"50+ volume tier":units>=10?"10+ volume tier":null;
      return <div key={line.key} className="flex gap-4 border-b border-white/[.08] py-4">
       <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{line.name}</p><p className="mono mt-1 text-[10px] text-zinc-500">{line.size} · {money(line.price)} / unit</p>{tier&&<p className="mt-2 inline-block rounded border border-violet-400/30 px-2 py-1 text-[9px] uppercase tracking-wider text-violet-300">{tier} active across {units} units</p>}
        <div className="mt-3 flex items-center gap-3"><button onClick={()=>updateQty(line.key,-1)} aria-label={"Decrease "+line.name} className="rounded border border-white/10 px-2 py-1 text-xs">−</button><span className="mono text-xs">{line.qty}</span><button onClick={()=>updateQty(line.key,1)} aria-label={"Increase "+line.name} className="rounded border border-white/10 px-2 py-1 text-xs">+</button><button onClick={()=>remove(line.key)} className="ml-2 text-[10px] text-zinc-500 underline">Remove</button></div>
       </div>
       <p className="mono pt-1 text-xs">{money(line.price*line.qty)}</p>
      </div>;
     })}
    </div>
    <div className="border-t border-white/10 pt-4">
     <div className="mb-2 flex justify-between text-sm"><span className="text-zinc-400">Subtotal</span><span className="mono">{money(subtotal)}</span></div>
     <p className="mb-4 text-[10px] leading-5 text-zinc-500">Volume pricing, shipping, taxes and available payment methods are finalized by the existing PURE checkout.</p>
     <a href="/cart" className={"flex items-center justify-center gap-2 rounded-lg py-4 text-xs font-bold uppercase tracking-widest "+(lines.length?"bg-white text-black":"pointer-events-none bg-white/10 text-zinc-500")}>Review cart & checkout <ArrowUpRight size={14}/></a>
    </div>
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
