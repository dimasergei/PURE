"use client";

import Image from "next/image";
import * as Accordion from "@radix-ui/react-accordion";
import * as Dialog from "@radix-ui/react-dialog";
import {useEffect,useState} from "react";
import {ArrowUpRight,ChevronDown,Minus,Plus,X} from "lucide-react";
import {addCartLine,readCart} from "@/lib/cart";
import type {Product} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";

const matrix=["Content","Identity","Chromatographic purity","Endotoxins","Sterility","Microbiology","Fentanyl","Closure integrity","Solubility","Residual solvents","TFA","Elemental impurities"];

type Props={
 product:Product|null;
 open:boolean;
 onOpenChange:(open:boolean)=>void;
};

export default function ProductDrawer({product,open,onOpenChange}:Props){
 const {formatMoney}=useLocaleMoney();
 const [size,setSize]=useState("");
 const [qty,setQty]=useState(1);

 useEffect(()=>{
  setSize(product?.variants[0]?.size??"");
  setQty(1);
 },[product?.id]);

 if(!product)return null;

 const productId=product.id;
 const activeSize=size||product.variants[0].size;
 const variant=product.variants.find(entry=>entry.size===activeSize)??product.variants[0];
 const report=product.reports.find(entry=>entry.size===activeSize);
 const volumeTier=product.volumeTiers.filter(entry=>qty>=entry.units).sort((a,b)=>b.units-a.units)[0];
 const volumeMode=qty>=10;
 const estimatedUnit=volumeTier&&variant.bulkListUSD
  ?variant.bulkListUSD*(1-volumeTier.discountFromBulkList/100)
  :variant.priceUSD;
 const displayedTotal=estimatedUnit*qty;

 function submitSelection(){
  if(volumeMode){
   window.location.assign(`/volume-pricing?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(activeSize)}`);
   return;
  }
  addCartLine(readCart(),productId,activeSize,qty);
  onOpenChange(false);
  window.setTimeout(()=>window.dispatchEvent(new Event("pure:open-cart")),0);
 }

 const tierClass=(active:boolean)=>`border px-4 py-3 text-left font-mono text-[10px] uppercase tracking-wider transition-colors ${active?"border-white/40 bg-white/[.05] text-white":"border-white/[.08] text-zinc-500 hover:border-white/20 hover:text-zinc-300"}`;

 return <Dialog.Root open={open} onOpenChange={onOpenChange}>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"/>
   <Dialog.Content className="fixed inset-y-0 right-0 z-50 w-full overflow-y-auto border-l border-white/[.06] bg-[#09090B] text-[#FAFAFA] shadow-2xl focus:outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right sm:max-w-[620px]">
    <div className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-white/[.06] bg-[#09090B]/95 px-4 backdrop-blur sm:px-5">
     <Dialog.Title className="font-mono text-[11px] uppercase tracking-wider">{product.name} · {product.code}</Dialog.Title>
     <Dialog.Close aria-label="Close product details" className="grid size-9 place-items-center text-zinc-400 transition-colors hover:text-white"><X size={17}/></Dialog.Close>
    </div>

    <div className="p-4 sm:p-6">
     <div className="relative aspect-square overflow-hidden border border-white/[.06] bg-[#09090B]">
      <Image src={product.image} alt={`${product.name} vial illustration`} fill unoptimized className="object-contain p-10 sm:p-14"/>
     </div>

     <div className="py-8">
      <Dialog.Description className="text-sm leading-6 text-zinc-400">{product.description}</Dialog.Description>

      <section className="mt-8 border-t border-white/[.06] pt-6" aria-labelledby={`size-${productId}`}>
       <div className="flex items-center justify-between gap-4">
        <h2 id={`size-${productId}`} className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">Size</h2>
        <span className="font-mono text-[11px] uppercase tracking-wider">{formatMoney(variant.priceUSD)}</span>
       </div>
       <div className="mt-3 grid grid-cols-2 gap-2">{product.variants.map(entry=><button key={entry.size} type="button" aria-pressed={entry.size===activeSize} onClick={()=>setSize(entry.size)} className={`border px-4 py-3 text-left font-mono text-[11px] uppercase tracking-wider transition-colors ${entry.size===activeSize?"border-white bg-white text-black":"border-white/[.08] text-zinc-400 hover:border-white/25 hover:text-white"}`}>{entry.size}<span className="mt-1 block text-[9px] opacity-65">{formatMoney(entry.priceUSD)}</span></button>)}</div>
      </section>

      <section className="mt-6 border-t border-white/[.06] pt-6" aria-labelledby={`quantity-${productId}`}>
       <div className="flex items-center justify-between gap-4">
        <h2 id={`quantity-${productId}`} className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">Quantity</h2>
        <div className="flex items-center border border-white/[.08]">
         <button type="button" aria-label="Decrease quantity" onClick={()=>setQty(value=>Math.max(1,value-1))} className="grid size-10 place-items-center text-zinc-400 transition-colors hover:text-white"><Minus size={13}/></button>
         <span className="min-w-10 text-center font-mono text-[11px]">{qty}</span>
         <button type="button" aria-label="Increase quantity" onClick={()=>setQty(value=>Math.min(99,value+1))} className="grid size-10 place-items-center text-zinc-400 transition-colors hover:text-white"><Plus size={13}/></button>
        </div>
       </div>

       <div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" onClick={()=>setQty(1)} className={tierClass(qty<10)}>1 vial<span className="mt-1 block text-[9px] opacity-70">{formatMoney(variant.priceUSD)} / unit</span></button>
        <button type="button" onClick={()=>setQty(10)} className={tierClass(qty>=10&&qty<50)}>10+ units<span className="mt-1 block text-[9px] opacity-70">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.5):"Builder quote"}</span></button>
        <button type="button" onClick={()=>setQty(50)} className={tierClass(qty>=50)}>50+ units<span className="mt-1 block text-[9px] opacity-70">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.4):"Builder quote"}</span></button>
       </div>

       <button type="button" onClick={submitSelection} className="mt-4 w-full bg-white px-5 py-4 font-mono text-[11px] font-semibold uppercase tracking-wider text-black transition-colors hover:bg-zinc-200">{volumeMode?"Open volume-order builder":"Add to bag"} · {formatMoney(displayedTotal)}</button>
       {volumeMode&&<p className="mt-3 text-[10px] leading-5 text-zinc-600">The volume builder confirms the eligible tier and final merchandise total.</p>}
      </section>

      <Accordion.Root type="multiple" className="mt-8 border-t border-white/[.06]">
       <Accordion.Item value="coa" className="border-b border-white/[.06]">
        <Accordion.Header>
         <Accordion.Trigger className="group flex w-full items-center justify-between gap-4 py-5 text-left font-mono text-[10px] uppercase tracking-wider">
          <span>Supplier COA</span>
          <span className="flex items-center gap-3 text-zinc-500">{report?"Available":"No exact-size match"}<ChevronDown size={14} className="transition-transform duration-300 group-data-[state=open]:rotate-180"/></span>
         </Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Content className="overflow-hidden pb-6 data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
         {report?<>
          <p className="text-[11px] leading-5 text-zinc-500">Supplier reference only. The report describes the submitted sample and is not linked to PURE inventory or a fulfilled order.</p>
          <dl className="mt-5 space-y-3 text-[11px]">
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Laboratory</dt><dd className="text-right">{report.lab}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Report ID</dt><dd className="text-right font-mono">{report.reportId}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Report date</dt><dd className="font-mono">{report.reportDate}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Sample lot</dt><dd className="max-w-[65%] text-right font-mono">{report.lot}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Listed supplier</dt><dd className="max-w-[65%] text-right">{report.supplier}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Report client</dt><dd className="max-w-[65%] text-right">{report.reportClient}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-zinc-600">Reported purity</dt><dd className="text-right font-mono">{report.purity??"Not indexed"}</dd></div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-5 font-mono text-[10px] uppercase tracking-wider"><a href={report.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 border-b border-zinc-500 pb-1 text-zinc-300 hover:text-white">Open supplier report <ArrowUpRight size={11}/></a><a href={`/coas?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(activeSize)}`} className="inline-flex items-center gap-1 border-b border-zinc-500 pb-1 text-zinc-300 hover:text-white">Full archive <ArrowUpRight size={11}/></a></div>
         </>:<><p className="text-[11px] leading-5 text-zinc-500">No supplier report in the current archive matches this product and nominal size.</p><a href={`/coas?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(activeSize)}`} className="mt-4 inline-flex items-center gap-1 border-b border-zinc-500 pb-1 font-mono text-[10px] uppercase tracking-wider text-zinc-300 hover:text-white">Search the archive <ArrowUpRight size={11}/></a></>}
        </Accordion.Content>
       </Accordion.Item>

       <Accordion.Item value="matrix" className="border-b border-white/[.06]">
        <Accordion.Header>
         <Accordion.Trigger className="group flex w-full items-center justify-between py-5 text-left font-mono text-[10px] uppercase tracking-wider"><span>12-category test matrix</span><ChevronDown size={14} className="text-zinc-500 transition-transform duration-300 group-data-[state=open]:rotate-180"/></Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Content className="overflow-hidden pb-6 data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
         <div className="grid grid-cols-1 sm:grid-cols-2">{matrix.map(entry=>{const value=entry==="Chromatographic purity"&&report?.purity?report.purity:"NOT REPORTED";return <div key={entry} className="flex justify-between gap-4 border-t border-white/[.06] py-3 sm:odd:pr-4 sm:even:pl-4"><span className="text-[11px] text-zinc-500">{entry}</span><span className={`text-right font-mono text-[9px] ${value==="NOT REPORTED"?"text-zinc-700":"text-zinc-200"}`}>{value}</span></div>;})}</div>
        </Accordion.Content>
       </Accordion.Item>
      </Accordion.Root>

      <p className="mt-8 font-mono text-[9px] uppercase leading-5 tracking-wider text-zinc-700">Laboratory research only. Not for human or animal use.</p>
     </div>
    </div>
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
