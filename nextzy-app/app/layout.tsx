import type {Metadata} from "next";
import Script from "next/script";
import {Syne,JetBrains_Mono} from "next/font/google";
import ResearchGate from "./age-gate";
import "./globals.css";
const syne=Syne({subsets:["latin"],variable:"--font-syne",weight:["400","500","600","700","800"]});
const mono=JetBrains_Mono({subsets:["latin"],variable:"--font-mono"});
export const metadata:Metadata={title:"PURE — Research Compounds",description:"PURE research compound catalog and supplier documentation.",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" className="dark"><head><Script src="/locale.js" strategy="beforeInteractive"/></head><body className={`${syne.variable} ${mono.variable}`}><ResearchGate/>{children}</body></html>}