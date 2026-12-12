import type {Metadata} from "next";
import Script from "next/script";
import {Syne,JetBrains_Mono} from "next/font/google";
import ResearchGate from "./age-gate";
import "./globals.css";
const syne=Syne({subsets:["latin"],variable:"--font-syne",weight:["400","500","600","700","800"]});
const mono=JetBrains_Mono({subsets:["latin"],variable:"--font-mono"});
export const metadata:Metadata={metadataBase:new URL("https://getpurelabs.com"),title:"PURE — Research Compounds",description:"Explore PURE's compact research compound catalog, supplier reference reports and laboratory documentation.",robots:{index:true,follow:true},alternates:{canonical:"/"},openGraph:{title:"PURE — Research Compounds",description:"Research compounds and supplier documentation.",siteName:"PURE",type:"website"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" className="dark"><head><Script src="/locale.js" strategy="beforeInteractive"/></head><body className={`${syne.variable} ${mono.variable}`}><ResearchGate/>{children}</body></html>}