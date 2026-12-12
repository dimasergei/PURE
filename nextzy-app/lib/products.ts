export type Variant={size:string;priceUSD:number;bulkListUSD?:number};
export type SupplierReport={size:string;lab:string;reportId:string;reportDate:string;lot:string;pdfUrl:string;supplier:string;reportClient:string;scope:"supplier_reference";inventoryLotLinked:false;purity:string|null};
export type Product={id:string;code:string;name:string;category:string;description:string;image:string;variants:Variant[];volumeTiers:{units:number;discountFromBulkList:number}[];reports:SupplierReport[]};

const tiers=[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}];
const make=(id:string,code:string,name:string,category:string,image:string,variants:Variant[],description:string,reports:SupplierReport[]=[]):Product=>({id,code,name,category,image,variants,description,volumeTiers:tiers,reports});

export const products:Product[]=[
 make("retatrutide","RT-01","Retatrutide","Metabolic research","https://getpurelabs.com/assets/products-pure/01_retatrutide_10mg.svg",[{size:"10mg",priceUSD:55.39,bulkListUSD:78.95},{size:"30mg",priceUSD:104.47,bulkListUSD:163.95}],"Triple-agonist research peptide supplied as a lyophilized vial.",[
  {size:"10mg",lab:"Prodigy Labs",reportId:"PL-COA-20260909-C02D",reportDate:"2026-09-09",lot:"Not stated; laboratory sample 202608-LIF-001",pdfUrl:"https://lifelinkresearch.com/wp-content/uploads/2026/06/2026-September-COA-Retatrutide-10mg_1-1.png",supplier:"PeptideDropship / Life Link Research",reportClient:"Life Link Research",scope:"supplier_reference",inventoryLotLinked:false,purity:null},
  {size:"30mg",lab:"Janoshik Analytical",reportId:"#102107",reportDate:"2026-01-27",lot:"WBS20260130",pdfUrl:"https://becky.wbspeptide.com/catalog/COA/102107-RT_30_D14D7EHWHFH9_01.png",supplier:"WBS Peptide",reportClient:"WBS Peptide Manufacturers",scope:"supplier_reference",inventoryLotLinked:false,purity:null}
 ]),
 make("tirzepatide","TZ-01","Tirzepatide","Metabolic research","https://getpurelabs.com/assets/products-pure/07_tirzepatide_10mg.svg",[{size:"10mg",priceUSD:31.60,bulkListUSD:50.51},{size:"20mg",priceUSD:62.40,bulkListUSD:79.95}],"Dual incretin-receptor research peptide in lyophilized vials.",[
  {size:"10mg",lab:"Janoshik Analytical",reportId:"#205037",reportDate:"2026-07-28",lot:"WBS410002-9630",pdfUrl:"https://becky.wbspeptide.com/catalog/COA/205037-Tr_10_mg_MDTR34NN18JH.png",supplier:"WBS Peptide",reportClient:"WBS Peptide Manufacturers",scope:"supplier_reference",inventoryLotLinked:false,purity:null}
 ]),
 make("semaglutide","SM-01","Semaglutide","Metabolic research","https://getpurelabs.com/assets/products-pure/12_semaglutide_10mg.svg",[{size:"10mg",priceUSD:41.37,bulkListUSD:62.95}],"GLP-1 receptor agonist analog for laboratory research."),
 make("cagrilintide","CG-01","Cagrilintide","Metabolic research","https://getpurelabs.com/assets/products-pure/76_cagrilintide_5mg.svg",[{size:"5mg",priceUSD:99.95},{size:"10mg",priceUSD:109.95}],"Long-acting amylin analog for metabolic research.",[
  {size:"5mg",lab:"Prime Analytical Laboratories, LLC",reportId:"RP218-17Apr26-1",reportDate:"2026-04-22",lot:"Not Provided (as stated on report)",pdfUrl:"https://lifelinkresearch.com/wp-content/uploads/2025/06/LLR-COA-Cagrilintide-5mg-2026.jpg",supplier:"PeptideDropship / Life Link Research",reportClient:"Life Link Research",scope:"supplier_reference",inventoryLotLinked:false,purity:null},
  {size:"10mg",lab:"Accurate Test Labs",reportId:"ATL-37503",reportDate:"2026-07-14",lot:"FLL-0629",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/Cagrilintide%2010mg%20FLL-0629.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.57% total purity"}
 ]),
 make("bpc-157","BP-01","BPC-157","Research compounds","https://getpurelabs.com/assets/products-pure/20_bpc-157_5mg.svg",[{size:"5mg",priceUSD:24.54,bulkListUSD:29.95},{size:"10mg",priceUSD:34.36,bulkListUSD:67.95}],"Synthetic gastric pentadecapeptide fragment for tissue research.",[
  {size:"5mg",lab:"Optiq Health Labs, LLC",reportId:"0327.OPT.260729-R1",reportDate:"2026-08-03",lot:"KIZN072426",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/BPC-157%205mg%20KIZN072426.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.23%"},
  {size:"10mg",lab:"Optiq Health Labs, LLC",reportId:"0292.OPT.260727-R1",reportDate:"2026-07-29",lot:"1070-TSBN/TSBN-112A",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/BPC-157%2010mg%201070-TSBN-TSBN-112A.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.64%"}
 ]),
 make("tb-500","TB-01","TB-500","Research compounds","https://getpurelabs.com/assets/products-pure/22_tb-500_5mg.svg",[{size:"5mg",priceUSD:27.35,bulkListUSD:41.95},{size:"10mg",priceUSD:41.37,bulkListUSD:53.95}],"Thymosin beta-4 fragment supplied as a lyophilized research vial.",[
  {size:"10mg",lab:"Optiq Health Labs, LLC",reportId:"0320.OPT.260729-R1",reportDate:"2026-08-03",lot:"KIZN072426",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/TB-500%2010mg%20KIZN072426.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.06%"}
 ]),
 make("bpc-tb-500","WV-01","Wolverine","Research blends","https://getpurelabs.com/assets/products-pure/wolverine-5mg-5mg.svg",[{size:"5mg/5mg",priceUSD:48.38,bulkListUSD:79.95}],"Premixed BPC-157 and TB-500 research blend. Mass is listed per component."),
 make("kpv","KP-01","KPV","Research compounds","https://getpurelabs.com/assets/products-pure/27_kpv_5mg.svg",[{size:"5mg",priceUSD:26.95}],"Alpha-MSH tripeptide fragment for inflammatory-pathway research."),
 make("ghk-cu","GH-01","GHK-Cu","Research compounds","https://getpurelabs.com/assets/products-pure/64_ghk-cu_50mg.svg",[{size:"50mg",priceUSD:21.07,bulkListUSD:35.12},{size:"100mg",priceUSD:41.37,bulkListUSD:50.95}],"Copper-binding tripeptide for extracellular-matrix research.",[
  {size:"50mg",lab:"Accurate Test Labs",reportId:"ATL-37542",reportDate:"2026-07-14",lot:"FLL-0629",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/GHK-Cu%2050mg%20FLL-0629.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.78% total purity"},
  {size:"100mg",lab:"Accurate Test Labs",reportId:"ATL-37528",reportDate:"2026-07-14",lot:"FLL-0629",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/GHK-Cu%20100mg%20FLL-0629.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.99% total purity"}
 ]),
 make("glow","GL-01","Glow","Research blends","https://getpurelabs.com/assets/products-pure/68_glow_70mg.svg",[{size:"70mg",priceUSD:74.95}],"Three-component research blend supplied as a single 70mg vial.",[
  {size:"70mg",lab:"Optiq Health Labs, LLC",reportId:"0324.OPT.260729-R1",reportDate:"2026-08-03",lot:"KIZN072426",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/GLOW%2070mg%20KIZN072426.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.91%"}
 ]),
 make("cjc-ipamorelin","CI-01","CJC/Ipamorelin","Research blends","https://getpurelabs.com/assets/products-pure/36_cjc_ipamorelin_10mg_10mg.svg",[{size:"10mg/10mg",priceUSD:68.95}],"Premixed GHRH analog and Ipamorelin. Mass is listed per component."),
 make("nad","ND-01","NAD+","Research compounds","https://getpurelabs.com/assets/products-pure/44_nadplus_500mg.svg",[{size:"500mg",priceUSD:84.95}],"Nicotinamide adenine dinucleotide for redox research.",[
  {size:"500mg",lab:"Optiq Health Labs, LLC",reportId:"0296.OPT.260729-R1",reportDate:"2026-08-03",lot:"KIZN072426",pdfUrl:"https://pub-82f90d490a8048aa9629f0ae3ea6f567.r2.dev/COA/NAD+%20500mg%20KIZN072426.pdf",supplier:"99PurityPeptides",reportClient:"Wholesale Peptide Supply",scope:"supplier_reference",inventoryLotLinked:false,purity:"99.81%"}
 ])
];

export function getProduct(id:string){return products.find(product=>product.id===id)}
export const usd=(amount:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(amount);
