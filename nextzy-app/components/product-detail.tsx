"use client";

import Image from "next/image";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import * as Accordion from "@radix-ui/react-accordion";
import {useState} from "react";
import {ArrowLeft,ArrowUpRight,ChevronDown,FileText,Minus,Plus,X} from "lucide-react";
import CartDrawer from "@/components/cart-drawer";
import {addCartLine,readCart} from "@/lib/cart";
import {getProduct} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";

const matrix=["Content","Identity","Chromatographic purity","Endotoxins","Sterility","Microbiology","Fentanyl","Closure integrity","Solubility","Residual solvents","TFA","Elemental impurities"];

export default function ProductDetail({id}:{id:string}){
 const found=getProduct(id);
 const {formatMoney}=useLocaleMoney();
 const [size,setSize]=useState(found?.variants[0]?.size??"");
 const [qty,setQty]=useState(1);
 const [coaOpen,setCoaOpen]=useState(false);
 if(!found)return <main className="min-h-screen bg-[#09090b] p-10 text-white"><Link href="/">← Compounds</Link><h1 className="mt-10 text-3xl">Product not found</h1></main>;
 const item=found as NonNullable<typeof found>;
 const variant=item.variants.find(entry=>entry.size===size)??item.variants[0];
 const report=item.reports.find(entry=>entry.size===size);
 const volumeTier=item.volumeTiers.filter(entry=>qty>=entry.units).sort((a,b)=>b.units-a.units)[0];
 const volumeMode=qty>=10;
 const estimatedUnit=volumeTier&&variant.bulkListUSD?variant.bulkListUSD*(1-volumeTier.discountFromBulkList/100):variant.priceUSD;
 const displayedTotal=estimatedUnit*qty;
 function submitSelection(){
  if(volumeMode){
   window.location.assign(`/volume-pricing?product=${encodeURIComponent(item.id)}&size=${encodeURIComponent(size)}`);
   return;
  }
  addCartLine(readCart(),item.id,size,qty);
  window.dispatchEvent(new Event("pure:open-cart"));
 }
 const tierClass=(active:boolean)=>`rounded-lg border px-3 py-3 text-left text-xs transition ${active?"border-violet-400 bg-violet-400/10":"border-white/10 hover:border-white/30"}`;
 return <main className="min-h-screen bg-[#09090b] text-[#fafafa]">
  <header className="flex h-16 items-center justify-between border-b border-white/10 px-5 md:px-10"><Link href="/" className="flex items-center gap-2 text-xs uppercase tracking-widest"><ArrowLeft size={16}/> Compounds</Link><Link href="/" className="text-xl font-extrabold tracking-[-.08em]">PURE.</Link><CartDrawer/></header>
  <section className="mx-auto grid max-w-6xl gap-10 px-5 py-8 md:grid-cols-2 md:gap-16 md:py-16">
   <div className="surface relative flex min-h-[420px] items-center justify-center rounded-xl bg-[#121215] p-8 md:min-h-[620px]"><Image src={item.image} alt={`${item.name} vial illustration`} fill unoptimized className="object-contain p-12"/></div>
   <div className="flex flex-col justify-center">
    <p className="mono text-[10px] tracking-[.22em] text-zinc-500">{item.code} / PURE COLLECTION</p>
    <h1 className="mt-4 text-4xl font-extrabold tracking-[-.06em] md:text-5xl">{item.name}</h1>
    <p className="mt-4 text-sm leading-6 text-zinc-400">{item.description}</p>
    <div className="mt-9 border-y border-white/10 py-6">
     <label htmlFor="size" className="mono text-[10px] uppercase tracking-widest text-zinc-500">Select size</label>
     <div className="mt-3 flex items-center gap-3"><select id="size" value={size} onChange={event=>setSize(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#121215] px-4 py-3 text-sm">{item.variants.map(entry=><option key={entry.size} value={entry.size}>{entry.size}</option>)}</select><span className="mono whitespace-nowrap text-lg">{formatMoney(variant.priceUSD)}</span></div>
     <div className="mt-5 flex items-center justify-between"><span className="mono text-[10px] uppercase tracking-widest text-zinc-500">Quantity</span><div className="flex items-center gap-5"><button type="button" aria-label="Decrease quantity" onClick={()=>setQty(value=>Math.max(1,value-1))}><Minus size={15}/></button><span className="mono">{qty}</span><button type="button" aria-label="Increase quantity" onClick={()=>setQty(value=>Math.min(99,value+1))}><Plus size={15}/></button></div></div>
     <button type="button" onClick={submitSelection} className="mt-6 w-full rounded-lg bg-white py-4 text-xs font-bold uppercase tracking-widest text-black hover:bg-violet-200">{volumeMode?"Open volume-order builder":"Add to bag"} · {formatMoney(displayedTotal)}</button>
     {volumeMode&&<p className="mt-2 text-[10px] leading-5 text-zinc-500">The estimate uses the current volume list. The volume builder confirms the eligible tier and final merchandise total.</p>}
    </div>
    <div className="grid grid-cols-2 gap-2 py-5">
     <button type="button" onClick={()=>setQty(1)} className={tierClass(qty<10)}>1 vial <span className="mono block pt-1 text-zinc-500">{formatMoney(variant.priceUSD)} / unit</span></button>
     <button type="button" onClick={()=>setQty(10)} className={tierClass(qty>=10&&qty<50)}>10+ units <span className="mono block pt-1 text-zinc-500">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.5):"Builder quote"} / unit</span></button>
     <button type="button" onClick={()=>setQty(50)} className={tierClass(qty>=50)}>50+ units <span className="mono block pt-1 text-zinc-500">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.4):"Builder quote"} / unit</span></button>
     <button type="button" onClick={()=>setCoaOpen(true)} className="rounded-lg border border-emerald-400/30 px-3 py-3 text-left text-xs text-emerald-300 hover:bg-emerald-400/5">View supplier COA <FileText size={14} className="ml-1 inline"/></button>
    </div>
    <Accordion.Root type="single" collapsible className="border-t border-white/10">
     <Accordion.Item value="tests"><Accordion.Header><Accordion.Trigger className="group flex w-full items-center justify-between py-4 text-left text-xs uppercase tracking-widest">12-category test matrix <ChevronDown size={15} className="transition group-data-[state=open]:rotate-180"/></Accordion.Trigger></Accordion.Header><Accordion.Content className="pb-4"><div className="grid grid-cols-2 gap-x-5 border-t border-white/10 pt-3">{matrix.map(entry=>{const value=entry==="Chromatographic purity"&&report?.purity?report.purity:"NOT REPORTED";return <div key={entry} className="flex justify-between gap-3 border-b border-white/[.06] py-2"><span className="text-xs text-zinc-400">{entry}</span><span className={`mono text-right text-[9px] ${value==="NOT REPORTED"?"text-zinc-600":"text-emerald-300"}`}>{value}</span></div>;})}</div></Accordion.Content></Accordion.Item>
    </Accordion.Root>
   </div>
  </section>
  <Dialog.Root open={coaOpen} onOpenChange={setCoaOpen}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"/><Dialog.Content className="fixed right-0 top-0 z-50 flex h-dvh w-full max-w-md flex-col border-l border-white/10 bg-[#111115] p-6 shadow-2xl focus:outline-none"><div className="flex items-start justify-between border-b border-white/10 pb-5"><div><p className="mono text-[10px] uppercase tracking-widest text-zinc-500">PURE / DOCUMENTATION</p><Dialog.Title className="mt-1 text-base font-semibold">Supplier reference report</Dialog.Title><Dialog.Description className="mt-1 text-xs text-zinc-500">Selected nominal size: {size}</Dialog.Description></div><Dialog.Close aria-label="Close documentation" className="rounded p-2 hover:bg-white/5"><X/></Dialog.Close></div><div className="overflow-y-auto py-8"><p className="text-xs text-emerald-300">Supplier reference · not inventory-lot linked</p><h2 className="mt-3 text-2xl font-bold">{item.name}</h2>{report?<><p className="mt-3 text-sm leading-6 text-zinc-400">This supplier-published report matches the product name and selected nominal size. It does not establish the contents of PURE inventory or a fulfilled order.</p><dl className="mt-5 space-y-3 text-xs"><div className="flex justify-between gap-4"><dt className="text-zinc-500">Laboratory</dt><dd className="text-right">{report.lab}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Report ID</dt><dd className="mono text-right">{report.reportId}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Report date</dt><dd className="mono">{report.reportDate}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Sample lot</dt><dd className="mono text-right">{report.lot}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Listed supplier</dt><dd className="text-right">{report.supplier}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Report client</dt><dd className="text-right">{report.reportClient}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Reported purity</dt><dd className="mono text-right">{report.purity??"Not indexed"}</dd></div></dl><a href={report.pdfUrl} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-1 text-xs text-violet-300 underline">Open supplier report <ArrowUpRight size={12}/></a></>:<p className="mt-3 text-sm leading-6 text-zinc-400">No supplier report in the current archive matches this exact product and nominal size.</p>}<a href={`/coas?product=${encodeURIComponent(item.id)}&size=${encodeURIComponent(size)}`} className="mt-6 block text-xs text-violet-300">Open the complete report archive ↗</a></div></Dialog.Content></Dialog.Portal></Dialog.Root>
  <footer className="border-t border-white/10 px-5 py-8 text-center text-[10px] text-zinc-500">Laboratory research only. Not for human or animal use.</footer>
 </main>;
}
