import type {Metadata} from "next";
import {notFound} from "next/navigation";
import Storefront from "@/components/storefront";
import {getProduct,products} from "@/lib/products";

export function generateStaticParams(){
 return products.map(product=>({slug:product.id}));
}

export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
 const {slug}=await params;
 const product=getProduct(slug);
 if(!product)return {title:"Product not found | PURE",robots:{index:false,follow:false}};
 const title=product.group==="Supplies"?`${product.name} | PURE`:`${product.name} Research Compound | PURE`;
 return {
  title,
  description:product.description,
  alternates:{canonical:`/product/${product.id}`},
  robots:{index:true,follow:true}
 };
}

export default async function ProductPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 if(!products.some(product=>product.id===slug))notFound();
 return <Storefront initialProductId={slug}/>;
}
