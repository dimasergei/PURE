"use client";

import Image from "next/image";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ArrowUpRight,Minus,Plus,ShoppingBag,Trash2,X} from "lucide-react";
import {getProduct} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";
import {CartLine,cartCount,cartSubtotal,readCart,removeLine,syncCartLine} from "@/lib/cart";

type Props={open?:boolean;onOpenChange?:(open:boolean)=>void};

export default function CartDrawer({open:controlledOpen,onOpenChange}:Props={}){
 const [internalOpen,setInternalOpen]=useState(false);
 const [lines,setLines]=useState<CartLine[]>([]);
 const {formatMoney,formatCadMoney,convertUsdAmount,currency}=useLocaleMoney();
 const open=controlledOpen??internalOpen;
 const setOpen=useCallback((value:boolean)=>{
  if(controlledOpen===undefined)setInternalOpen(value);
  onOpenChange?.(value);
 },[controlledOpen,onOpenChange]);
 const refresh=useCallback(()=>setLines(readCart()),[]);
 useEffect(()=>{
  refresh();
  const onCart=()=>refresh();
  const onOpen=()=>{refresh();setOpen(true);};
  window.addEventListener("storage",onCart);
  window.addEventListener("pure:cart-change",onCart);
  window.addEventListener("pure:open-cart",onOpen);
  return()=>{
   window.removeEventListener("storage",onCart);
   window.removeEventListener("pure:cart-change",onCart);
   window.removeEventListener("pure:open-cart",onOpen);
  };
 },[refresh,setOpen]);
 const count=useMemo(()=>cartCount(lines),[lines]);
 const subtotal=useMemo(()=>cartSubtotal(lines),[lines]);
 const cad=currency==="CAD";
 const displayedSubtotal=cad?convertUsdAmount(subtotal):subtotal;
 const shippingThreshold=cad?150:100;
 const shippingRemaining=Math.max(0,shippingThreshold-displayedSubtotal);
 const shippingProgress=Math.min(100,Math.max(0,displayedSubtotal/shippingThreshold*100));
 const thresholdLabel=cad?formatCadMoney(150):formatMoney(100);
 const remainingLabel=cad?formatCadMoney(shippingRemaining):formatMoney(shippingRemaining);
 const updateQty=(line:CartLine,qty:number)=>setLines(syncCartLine(lines,line.key,qty));
 const remove=(line:CartLine)=>setLines(removeLine(lines,line.key));
 return <Dialog.Root open={open} onOpenChange={setOpen}>
  <Dialog.Trigger asChild><button type="button" className="relative flex items-center gap-2 rounded-md px-2 py-2 text-xs uppercase tracking-[.13em] hover:bg-white/5" aria-label={`Open bag, ${count} item${count===1?"":"s"}`}><ShoppingBag size={18}/><span className="hidden sm:inline">Bag</span><span className="mono min-w-4 text-violet-300">{count}</span></button></Dialog.Trigger>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"/>
   <Dialog.Content className="fixed right-0 top-0 z-50 flex h-dvh w-full max-w-md flex-col border-l border-white/10 bg-[#101014] p-5 shadow-2xl focus:outline-none sm:p-6">
    <div className="flex items-start justify-between border-b border-white/10 pb-5"><div><p className="mono text-[10px] uppercase tracking-[.2em] text-zinc-500">PURE / BAG</p><Dialog.Title className="mt-1 text-xl font-bold">Your research order</Dialog.Title><Dialog.Description className="mt-1 text-xs text-zinc-500">Review exact products, sizes and quantities before checkout.</Dialog.Description></div><Dialog.Close aria-label="Close bag" className="rounded-md p-2 hover:bg-white/5"><X size={20}/></Dialog.Close></div>
    {lines.length===0?<div className="grid flex-1 place-items-center text-center"><div><ShoppingBag className="mx-auto text-zinc-600" size={34}/><p className="mt-4 text-sm font-semibold">Your bag is empty.</p><p className="mt-2 text-xs text-zinc-500">Choose one of the twelve catalog records to begin.</p><Dialog.Close asChild><Link href="/#compounds" className="mt-5 inline-block border-b border-zinc-500 pb-1 text-xs uppercase tracking-widest">Browse compounds</Link></Dialog.Close></div></div>:<>
     <div className="border-b border-white/10 py-4"><div className="mb-2 flex items-center justify-between text-[11px]"><span className="text-zinc-400">{shippingRemaining>0?<>Add <strong className="text-white">{remainingLabel}</strong> for free shipping</>:<strong className="text-emerald-300">Free shipping unlocked</strong>}</span><span className="mono text-zinc-500">{thresholdLabel}+</span></div><div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Free shipping progress" aria-valuemin={0} aria-valuemax={shippingThreshold} aria-valuenow={Math.min(shippingThreshold,displayedSubtotal)}><div className="h-full rounded-full bg-violet-400 transition-[width]" style={{width:`${shippingProgress}%`}}/></div></div>
     <div className="flex-1 overflow-y-auto py-2">{lines.map(line=>{const product=getProduct(line.id);const variant=product?.variants.find(item=>item.size===line.size);const volumeEligible=line.qty>=10&&Boolean(variant?.bulkListUSD);return <div key={line.key} className="grid grid-cols-[72px_1fr_auto] gap-3 border-b border-white/[.08] py-4"><div className="surface relative h-[72px] overflow-hidden rounded-lg bg-[#0c0c0f]">{product?<Image src={product.image} alt="" fill unoptimized className="object-contain p-2"/>:<div className="grid h-full place-items-center text-[9px] text-zinc-600">PURE</div>}</div><div className="min-w-0"><Link href={product?`/product/${product.id}`:"/"} onClick={()=>setOpen(false)} className="block truncate text-sm font-semibold hover:text-violet-300">{line.name}</Link><p className="mono mt-1 text-[10px] text-zinc-500">{line.size} · {formatMoney(line.price)} each</p><div className="mt-3 inline-flex items-center rounded-md border border-white/10"><button type="button" onClick={()=>updateQty(line,line.qty-1)} className="p-2 hover:bg-white/5" aria-label={`Decrease ${line.name} quantity`}><Minus size={12}/></button><span className="mono min-w-8 text-center text-xs">{line.qty}</span><button type="button" onClick={()=>updateQty(line,line.qty+1)} className="p-2 hover:bg-white/5" aria-label={`Increase ${line.name} quantity`}><Plus size={12}/></button></div>{volumeEligible&&<a href={`/volume-pricing?product=${encodeURIComponent(line.id)}&size=${encodeURIComponent(line.size)}`} className="mt-2 flex items-center gap-1 text-[10px] text-violet-300">Use volume-order pricing <ArrowUpRight size={11}/></a>}</div><div className="flex flex-col items-end justify-between"><span className="mono text-xs">{formatMoney(line.price*line.qty)}</span><button type="button" onClick={()=>remove(line)} className="rounded p-2 text-zinc-500 hover:bg-white/5 hover:text-white" aria-label={`Remove ${line.name}`}><Trash2 size={14}/></button></div></div>})}</div>
     <div className="border-t border-white/10 pt-5"><div className="flex items-center justify-between"><span className="text-sm text-zinc-400">Subtotal</span><span className="mono text-base">{formatMoney(subtotal)}</span></div><p className="mt-2 text-[10px] leading-5 text-zinc-500">Shipping, applicable taxes, discounts and payment currency are confirmed by the existing PURE checkout.</p><a href="/cart" className="mt-5 block rounded-lg bg-white py-4 text-center text-xs font-bold uppercase tracking-[.16em] text-black hover:bg-violet-200">Review cart and checkout</a><Dialog.Close asChild><button type="button" className="mt-3 w-full py-2 text-center text-[10px] uppercase tracking-widest text-zinc-500 hover:text-white">Continue shopping</button></Dialog.Close></div>
    </>}
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
