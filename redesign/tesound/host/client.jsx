import React from 'react'
import {hydrateRoot,createRoot} from 'react-dom/client'
import App from './App.jsx'
const offline=!!window.PURE_CART_PREVIEW
const locale={country:null}
locale.ready=offline ? Promise.resolve() : fetch('/api/customer-config?display_locale=country',{signal:window.AbortSignal?.timeout?.(4500)}).then(r=>r.ok?r.json():null).then(x=>{locale.country=x?.country||null}).catch(()=>{})
window.AltaLocale=locale
if(offline){
 document.addEventListener('click',event=>{
  const a=event.target.closest('a[href^="/"]')
  if(!a||a.getAttribute('href')==='/cart')return
  event.preventDefault()
  window.open(new URL(a.getAttribute('href'),'https://getpurelabs.com').href,'_blank','noopener,noreferrer')
 },true)
}
if(offline)createRoot(document.getElementById('pure')).render(<App/>);else hydrateRoot(document.getElementById('pure'),<App/>)
