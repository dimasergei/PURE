"use client";

import Image from "next/image";
import {useEffect,useState} from "react";
import {ArrowUpRight,ChevronLeft,ChevronRight,ShoppingBag,X} from "lucide-react";
import {addCartLine,cartCount,readCart} from "@/lib/cart";
import type {Product} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";

const matrix=["Content","Identity","Chromatographic purity","Endotoxins","Sterility","Microbiology","Fentanyl","Closure integrity","Solubility","Residual solvents","TFA","Elemental impurities"];
const views=[
 {scale:1,rotate:0,x:0},
 {scale:1.08,rotate:-1.5,x:-5},
 {scale:1.14,rotate:0,x:0},
 {scale:.98,rotate:1.5,x:5}
];

type PanelMode="closed"|"sizes"|"information"|"matrix";
type Props={
 product:Product|null;
 open:boolean;
 onOpenChange:(open:boolean)=>void;
};

export default function ProductDrawer({product,open,onOpenChange}:Props){
 const {formatMoney}=useLocaleMoney();
 const [activeSize,setActiveSize]=useState("");
 const [viewIndex,setViewIndex]=useState(0);
 const [panel,setPanel]=useState<PanelMode>("closed");
 const [bagCount,setBagCount]=useState(0);

 useEffect(()=>{
  setActiveSize(product?.variants[0]?.size??"");
  setViewIndex(0);
  setPanel("closed");
 },[product?.id]);

 useEffect(()=>{
  const refresh=()=>setBagCount(cartCount(readCart()));
  refresh();
  window.addEventListener("storage",refresh);
  window.addEventListener("pure:cart-change",refresh);
  return()=>{
   window.removeEventListener("storage",refresh);
   window.removeEventListener("pure:cart-change",refresh);
  };
 },[]);

 useEffect(()=>{
  if(!open||!product)return;
  const previousOverflow=document.body.style.overflow;
  document.body.style.overflow="hidden";
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==="ArrowLeft")setViewIndex(index=>(index+views.length-1)%views.length);
   if(event.key==="ArrowRight")setViewIndex(index=>(index+1)%views.length);
   if(event.key==="Escape"){
    if(panel!=="closed")setPanel("closed");
    else onOpenChange(false);
   }
  };
  window.addEventListener("keydown",onKey);
  return()=>{
   document.body.style.overflow=previousOverflow;
   window.removeEventListener("keydown",onKey);
  };
 },[open,product,panel,onOpenChange]);

 if(!open||!product)return null;

 const productId=product.id;
 const size=activeSize||product.variants[0].size;
 const variant=product.variants.find(entry=>entry.size===size)??product.variants[0];
 const report=product.reports.find(entry=>entry.size===size);
 const isCompound=product.group==="Products";
 const view=views[viewIndex];
 const imageHeight=panel==="closed"
  ?"h-[44vh] min-h-[250px] max-h-[430px]"
  :"h-[34vh] min-h-[215px] max-h-[340px]";

 function moveView(direction:-1|1){
  setViewIndex(index=>(index+direction+views.length)%views.length);
 }

 function addVariant(nextSize:string){
  setActiveSize(nextSize);
  addCartLine(readCart(),productId,nextSize,1);
  setPanel("closed");
 }

 function openBag(){
  onOpenChange(false);
  window.setTimeout(()=>window.dispatchEvent(new Event("pure:open-cart")),0);
 }

 return <div role="dialog" aria-modal="true" aria-labelledby={`viewer-title-${productId}`} className="fixed inset-0 z-[45] overflow-y-auto bg-white text-black">
  <h2 id={`viewer-title-${productId}`} className="sr-only">{product.name}</h2>
  <p className="sr-only">Full-screen product viewer with image navigation, size selection, information and cart controls.</p>

  <header className="fixed inset-x-0 top-0 z-20 flex h-12 items-center justify-between bg-white/95 px-4 backdrop-blur-sm sm:px-5">
   <button type="button" onClick={()=>onOpenChange(false)} aria-label="Back to catalog" className="grid size-8 place-items-center text-black"><ChevronLeft size={19} strokeWidth={1.8}/></button>
   <button type="button" onClick={openBag} aria-label={`Open bag, ${bagCount} item${bagCount===1?"":"s"}`} className="inline-flex h-12 items-center gap-1.5 font-mono text-[11px] tracking-[.08em] text-black">
    <span>{bagCount}</span><ShoppingBag size={16} strokeWidth={1.65}/>
   </button>
  </header>

  <section className="relative flex min-h-dvh flex-col items-center justify-center px-4 pb-8 pt-12">
   <button type="button" onClick={()=>moveView(-1)} aria-label="Previous product image" className="absolute left-3 top-[34%] z-10 grid size-11 place-items-center sm:left-[22%] sm:top-[39%]"><ChevronLeft size={24} strokeWidth={1.8}/></button>

   <div className={`relative w-[min(76vw,470px)] transition-[height] duration-300 ease-out ${imageHeight}`}>
    <Image
     src={product.image}
     alt={`${product.name} studio product render, view ${viewIndex+1}`}
     fill
     unoptimized
     priority
     sizes="(max-width: 639px) 76vw, 470px"
     className="object-contain p-7 transition-transform duration-500 ease-out sm:p-10"
     style={{transform:`translateX(${view.x}px) rotate(${view.rotate}deg) scale(${view.scale})`}}
    />
   </div>

   <button type="button" onClick={()=>moveView(1)} aria-label="Next product image" className="absolute right-3 top-[34%] z-10 grid size-11 place-items-center sm:right-[22%] sm:top-[39%]"><ChevronRight size={24} strokeWidth={1.8}/></button>

   <div className="flex min-h-[210px] w-full flex-col items-center pt-2 text-center">
    <div className="mb-3 flex items-center justify-center gap-1.5" aria-label={`Image ${viewIndex+1} of ${views.length}`}>
     {views.map((_,index)=><button key={index} type="button" onClick={()=>setViewIndex(index)} aria-label={`Show product image ${index+1}`} aria-pressed={index===viewIndex} className={`size-1 rounded-full transition-opacity ${index===viewIndex?"bg-black":"bg-black/20"}`}/>) }
    </div>

    {panel==="closed"?<>
     <p className="font-mono text-[12px] font-semibold uppercase tracking-[.06em]">{product.code}</p>
     <p className="mt-5 font-mono text-[13px] font-semibold">{formatMoney(variant.priceUSD)}</p>
     <button type="button" onClick={()=>setPanel("sizes")} aria-label={`Choose ${product.name} option`} className="mt-4 grid size-9 place-items-center text-[25px] font-light leading-none">+</button>
    </>:<div className="w-[min(94vw,520px)] font-mono uppercase">
     <div className="grid grid-cols-[1fr_auto_1fr] items-center text-[12px] font-semibold tracking-[.05em]">
      {panel==="sizes"?<button type="button" onClick={()=>setPanel("information")} aria-label="Show product information" className="justify-self-start px-2 text-[20px] font-normal">?</button>:<button type="button" onClick={()=>setPanel(panel==="matrix"?"information":"sizes")} aria-label="Go back" className="grid size-8 place-items-center justify-self-start"><ChevronLeft size={17}/></button>}
      <p>{panel==="sizes"?"Select size":panel==="information"?"Information":"Test matrix"}</p>
      <button type="button" onClick={()=>setPanel("closed")} aria-label="Close product options" className="grid size-8 place-items-center justify-self-end"><X size={17}/></button>
     </div>

     {panel!=="matrix"&&<p className="mt-5 text-[13px] font-semibold">{formatMoney(variant.priceUSD)}</p>}

     {panel==="sizes"&&<>
      {product.variants.length===1?<button type="button" onClick={()=>addVariant(product.variants[0].size)} className="mx-auto mt-7 block px-5 py-2 text-[12px] font-semibold tracking-[.08em] underline underline-offset-4">Add to bag</button>:<div className="mx-auto mt-7 flex max-w-[420px] items-center justify-around gap-8 px-4">{product.variants.map(entry=><button key={entry.size} type="button" onClick={()=>addVariant(entry.size)} className={`min-w-16 px-2 py-2 text-[12px] font-semibold tracking-[.06em] underline-offset-4 ${entry.size===size?"underline":""}`}>{entry.size}</button>)}</div>}
      <button type="button" onClick={()=>setPanel("information")} className="mt-6 text-[11px] font-semibold tracking-[.06em] underline-offset-4 hover:underline">Information</button>
     </>}

     {panel==="information"&&<div className="mx-auto mt-7 max-w-[500px] px-4 text-[10px] font-medium leading-5 tracking-[.07em]">
      <p>{product.description}</p>
      {product.spec&&product.spec!==product.description&&<p className="mt-1 text-black/55">{product.spec}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[9px] tracking-[.1em]">
       {isCompound&&<a href={`/volume-pricing?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(size)}`} className="border-b border-black pb-0.5">Volume pricing</a>}
       {report?<a href={report.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 border-b border-black pb-0.5">Supplier COA <ArrowUpRight size={10}/></a>:isCompound?<a href={`/coas?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(size)}`} className="border-b border-black pb-0.5">COA archive</a>:null}
       {isCompound&&<button type="button" onClick={()=>setPanel("matrix")} className="border-b border-black pb-0.5">Test matrix</button>}
      </div>
      <p className="mt-5 text-[8px] leading-4 tracking-[.08em] text-black/40">{isCompound?"Laboratory research only. Not for human or animal use.":"Product specifications are shown as listed in the catalog."}</p>
     </div>}

     {panel==="matrix"&&<div className="mx-auto mt-5 grid max-h-[28vh] max-w-[500px] grid-cols-1 overflow-y-auto px-4 text-left sm:grid-cols-2">{matrix.map(entry=>{const value=entry==="Chromatographic purity"&&report?.purity?report.purity:"NOT REPORTED";return <div key={entry} className="flex justify-between gap-3 border-t border-black/10 py-2.5 text-[9px] tracking-[.04em] sm:odd:pr-4 sm:even:pl-4"><span className="text-black/55">{entry}</span><span className={value==="NOT REPORTED"?"text-black/25":"text-black"}>{value}</span></div>;})}</div>}
    </div>}
   </div>
  </section>
 </div>;
}
