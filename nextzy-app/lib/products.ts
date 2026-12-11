export type Variant = { size: string; priceUSD: number; bulkListUSD?: number };
export type SupplierReport = { lab: "Prodigy Labs" | "Janoshik Analytical" | "Other" | null; sampleId: string | null; reportDate: string | null; purity: string | null; pdfUrl: string | null };
export type Product = { id:string; code:string; name:string; category:string; description:string; image:string; variants:Variant[]; volumeTiers:{units:number;discountFromBulkList:number}[]; coa:SupplierReport };
const tiers=[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}];
const noReport:SupplierReport={lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null};
const make=(id:string,code:string,name:string,category:string,image:string,variants:Variant[],description:string):Product=>({id,code,name,category,image,variants,description,volumeTiers:tiers,coa:noReport});
export const products:Product[]=[
make("retatrutide","RT-01","Retatrutide","Metabolic research","https://getpurelabs.com/assets/products-pure/01_retatrutide_10mg.svg",[{size:"10mg",priceUSD:55.39,bulkListUSD:78.95},{size:"30mg",priceUSD:104.47,bulkListUSD:163.95}],"Research material supplied in a sealed vial."),
make("tirzepatide","TZ-01","Tirzepatide","Metabolic research","https://getpurelabs.com/assets/products-pure/07_tirzepatide_10mg.svg",[{size:"10mg",priceUSD:31.60,bulkListUSD:50.51},{size:"20mg",priceUSD:62.40,bulkListUSD:79.95}],"Research material supplied in a sealed vial."),
make("semaglutide","SM-01","Semaglutide","Metabolic research","https://getpurelabs.com/assets/products-pure/12_semaglutide_10mg.svg",[{size:"10mg",priceUSD:41.37,bulkListUSD:62.95}],"Research material supplied in a sealed vial."),
make("cagrilintide","CG-01","Cagrilintide","Metabolic research","https://getpurelabs.com/assets/products-pure/76_cagrilintide_5mg.svg",[{size:"5mg",priceUSD:99.95},{size:"10mg",priceUSD:109.95}],"Research material supplied in a sealed vial."),
make("bpc-157","BP-01","BPC-157","Research compounds","https://getpurelabs.com/assets/products-pure/20_bpc-157_5mg.svg",[{size:"5mg",priceUSD:24.54,bulkListUSD:29.95},{size:"10mg",priceUSD:34.36,bulkListUSD:67.95}],"Research material supplied in a sealed vial."),
make("tb-500","TB-01","TB-500","Research compounds","https://getpurelabs.com/assets/products-pure/22_tb-500_5mg.svg",[{size:"5mg",priceUSD:27.35,bulkListUSD:41.95},{size:"10mg",priceUSD:41.37,bulkListUSD:53.95}],"Research material supplied in a sealed vial."),
make("bpc-tb-500","WV-01","Wolverine","Research blends","https://getpurelabs.com/assets/products-pure/wolverine-5mg-5mg.svg",[{size:"5mg/5mg",priceUSD:48.38,bulkListUSD:79.95}],"BPC-157 / TB-500 research blend. Mass is listed per component."),
make("kpv","KP-01","KPV","Research compounds","https://getpurelabs.com/assets/products-pure/27_kpv_5mg.svg",[{size:"5mg",priceUSD:26.95}],"Research material supplied in a sealed vial."),
make("ghk-cu","GH-01","GHK-Cu","Research compounds","https://getpurelabs.com/assets/products-pure/64_ghk-cu_50mg.svg",[{size:"50mg",priceUSD:21.07,bulkListUSD:35.12},{size:"100mg",priceUSD:41.37,bulkListUSD:50.95}],"Research material supplied in a sealed vial."),
make("glow","GL-01","Glow","Research blends","https://getpurelabs.com/assets/products-pure/68_glow_70mg.svg",[{size:"70mg",priceUSD:74.95}],"Three-component research blend supplied as a single 70mg vial."),
make("cjc-ipamorelin","CI-01","CJC-1295 / Ipamorelin","Research blends","https://getpurelabs.com/assets/products-pure/36_cjc_ipamorelin_10mg_10mg.svg",[{size:"10mg/10mg",priceUSD:68.95}],"Premixed research blend. Mass is listed per component."),
make("nad","ND-01","NAD+","Research compounds","https://getpurelabs.com/assets/products-pure/44_nadplus_500mg.svg",[{size:"500mg",priceUSD:84.95}],"Research material supplied in a sealed vial.")
];
export function getProduct(id:string){return products.find(p=>p.id===id)}
export const usd=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n);
