'use strict';

const fs=require('fs');
const path=require('path');
const sharp=require('sharp');

const PROMPT=`Create a single 3-by-3 product photography contact sheet for a minimalist premium laboratory-supplies ecommerce store. EXACTLY nine equal square cells, no borders, no gutters, no captions, no text, no logos, no labels. Every object must be fully inside its cell, centered, front three-quarter studio view, seamless pure white background, subtle realistic soft gray contact shadow, high-key commercial lighting, photorealistic materials, extremely sharp clean ecommerce photography, no hands, no people, no decorative props.
Cell mapping left to right. Row 1: one clear 3 mL pharmaceutical glass vial with black ribbed flip-off cap and a blank matte-black rectangular label area; three separate 1 mL insulin syringes with orange safety caps arranged as a compact bundle; a tidy stack of sterile alcohol prep pad sachets in white foil packets. Row 2: one clear 10 mL bacteriostatic-water style pharmaceutical vial with black ribbed cap and blank matte-black rectangular label area; a compact black molded vial organizer tray holding six empty clear capped vials; a compact matte-black insulated zip travel pouch for laboratory vials. Row 3: a small white clinical sharps container with a red locking lid; a neat bundle of six black silicone vial protective caps; a compact countertop portable mini refrigerator with white body and black digital temperature window.
Maintain consistent camera height, focal length, object scale, lighting direction and shadow softness across all nine cells. Photoreal product catalog photography, not illustration, not cartoon, no visible CGI artifacts, no background gradients and no extra objects.`;

const compounds=[
 ['retatrutide','RETATRUTIDE','RT-01'],['tirzepatide','TIRZEPATIDE','TZ-01'],['semaglutide','SEMAGLUTIDE','SM-01'],
 ['cagrilintide','CAGRILINTIDE','CG-01'],['bpc-157','BPC-157','BP-01'],['tb-500','TB-500','TB-01'],
 ['bpc-tb-500','WOLVERINE','WV-01'],['kpv','KPV','KP-01'],['ghk-cu','GHK-CU','GH-01'],
 ['glow','GLOW','GL-01'],['cjc-ipamorelin','CJC / IPAMORELIN','CI-01'],['nad','NAD+','ND-01']
];
const supplies=[
 ['insulin-syringes',1,0],['alcohol-prep-pads',2,0],['bacteriostatic-water',0,1],['vial-organizer',1,1],
 ['insulated-travel-pouch',2,1],['sharps-container',0,2],['silicone-vial-caps',1,2],['portable-peptide-fridge',2,2]
];

function xml(value){return String(value).replace(/[<>&'\"]/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','\"':'&quot;'}[char]));}
function label(name,code,fontData){
 const nameSize=name.length>15?27:name.length>11?32:38;
 return Buffer.from(`<svg width="1200" height="1200" xmlns="http://www.w3.org/2000/svg">
  <style>@font-face{font-family:PureLabel;src:url(data:font/truetype;base64,${fontData}) format('truetype')} text{font-family:PureLabel,sans-serif}</style>
  <rect x="397" y="615" width="355" height="292" rx="13" fill="#080808"/>
  <text x="426" y="666" font-size="30" font-weight="700" fill="#fff" letter-spacing="2">PURE.</text>
  <line x1="426" y1="688" x2="723" y2="688" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>
  <text x="426" y="762" font-size="${nameSize}" font-weight="700" fill="#fff" letter-spacing="1">${xml(name)}</text>
  <text x="426" y="858" font-size="24" font-weight="700" fill="#aaa" letter-spacing="3">${xml(code)}</text>
 </svg>`);
}

module.exports=async(req,res)=>{
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Use POST.'});}
 if(process.env.VERCEL_ENV==='production')return res.status(404).end();
 try{
  const [{generateImage},{put}]=await Promise.all([import('ai'),import('@vercel/blob')]);
  const fontData=fs.readFileSync(path.join(process.cwd(),'scripts','label-type','RobotoCondensed.ttf')).toString('base64');
  const {image}=await generateImage({model:'bfl/flux-2-klein-4b',prompt:PROMPT,size:'1536x1536'});
  const sheet=Buffer.from(image.uint8Array);
  const metadata=await sharp(sheet).metadata();
  if(!metadata.width||!metadata.height||metadata.width<900||metadata.height<900)throw new Error('The generated contact sheet was too small.');
  const cellWidth=Math.floor(metadata.width/3),cellHeight=Math.floor(metadata.height/3);
  const crop=async(col,row)=>sharp(sheet).extract({left:col*cellWidth,top:row*cellHeight,width:cellWidth,height:cellHeight}).resize(1200,1200,{fit:'fill',kernel:'lanczos3'});
  const urls={};
  const sheetBlob=await put('pure-products/hyperreal-v2/contact-sheet.webp',sheet,{access:'public',addRandomSuffix:false,allowOverwrite:true,contentType:image.mediaType||'image/webp',cacheControlMaxAge:31536000});
  for(const [id,name,code] of compounds){
   const output=await (await crop(0,0)).composite([{input:label(name,code,fontData)}]).webp({quality:90,effort:5,smartSubsample:true}).toBuffer();
   const blob=await put(`pure-products/hyperreal-v2/${id}.webp`,output,{access:'public',addRandomSuffix:false,allowOverwrite:true,contentType:'image/webp',cacheControlMaxAge:31536000});
   urls[id]=blob.url;
  }
  for(const [id,col,row] of supplies){
   const output=await (await crop(col,row)).webp({quality:90,effort:5,smartSubsample:true}).toBuffer();
   const blob=await put(`pure-products/hyperreal-v2/${id}.webp`,output,{access:'public',addRandomSuffix:false,allowOverwrite:true,contentType:'image/webp',cacheControlMaxAge:31536000});
   urls[id]=blob.url;
  }
  res.setHeader('Cache-Control','no-store');
  return res.status(200).json({sheet:sheetBlob.url,width:metadata.width,height:metadata.height,assets:urls});
 }catch(error){
  console.error(error);
  return res.status(500).json({error:error instanceof Error?error.message:'Image generation failed.'});
 }
};
module.exports.config={maxDuration:300};
