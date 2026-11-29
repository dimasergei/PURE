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
