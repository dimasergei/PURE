const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const build=require('esbuild')
process.chdir(__dirname)
process.env.NODE_ENV='production'
const base=path.resolve(__dirname,'../../..')
const pub=base+'/public-build'
const target=path.resolve(__dirname,'../dist')
fs.mkdirSync(target,{recursive:true})
const json=p=>JSON.parse(fs.readFileSync(p))
const catalog=json(base+'/lib/catalog.json'), supplier=json(base+'/data/supplier-coas.json').reports
const manifest=json(base+'/assets/products-pure/manifest.json')
const pricing=require(base+'/display-pricing.js')
const spec=json('spec.json')
if (!fs.existsSync('src/TSCore.tsx')) throw Error('Supply the original Framer code components in host/src to regenerate this build.')
const images={}
const offline={}
const datauri=(k,content)=>'data:'+k+';base64,'+Buffer.from(content).toString('base64')
const image=(key,src,alt,custom)=>{
 images[key]={src,alt}
 const file=custom||fs.readFileSync(pub+src)
 offline[key]={alt,src:datauri(src.endsWith('svg')?'image/svg+xml':'image/webp',file)}
}
const products=['bpc-157','ghk-cu','tb-500'].map((id,i)=>{
 const {name,variants}=catalog.find(x=>x.id===id),{size,price}=variants[0]
 const file=manifest.find(y=>y.product_id===id&&y.size===size).file
 const art=fs.readFileSync(pub+'/'+file,'utf8')
 const space=art.replace('<svg ','<svg id="art" x="195" y="90" width="610" height="821" ').replace('width="1081" height="1455" viewBox=', 'viewBox=')
 // Lay the unchanged label artwork on a square stage. Only extend the outer background margins.
 const stage='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1160" height="1160" viewBox="0 0 1000 1000"><defs>'+space+'<g id="full"><use xlink:href="#art" transform="translate(591 0) scale(-2 1)"/><use xlink:href="#art" transform="translate(2409 0) scale(-2 1)"/><use xlink:href="#art"/></g></defs><use xlink:href="#full" transform="translate(0 367) scale(1 -3)"/><use xlink:href="#full" transform="translate(0 3637) scale(1 -3)"/><use xlink:href="#full"/></svg>'
 fs.writeFileSync(target+'/'+id+'.svg',stage)
 image('featured'+i,'/tesound/'+id+'.svg','PURE Labs '+name+' '+size+' research vial',stage)
 return {id,name,size,price,cad:pricing.cadCents(Math.round(price*100))/100}
})
image('float','/assets/hero-lab-pure.webp','PURE vial with outer carton')
image('cushion','/assets/pure-packaging-studio.webp','PURE packaging and vial')
image('hinge','/assets/pure-four-vial-case.webp','Four vials in a PURE laboratory supply case')
image('dial','/assets/pure-packaging-display-v4.webp','PURE materials in black packaging')
image('darkCup','/assets/pure-design/area-1.webp','Microscopic detail')
image('noise','/assets/research-vials-pure.webp','PURE vial and presentation box')
image('calm','/assets/pure-design/glass-still.webp','Glass detail')
image('terminal','/assets/pure-packaging-display-v2.webp','PURE case and vial')
image('morning','/assets/hero-lab-pure.webp','Printed vial identification')
image('night','/assets/pure-packaging-display-v3.webp','Laboratory materials')
image('space','/assets/research-vials-pure.webp','PURE research materials')
const totals={products:catalog.length,variants:catalog.reduce((n,p)=>n+p.variants.length,0),reports:supplier.length,guides:160}
fs.writeFileSync('dataset.json',JSON.stringify({products,images,totals}))
const replace=(s,a,b)=>{if(!s.includes(a))throw Error('Missing Framer input '+a);return s.replace(a,b)}
const apply={name:'pure-store-bindings',setup(builder){
 builder.onLoad({filter:/[/\\]src[/\\]TS.*\.tsx$/},args=>{
 let src=fs.readFileSync(args.path,'utf8')
 // Compile the source components with the host site's content and actions.
 // No canvas changes. Control definitions and demo data never drive the store.
 if(args.path.endsWith('TSReviews.tsx')){
  src=replace(src,'<Stars />','<span className="stars" aria-hidden="true">PDF ↗</span>')
  src=replace(src,'14px 1fr 34px','4ch 1fr 34px')
  src=replace(src,'{5 - i}','{p.barLabels[i]}')
  src=replace(src,'<p>“{r.quote}”</p>','<p><a href={r.link} style={{color:"inherit",textDecoration:"none"}}>{r.quote} ↗</a></p>')
 }
 if(args.path.endsWith('TSFooter.tsx')){
  src=replace(src,'type="email" name="email"','type="search" name="q"')
  src=replace(src,'method="post"','method="get"')
  src=replace(src,'target={p.formAction ? "_blank" : undefined}', 'target={undefined}')
  src=replace(src,'if (!p.formAction) e.preventDefault()', 'if ((window as any).PURE_CART_PREVIEW) {e.preventDefault(); const q=new FormData(e.currentTarget).get("q");window.open("https://getpurelabs.com/coas?q="+encodeURIComponent(String(q||"")),"_blank","noopener,noreferrer");return}')
  src=src.replaceAll('[type=email]','[type=search]')
 }
 return {contents:src,loader:'tsx'}
 })
}}
const fonts=fs.readFileSync(base+'/redesign/client/reference-theme.css','utf8').split('\n').filter(x=>x.startsWith('@font-face')&&x.includes('Geist')).join('\n')
let css='*,*::before,*::after{box-sizing:border-box}html,body{margin:0;padding:0;width:100%;background:#fff}body{font-family:Geist,sans-serif}html{scroll-behavior:smooth}button,input{font:inherit}button,a{-webkit-tap-highlight-color:transparent}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}'+fonts
css+='#pure .ts2foot .mark{font-size:calc((min(100cqw,1440px) - 2 * var(--pad)) * .205)}#pure .ts2buy :is(.gallery,.info,.thumbs,.qrow,.qrow .btn){min-width:0}@media(max-width:365px){#pure .ts2buy .qrow .btn,#pure .ts2bag .sbar .btn{padding-inline:11px;font-size:13px}#pure .ts2buy .qty button{width:34px}#pure .ts2bag .sbar{gap:7px}#pure .ts2bag .sbar .txt{font-size:12px}#pure .ts2bag .thumb{width:32px;height:32px}#pure .ts2bag .line{grid-template-columns:58px 1fr auto;gap:10px}#pure .ts2bag .line .ph{width:58px;height:58px}}'
css+='@media(max-width:900px){#pure .ts2hero .stage,#pure .ts2buy .shot{width:100%;align-self:start}}@media(max-width:370px){#pure .ts2hero .cta .btn{padding-inline:12px;font-size:14px}}'
const options={bundle:true,plugins:[apply],jsx:'automatic',alias:{framer:path.resolve('framer.js')},define:{'process.env.NODE_ENV':'"production"'},minify:true,legalComments:'inline',logLevel:'error'}
async function run(){
 await Promise.all([build.build({...options,entryPoints:['render.jsx'],outfile:'ssr.cjs',platform:'node',packages:'external',external:['react','react-dom']}),build.build({...options,entryPoints:['client.jsx'],outfile:'app.js',platform:'browser',target:'es2020'})])
 const body=require('./ssr.cjs').render()
 const files=['lib/catalog.json','config/catalog-availability-20261209.json','display-pricing.js','data/supplier-coas.json','assets/products-pure/manifest.json']
 fs.writeFileSync('../inputs.json',JSON.stringify(Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(base,file))).digest('hex')])),null,2)+'\n')
 const client=fs.readFileSync('app.js','utf8')
 function documentHtml(demo){
 const safe=x=>x.replace(/<\/script/gi,'<\\/script')
 let fontsCss=css
 if(demo)fontsCss=fontsCss.replace(/url\('([^']+)'\)/g,(_,src)=>"url('"+datauri('font/woff2',fs.readFileSync(pub+src))+"')")
 const before=demo?'<script>window.PURE_CART_PREVIEW=true;window.__pureImages='+safe(JSON.stringify(offline))+'</script>':''
 const js=demo?'<script>'+safe(client)+'</script>':'<script src="/tesound/app.js" defer></script>'
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>PURE Labs — Research peptides and lab reports</title><link rel="canonical" href="https://getpurelabs.com/"><style id="ts2-fonts">'+fontsCss+'</style><noscript><style>.rv{opacity:1!important;transform:none!important}</style></noscript></head><body><div id="pure">'+(demo?'':body)+'</div>'+before+js+'</body></html>'
 }
 fs.writeFileSync(target+'/index.html',documentHtml(false));fs.copyFileSync('app.js',target+'/app.js')
 fs.writeFileSync('../PURE-TESOUND.html',documentHtml(true))
 console.log('Framer sections',spec.length,'HTML',body.length,'JS',client.length,'Offline preview',fs.statSync('../PURE-TESOUND.html').size)
}
run().catch(e=>{console.error(e);process.exitCode=1})
