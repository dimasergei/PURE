"use client";

import Image from "next/image";
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import CartDrawer from "@/components/cart-drawer";
import ProductDrawer from "@/components/product-drawer";
import {getProduct,products} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";

type Props={initialProductId?:string|null};

export default function Storefront({initialProductId=null}:Props){
 const {formatMoney}=useLocaleMoney();
 const [selectedId,setSelectedId]=useState<string|null>(initialProductId);
 const selectedProduct=selectedId?getProduct(selectedId)??null:null;

 const openProduct=useCallback((id:string)=>{
  setSelectedId(id);
  if(window.location.pathname!==`/product/${id}`){
   window.history.pushState({pureProductOverlay:true,id},"",`/product/${id}`);
  }
 },[]);

 const closeProduct=useCallback(()=>{
  setSelectedId(null);
  if(!window.location.pathname.startsWith("/product/"))return;
  if(window.history.state?.pureProductOverlay){
   window.history.back();
  }else{
   window.history.replaceState(null,"","/");
  }
 },[]);

 useEffect(()=>{
  const syncFromLocation=()=>{
   const match=window.location.pathname.match(/^\/product\/([^/]+)\/?$/);
   if(!match){
    setSelectedId(null);
    return;
   }
   const id=decodeURIComponent(match[1]);
   setSelectedId(getProduct(id)?id:null);
  };
  window.addEventListener("popstate",syncFromLocation);
  return()=>window.removeEventListener("popstate",syncFromLocation);
 },[]);

 return <main className="min-h-screen bg-[#09090B] text-[#FAFAFA]">
  <header className="sticky top-0 z-40 h-12 border-b border-white/[.06] bg-[#09090B]/95 backdrop-blur-md">
   <div className="flex h-12 items-center justify-between gap-4 px-4 sm:px-5">
    <Link href="/" className="shrink-0 text-[14px] font-semibold tracking-[-.04em] text-white">PURE.</Link>
    <nav aria-label="Storefront" className="flex min-w-0 items-center gap-3 font-mono text-[10px] uppercase tracking-wider text-zinc-400 sm:gap-6 sm:text-[11px]">
     <a href="#compounds" className="whitespace-nowrap transition-colors hover:text-white">Compounds</a>
     <Link href="/coas" className="whitespace-nowrap transition-colors hover:text-white">COAs</Link>
     <Link href="/subscribe-and-save" className="whitespace-nowrap transition-colors hover:text-white">Panels</Link>
     <CartDrawer/>
    </nav>
   </div>
  </header>

  <section id="compounds" aria-label="Research compounds" className="grid grid-cols-2 border-l border-t border-white/[.06] sm:grid-cols-3 lg:grid-cols-4">
   {products.map(product=>{
    const startingPrice=Math.min(...product.variants.map(variant=>variant.priceUSD));
    return <button key={product.id} type="button" onClick={()=>openProduct(product.id)} aria-label={`Open ${product.name} details`} className="group relative aspect-square overflow-hidden border-b border-r border-white/[.06] bg-[#09090B] p-10 text-left transition-colors hover:bg-white/[.012] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/60">
     <span className="relative block h-full w-full">
      <Image src={product.image} alt={`${product.name} vial illustration`} fill unoptimized className="object-contain pb-8 transition-transform duration-500 group-hover:scale-105"/>
     </span>
     <span className="absolute bottom-4 left-4 max-w-[62%] font-mono text-[11px] uppercase leading-4 tracking-wider text-zinc-300 sm:bottom-5 sm:left-5">{product.name} · {product.code}</span>
     <span className="absolute bottom-4 right-4 font-mono text-[11px] uppercase tracking-wider text-zinc-400 sm:bottom-5 sm:right-5">{formatMoney(startingPrice)}</span>
    </button>;
   })}
  </section>

  <ProductDrawer product={selectedProduct} open={Boolean(selectedProduct)} onOpenChange={nextOpen=>{if(!nextOpen)closeProduct();}}/>
 </main>;
}
