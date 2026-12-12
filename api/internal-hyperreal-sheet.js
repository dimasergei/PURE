'use strict';
const PROMPT=`Create a single 3-by-3 product photography contact sheet for a minimalist premium laboratory-supplies ecommerce store. EXACTLY nine equal square cells, no borders, no gutters, no captions, no text, no logos, no labels. Every object fully inside its cell, centered, front three-quarter studio view, seamless pure white background, subtle realistic soft gray contact shadow, high-key commercial lighting, photorealistic materials, sharp clean ecommerce photography, no people, no decorative props.
Cell mapping left to right: Row 1: one clear 3 mL pharmaceutical glass vial with black ribbed flip-off cap and blank matte-black rectangular label area; three separate 1 mL insulin syringes with orange safety caps arranged as a compact bundle; tidy stack of sterile alcohol prep pad sachets in white foil packets. Row 2: one clear 10 mL bacteriostatic-water style pharmaceutical vial with black ribbed cap and blank matte-black label; compact black molded vial organizer tray holding six empty clear capped vials; compact matte-black insulated zip travel pouch for laboratory vials. Row 3: small white clinical sharps container with red locking lid; neat bundle of six black silicone vial protective caps; compact countertop portable mini refrigerator with white body and black digital temperature window.
Consistent camera height, focal length, object scale, lighting direction, and shadow softness across all nine cells. Photoreal product catalog photography, not illustration, not cartoon, no visible CGI artifacts, no background gradients, no extra objects.`;
module.exports=async(req,res)=>{
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Use POST.'});}
 if(process.env.VERCEL_ENV==='production')return res.status(404).end();
 try{
  const {generateImage}=await import('ai');
  const {image}=await generateImage({model:'bfl/flux-2-klein-4b',prompt:PROMPT,size:'1536x1536'});
  const bytes=Buffer.from(image.uint8Array);
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type',image.mediaType||'image/webp');
  res.setHeader('Content-Length',String(bytes.length));
  return res.status(200).send(bytes);
 }catch(error){
  console.error(error);
  return res.status(500).json({error:error instanceof Error?error.message:'Image generation failed.'});
 }
};
module.exports.config={maxDuration:300};
