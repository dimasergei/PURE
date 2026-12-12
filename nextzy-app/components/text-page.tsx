"use client";

import type {ReactNode} from "react";
import {useRouter} from "next/navigation";
import {ChevronLeft} from "lucide-react";
import CartDrawer from "@/components/cart-drawer";

type Props={title:string;updated?:string;children:ReactNode};

export default function TextPage({title,updated,children}:Props){
 const router=useRouter();
 return <main className="min-h-screen bg-white text-black">
  <header className="sticky top-0 z-30 grid h-12 grid-cols-[1fr_auto_1fr] items-center bg-white/95 px-4 backdrop-blur-sm sm:px-5">
   <button type="button" onClick={()=>router.back()} aria-label="Go back" className="grid size-8 place-items-center justify-self-start"><ChevronLeft size={19} strokeWidth={1.8}/></button>
   <span className="font-mono text-[9px] uppercase tracking-[.16em]">PURE</span>
   <div className="justify-self-end"><CartDrawer/></div>
  </header>
  <article className="mx-auto max-w-2xl px-6 pb-24 pt-12 sm:px-8 sm:pt-16">
   <h1 className="font-mono text-[13px] font-semibold uppercase tracking-[.14em]">{title}</h1>
   {updated&&<p className="mt-3 font-mono text-[9px] uppercase tracking-[.12em] text-black/40">Updated {updated}</p>}
   <div className="mt-10 space-y-8 text-[12px] leading-7 text-black/70 [&_a]:border-b [&_a]:border-black/40 [&_h2]:font-mono [&_h2]:text-[10px] [&_h2]:font-semibold [&_h2]:uppercase [&_h2]:tracking-[.14em] [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-4 [&_ul]:space-y-2">{children}</div>
  </article>
 </main>;
}
