export {};

declare global {
 interface Window {
  AltaLocale?: {
   country?:string;
   currency?:string;
   effectiveCurrency?:string;
   countryReady?:Promise<unknown>;
   ready?:Promise<unknown>;
   formatMoney?:(usdDollars:number)=>string;
   formatCadMoney?:(cadDollars:number,options?:Record<string,unknown>)=>string;
   convertUsdCents?:(usdCents:number)=>number;
   onChange?:(listener:()=>void)=>(()=>void)|void;
  };
 }
}
