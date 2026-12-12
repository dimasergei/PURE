import type {Metadata} from "next";
import Script from "next/script";
import {JetBrains_Mono} from "next/font/google";
import ResearchGate from "./age-gate";
import "./globals.css";

const mono=JetBrains_Mono({subsets:["latin"],variable:"--font-mono"});

export const metadata:Metadata={
 metadataBase:new URL("https://getpurelabs.com"),
 title:"PURE — Products & Supplies",
 description:"Browse PURE research compounds and laboratory supplies in a compact product catalog.",
 robots:{index:true,follow:true},
 alternates:{canonical:"/"},
 openGraph:{
  title:"PURE — Products & Supplies",
  description:"Research compounds and laboratory supplies.",
  siteName:"PURE",
  type:"website"
 }
};

export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en">
  <head><Script src="/locale.js" strategy="beforeInteractive"/></head>
  <body className={mono.variable}><ResearchGate/>{children}</body>
 </html>;
}
