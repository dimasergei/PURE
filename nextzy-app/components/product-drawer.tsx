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
 const isCompound=product.group==="Products";
 const volumeTier=isCompound?product.volumeTiers.filter(entry=>qty>=entry.units).sort((a,b)=>b.units-a.units)[0]:undefined;
 const volumeMode=isCompound&&qty>=10;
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

 const tierClass=(active:boolean)=>`px-3 py-3 text-left font-mono text-[10px] uppercase tracking-wider transition-colors ${active?"bg-black text-white":"border border-black/15 text-black hover:bg-black/[.04]"}`;

 return <Dialog.Root open={open} onOpenChange={onOpenChange}>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[1px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"/>
   <Dialog.Content className="fixed inset-y-0 right-0 z-50 w-full overflow-y-auto border-l border-black/10 bg-white text-black focus:outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right sm:max-w-[620px]">
    <div className="sticky top-0 z-20 flex h-12 items-center justify-between bg-white/95 px-4 backdrop-blur sm:px-5">
     <Dialog.Title className="font-mono text-[10px] uppercase tracking-[.16em]">{product.name} · {product.code}</Dialog.Title>
     <Dialog.Close aria-label="Close product details" className="grid size-9 place-items-center text-black/50 transition-opacity hover:opacity-100"><X size={17}/></Dialog.Close>
    </div>

    <div className="px-4 pb-10 sm:px-8">
     <div className="relative aspect-square">
      <Image src={product.image} alt={`${product.name} studio product render`} fill unoptimized className="object-contain p-8 sm:p-12"/>
     </div>

     <div className="pb-8">
      <div className="flex items-start justify-between gap-6">
       <div>
        <p className="font-mono text-[10px] uppercase tracking-[.16em] text-black/45">{product.group}</p>
        <Dialog.Description className="mt-3 max-w-md text-sm leading-6 text-black/65">{product.description}</Dialog.Description>
       </div>
       <p className="shrink-0 font-mono text-[12px]">{formatMoney(variant.priceUSD)}</p>
      </div>

      <section className="mt-8 border-t border-black/10 pt-6" aria-labelledby={`size-${productId}`}>
       <div className="flex items-center justify-between gap-4">
        <h2 id={`size-${productId}`} className="font-mono text-[10px] uppercase tracking-[.16em] text-black/45">{isCompound?"Size":"Specification"}</h2>
        <span className="font-mono text-[10px] uppercase tracking-[.14em]">{activeSize}</span>
       </div>
       {product.variants.length>1&&<div className="mt-3 grid grid-cols-2 gap-2">{product.variants.map(entry=><button key={entry.size} type="button" aria-pressed={entry.size===activeSize} onClick={()=>setSize(entry.size)} className={`px-4 py-3 text-left font-mono text-[11px] uppercase tracking-wider transition-colors ${entry.size===activeSize?"bg-black text-white":"border border-black/15 text-black hover:bg-black/[.04]"}`}>{entry.size}<span className="mt-1 block text-[9px] opacity-55">{formatMoney(entry.priceUSD)}</span></button>)}</div>}
      </section>

      <section className="mt-6 border-t border-black/10 pt-6" aria-labelledby={`quantity-${productId}`}>
       <div className="flex items-center justify-between gap-4">
        <h2 id={`quantity-${productId}`} className="font-mono text-[10px] uppercase tracking-[.16em] text-black/45">Quantity</h2>
        <div className="flex items-center border border-black/15">
         <button type="button" aria-label="Decrease quantity" onClick={()=>setQty(value=>Math.max(1,value-1))} className="grid size-10 place-items-center text-black/55 transition-opacity hover:text-black"><Minus size={13}/></button>
         <span className="min-w-10 text-center font-mono text-[11px]">{qty}</span>
         <button type="button" aria-label="Increase quantity" onClick={()=>setQty(value=>Math.min(99,value+1))} className="grid size-10 place-items-center text-black/55 transition-opacity hover:text-black"><Plus size={13}/></button>
        </div>
       </div>

       {isCompound&&<div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" onClick={()=>setQty(1)} className={tierClass(qty<10)}>1 vial<span className="mt-1 block text-[9px] opacity-60">{formatMoney(variant.priceUSD)} / unit</span></button>
        <button type="button" onClick={()=>setQty(10)} className={tierClass(qty>=10&&qty<50)}>10+ units<span className="mt-1 block text-[9px] opacity-60">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.5):"Builder quote"}</span></button>
        <button type="button" onClick={()=>setQty(50)} className={tierClass(qty>=50)}>50+ units<span className="mt-1 block text-[9px] opacity-60">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.4):"Builder quote"}</span></button>
       </div>}

       <button type="button" onClick={submitSelection} className="mt-4 w-full bg-black px-5 py-4 font-mono text-[11px] font-semibold uppercase tracking-[.16em] text-white transition-opacity hover:opacity-80">{volumeMode?"Open volume-order builder":"Add to bag"} · {formatMoney(displayedTotal)}</button>
       {volumeMode&&<p className="mt-3 text-[10px] leading-5 text-black/45">The volume builder confirms the eligible tier and final merchandise total.</p>}
      </section>

      {isCompound&&<Accordion.Root type="multiple" className="mt-8 border-t border-black/10">
       <Accordion.Item value="coa" className="border-b border-black/10">
        <Accordion.Header>
         <Accordion.Trigger className="group flex w-full items-center justify-between gap-4 py-5 text-left font-mono text-[10px] uppercase tracking-[.16em]">
          <span>Supplier COA</span>
          <span className="flex items-center gap-3 text-black/45">{report?"Available":"No exact-size match"}<ChevronDown size={14} className="transition-transform duration-300 group-data-[state=open]:rotate-180"/></span>
         </Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Content className="overflow-hidden pb-6 data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
         {report?<>
          <p className="text-[11px] leading-5 text-black/50">Supplier reference only. The report describes the submitted sample and is not linked to PURE inventory or a fulfilled order.</p>
          <dl className="mt-5 space-y-3 text-[11px]">
           <div className="flex justify-between gap-5"><dt className="text-black/40">Laboratory</dt><dd className="text-right">{report.lab}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-black/40">Report ID</dt><dd className="text-right font-mono">{report.reportId}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-black/40">Report date</dt><dd className="font-mono">{report.reportDate}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-black/40">Sample lot</dt><dd className="max-w-[65%] text-right font-mono">{report.lot}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-black/40">Listed supplier</dt><dd className="max-w-[65%] text-right">{report.supplier}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-black/40">Report client</dt><dd className="max-w-[65%] text-right">{report.reportClient}</dd></div>
           <div className="flex justify-between gap-5"><dt className="text-black/40">Reported purity</dt><dd className="text-right font-mono">{report.purity??"Not indexed"}</dd></div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-5 font-mono text-[10px] uppercase tracking-[.14em]"><a href={report.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 border-b border-black pb-1">Open supplier report <ArrowUpRight size={11}/></a><a href={`/coas?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(activeSize)}`} className="inline-flex items-center gap-1 border-b border-black pb-1">Full archive <ArrowUpRight size={11}/></a></div>
         </>:<><p className="text-[11px] leading-5 text-black/50">No supplier report in the current archive matches this product and nominal size.</p><a href={`/coas?product=${encodeURIComponent(productId)}&size=${encodeURIComponent(activeSize)}`} className="mt-4 inline-flex items-center gap-1 border-b border-black pb-1 font-mono text-[10px] uppercase tracking-[.14em]">Search the archive <ArrowUpRight size={11}/></a></>}
        </Accordion.Content>
       </Accordion.Item>

       <Accordion.Item value="matrix" className="border-b border-black/10">
        <Accordion.Header>
         <Accordion.Trigger className="group flex w-full items-center justify-between py-5 text-left font-mono text-[10px] uppercase tracking-[.16em]"><span>12-category test matrix</span><ChevronDown size={14} className="text-black/45 transition-transform duration-300 group-data-[state=open]:rotate-180"/></Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Content className="overflow-hidden pb-6 data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
         <div className="grid grid-cols-1 sm:grid-cols-2">{matrix.map(entry=>{const value=entry==="Chromatographic purity"&&report?.purity?report.purity:"NOT REPORTED";return <div key={entry} className="flex justify-between gap-4 border-t border-black/10 py-3 sm:odd:pr-4 sm:even:pl-4"><span className="text-[11px] text-black/45">{entry}</span><span className={`text-right font-mono text-[9px] ${value==="NOT REPORTED"?"text-black/30":"text-black"}`}>{value}</span></div>;})}</div>
        </Accordion.Content>
       </Accordion.Item>
      </Accordion.Root>}

      <p className="mt-8 font-mono text-[9px] uppercase leading-5 tracking-[.14em] text-black/35">{isCompound?"Laboratory research only. Not for human or animal use.":"Product specifications are shown as listed in the catalog."}</p>
     </div>
    </div>
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
