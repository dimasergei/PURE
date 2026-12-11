"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Menu, ShoppingBag, X, FileText } from "lucide-react";
import { products } from "@/lib/products";

type CartLine = { id:string; size:string; qty:number };
const usd = (n:number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n);

export default function Storefront() {
  const [cart,setCart] = useState<CartLine[]>([]);
  const [cartOpen,setCartOpen] = useState(false);
  const [selected,setSelected] = useState<Record<string,string>>({});
  const [notice,setNotice] = useState("");
  const lines = useMemo(()=>cart.map(line=>{
    const product=products.find(p=>p.id===line.id)!;
    const variant=product.variants.find(v=>v.size===line.size)!;
    return {...line,product,variant,total:variant.priceUSD*line.qty};
  }),[cart]);
  const subtotal=lines.reduce((sum,line)=>sum+line.total,0);
  function add(id:string,size:string) {
    setCart(current=>{const found=current.find(x=>x.id===id&&x.size===size);return found?current.map(x=>x===found?{...x,qty:x.qty+1}:x):[...current,{id,size,qty:1}];});
    setNotice("Added to bag");setCartOpen(true);
  }
  return <main className="min-h-screen bg-[#09090b] text-[#fafafa]">
    <header className="sticky top-0 z-30 border-b border-white/[.08] bg-[#09090b]/95 backdrop-blur">
      <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-5 md:px-10">
        <Link href="/" className="text-[25px] font-extrabold tracking-[-.08em]">PURE<span className="text-violet-400">.</span></Link>
        <nav className="hidden items-center gap-9 text-[12px] font-semibold uppercase tracking-[.13em] text-zinc-300 md:flex">
          <a href="#compounds" className="hover:text-white">Compounds</a><a href="#coas" className="hover:text-white">COAs</a><a href="#panels" className="hover:text-white">Panels</a>
        </nav>
        <button onClick={()=>setCartOpen(true)} className="relative flex items-center gap-2 text-xs uppercase tracking-[.13em]" aria-label="Open cart"><ShoppingBag size={18}/><span>Cart</span><span className="mono text-violet-300">{cart.reduce((n,x)=>n+x.qty,0)}</span></button>
      </div>
    </header>
    <section id="compounds" className="mx-auto max-w-[1440px] px-5 pb-24 pt-10 md:px-10 md:pt-14">
      <div className="mb-8 flex items-end justify-between gap-4 border-b border-white/[.08] pb-5"><div><p className="mono mb-2 text-[10px] uppercase tracking-[.2em] text-zinc-500">PURE / RESEARCH CATALOG</p><h1 className="text-3xl font-bold tracking-[-.055em] md:text-5xl">Compounds<span className="text-violet-400">.</span></h1></div><p className="mono text-right text-[10px] uppercase tracking-wider text-zinc-500">{products.length} featured records<br/>USD · displayed pricing</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-5">
        {products.map(product=>{const size=selected[product.id]??product.variants[0].size;const variant=product.variants.find(v=>v.size===size)!;return <article key={product.id} className="surface group rounded-xl p-3 transition-colors hover:border-white/20 md:p-5">
          <Link href={`/product/${product.id}`} className="relative mb-4 flex aspect-[4/4.5] items-center justify-center overflow-hidden rounded-lg bg-[#0c0c0f]">
            <Image src={product.image} alt={`${product.name} vial illustration`} fill unoptimized className="object-contain p-4 transition-transform duration-500 group-hover:scale-[1.04]"/>
            <span className="mono absolute bottom-3 left-3 rounded border border-white/10 bg-black/70 px-2 py-1 text-[9px] text-zinc-300">{size}</span>
          </Link>
          <h2 className="mb-1 text-sm font-bold md:text-base">{product.name}</h2>
          <p className="mono mb-3 text-[11px] text-zinc-400">From {usd(Math.min(...product.variants.map(v=>v.priceUSD)))}</p>
          <div className="flex gap-2"><select aria-label={`Size for ${product.name}`} value={size} onChange={e=>setSelected(s=>({...s,[product.id]:e.target.value}))} className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#09090b] px-2 text-[10px] text-zinc-300">{product.variants.map(v=><option key={v.size} value={v.size}>{v.size}</option>)}</select><button onClick={()=>add(product.id,size)} className="rounded-md bg-[#f4f4f5] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-black hover:bg-violet-200">Add</button></div>
        </article>})}
      </div>
      <div id="coas" className="mt-20 flex items-center justify-between border-t border-white/[.08] py-8"><div><p className="mono text-[10px] uppercase tracking-[.2em] text-zinc-500">DOCUMENTATION</p><h2 className="mt-2 text-2xl font-bold">Supplier reports</h2></div><Link href="https://getpurelabs.com/coas" className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-300 hover:text-white">Open COA library <ArrowUpRight size={15}/></Link></div>
      <div id="panels" className="border-t border-white/[.08] py-8"><p className="mono text-[10px] uppercase tracking-[.2em] text-zinc-500">RESEARCH PANELS</p><p className="mt-2 text-sm text-zinc-300">Panel configuration and recurring-order options remain on the existing PURE service.</p><Link href="https://getpurelabs.com/subscribe-and-save" className="mt-3 inline-flex items-center gap-2 text-xs uppercase tracking-wider text-violet-300">View panels <ArrowUpRight size={14}/></Link></div>
      <p className="border-t border-white/[.08] py-6 text-[11px] text-zinc-500">Laboratory research only. Not for human or animal use. Supplier reports describe submitted samples and are not proof of the contents of a fulfilled order.</p>
    </section>
    {cartOpen&&<div className="fixed inset-0 z-50"><button aria-label="Close cart overlay" onClick={()=>setCartOpen(false)} className="absolute inset-0 bg-black/70"/><aside role="dialog" aria-modal="true" aria-label="Your bag" className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#101014] p-5 shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 pb-4"><div><p className="mono text-[10px] text-zinc-500">PURE / BAG</p><h2 className="mt-1 text-xl font-bold">Your bag</h2></div><button onClick={()=>setCartOpen(false)} aria-label="Close bag"><X/></button></div>
      {notice&&<p role="status" className="py-3 text-xs text-violet-300">{notice}</p>}
      <div className="flex-1 overflow-auto py-3">{lines.length===0?<p className="py-10 text-center text-sm text-zinc-500">Your bag is empty.</p>:lines.map(line=><div key={line.id+line.size} className="flex items-start justify-between border-b border-white/[.08] py-4"><div><p className="font-semibold">{line.product.name}</p><p className="mono mt-1 text-[10px] text-zinc-500">{line.size} · QTY {line.qty}</p><button onClick={()=>setCart(c=>c.filter(x=>!(x.id===line.id&&x.size===line.size)))} className="mt-2 text-[10px] text-zinc-500 underline">Remove</button></div><span className="mono text-xs">{usd(line.total)}</span></div>)}</div>
      <div className="border-t border-white/10 pt-4"><div className="mb-3 flex justify-between text-sm"><span className="text-zinc-400">Subtotal</span><span className="mono">{usd(subtotal)}</span></div><p className="mono mb-4 text-[10px] text-zinc-500">Shipping and applicable taxes are calculated by the existing checkout.</p><a href="https://getpurelabs.com/cart" className="block rounded-lg bg-white py-3 text-center text-xs font-bold uppercase tracking-wider text-black">Continue to secure checkout</a><p className="mt-3 text-center text-[10px] text-zinc-600">Checkout opens the current PURE order system.</p></div>
    </aside></div>}
  </main>;
}
