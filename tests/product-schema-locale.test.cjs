'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {productSchema}=require('../seo-build.cjs');
const {skuKey}=require('../lib/commerce-eligibility.js');
const catalog=require('../lib/catalog.json');
const manifest=require('../assets/products-pure/manifest.json');
const pricing=require('../display-pricing.js');
const {availabilityFor,availabilityConfirmedOn}=require('../lib/product-availability.cjs');
const availabilitySnapshot=require('../config/catalog-availability-20261209.json');
const {site}=require('../config/site.ts');
const images=new Map(manifest.map(item=>[item.product_id+':'+item.size,'/'+item.file]));
const variants=schema=>schema.hasVariant||[schema];

test('all product schemas identify exact catalog variants, unique SKUs, images and factual prices',()=>{
  const allSKUs=new Set(),allURLs=new Set();
  for(const product of catalog){
    const canonical=site.origin+'/product/'+product.id;
    const imageForVariant=variant=>site.origin+images.get(product.id+':'+variant.size);
    for(const currency of ['CAD','USD']){
      const schema=productSchema(product,canonical,currency,imageForVariant,site.name);
      assert.equal(schema['@type'],product.variants.length>1?'ProductGroup':'Product',product.id);
      if(product.variants.length>1){
        assert.deepEqual(schema.variesBy,['https://schema.org/size']);
        assert.ok(schema.productGroupID);
        assert.equal(schema.offers,undefined);
      }
      assert.equal(variants(schema).length,product.variants.length);
      variants(schema).forEach((item,index)=>{
        const variant=product.variants[index],sourceCents=Math.round(variant.price*100);
        const url=canonical+'?size='+encodeURIComponent(variant.size);
        assert.equal(item['@type'],'Product');
        assert.equal(item.name,product.name+' '+variant.size);
        assert.equal(item.size,variant.size);
        assert.equal(item.sku,skuKey(product.id,variant.size));
        assert.equal(item.url,url);assert.equal(item.offers.url,url);
        assert.equal(item.image,imageForVariant(variant));
        assert.ok(images.has(product.id+':'+variant.size));
        assert.equal(item.offers.price,((currency==='CAD'?pricing.cadCents(sourceCents):sourceCents)/100).toFixed(2));
        assert.equal(item.offers.priceCurrency,currency);
        assert.equal(item.offers.availability,'https://schema.org/InStock');
        assert.equal(item.availability,undefined);
        for(const field of ['inventoryLevel','review','aggregateRating','gtin','gtin8','gtin12','gtin13','gtin14','mpn']){
          assert.equal(item[field],undefined);assert.equal(item.offers[field],undefined);
        }
        if(currency==='CAD'){
          assert.ok(!allSKUs.has(item.sku),'unique SKU '+item.sku);allSKUs.add(item.sku);
          assert.ok(!allURLs.has(item.url),'unique URL '+item.url);allURLs.add(item.url);
        }
      });
    }
  }
  assert.equal(allSKUs.size,catalog.reduce((count,product)=>count+product.variants.length,0));
});

test('owner confirmation covers exactly the 84 named variants and never infers availability for a future variant',()=>{
  assert.equal(availabilityConfirmedOn,'2026-12-09');
  assert.equal(availabilitySnapshot.confirmed_by,'business_owner');
  assert.equal(availabilitySnapshot.variants.length,84);
  const keys=availabilitySnapshot.variants.map(item=>JSON.stringify([item.product_id,item.size]));
  assert.equal(new Set(keys).size,84);
  assert.deepEqual([...keys].sort(),catalog.flatMap(product=>product.variants.map(variant=>JSON.stringify([product.id,variant.size]))).sort());
  for(const item of availabilitySnapshot.variants)assert.equal(availabilityFor(item.product_id,item.size),'https://schema.org/InStock');
  assert.equal(availabilityFor('new-research-material','10mg'),null);
  assert.equal(availabilityFor('bpc-157','999mg'),null);
  assert.equal(availabilityFor('bpc-157','5 mg'),null,'only the exact recorded size matches');
  const product=catalog.find(item=>item.id==='bpc-157');
  const extended={...product,variants:[...product.variants,{size:'999mg',price:1}]};
  const schema=productSchema(extended,site.origin+'/product/'+product.id,'CAD',null,site.name);
  assert.ok(schema.hasVariant.slice(0,-1).every(item=>item.offers.availability==='https://schema.org/InStock'));
  assert.equal(schema.hasVariant.at(-1).offers.availability,undefined);
  const unknown=productSchema({...product,id:'new-research-material'},site.origin+'/product/new-research-material','CAD',null,site.name);
  assert.ok(variants(unknown).every(item=>item.offers.availability===undefined));
});

test('structured offers follow displayed regional prices and recover after unavailable rates',async t=>{
  const product=catalog.find(item=>item.id==='bpc-157'),canonical=site.origin+'/product/'+product.id;
  const schema=productSchema(product,canonical,'CAD',variant=>site.origin+images.get(product.id+':'+variant.size),site.name);
  const unrelated={'@type':'BreadcrumbList',name:'Unchanged catalogue breadcrumb'};
  const dom=new JSDOM('<!doctype html><html><head></head><body><p>Unchanged product content</p></body></html>',{runScripts:'outside-only',url:canonical});
  t.after(()=>dom.window.close());
  const {window:w}=dom,d=w.document,node=d.createElement('script');
  node.type='application/ld+json';node.textContent=JSON.stringify({'@context':'https://schema.org','@graph':[schema,unrelated]});
  node.dataset.pureOfferSourceUsd=JSON.stringify(Object.fromEntries(product.variants.map(variant=>[canonical+'?size='+encodeURIComponent(variant.size),Math.round(variant.price*100)])));
  d.head.append(node);
  let currency='CAD',rate=pricing.reference.usdToCad,listener;
  w.AltaLocale={get effectiveCurrency(){return currency;},convertUsdCents:cents=>rate===null?null:Math.round(cents*rate),onChange:callback=>{listener=callback;},ready:Promise.resolve()};
  w.eval(fs.readFileSync(path.join(__dirname,'../product-schema.js'),'utf8'));
  await Promise.resolve();
  const read=()=>JSON.parse(node.textContent)['@graph'];
  assert.deepEqual(read(),[schema,unrelated],'initial CAD source remains intact');
  currency='USD';rate=1;listener({reason:'currency'});
  assert.deepEqual(variants(read()[0]).map(item=>item.offers.price),product.variants.map(variant=>variant.price.toFixed(2)));
  assert.ok(variants(read()[0]).every(item=>item.offers.priceCurrency==='USD'));
  currency='EUR';rate=null;listener({reason:'rates'});
  assert.ok(variants(read()[0]).every(item=>!item.offers),'unavailable prices are not advertised as CAD');
  rate=0.92;listener({reason:'rates'});
  assert.deepEqual(variants(read()[0]).map(item=>item.offers.price),product.variants.map(variant=>(Math.round(Math.round(variant.price*100)*rate)/100).toFixed(2)));
  assert.ok(variants(read()[0]).every(item=>item.offers.priceCurrency==='EUR'));
  currency='CAD';rate=pricing.reference.usdToCad;listener({reason:'currency'});
  assert.deepEqual(read(),[schema,unrelated],'the original offer data restores without accumulating conversions');
  assert.equal(d.body.textContent,'Unchanged product content');
});
