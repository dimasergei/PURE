import type {Metadata} from "next";
import ProductDetail from "@/components/product-detail";
import {getProduct,products} from "@/lib/products";
import {notFound} from "next/navigation";
export function generateStaticParams(){return products.map(p=>({slug:p.id}));}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
 const {slug}=await params;const product=getProduct(slug);if(!product)return {title:"Product not found | PURE",robots:{index:false,follow:false}};
 return {title:`${product.name} Research Compound | PURE`,description:product.description,alternates:{canonical:`/product/${product.id}`},robots:{index:true,follow:true}};
}
export default async function ProductPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;if(!products.some(p=>p.id===slug))notFound();return <ProductDetail id={slug}/>}