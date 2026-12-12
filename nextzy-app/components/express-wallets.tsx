"use client";

import {useEffect,useRef,useState} from "react";
import type {StripeExpressCheckoutElement} from "@stripe/stripe-js";
import type {CartLine} from "@/lib/cart";
import {readCart,writeCart} from "@/lib/cart";
import {
 CheckoutMethod,DeliveryOption,GuestCheckoutPayload,guestPaymentPath,matchesOrder,
 placeGuestOrder,quoteGuestOrder,startCardSession,validQuote
} from "@/lib/checkout";

type Props = {
 lines: CartLine[];
 method: CheckoutMethod;
 country: string;
 shipping: DeliveryOption;
 version: string;
 busy: boolean;
 begin: ()=>boolean;
 end: ()=>void;
 recover: (path:string)=>void;
};
type Estimate = {currency:string;total_cents:number;shipping_cents:number;method_id:string;publishableKey:string};

export default function ExpressWallets(props:Props){
 const {lines,method,country,shipping,version}=props;
 const mount=useRef<HTMLDivElement>(null);
 const consent=useRef<HTMLInputElement>(null);
 const current=useRef(props);
 const [ready,setReady]=useState(false);
 const [message,setMessage]=useState("");
 const [processing,setProcessing]=useState(false);
 const [retry,setRetry]=useState(0);
 useEffect(()=>{current.current=props;});

 useEffect(()=>{
  const node=mount.current;
  if(!node)return;
  const controller=new AbortController();
  const {signal}=controller;
  let element:StripeExpressCheckoutElement|undefined;
  let confirming=false;
  let opened=false;
  let revision=0;
  const items=lines.map(({id,size,qty})=>({id,size,qty}));
  const delivery={shipping:shipping.id,extras:[]};
  const countries=["CA","US"].filter(code=>!method.countries?.length||method.countries.includes(code));
  const sameCart=()=>JSON.stringify(lines)===JSON.stringify(readCart());
  setReady(false);
  setMessage("");
  if(consent.current)consent.current.checked=false;

  async function estimate(destination:string):Promise<Estimate>{
   if(!countries.includes(destination))throw Error("Unavailable destination");
   const res=await fetch("/api/customer-config?checkout=guest",{
    method:"POST",credentials:"same-origin",cache:"no-store",signal,
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"wallet-estimate",items,method_id:method.id,country:destination,delivery,checkout_version:version})
   });
   if(!res.ok)throw Error("Estimate unavailable");
   const amount:Estimate=await res.json();
   if(amount.method_id!==method.id||amount.currency!==method.currency||
      !Number.isSafeInteger(amount.total_cents)||amount.total_cents<50||
      !Number.isSafeInteger(amount.shipping_cents)||amount.shipping_cents<0||
      !/^pk_(live|test)_[A-Za-z0-9_]{12,240}$/.test(amount.publishableKey))throw Error("Invalid estimate");
   return amount;
  }
  async function connect(){
   let destination=country;
   let amount=await estimate(country);
   if(signal.aborted)return;
   const {loadStripe}=await import("@stripe/stripe-js/pure");
   const stripe=await loadStripe(amount.publishableKey);
   if(!stripe||signal.aborted)return;
   const elements=stripe.elements({
    mode:"payment",amount:amount.total_cents,currency:amount.currency.toLowerCase(),
    appearance:{variables:{borderRadius:"0px"}}
   });
   const rates=()=>[{id:shipping.id,displayName:shipping.label,amount:amount.shipping_cents}];
   element=elements.create("expressCheckout",{
    business:{name:"PURE"},buttonHeight:50,layout:{maxColumns:2,maxRows:2,overflow:"never"},
    paymentMethods:{applePay:"always",googlePay:"always",paypal:"never",link:"never",klarna:"never",amazonPay:"never"},
    paymentMethodOrder:["apple_pay","google_pay"],
    buttonTheme:{applePay:"black",googlePay:"black"},buttonType:{applePay:"check-out",googlePay:"checkout"},
    emailRequired:true,shippingAddressRequired:true,allowedShippingCountries:countries,shippingRates:rates()
   });
   element.on("ready",({availablePaymentMethods:m})=>{
    if(!signal.aborted)setReady(Boolean(m?.applePay||m?.googlePay));
   });
   element.on("availablepaymentmethodschange",({paymentMethods:m})=>{
    if(!signal.aborted)setReady(Boolean(m?.applePay?.available||m?.googlePay?.available));
   });
   element.on("loaderror",()=>{if(!signal.aborted)setReady(false);});
   element.on("click",event=>{
    if(signal.aborted||confirming||current.current.busy||!sameCart()||!consent.current?.checked){
     event.reject();
     if(!consent.current?.checked){setMessage("Confirm the terms below to use express checkout.");consent.current?.focus();}
     return;
    }
    setMessage("");
    opened=true;
    event.resolve({shippingRates:rates()});
   });
   element.on("shippingaddresschange",async event=>{
    const id=++revision;
    const next=event.address.country;
    try{
     if(next!==destination){
      const updated=await estimate(next);
      if(signal.aborted||id!==revision||updated.publishableKey!==amount.publishableKey)throw Error("New estimate required");
      amount=updated;destination=next;
      elements.update({amount:amount.total_cents});
     }
     event.resolve({shippingRates:rates()});
    }catch{event.reject();}
   });
   element.on("shippingratechange",event=>{
    if(event.shippingRate.id===shipping.id)event.resolve();
    else event.reject();
   });
   element.on("cancel",()=>{
    opened=false;
    revision++;
    if(!confirming&&destination!==country)setRetry(n=>n+1);
   });
   element.on("confirm",async event=>{
    const wallet=event.expressPaymentType;
    const address=event.shippingAddress?.address;
    const name=event.shippingAddress?.name?.trim();
    const email=event.billingDetails?.email?.trim();
    if(confirming)return;
    if(!opened||signal.aborted||!consent.current?.checked||!sameCart()||
       (wallet!=="apple_pay"&&wallet!=="google_pay")){
     event.paymentFailed({reason:"fail"});return;
    }
    if(!name||!email||!address?.line1||!address.city||!address.postal_code||!address.state||
       address.country!==destination||(event.shippingRate&&event.shippingRate.id!==shipping.id)){
     event.paymentFailed({reason:"invalid_shipping_address"});
     setMessage("Check your email and shipping address or use the form below.");return;
    }
    if(!current.current.begin()){event.paymentFailed({reason:"fail"});return;}
    confirming=true;setProcessing(true);
    const request:GuestCheckoutPayload={
     id:crypto.randomUUID(),guest:true,kind:"goods",items,delivery,email,name,organization:"",
     address:{line1:address.line1,line2:address.line2||"",city:address.city,region:address.state,
       postal_code:address.postal_code,country:address.country},
     method_id:method.id,checkout_version:version,research_use:true,consent:true,points:0,credit_cents:0,coupon:""
    };
    let recovery="";
    let placed=false;
    let error="Unable to verify this wallet. Use the form below.";
    try{
     const submitted=await elements.submit();
     if(submitted.error)throw Error("Incomplete wallet data");
     const quote=await quoteGuestOrder(request);
     if(!validQuote(quote,method)||quote.total_cents!==amount.total_cents||
        quote.shipping_cents!==amount.shipping_cents||!sameCart()||signal.aborted||!consent.current?.checked){
      error="Your total changed. Review the order below before paying.";
      throw Error("Review required");
     }
     const receipt=guestPaymentPath(request.id,method);
     const order=await placeGuestOrder(request,quote).catch(reason=>{
      // An explicit rejection has no receipt. A timeout may have created an order.
      if(reason?.status>=400&&reason.status<500)error="Order declined. Check your details below before trying again.";
      else recovery=receipt;
      throw reason;
     });
     recovery=receipt;
     if(!matchesOrder(order,request.id,quote,method))throw Error("Order mismatch");
     placed=true;
     if(order.replayed)throw Error("Resume the existing invoice");
     const session=await startCardSession(request,quote,method,wallet);
     const details=session.wallet;
     if(!details||details.publishableKey!==amount.publishableKey){
      recovery=session.url;
      throw Error("Resume the hosted payment");
     }
     // Stripe returns to the same server-verified order flow used by hosted cards.
     const url=new URL("/return",session.url);
     url.searchParams.set("pi",details.paymentIntentId);
     const result=await stripe.confirmPayment({
      elements,clientSecret:details.clientSecret,confirmParams:{return_url:url.href},redirect:"if_required"
     });
     if(result.error||result.paymentIntent?.id!==details.paymentIntentId||
        !["succeeded","processing","requires_capture"].includes(result.paymentIntent.status)){
      throw Error("Check the existing invoice");
     }
     if(sameCart())writeCart([]);
     window.location.assign(url.href);
    }catch{
     try{event.paymentFailed({reason:"fail"});}catch{ /* The wallet sheet may already have closed. */ }
     if(recovery){
      if(placed&&sameCart())writeCart([]);
      current.current.recover(recovery);
     }else setMessage(error);
     opened=false;confirming=false;setProcessing(false);current.current.end();
    }
   });
   if(node)element.mount(node);
  }
  const timer=setTimeout(()=>{connect().catch(()=>{if(!signal.aborted)setReady(false);});},160);
  return ()=>{clearTimeout(timer);controller.abort();element?.destroy();};
 },[lines,method,country,shipping,version,retry]);

 return <section aria-label="Express checkout" aria-hidden={!ready} className={ready?"mb-8 min-w-0":"invisible absolute inset-x-0 h-0 overflow-hidden"}>
  <h2 className="mb-4 text-[14px] font-semibold uppercase tracking-[.04em] sm:text-[16px]">Express checkout</h2>
  <div ref={mount} className={props.busy?"pointer-events-none":""}/>
  <label className="mt-3 flex items-start gap-3 text-[12px] leading-5 text-black/70">
   <input ref={consent} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-black" onChange={()=>setMessage("")}/>
   <span>I agree to the <a href="/store-terms" className="underline">Terms</a> and <a href="/store-privacy" className="underline">Privacy Policy</a> and confirm laboratory research only, with no human or animal use.</span>
  </label>
  <p className="mt-2 text-[12px] leading-5 text-black/60">PURE is the seller. Stripe processes your wallet payment. You’ll return through {new URL(method.gateway_origin!).hostname}.</p>
  {processing&&<p role="status" className="mt-2 text-sm">Verifying payment…</p>}
  {message&&<p role="alert" className="mt-2 text-sm">{message}</p>}
  <div className="mt-6 flex items-center gap-4 text-[12px] uppercase text-black/55"><span className="h-px flex-1 bg-black/15"/>Or<span className="h-px flex-1 bg-black/15"/></div>
 </section>;
}
