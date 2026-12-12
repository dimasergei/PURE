"use client";

import Image from "next/image";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import CartDrawer from "@/components/cart-drawer";
import ProductDrawer from "@/components/product-drawer";
import {getProduct,productGroups,products,type ProductGroup} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";

type Props={initialProductId?:string|null};
type Density="six"|"three";

export default function Storefront({initialProductId=null}:Props){
 const {formatMoney}=useLocaleMoney();
 const initialProduct=initialProductId?getProduct(initialProductId):undefined;
 const [selectedId,setSelectedId]=useState<string|null>(initialProductId);
 const [group,setGroup]=useState<ProductGroup>(initialProduct?.group??"Products");
 const [density,setDensity]=useState<Density>("six");
 const selectedProduct=selectedId?getProduct(selectedId)??null:null;
 const visibleProducts=useMemo(()=>products.filter(product=>product.group===group),[group]);

 const openProduct=useCallback((id:string)=>{
  const product=getProduct(id);
  if(product)setGroup(product.group);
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
   const product=getProduct(id);
   setSelectedId(product?id:null);
   if(product)setGroup(product.group);
  };
  window.addEventListener("popstate",syncFromLocation);
  return()=>window.removeEventListener("popstate",syncFromLocation);
 },[]);

 const densityClass=density==="six"
  ?"grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 xl:gap-x-6 xl:gap-y-14"
  :"grid-cols-1 gap-x-10 gap-y-16 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-14 lg:gap-y-20";
 const imagePadding=density==="six"?"p-3 sm:p-4 md:p-6":"p-8 sm:p-10 lg:p-12";

 return <main className="min-h-screen bg-white pb-24 text-black">
  <header className="sticky top-0 z-40 h-12 bg-white/95 backdrop-blur-md">
   <div className="relative flex h-12 items-center justify-between px-4 sm:px-5">
    <button
     type="button"
     onClick={()=>setDensity(value=>value==="six"?"three":"six")}
     className="grid size-8 place-items-center text-[20px] font-light leading-none"
     aria-label={density==="six"?"Switch to three-column view":"Switch to six-column view"}
     aria-pressed={density==="three"}
    >
     {density==="six"?"+":"−"}
    </button>

    <nav aria-label="Catalog groups" className="absolute left-1/2 flex -translate-x-1/2 items-center gap-5 font-mono text-[10px] uppercase tracking-[.16em] sm:gap-7 sm:text-[11px]">
     {productGroups.map(item=><button
      key={item}
      type="button"
      onClick={()=>setGroup(item)}
      aria-pressed={group===item}
      className={`whitespace-nowrap underline-offset-4 transition-opacity ${group===item?"underline opacity-100":"opacity-35 hover:opacity-70"}`}
     >{item}</button>)}
    </nav>

    <CartDrawer/>
   </div>
  </header>

  <section
   id="catalog"
   aria-label={`${group} catalog`}
   className={`grid px-4 pt-6 sm:px-6 sm:pt-8 lg:px-8 ${densityClass}`}
  >
   {visibleProducts.map(product=>{
    const startingPrice=Math.min(...product.variants.map(variant=>variant.priceUSD));
    return <button
     key={product.id}
     type="button"
     onClick={()=>openProduct(product.id)}
     aria-label={`Open ${product.name}, starting at ${formatMoney(startingPrice)}`}
     className="group flex min-w-0 flex-col items-center bg-transparent text-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black"
    >
     <span className="relative block aspect-square w-full">
      <Image
       src={product.image}
       alt={`${product.name} studio product render`}
       fill
       unoptimized
       sizes={density==="six"?"(max-width: 639px) 50vw, (max-width: 767px) 33vw, (max-width: 1279px) 25vw, 17vw":"(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"}
       className={`object-contain transition-transform duration-500 group-hover:scale-[1.025] ${imagePadding}`}
      />
     </span>
     <span className="mt-1 font-mono text-[10px] uppercase tracking-[.18em] text-black">{product.code}</span>
     <span className="sr-only">{product.name} · {formatMoney(startingPrice)}</span>
    </button>;
   })}
  </section>

  <footer className="fixed inset-x-0 bottom-0 z-30 bg-white/95 px-4 py-4 backdrop-blur-md sm:px-5">
   <div className="flex items-end justify-between gap-4 font-mono text-[9px] uppercase tracking-[.14em] sm:text-[10px]">
    <nav aria-label="Secondary navigation" className="flex flex-wrap gap-x-4 gap-y-2 sm:gap-x-6">
     <Link href="/coas">COAs</Link>
     <Link href="/subscribe-and-save">Panels</Link>
     <Link href="/terms-and-conditions">Terms</Link>
     <Link href="/contact">Contact</Link>
    </nav>
    <Link href="/" className="shrink-0">PURE LABS</Link>
   </div>
  </footer>

  <ProductDrawer product={selectedProduct} open={Boolean(selectedProduct)} onOpenChange={nextOpen=>{if(!nextOpen)closeProduct();}}/>
 </main>;
}
