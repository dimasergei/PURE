'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict')
const src=__dirname
const target=path.resolve(src,'../reference')
fs.mkdirSync(target,{recursive:true})
const read=(...segments)=>fs.readFileSync(path.join(...segments),'utf8')
const components=JSON.parse(read(src,'props.json'))
assert.equal(components.length,14)
const names=components.map(({name})=>name.replaceAll(' ',''))
const css = [
  '*,:before,:after{box-sizing:border-box}html,body{width:100%;margin:0;padding:0;background:#fff}html{scroll-behavior:smooth}button,input{font:inherit}button,a{-webkit-tap-highlight-color:transparent}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}',
  '@media(max-width:900px){#root .ts2hero .stage,#root .ts2buy .shot{width:100%;align-self:start}}',
  '@media(max-width:390px){#root .ts2hero .cta .btn{padding-inline:16px}#root .ts2bag .sbar{gap:7px}#root .ts2bag .sbar .btn{padding-inline:12px;font-size:13px}}',
  '@media(max-width:360px){#root .ts2buy :is(.gallery,.info,.thumbs,.qrow,.qrow .btn){min-width:0}#root .ts2buy .qrow .btn{padding-inline:12px}#root .ts2buy .qty button{width:34px}}',
  ...['Geist','Geist Mono'].map(font=>{
    const filename=font.toLowerCase().replaceAll(' ','-')+'-latin.woff2'
    const data=fs.readFileSync(path.resolve(__dirname,'../../../public-build/assets/pure-design',filename))
    return '@font-face{font-family:"'+font+'";font-display:swap;font-weight:100 900;font-style:normal;src:url("data:font/woff2;base64,'+data.toString('base64')+'") format("woff2")}'
  })
].join('\n')
const settings=components.map(({settings})=>JSON.parse(JSON.stringify(settings,(_,v)=> v&&v.type==='number'?v.value:v)))
// Keep the demo catalog separate from the store. Format unit prices once.
settings[names.indexOf('TSNav')].brand = 'PURE'
Object.assign(settings[names.indexOf('TSHero')], {badge:'New', chip:'PURE RT3 — Now shipping', line1:'Pure Peptides.', line2:'Nothing else.'})
const buy = settings[names.indexOf('TSBuy')]
const price99 = n => (Math.floor(n) * 100 + 99) / 100
buy.price = price99(buy.price)
buy.comparePrice = price99(buy.comparePrice)
const priceLabel = buy.currency + buy.price.toFixed(2)
settings[names.indexOf('TSNav')].buyLabel = 'Buy — ' + priceLabel
Object.assign(settings[names.indexOf('TSHero')], {primaryPrice:priceLabel, stagePrice:priceLabel})
settings[names.indexOf('TSFinal')].buttonPrice = priceLabel
settings[names.indexOf('TSBag')].price = buy.price
// A .99 price does not divide evenly into four installments.
buy.splitText = 'Or 4 interest-free payments of about'
const code=[
  'import React from "react";import {createRoot} from "react-dom/client";import {getStore,setStore} from "./src/TSCore.tsx";',
  ...names.map(name=>'import '+name+' from "./src/'+name+'.tsx";'),
  'const components=['+names.join(',')+'];const props='+JSON.stringify(settings)+';',
  'createRoot(document.getElementById("root")).render(<>{components.map((Block,i)=><Block key={i} style={{width:"100%",height:i===0?"1px":"auto"}} {...props[i]}/>)}</>);',
  'document.addEventListener("click",e=>{const a=e.target.closest("a[href]");if(!a)return;const url=a.getAttribute("href"); if(url==="/"){e.preventDefault();location.hash="top"}else if(url==="/bag"){e.preventDefault();if(!getStore().bagOpen)setStore({bagOpen:true,menuOpen:false});else if(getStore().bag.length)alert("TESOUND template preview. No checkout service is connected.")}else if(url.indexOf("/")===0){e.preventDefault();alert("This page belongs to the full Framer project. The reference file contains the homepage only.")}}, true);'
].join('\n')
const file=path.join(__dirname,'../PURE-TESOUND.html')
const esbuild=require(path.join(src,'node_modules/esbuild'))
let js=esbuild.buildSync({
  stdin:{contents:code,resolveDir:src,loader:'jsx'},bundle:true,minify:true,treeShaking:true,legalComments:'inline',write:false,logLevel:'error',
  jsx:'automatic', platform:'browser',target:'es2020',alias:{framer:path.join(src,'framer.js')},
  define:{'process.env.NODE_ENV':'"production"'}
}).outputFiles[0].text
const images=Array.from(read(src,'src/TSCore.tsx').matchAll(/^\s+(\w+): "(https:\/\/framerusercontent\.com\/images\/\w+\.(jpg|png))"/gm))
assert.equal(images.length,14)
const head='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>PURE — TESOUND preview</title><style id="ts2-fonts">'+css+'</style></head><body><div id="root"></div>'
for(const [,key,url] of images) assert.ok(js.includes(url), key)
fs.writeFileSync(path.join(target,'app.js'),js)
fs.writeFileSync(path.join(target,'index.html'), head+'<script src="/tesound/app.js"></script></body></html>')
if (!process.env.TESOUND_MEDIA) {
  console.log('Prepared the template with the original Framer image URLs.')
  process.exit(0)
}
const missing=[]
const loaded=[]
for(const [,key,url,ext] of images){
  const dir=path.resolve(process.env.TESOUND_MEDIA)
  const file=[key+'.'+ext,key+'.webp',path.basename(url),key+'.jpeg',key+'.png',key+'.jpg'].map(f=>path.join(dir,f)).find(f=>fs.existsSync(f)&&fs.statSync(f).size>1200)
  if(!file){missing.push(key);continue}
  const img=fs.readFileSync(file)
  const type=img[0]===0x89?'png':img[0]===0xff?'jpeg':img.toString('ascii',8,12)==='WEBP'?'webp':img.toString('ascii',4,8)==='ftyp'?'avif':''
  if(!type){missing.push(key);continue}
  assert(js.includes(url))
  js=js.replaceAll(url,'data:image/'+type+';base64,'+img.toString('base64'))
  loaded.push(key)
}
assert.deepEqual(missing,[])
const html=head+'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script></body></html>'
fs.writeFileSync(file,html)
console.log(JSON.stringify({file,sections:names.length,embedded:loaded.length,remote:missing,bytes:Buffer.byteLength(html)}))
