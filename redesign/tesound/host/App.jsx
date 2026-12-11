import React, {useEffect, useMemo, useState} from 'react'
import {useStore,money} from './src/TSCore.tsx'
import TSNav from './src/TSNav.tsx'
import TSHero from './src/TSHero.tsx'
import TSStatement from './src/TSStatement.tsx'
import TSSilence from './src/TSSilence.tsx'
import TSFeatures from './src/TSFeatures.tsx'
import TSDetails from './src/TSDetails.tsx'
import TSLifestyle from './src/TSLifestyle.tsx'
import TSCompare from './src/TSCompare.tsx'
import TSReviews from './src/TSReviews.tsx'
import TSBuy from './src/TSBuy.tsx'
import TSFAQ from './src/TSFAQ.tsx'
import TSFinal from './src/TSFinal.tsx'
import TSFooter from './src/TSFooter.tsx'
import TSBag from './src/TSBag.tsx'
import {content} from './content.js'
import {useCart} from './cart.js'
import spec from './spec.json'
import baseData from "./dataset.json"
const data=typeof window!=="undefined" && window.__pureImages ? {...baseData,images:window.__pureImages}:baseData
const sections={TSNav,TSHero,TSStatement,TSSilence,TSFeatures,TSDetails,TSLifestyle,TSCompare,TSReviews,TSBuy,TSFAQ,TSFinal,TSFooter,TSBag}
const aliases={catalog:'/shop', coas:'/coas',subscribe:'/subscribe-and-save',memberships:'/memberships',bulk:'/volume-pricing',pickup:'/shipping-policy'}
export default function App(){
 const [canada, setCanada] = useState(false)
 const currency = canada ? 'CA$' : '$'
 const store=useStore()
 const products=useMemo(()=>data.products.map((p,i)=>({...p,price:canada?p.cad:p.price,image:data.images['featured'+i]})),[canada])
 const current=products[store.finish]||products[0]
 const {message,clearMessage}=useCart(products,currency)
 useEffect(()=>{
  let live=true
  window.AltaLocale?.ready?.then(()=>{if(live)setCanada(window.AltaLocale.country==='CA')})
  const link=()=>{const hash=location.hash.slice(1);if(Object.hasOwn(aliases,hash))location.replace(new URL(aliases[hash],window.PURE_CART_PREVIEW?'https://getpurelabs.com':location.origin).href)}
  window.addEventListener('hashchange',link);link()
  return ()=>{live=false;window.removeEventListener('hashchange',link)}
 },[])
 const copy=content({images:data.images,products,current,currency,price:money(current.price,currency),free:canada?150:100,totals:data.totals})
 return <>
 {spec.map(({key,settings})=>{const Component=sections[key];return <Component key={key} style={{width:'100%',height:key==='TSNav'?'1px':'auto'}} {...settings} {...copy[key]}/>})}
 {message?<button role="status" onClick={clearMessage} style={{position:'fixed',zIndex:2147483646,bottom:26,left:'50%',transform:'translateX(-50%)',padding:'18px 23px',width:'min(420px,88vw)',color:'white',border:'1px solid #333',borderRadius:'24px',font:'500 15px/1.45 Geist,Arial',background:'#101010'}}>{message} ×</button>:null}
 </>
}
