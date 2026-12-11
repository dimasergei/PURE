"use client";
import Image from "next/image";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import CartDrawer from "@/components/cart-drawer";
import * as Accordion from "@radix-ui/react-accordion";
import {useState} from "react";
import {ArrowLeft,ChevronDown,FileText,Minus,Plus,X} from "lucide-react";
import {getProduct} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";
const matrix=["Content","Identity","Chromatographic purity","Endotoxins","Sterility","Microbiology","Fentanyl","Closure integrity","Solubility","Residual solvents","TFA","Elemental impurities"];
type CartLine={key:string;id:string;name:string;size:string;price:number;qty:number};
export default function ProductDetail({id}:{id:string}){
 const product=getProduct(id);
 const {formatMoney}=useLocaleMoney();
 const [size,setSize]=useState(product?.variants[0]?.size??"");
 const [qty,setQty]=useState(1);
 const [drawer,setDrawer]=useState<"coa"|null>(null);
 if(!product)return <main className="min-h-screen bg-[#09090b] p-10 text-white"><Link href="/">← Compounds</Link><h1>Product not found</h1></main>;
 const item=product as NonNullable<typeof product>;
 const variant=item.variants.find(x=>x.size===size)??item.variants[0];
 const report=item.reports.find(x=>x.size===size);
 const tier=item.volumeTiers.filter(x=>qty>=x.units).sort((a,b)=>b.units-a.units)[0];
 const unitPrice=tier&&variant.bulkListUSD?variant.bulkListUSD*(1-tier.discountFromBulkList/100):variant.priceUSD;
 const total=unitPrice*qty;
 function addToCart(){
  try{
   const existing:CartLine[]=JSON.parse(localStorage.getItem("pp-cart")||"[]");
   const key=item.id+":"+size;
   const found=existing.find(x=>x.key===key);
   const next=found?existing.map(x=>x.key===key?{...x,qty:Math.min(100,x.qty+qty)}:x):[...existing,{key,id:item.id,name:item.name,size,price:variant.priceUSD,qty}];
   localStorage.setItem("pp-cart",JSON.stringify(next));
   window.dispatchEvent(new Event("pure:open-cart"));
  }catch{window.dispatchEvent(new Event("pure:open-cart"));}
 }
 return <main className="min-h-screen bg-[#09090b] text-[#fafafa]">
 <header className="flex h-16 items-center justify-between border-b border-white/10 px-5 md:px-10"><Link href="/" className="flex items-center gap-2 text-xs uppercase tracking-widest"><ArrowLeft size={16}/> Compounds</Link><Link href="/" className="text-xl font-extrabold tracking-[-.08em]">PURE.</Link><CartDrawer/></header>
 <section className="mx-auto grid max-w-6xl gap-10 px-5 py-8 md:grid-cols-2 md:gap-16 md:py-16">
  <div className="surface relative flex min-h-[420px] items-center justify-center rounded-xl bg-[#121215] p-8 md:min-h-[620px]"><Image src={item.image} alt={item.name+" vial"} fill unoptimized className="object-contain p-12"/></div>
  <div className="flex flex-col justify-center">
   <p className="mono text-[10px] tracking-[.22em] text-zinc-500">{item.code} / PURE COLLECTION</p><h1 className="mt-4 text-4xl font-extrabold tracking-[-.06em] md:text-5xl">{item.name}</h1><p className="mt-4 text-sm leading-6 text-zinc-400">{item.description}</p>
   <div className="mt-9 border-y border-white/10 py-6">
    <label htmlFor="size" className="mono text-[10px] uppercase tracking-widest text-zinc-500">Select size</label>
    <div className="mt-3 flex items-center gap-3"><select id="size" value={size} onChange={e=>setSize(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#121215] px-4 py-3 text-sm">{item.variants.map(v=><option key={v.size} value={v.size}>{v.size}</option>)}</select><span className="mono whitespace-nowrap text-lg">{formatMoney(variant.priceUSD)}</span></div>
    <div className="mt-5 flex items-center justify-between"><span className="mono text-[10px] uppercase tracking-widest text-zinc-500">Quantity</span><div className="flex items-center gap-5"><button aria-label="Decrease quantity" onClick={()=>setQty(n=>Math.max(1,n-1))}><Minus size={15}/></button><span className="mono">{qty}</span><button aria-label="Increase quantity" onClick={()=>setQty(n=>Math.min(99,n+1))}><Plus size={15}/></button></div></div>
    <button onClick={addToCart} className="mt-6 w-full rounded-lg bg-white py-4 text-xs font-bold uppercase tracking-widest text-black">Add to bag · {formatMoney(total)}</button>
   </div>
   <div className="grid grid-cols-2 gap-2 py-5">
    <button onClick={()=>setQty(1)} className="rounded-lg border border-white/10 px-3 py-3 text-left text-xs">1 vial <span className="mono block pt-1 text-zinc-500">{formatMoney(variant.priceUSD)} / unit</span></button>
    <button onClick={()=>setQty(10)} className="rounded-lg border border-white/10 px-3 py-3 text-left text-xs">10+ units <span className="mono block pt-1 text-zinc-500">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.5):"Bulk quote"} / unit</span></button>
    <button onClick={()=>setQty(50)} className="rounded-lg border border-white/10 px-3 py-3 text-left text-xs">50+ units <span className="mono block pt-1 text-zinc-500">{variant.bulkListUSD?formatMoney(variant.bulkListUSD*.4):"Bulk quote"} / unit</span></button>
    <button onClick={()=>setDrawer("coa")} className="rounded-lg border border-emerald-400/30 px-3 py-3 text-left text-xs text-emerald-300">View supplier COA <FileText size={14} className="ml-1 inline"/></button>
   </div>
   <Accordion.Root type="single" collapsible className="border-t border-white/10">
    <Accordion.Item value="tests">
     <Accordion.Header><Accordion.Trigger className="flex w-full items-center justify-between py-4 text-left text-xs uppercase tracking-widest">Test-category reference <ChevronDown size={15}/></Accordion.Trigger></Accordion.Header>
     <Accordion.Content className="pb-4"><div className="grid grid-cols-2 gap-x-5 border-t border-white/10 pt-3">{matrix.map((entry,i)=><div key={entry} className="flex justify-between gap-3 border-b border-white/[.06] py-2"><span className="text-xs text-zinc-400">{entry}</span><span className="mono text-[9px] text-zinc-600">NOT REPORTED</span></div>)}</div></Accordion.Content>
    </Accordion.Item>
   </Accordion.Root>
  </div>
 </section>
 <Dialog.Root open={drawer!==null} onOpenChange={open=>{if(!open)setDrawer(null);}}>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70"/>
   <Dialog.Content className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#111115] p-6 shadow-2xl">
    <div className="flex items-center justify-between border-b border-white/10 pb-5"><div><p className="mono text-[10px] uppercase tracking-widest text-zinc-500">PURE / {drawer==="coa"?"DOCUMENTATION":"BAG"}</p><Dialog.Title className="mt-1 text-base font-semibold">{drawer==="coa"?"Supplier reference report":"Your bag"}</Dialog.Title></div><Dialog.Close aria-label="Close drawer" className="rounded p-2 hover:bg-white/5"><X/></Dialog.Close></div>
    {drawer==="coa"?<div className="overflow-y-auto py-8"><p className="text-xs text-emerald-300">Supplier reference · not lot-linked</p><h2 className="mt-3 text-2xl font-bold">{item.name}</h2>{report?<><p className="mt-3 text-sm leading-6 text-zinc-400">This supplier-published report matches the selected nominal size. It is not linked to PURE inventory or a fulfilled order. The report client and listed supplier are shown separately.</p><dl className="mt-5 space-y-3 text-xs"><div className="flex justify-between gap-4"><dt className="text-zinc-500">Laboratory</dt><dd className="text-right">{report.lab}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Report ID</dt><dd className="mono">{report.reportId}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Report date</dt><dd className="mono">{report.reportDate}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Sample lot</dt><dd className="mono text-right">{report.lot}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Listed supplier</dt><dd className="text-right">{report.supplier}</dd></div><div className="flex justify-between gap-4"><dt className="text-zinc-500">Report client</dt><dd className="text-right">{report.reportClient}</dd></div></dl><a href={report.pdfUrl} target="_blank" rel="noreferrer" className="mt-6 inline-block text-xs text-violet-300 underline">Open supplier report ↗</a></>:<p className="mt-3 text-sm text-zinc-400">No supplier report is matched to this selected size.</p>}<Link href="https://getpurelabs.com/#coas" className="mt-6 block text-xs text-violet-300">Open report archive ↗</Link></div>:<div className="flex flex-1 flex-col justify-between py-6"><div><p className="font-semibold">{item.name}</p><p className="mono mt-1 text-[10px] text-zinc-500">{item.code} · {size} · QTY {qty}</p><p className="mono mt-2">{formatMoney(total)}</p></div><div className="border-t border-white/10 pt-5"><div className="mb-3 flex justify-between text-sm"><span className="text-zinc-400">Subtotal</span><span className="mono">{formatMoney(total)}</span></div><p className="mb-4 text-[10px] leading-5 text-zinc-500">Shipping, tax and payment options are calculated by the existing PURE checkout.</p><a href="/cart" className="block rounded-lg bg-white py-4 text-center text-xs font-bold uppercase tracking-widest text-black">Continue to checkout</a></div></div>}
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>
 <footer className="border-t border-white/10 px-5 py-8 text-center text-[10px] text-zinc-500">Laboratory research only. Not for human or animal use.</footer></main>;
}
