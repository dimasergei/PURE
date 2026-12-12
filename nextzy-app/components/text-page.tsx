"use client";

import type {ReactNode} from "react";
import {useRouter} from "next/navigation";
import {ChevronLeft} from "lucide-react";
import CartDrawer from "@/components/cart-drawer";

type Props={title:string;updated?:string;children:ReactNode};

export default function TextPage({title,updated,children}:Props){
 const router=useRouter();
 return <main className="min-h-screen bg-white text-black">
  <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-white/95 px-4 backdrop-blur-sm sm:px-5">
   <button type="button" onClick={()=>router.back()} aria-label="Go back" className="grid size-10 place-items-center justify-self-start"><ChevronLeft size={24} strokeWidth={1.8}/></button>
   <CartDrawer/>
  </header>
  <article className="mx-auto max-w-[730px] px-6 pb-24 pt-8 sm:px-8 sm:pt-8">
   <h1 className="font-mono text-[17px] font-bold uppercase tracking-[.02em] sm:text-[18px]">{title}</h1>
   {updated&&<p className="mt-3 font-mono text-[12px] uppercase tracking-[.04em] text-black/45">Updated {updated}</p>}
   <div className="mt-7 space-y-6 font-mono text-[15px] uppercase leading-[1.75] tracking-[.01em] text-black sm:text-[16px] [&_a]:border-b [&_a]:border-black [&_h2]:font-mono [&_h2]:text-[15px] [&_h2]:font-bold [&_h2]:uppercase [&_h2]:tracking-[.01em] sm:[&_h2]:text-[16px] [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-4 [&_ul]:space-y-2">{children}</div>
  </article>
 </main>;
}
