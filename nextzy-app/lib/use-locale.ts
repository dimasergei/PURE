"use client";
import {useEffect,useState} from "react";
import {usd} from "@/lib/products";
declare global {
 interface Window {
  AltaLocale?: {
   formatMoney?:(amount:number)=>string;
   formatCadMoney?:(amount:number)=>string;
   convertUsdCents?:(cents:number)=>number;
   effectiveCurrency?:string;
   currency?:string;
   onChange?:(listener:()=>void)=>()=>void;
   ready?:Promise<unknown>;
  };
 }
}
export function useLocaleMoney(){
 const [,refresh]=useState(0);
 useEffect(()=>{
  const locale=window.AltaLocale;
  if(!locale)return;
  const off=locale.onChange?.(()=>refresh(n=>n+1));
  locale.ready?.then(()=>refresh(n=>n+1)).catch(()=>{});
  return()=>off?.();
 },[]);
 const formatMoney=(amount:number)=>typeof window!=="undefined"&&window.AltaLocale?.formatMoney?window.AltaLocale.formatMoney(amount):usd(amount);
 const formatCadMoney=(amount:number)=>typeof window!=="undefined"&&window.AltaLocale?.formatCadMoney?window.AltaLocale.formatCadMoney(amount):new Intl.NumberFormat("en-CA",{style:"currency",currency:"CAD"}).format(amount);
 const convertUsdAmount=(amount:number)=>typeof window!=="undefined"&&window.AltaLocale?.convertUsdCents?window.AltaLocale.convertUsdCents(amount*100)/100:amount;
 const currency=typeof window!=="undefined"?(window.AltaLocale?.effectiveCurrency||window.AltaLocale?.currency||"USD"):"USD";
 return {formatMoney,formatCadMoney,convertUsdAmount,currency};
}
