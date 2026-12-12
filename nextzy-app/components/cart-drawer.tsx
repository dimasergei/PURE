"use client";

import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ChevronLeft,Minus,Plus,ShoppingBag,Trash2} from "lucide-react";
import {getProduct} from "@/lib/products";
import {useLocaleMoney} from "@/lib/use-locale";
import {CartLine,cartCount,cartSubtotal,readCart,removeLine,syncCartLine} from "@/lib/cart";
import {
 CheckoutMethod,CheckoutPublicData,CheckoutQuote,GuestCheckoutPayload,
 loadCheckoutConfig,placeGuestOrder,quoteGuestOrder,startGuestPayment
} from "@/lib/checkout";

type Props={open?:boolean;onOpenChange?:(open:boolean)=>void};
type FormState={email:string;name:string;line1:string;line2:string;city:string;region:string;postal:string;country:string;consent:boolean};
const initialForm:FormState={email:"",name:"",line1:"",line2:"",city:"",region:"",postal:"",country:"CA",consent:false};
const inputClass="w-full border-0 border-b border-black/20 bg-transparent px-0 py-3 text-[13px] outline-none placeholder:text-black/30 focus:border-black";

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
 const [quote,setQuote]=useState<CheckoutQuote|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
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

 const selectedMethod=methods.find(method=>method.id===methodId)??null;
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
 const complete=Boolean(lines.length&&data&&methodId&&form.email.includes("@")&&form.name.trim()&&form.line1.trim()&&form.city.trim()&&form.region.trim()&&form.postal.trim()&&form.country&&form.consent);

 function updateForm<K extends keyof FormState>(key:K,value:FormState[K]){
  setForm(current=>({...current,[key]:value}));resetQuote();
 }
 function updateQty(line:CartLine,qty:number){setLines(syncCartLine(lines,line.key,qty));resetQuote();}
 function remove(line:CartLine){setLines(removeLine(lines,line.key));resetQuote();}

 function payload():GuestCheckoutPayload{
  if(!data)throw new Error("Checkout is still loading.");
  if(!requestId.current)requestId.current=crypto.randomUUID();
  return {
   guest:true,kind:"goods",id:requestId.current,email:form.email.trim(),
   items:lines.map(line=>({id:line.id,size:line.size,qty:line.qty})),
   address:{line1:form.line1.trim(),line2:form.line2.trim(),city:form.city.trim(),region:form.region.trim(),postal_code:form.postal.trim(),country:form.country},
   name:form.name.trim(),organization:"",research_use:true,consent:true,method_id:methodId,
   points:0,credit_cents:0,coupon:"",delivery:{shipping,extras:[]},checkout_version:data.config.version
  };
 }

 async function submit(){
  if(!complete||!selectedMethod)return;
  setBusy(true);setError("");setConfirmation("");setWallet(null);
  try{
   const request=payload();
   const currentQuote=await quoteGuestOrder(request);
   setQuote(currentQuote);
   const placed=await placeGuestOrder(request,currentQuote);
   const id=invoiceId(placed);
   if(!id)throw new Error("The order was accepted without a usable invoice reference. Contact support before retrying.");

   if(selectedMethod.payment_kind==="interac"||selectedMethod.kind==="interac"){
    setConfirmation(`Order ${id} is confirmed. Interac instructions are being delivered to ${form.email.trim()}.`);
    setLines([]);
    return;
   }

   const payment=await startGuestPayment({invoiceId:id,quote:currentQuote,method:selectedMethod,email:form.email.trim(),name:form.name.trim(),address:request.address});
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

 return <Dialog.Root open={open} onOpenChange={setOpen}>
  <Dialog.Trigger asChild>
   <button type="button" className="relative grid size-10 place-items-center text-black" aria-label={`Open checkout, ${count} item${count===1?"":"s"}`}>
    <ShoppingBag size={17} strokeWidth={1.65}/>{count>0&&<span className="absolute right-0 top-1 min-w-3 text-center font-mono text-[8px] leading-none">{count}</span>}
   </button>
  </Dialog.Trigger>
  <Dialog.Portal>
   <Dialog.Overlay className="fixed inset-0 z-[60] bg-white"/>
   <Dialog.Content className="fixed inset-0 z-[61] overflow-y-auto bg-white text-black focus:outline-none">
    <Dialog.Title className="sr-only">Checkout</Dialog.Title>
    <Dialog.Description className="sr-only">Bag, delivery, payment and order confirmation in one checkout.</Dialog.Description>

    <header className="sticky top-0 z-20 grid h-12 grid-cols-[1fr_auto_1fr] items-center bg-white/95 px-4 backdrop-blur-sm sm:px-5">
     <Dialog.Close aria-label="Back to store" className="grid size-8 place-items-center justify-self-start"><ChevronLeft size={19} strokeWidth={1.8}/></Dialog.Close>
     <span className="font-mono text-[10px] uppercase tracking-[.16em]">Checkout</span>
     <span className="relative grid size-8 place-items-center justify-self-end" aria-label={`${count} items`}><ShoppingBag size={16} strokeWidth={1.65}/>{count>0&&<span className="absolute -right-1 top-0 font-mono text-[8px]">{count}</span>}</span>
    </header>

    {confirmation?<main className="mx-auto grid min-h-[calc(100dvh-3rem)] max-w-xl place-items-center px-6 py-16 text-center">
     <div><p className="font-mono text-[11px] uppercase tracking-[.14em]">Order confirmed</p><p className="mt-6 text-sm leading-7 text-black/60">{confirmation}</p>{wallet&&<div className="mt-8 border-y border-black/15 py-6 text-left"><p className="font-mono text-[9px] uppercase tracking-[.14em] text-black/40">Payment address</p><p className="mt-3 break-all font-mono text-xs">{wallet.address}</p>{Number.isFinite(wallet.amount)&&<p className="mt-4 font-mono text-xs">{((wallet.amount??0)/100).toFixed(2)} {wallet.currency??"USD"}</p>}</div>}<Dialog.Close className="mt-8 border-b border-black pb-1 font-mono text-[10px] uppercase tracking-[.14em]">Return to store</Dialog.Close></div>
    </main>:lines.length===0?<main className="grid min-h-[calc(100dvh-3rem)] place-items-center px-6 text-center"><div><ShoppingBag className="mx-auto" size={24} strokeWidth={1.4}/><p className="mt-6 font-mono text-[11px] uppercase tracking-[.14em]">Your bag is empty</p><Dialog.Close className="mt-6 border-b border-black pb-1 font-mono text-[9px] uppercase tracking-[.14em]">Return to products</Dialog.Close></div></main>:<main className="mx-auto grid max-w-6xl gap-14 px-5 pb-16 pt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,.95fr)] lg:px-10 lg:pt-12">
     <div className="space-y-12">
      <section aria-labelledby="contact-heading">
       <h2 id="contact-heading" className="font-mono text-[11px] uppercase tracking-[.16em]">Contact</h2>
       <input aria-label="Email" type="email" autoComplete="email" value={form.email} onChange={event=>updateForm("email",event.target.value)} placeholder="Email" className={inputClass}/>
       <input aria-label="Full name" autoComplete="name" value={form.name} onChange={event=>updateForm("name",event.target.value)} placeholder="Full name" className={inputClass}/>
      </section>

      <section aria-labelledby="delivery-heading">
       <h2 id="delivery-heading" className="font-mono text-[11px] uppercase tracking-[.16em]">Delivery</h2>
       <select aria-label="Country" value={form.country} onChange={event=>updateForm("country",event.target.value)} className={inputClass}>{countryOptions.map(option=><option key={option.code} value={option.code}>{option.label}</option>)}</select>
       <input aria-label="Address" autoComplete="address-line1" value={form.line1} onChange={event=>updateForm("line1",event.target.value)} placeholder="Address" className={inputClass}/>
       <input aria-label="Apartment, suite, etc." autoComplete="address-line2" value={form.line2} onChange={event=>updateForm("line2",event.target.value)} placeholder="Apartment, suite, etc. (optional)" className={inputClass}/>
       <div className="grid gap-x-5 sm:grid-cols-3"><input aria-label="City" autoComplete="address-level2" value={form.city} onChange={event=>updateForm("city",event.target.value)} placeholder="City" className={inputClass}/><input aria-label="Province or state" autoComplete="address-level1" value={form.region} onChange={event=>updateForm("region",event.target.value)} placeholder="Province / state" className={inputClass}/><input aria-label="Postal code" autoComplete="postal-code" value={form.postal} onChange={event=>updateForm("postal",event.target.value)} placeholder="Postal code" className={inputClass}/></div>
      </section>

      <section aria-labelledby="shipping-heading">
       <h2 id="shipping-heading" className="font-mono text-[11px] uppercase tracking-[.16em]">Shipping</h2>
       <div className="mt-4 divide-y divide-black/10 border-y border-black/10">{shippingOptions.map(option=><label key={option.id} className="flex cursor-pointer items-start gap-4 py-4"><input type="radio" name="shipping" value={option.id} checked={shipping===option.id} onChange={()=>{setShipping(option.id);resetQuote();}} className="mt-1 accent-black"/><span className="flex-1"><span className="block text-[12px]">{option.label}</span>{option.description&&<span className="mt-1 block text-[10px] leading-5 text-black/45">{option.description}</span>}</span><span className="font-mono text-[10px]">{formatMoney((zoneRates[option.id]??option.price_cents)/100)}</span></label>)}</div>
      </section>

      <section aria-labelledby="payment-heading">
       <h2 id="payment-heading" className="font-mono text-[11px] uppercase tracking-[.16em]">Payment</h2>
       {!data?<p className="mt-4 text-xs text-black/45">Loading payment options…</p>:methods.length===0?<p className="mt-4 text-xs text-black/45">No payment method is available for this destination.</p>:<div className="mt-4 divide-y divide-black/10 border-y border-black/10">{methods.map(method=><label key={method.id} className="flex cursor-pointer items-center gap-4 py-4"><input type="radio" name="payment" value={method.id} checked={methodId===method.id} onChange={()=>{setMethodId(method.id);resetQuote();}} className="accent-black"/><span className="text-[12px]">{method.payment_kind==="crypto"&&method.network_label?`${method.label} · ${method.network_label}`:method.label}</span><span className="ml-auto font-mono text-[9px] uppercase text-black/40">{method.currency}</span></label>)}</div>}
      </section>

      <label className="flex items-start gap-3 text-[10px] leading-5 text-black/55"><input type="checkbox" checked={form.consent} onChange={event=>updateForm("consent",event.target.checked)} className="mt-1 accent-black"/><span>I agree to the <a href="/store-terms" className="border-b border-black/40">Terms</a> and <a href="/store-privacy" className="border-b border-black/40">Privacy Policy</a> and confirm the order information is accurate.</span></label>
      {error&&<p role="alert" className="border-y border-black py-4 text-xs leading-6">{error}</p>}
     </div>

     <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="Order summary">
      <h2 className="font-mono text-[11px] uppercase tracking-[.16em]">Order summary</h2>
      <div className="mt-4 divide-y divide-black/10 border-y border-black/10">{lines.map(line=>{const product=getProduct(line.id);return <div key={line.key} className="grid grid-cols-[72px_1fr_auto] gap-4 py-5">
       <div className="relative h-[72px]">{product&&<Image src={product.image} alt="" fill unoptimized className="object-contain"/>}</div>
       <div><p className="text-[12px]">{line.name}</p><p className="mt-1 font-mono text-[9px] uppercase tracking-[.1em] text-black/45">{line.size}</p><div className="mt-3 inline-flex items-center"><button type="button" onClick={()=>updateQty(line,line.qty-1)} className="grid size-7 place-items-center" aria-label={`Decrease ${line.name} quantity`}><Minus size={11}/></button><span className="min-w-7 text-center font-mono text-[10px]">{line.qty}</span><button type="button" onClick={()=>updateQty(line,line.qty+1)} className="grid size-7 place-items-center" aria-label={`Increase ${line.name} quantity`}><Plus size={11}/></button></div></div>
       <div className="flex flex-col items-end justify-between"><span className="font-mono text-[10px]">{formatMoney(line.price*line.qty)}</span><button type="button" onClick={()=>remove(line)} aria-label={`Remove ${line.name}`} className="grid size-7 place-items-center text-black/35"><Trash2 size={12}/></button></div>
      </div>;})}</div>

      <dl className="mt-5 space-y-3 text-[11px]"><div className="flex justify-between"><dt className="text-black/50">Subtotal</dt><dd className="font-mono">{quote?formatMoney(quote.subtotal_cents/100):formatMoney(subtotal)}</dd></div><div className="flex justify-between"><dt className="text-black/50">Shipping</dt><dd className="font-mono">{quote?formatMoney(quote.shipping_cents/100):formatMoney(estimatedShipping)}</dd></div>{quote&&quote.discount_cents>0&&<div className="flex justify-between"><dt className="text-black/50">Discount</dt><dd className="font-mono">−{formatMoney(quote.discount_cents/100)}</dd></div>}<div className="flex justify-between border-t border-black/15 pt-4 text-[13px]"><dt>Total</dt><dd className="font-mono">{quoteTotal}</dd></div></dl>
      <button type="button" onClick={submit} disabled={!complete||busy} className="mt-6 w-full bg-black px-5 py-4 font-mono text-[10px] font-semibold uppercase tracking-[.16em] text-white disabled:cursor-not-allowed disabled:opacity-25">{busy?"Processing…":`Pay now · ${quoteTotal}`}</button>
      <p className="mt-3 text-center text-[9px] leading-4 text-black/40">The selected provider may open its secure payment window after your order is confirmed.</p>
     </aside>
    </main>}
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
