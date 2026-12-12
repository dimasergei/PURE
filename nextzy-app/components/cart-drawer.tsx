"use client";

import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ChevronDown,ChevronLeft,Minus,Plus,ShoppingBag,Trash2} from "lucide-react";
import {getProduct} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";
import {CartLine,cartCount,cartSubtotal,readCart,removeLine,syncCartLine} from "@/lib/cart";
import {
 CheckoutMethod,CheckoutPublicData,CheckoutQuote,GuestCheckoutPayload,
 loadCheckoutConfig,placeGuestOrder,quoteGuestOrder,startGuestPayment
} from "@/lib/checkout";

type Props={open?:boolean;onOpenChange?:(open:boolean)=>void};
type FormState={email:string;firstName:string;lastName:string;line1:string;line2:string;city:string;region:string;postal:string;country:string;consent:boolean};
const initialForm:FormState={email:"",firstName:"",lastName:"",line1:"",line2:"",city:"",region:"",postal:"",country:"CA",consent:false};
const inputClass="h-[52px] w-full border border-black bg-white px-4 font-mono text-[14px] uppercase outline-none placeholder:text-black/35 focus:ring-1 focus:ring-black sm:text-[15px]";
const sectionHeading="font-mono text-[14px] font-semibold uppercase tracking-[.04em] sm:text-[16px]";

function invoiceId(value:Record<string,unknown>):string{
 for(const key of ["id","invoice_id"]){const entry=value[key];if(typeof entry==="string"&&entry)return entry;}
 const nested=value.order;
 if(nested&&typeof nested==="object")return invoiceId(nested as Record<string,unknown>);
 return "";
}

export default function CartDrawer({open:controlledOpen,onOpenChange}:Props={}){
 const [internalOpen,setInternalOpen]=useState(false);
 const [lines,setLines]=useState<CartLine[]>([]);
 const [data,setData]=useState<CheckoutPublicData|null>(null);
 const [form,setForm]=useState<FormState>(initialForm);
 const [shipping,setShipping]=useState("economy");
 const [methodId,setMethodId]=useState("");
 const [cryptoOpen,setCryptoOpen]=useState(false);
 const [quote,setQuote]=useState<CheckoutQuote|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [expressNotice,setExpressNotice]=useState("");
 const [confirmation,setConfirmation]=useState("");
 const [wallet,setWallet]=useState<{address:string;amount?:number;currency?:string}|null>(null);
 const requestId=useRef("");
 const {formatMoney,formatCadMoney,currency,country:detectedCountry}=useLocaleMoney();
 const open=controlledOpen??internalOpen;
 const setOpen=useCallback((value:boolean)=>{
  if(controlledOpen===undefined)setInternalOpen(value);
  onOpenChange?.(value);
 },[controlledOpen,onOpenChange]);
 const refresh=useCallback(()=>setLines(readCart()),[]);

 const resetQuote=useCallback(()=>{
  setQuote(null);setError("");setConfirmation("");setWallet(null);requestId.current="";
 },[]);

 useEffect(()=>{
  refresh();
  const onCart=()=>{refresh();resetQuote();};
  const onOpen=()=>{refresh();setOpen(true);};
  window.addEventListener("storage",onCart);
  window.addEventListener("pure:cart-change",onCart);
  window.addEventListener("pure:open-cart",onOpen);
  return()=>{
   window.removeEventListener("storage",onCart);
   window.removeEventListener("pure:cart-change",onCart);
   window.removeEventListener("pure:open-cart",onOpen);
  };
 },[refresh,resetQuote,setOpen]);

 useEffect(()=>{
  if(!open||data)return;
  let active=true;
  loadCheckoutConfig().then(next=>{
   if(!active)return;
   setData(next);
   setForm(current=>({...current,country:next.config.shipping_countries.includes(detectedCountry)?detectedCountry:"CA"}));
  }).catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Checkout configuration could not be loaded.");});
  return()=>{active=false;};
 },[open,data,detectedCountry]);

 const count=useMemo(()=>cartCount(lines),[lines]);
 const subtotal=useMemo(()=>cartSubtotal(lines),[lines]);
 const guestIds=useMemo(()=>new Set(data?.guest_methods??[]),[data]);
 const methods=useMemo(()=>{
  if(!data)return [];
  return data.methods.filter(method=>guestIds.has(method.id)&&(!method.sale_scope||method.sale_scope==="goods"||method.sale_scope==="both")&&(!method.countries?.length||method.countries.includes(form.country)));
 },[data,guestIds,form.country]);
 const shippingOptions=useMemo(()=>{
  if(!data)return [];
  const zone=form.country==="US"?data.shipping_zones.US:form.country==="CA"?data.shipping_zones.CA:data.shipping_zones.OTHER;
  return data.delivery_options.filter(option=>option.enabled&&option.kind==="shipping"&&Number.isFinite(zone[option.id]));
 },[data,form.country]);

 useEffect(()=>{
  if(methods.some(method=>method.id===methodId))return;
  const preferred=methods.find(method=>method.payment_kind==="card")??methods[0];
  setMethodId(preferred?.id??"");
  resetQuote();
 },[methods,methodId,resetQuote]);

 useEffect(()=>{
  if(shippingOptions.some(option=>option.id===shipping))return;
  setShipping(shippingOptions[0]?.id??"economy");
  resetQuote();
 },[shippingOptions,shipping,resetQuote]);

 const cryptoMethods=useMemo(()=>methods.filter(method=>method.payment_kind==="crypto"),[methods]);
 const standardMethods=useMemo(()=>methods.filter(method=>method.payment_kind!=="crypto"),[methods]);
 const selectedMethod=methods.find(method=>method.id===methodId)??null;
 const cryptoSelected=cryptoMethods.some(method=>method.id===methodId);
 const cardMethod=methods.find(method=>method.payment_kind==="card")??null;
 const paypalMethod=methods.find(method=>method.payment_kind==="paypal"||/paypal/i.test(method.label))??null;
 const zoneRates=data?(form.country==="US"?data.shipping_zones.US:form.country==="CA"?data.shipping_zones.CA:data.shipping_zones.OTHER):{};
 const estimatedShipping=(zoneRates[shipping]??0)/100;
 const estimatedTotal=subtotal+estimatedShipping;
 const quoteTotal=quote?(currency==="CAD"&&quote.total_cad_cents?formatCadMoney(quote.total_cad_cents/100):formatMoney(quote.total_cents/100)):formatMoney(estimatedTotal);
 const countryOptions=useMemo(()=>{
  const codes=data?.config.shipping_countries??["CA","US"];
  let names:Intl.DisplayNames|null=null;
  try{names=new Intl.DisplayNames(["en"],{type:"region"});}catch{}
  return [...codes].sort((a,b)=>(names?.of(a)??a).localeCompare(names?.of(b)??b)).map(code=>({code,label:names?.of(code)??code}));
 },[data]);
 const detailsComplete=Boolean(lines.length&&data&&form.email.includes("@")&&form.firstName.trim()&&form.lastName.trim()&&form.line1.trim()&&form.city.trim()&&form.region.trim()&&form.postal.trim()&&form.country&&form.consent);
 const complete=Boolean(detailsComplete&&methodId);

 function updateForm<K extends keyof FormState>(key:K,value:FormState[K]){
  setForm(current=>({...current,[key]:value}));resetQuote();
 }
 function updateQty(line:CartLine,qty:number){setLines(syncCartLine(lines,line.key,qty));resetQuote();}
 function remove(line:CartLine){setLines(removeLine(lines,line.key));resetQuote();}

 function payload(nextMethodId=methodId):GuestCheckoutPayload{
  if(!data)throw new Error("Checkout is still loading.");
  if(!requestId.current)requestId.current=crypto.randomUUID();
  return {
   guest:true,kind:"goods",id:requestId.current,email:form.email.trim(),
   items:lines.map(line=>({id:line.id,size:line.size,qty:line.qty})),
   address:{line1:form.line1.trim(),line2:form.line2.trim(),city:form.city.trim(),region:form.region.trim(),postal_code:form.postal.trim(),country:form.country},
   name:`${form.firstName.trim()} ${form.lastName.trim()}`.trim(),organization:"",research_use:true,consent:true,method_id:nextMethodId,
   points:0,credit_cents:0,coupon:"",delivery:{shipping,extras:[]},checkout_version:data.config.version
  };
 }

 async function submit(methodOverride?:CheckoutMethod){
  const method=methodOverride??selectedMethod;
  if(!detailsComplete||!method)return;
  setBusy(true);setError("");setConfirmation("");setWallet(null);
  try{
   const request=payload(method.id);
   const currentQuote=await quoteGuestOrder(request);
   setQuote(currentQuote);
   const placed=await placeGuestOrder(request,currentQuote);
   const id=invoiceId(placed);
   if(!id)throw new Error("The order was accepted without a usable invoice reference. Contact support before retrying.");

   if(method.payment_kind==="interac"||method.kind==="interac"){
    setConfirmation(`Order ${id} is confirmed. Interac instructions are being delivered to ${form.email.trim()}.`);
    setLines([]);
    return;
   }

   const payment=await startGuestPayment({invoiceId:id,quote:currentQuote,method,email:form.email.trim(),name:request.name,address:request.address});
   if(payment.redirect_url){window.location.assign(payment.redirect_url);return;}
   if(payment.settlement_address){
    setWallet({address:payment.settlement_address,amount:payment.amount_cents,currency:payment.currency});
    setConfirmation(`Order ${id} is confirmed. Send the exact payment shown below.`);
    setLines([]);
    return;
   }
   if(payment.state==="paid"){
    setConfirmation(`Order ${id} is paid and confirmed.`);setLines([]);return;
   }
   setConfirmation(`Order ${id} is confirmed. Payment status: ${payment.state??"pending"}.`);
   setLines([]);
  }catch(reason){
   setError(reason instanceof Error?reason.message:"Checkout could not be completed.");
  }finally{setBusy(false);}
 }

 function chooseExpress(kind:"apple"|"google"|"paypal"){
  const label=kind==="apple"?"Apple Pay":kind==="google"?"Google Pay":"PayPal";
  const method=kind==="paypal"?paypalMethod:cardMethod;
  if(!method){
   setExpressNotice(`${label} is not active on this store yet. Choose an available payment method below.`);
   return;
  }
  setMethodId(method.id);
  setCryptoOpen(false);
  setError("");
  const walletFlag=kind==="apple"?data?.capabilities?.apple_pay:kind==="google"?data?.capabilities?.google_pay:false;
  setExpressNotice(walletFlag?`${label} selected.`:`${label} is offered on the secure card page when supported by your device and provider.`);
  if(detailsComplete){void submit(method);return;}
  window.setTimeout(()=>document.getElementById("contact-heading")?.scrollIntoView({behavior:"smooth",block:"start"}),0);
 }

 return <Dialog.Root open={open} onOpenChange={setOpen}>
  <Dialog.Trigger asChild>
   <button type="button" className="inline-flex h-16 min-w-12 items-center justify-end gap-2 text-black" aria-label={`Open checkout, ${count} item${count===1?"":"s"}`}>
    {count>0&&<span className="font-mono text-[15px] leading-none">{count}</span>}<ShoppingBag size={21} strokeWidth={1.7}/>
   </button>
  </Dialog.Trigger>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-[60] bg-white"/>
   <Dialog.Content className="fixed inset-0 z-[61] overflow-y-auto bg-white text-black focus:outline-none">
    <Dialog.Title className="sr-only">Checkout</Dialog.Title>
    <Dialog.Description className="sr-only">Bag, delivery, payment and order confirmation in one checkout.</Dialog.Description>

    <header className="sticky top-0 z-20 flex h-16 items-center justify-between bg-white/95 px-4 backdrop-blur-sm sm:px-5">
     <Dialog.Close aria-label="Back to store" className="grid size-10 place-items-center"><ChevronLeft size={24} strokeWidth={1.8}/></Dialog.Close>
     <span className="inline-flex items-center gap-2" aria-label={`${count} items`}>{count>0&&<span className="font-mono text-[15px]">{count}</span>}<ShoppingBag size={21} strokeWidth={1.7}/></span>
    </header>

    {confirmation?<main className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-2xl place-items-center px-6 py-16 text-center">
     <div><p className="font-mono text-[16px] font-semibold uppercase tracking-[.04em]">Order confirmed</p><p className="mt-6 text-[16px] leading-8 text-black/65">{confirmation}</p>{wallet&&<div className="mt-8 border-y border-black/15 py-6 text-left"><p className="font-mono text-[13px] uppercase tracking-[.05em] text-black/45">Payment address</p><p className="mt-3 break-all font-mono text-[15px]">{wallet.address}</p>{Number.isFinite(wallet.amount)&&<p className="mt-4 font-mono text-[15px]">{((wallet.amount??0)/100).toFixed(2)} {wallet.currency??"USD"}</p>}</div>}<Dialog.Close className="mt-8 border-b border-black pb-1 font-mono text-[14px] uppercase tracking-[.04em]">Return to store</Dialog.Close></div>
    </main>:lines.length===0?<main className="grid min-h-[calc(100dvh-4rem)] place-items-center px-6 text-center"><div><ShoppingBag className="mx-auto" size={34} strokeWidth={1.4}/><p className="mt-6 font-mono text-[16px] uppercase tracking-[.04em]">Your bag is empty</p><Dialog.Close className="mt-6 border-b border-black pb-1 font-mono text-[14px] uppercase tracking-[.04em]">Return to products</Dialog.Close></div></main>:<main className="mx-auto grid max-w-[1400px] gap-14 px-5 pb-20 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:px-16 lg:pt-4">
     <div className="space-y-10">
      <section aria-labelledby="express-heading">
       <h2 id="express-heading" className={sectionHeading}>Express checkout</h2>
       <div className="mt-4 grid grid-cols-3 gap-3 sm:gap-4">
        <button type="button" onClick={()=>chooseExpress("apple")} className="flex h-[52px] items-center justify-center bg-black text-white transition-opacity hover:opacity-80" aria-label="Apple Pay"><span className="font-sans text-[24px] font-semibold tracking-[-.06em]">Pay</span></button>
        <button type="button" onClick={()=>chooseExpress("google")} className="flex h-[52px] items-center justify-center bg-black text-white transition-opacity hover:opacity-80" aria-label="Google Pay"><span className="font-sans text-[21px] font-semibold tracking-[-.03em]">G Pay</span></button>
        <button type="button" onClick={()=>chooseExpress("paypal")} className="flex h-[52px] items-center justify-center bg-black text-white transition-opacity hover:opacity-80" aria-label="PayPal"><span className="font-sans text-[22px] font-bold italic tracking-[-.04em]">PayPal</span></button>
       </div>
       {expressNotice&&<p role="status" className="mt-3 text-center font-mono text-[11px] uppercase leading-5 text-black/55">{expressNotice}</p>}
       <div className="mt-5 flex items-center gap-4 font-mono text-[12px] uppercase text-black/45"><span className="h-px flex-1 bg-black/20"/><span>or continue below</span><span className="h-px flex-1 bg-black/20"/></div>
      </section>

      <section aria-labelledby="contact-heading" className="scroll-mt-20">
       <h2 id="contact-heading" className={sectionHeading}>Contact information</h2>
       <div className="mt-4 space-y-4"><input aria-label="Email address" type="email" autoComplete="email" value={form.email} onChange={event=>updateForm("email",event.target.value)} placeholder="Email address" className={inputClass}/><div className="grid gap-4 sm:grid-cols-2"><input aria-label="First name" autoComplete="given-name" value={form.firstName} onChange={event=>updateForm("firstName",event.target.value)} placeholder="First name" className={inputClass}/><input aria-label="Last name" autoComplete="family-name" value={form.lastName} onChange={event=>updateForm("lastName",event.target.value)} placeholder="Last name" className={inputClass}/></div></div>
      </section>

      <section aria-labelledby="delivery-heading">
       <h2 id="delivery-heading" className={sectionHeading}>Shipping address</h2>
       <div className="mt-4 space-y-4"><select aria-label="Country" value={form.country} onChange={event=>updateForm("country",event.target.value)} className={inputClass}>{countryOptions.map(option=><option key={option.code} value={option.code}>{option.label}</option>)}</select><input aria-label="Address" autoComplete="address-line1" value={form.line1} onChange={event=>updateForm("line1",event.target.value)} placeholder="Address" className={inputClass}/><input aria-label="Apartment, suite, etc." autoComplete="address-line2" value={form.line2} onChange={event=>updateForm("line2",event.target.value)} placeholder="Apartment, suite, unit, etc. (optional)" className={inputClass}/><div className="grid gap-4 sm:grid-cols-3"><input aria-label="City" autoComplete="address-level2" value={form.city} onChange={event=>updateForm("city",event.target.value)} placeholder="City" className={inputClass}/><input aria-label="Province or state" autoComplete="address-level1" value={form.region} onChange={event=>updateForm("region",event.target.value)} placeholder="Province / state" className={inputClass}/><input aria-label="Postal code" autoComplete="postal-code" value={form.postal} onChange={event=>updateForm("postal",event.target.value)} placeholder="Postal code" className={inputClass}/></div></div>
      </section>

      <section aria-labelledby="shipping-heading">
       <h2 id="shipping-heading" className={sectionHeading}>Shipping</h2>
       <div className="mt-4 divide-y divide-black/15 border-y border-black/15">{shippingOptions.map(option=><label key={option.id} className="flex cursor-pointer items-start gap-4 py-5"><input type="radio" name="shipping" value={option.id} checked={shipping===option.id} onChange={()=>{setShipping(option.id);resetQuote();}} className="mt-1 size-4 accent-black"/><span className="flex-1"><span className="block text-[15px] font-medium uppercase">{option.label}</span>{option.description&&<span className="mt-1 block text-[12px] leading-6 text-black/50">{option.description}</span>}</span><span className="font-mono text-[14px]">{formatMoney((zoneRates[option.id]??option.price_cents)/100)}</span></label>)}</div>
      </section>

      <section aria-labelledby="payment-heading">
       <h2 id="payment-heading" className={sectionHeading}>Payment</h2>
       {!data?<p className="mt-4 text-[14px] text-black/45">Loading payment options…</p>:methods.length===0?<p className="mt-4 text-[14px] text-black/45">No payment method is available for this destination.</p>:<div className="mt-4 divide-y divide-black/15 border-y border-black/15">
        {standardMethods.map(method=><label key={method.id} className="flex cursor-pointer items-center gap-4 py-5"><input type="radio" name="payment" value={method.id} checked={methodId===method.id} onChange={()=>{setMethodId(method.id);setCryptoOpen(false);resetQuote();}} className="size-4 accent-black"/><span className="text-[15px] uppercase">{method.label}</span><span className="ml-auto font-mono text-[12px] uppercase text-black/45">{method.currency}</span></label>)}
        {cryptoMethods.length>0&&<div>
         <button type="button" onClick={()=>setCryptoOpen(value=>!value)} aria-expanded={cryptoOpen} aria-controls="crypto-network-options" className="flex w-full items-center gap-4 py-5 text-left">
          <span className="grid size-4 place-items-center rounded-full border border-black" aria-hidden>{cryptoSelected&&<span className="size-2 rounded-full bg-black"/>}</span>
          <span className="text-[15px] uppercase">Crypto</span><span className="ml-auto font-mono text-[12px] uppercase text-black/45">USDC</span>
          <ChevronDown size={17} className={`transition-transform duration-200 ${cryptoOpen?"rotate-180":""}`}/>
         </button>
         {cryptoOpen&&<div id="crypto-network-options" className="border-t border-black/10 bg-black/[.025] px-5 py-2">{cryptoMethods.map(method=><label key={method.id} className="flex cursor-pointer items-center gap-4 py-4 pl-4"><input type="radio" name="payment" value={method.id} checked={methodId===method.id} onChange={()=>{setMethodId(method.id);resetQuote();}} className="size-4 accent-black"/><span className="text-[14px] uppercase">{method.network_label||method.label}</span><span className="ml-auto font-mono text-[12px] uppercase text-black/45">{method.currency}</span></label>)}</div>}
        </div>}
       </div>}
      </section>

      <label className="flex items-start gap-3 text-[13px] uppercase leading-6 text-black/60"><input type="checkbox" checked={form.consent} onChange={event=>updateForm("consent",event.target.checked)} className="mt-1 size-4 accent-black"/><span>I agree to the <a href="/store-terms" className="border-b border-black">Terms</a> and <a href="/store-privacy" className="border-b border-black">Privacy Policy</a> and confirm the order information is accurate.</span></label>
      {error&&<p role="alert" className="border-y border-black py-4 text-[14px] uppercase leading-6">{error}</p>}
     </div>

     <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="Order summary">
      <h2 className={sectionHeading}>Order summary</h2>
      <div className="mt-4 divide-y divide-black/15 border-y border-black/15">{lines.map(line=>{const product=getProduct(line.id);return <div key={line.key} className="grid grid-cols-[96px_1fr_auto] gap-5 py-6">
       <div className="relative h-[96px]">{product&&<Image src={product.image} alt="" fill unoptimized className="scale-[1.18] object-contain"/>}</div>
       <div><p className="text-[16px] font-medium uppercase">{line.name}</p><p className="mt-1 font-mono text-[13px] uppercase tracking-[.04em] text-black/50">{line.size}</p><div className="mt-4 inline-flex items-center"><button type="button" onClick={()=>updateQty(line,line.qty-1)} className="grid size-9 place-items-center" aria-label={`Decrease ${line.name} quantity`}><Minus size={15}/></button><span className="min-w-9 text-center font-mono text-[15px]">{line.qty}</span><button type="button" onClick={()=>updateQty(line,line.qty+1)} className="grid size-9 place-items-center" aria-label={`Increase ${line.name} quantity`}><Plus size={15}/></button></div></div>
       <div className="flex flex-col items-end justify-between"><span className="font-mono text-[15px]">{formatMoney(line.price*line.qty)}</span><button type="button" onClick={()=>remove(line)} aria-label={`Remove ${line.name}`} className="grid size-9 place-items-center text-black/40"><Trash2 size={16}/></button></div>
      </div>;})}</div>

      <dl className="mt-6 space-y-4 text-[15px] uppercase"><div className="flex justify-between"><dt className="text-black/55">Subtotal</dt><dd className="font-mono">{quote?formatMoney(quote.subtotal_cents/100):formatMoney(subtotal)}</dd></div><div className="flex justify-between"><dt className="text-black/55">Shipping</dt><dd className="font-mono">{quote?formatMoney(quote.shipping_cents/100):formatMoney(estimatedShipping)}</dd></div>{quote&&quote.discount_cents>0&&<div className="flex justify-between"><dt className="text-black/55">Discount</dt><dd className="font-mono">−{formatMoney(quote.discount_cents/100)}</dd></div>}<div className="flex justify-between border-t border-black/20 pt-5 text-[18px]"><dt>Total</dt><dd className="font-mono">{quoteTotal}</dd></div></dl>
      <button type="button" onClick={()=>void submit()} disabled={!complete||busy} className="mt-7 h-[56px] w-full bg-black px-5 font-mono text-[14px] font-semibold uppercase tracking-[.06em] text-white disabled:cursor-not-allowed disabled:opacity-25">{busy?"Processing…":`Pay now · ${quoteTotal}`}</button>
      <p className="mt-4 text-center text-[11px] uppercase leading-5 text-black/45">The selected provider may open its secure payment window after your order is confirmed.</p>
     </aside>
    </main>}
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
