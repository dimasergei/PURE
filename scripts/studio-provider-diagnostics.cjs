'use strict';
// Read-only, non-blocking production deployment check. No prompt, inference,
// secret, balance or account identifier is logged. CI and previews skip it.
if(process.env.VERCEL_ENV==='production'&&process.env.OPENAI_API_KEY){
  (async()=>{
    try{
      const {providers,models}=await require('../lib/studio-provider').discoverProviders();
      const report=providers.map(p=>({provider:p.id,configured:p.configured,connected:p.connected,models:models.filter(m=>m.provider===p.id).length,code:p.error?.code||null,inference_verified:p.id==='openai'?false:p.connected}));
      console.log('[Studio provider diagnostics]',JSON.stringify(report));
    }catch{console.log('[Studio provider diagnostics] unavailable; check the owner-only Studio status.');}
  })();
}
if(process.env.VERCEL_ENV==='production'&&process.env.STRIPE_SECRET_KEY){
  (async()=>{
    try{
      const result=await require('../lib/studio-stripe').status();
      console.log('[Studio Stripe diagnostics]',JSON.stringify({configured:result.configured,connected:result.connected,access:result.access,mode:result.mode||null}));
    }catch{console.log('[Studio Stripe diagnostics] unavailable; check the owner-only Studio Connections panel.');}
  })();
}
