import ProductDetail from "@/components/product-detail";
import {products} from "@/lib/products";
import {notFound} from "next/navigation";
export function generateStaticParams(){return products.map(p=>({slug:p.id}));}
export default async function ProductPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;if(!products.some(p=>p.id===slug))notFound();return <ProductDetail id={slug}/>}