export {};
declare global {
 interface Window {
  AltaLocale?: {
   country?:string|null;
   countryReady?:Promise<unknown>;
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
