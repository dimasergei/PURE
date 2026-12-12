export type CheckoutMethod={
 id:string;
 label:string;
 kind:string;
 currency:string;
 native_provider?:string|null;
 payment_kind?:string|null;
 sale_scope?:string|null;
 countries?:string[];
 network_label?:string;
};
export type DeliveryOption={id:string;kind:"shipping"|"extra";label:string;price_cents:number;enabled:boolean;description?:string};
export type CheckoutPublicData={
 config:{version:string;shipping_countries:string[]};
 delivery_options:DeliveryOption[];
 shipping_zones:{US:Record<string,number>;CA:Record<string,number>;OTHER:Record<string,number>;unavailable_countries?:string[]};
 capabilities?:{card?:boolean;apple_pay?:boolean;google_pay?:boolean};
 methods:CheckoutMethod[];
 guest_methods:string[];
};
export type CheckoutQuote={
 quote:string;subtotal_cents:number;discount_cents:number;shipping_cents:number;tax_cents:number;total_cents:number;currency:string;
 total_cad_cents?:number|null;estimated_cad?:boolean;fx_quote?:string|null;shipping_fx_quote?:string|null;method_id:string;
};
export type GuestCheckoutPayload={
 guest:true;kind:"goods";id:string;email:string;items:{id:string;size:string;qty:number}[];
 address:{line1:string;line2:string;city:string;region:string;postal_code:string;country:string};
 name:string;organization:string;research_use:true;consent:true;method_id:string;points:0;credit_cents:0;coupon:"";
 delivery:{shipping:string;extras:string[]};checkout_version:string;fx_quote?:string;
};

async function json<T>(response:Response):Promise<T>{
 const body=await response.json().catch(()=>({error:"Checkout returned an unreadable response."}));
 if(!response.ok)throw new Error(typeof body?.error==="string"?body.error:"Checkout could not be completed.");
 return body as T;
}
export async function loadCheckoutConfig():Promise<CheckoutPublicData>{
 return json<CheckoutPublicData>(await fetch("/api/customer-config?checkout=public",{credentials:"same-origin",cache:"no-store"}));
}
export async function quoteGuestOrder(payload:GuestCheckoutPayload):Promise<CheckoutQuote>{
 return json<CheckoutQuote>(await fetch("/api/customer-config?checkout=guest",{
  method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,action:"quote"})
 }));
}
export async function placeGuestOrder(payload:GuestCheckoutPayload,quote:CheckoutQuote):Promise<Record<string,unknown>>{
 const request=quote.fx_quote?{...payload,fx_quote:quote.fx_quote}:payload;
 const placed=await json<Record<string,unknown>>(await fetch("/api/customer-config?checkout=guest",{
  method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({...request,action:"place",quote:quote.quote})
 }));
 try{window.localStorage.removeItem("pp-cart");}catch{}
 window.dispatchEvent(new CustomEvent("pure:cart-change",{detail:{count:0,lines:[]}}));
 return placed;
}

export type PaymentStart={state?:string;redirect_url?:string|null;settlement_address?:string|null;amount_cents?:number;currency?:string;attempt_id?:string;error_message?:string};
export async function startGuestPayment(input:{invoiceId:string;quote:CheckoutQuote;method:CheckoutMethod;email:string;name:string;address:GuestCheckoutPayload["address"]}):Promise<PaymentStart>{
 const names=input.name.trim().split(/\s+/),first=names.shift()||"Customer",last=names.join(" ")||first;
 try{
  return await json<PaymentStart>(await fetch(`/api/checkout?native=customer&invoice=${encodeURIComponent(input.invoiceId)}`,{
   method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({
    action:"pay",invoice_id:input.invoiceId,attempt_id:crypto.randomUUID(),
    confirm_amount_cents:input.quote.total_cents,confirm_currency:input.quote.currency,consent:true,
    redirect_notice_ack:input.method.native_provider==="pure_gateway",
    crypto_conversion_consent:input.method.native_provider==="peptidepay",
    billing:{email:input.email,first_name:first,last_name:last,address1:input.address.line1,city:input.address.city,state:input.address.region,zip:input.address.postal_code,country:input.address.country}
   })
  }));
 }catch(reason){
  return {state:"payment_pending",error_message:reason instanceof Error?reason.message:"Payment activation is pending."};
 }
}
