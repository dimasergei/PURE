export type Variant = { size: string; priceUSD: number; bulkListUSD?: number };
export type SupplierReport = {
  lab: "Prodigy Labs" | "Janoshik Analytical" | "Other" | null;
  sampleId: string | null;
  reportDate: string | null;
  purity: string | null;
  pdfUrl: string | null;
};
export type Product = {
  id: string; name: string; category: string; description: string;
  image: string; variants: Variant[]; volumeTiers: { units: number; discountFromBulkList: number }[];
  coa: SupplierReport;
};

// Display data only. Prices are sourced from the current public catalog; report fields
// remain null unless a matching source record is confirmed for the exact sample/lot.
export const products: Product[] = [
  { id:"retatrutide", name:"Retatrutide", category:"Metabolic research", description:"Research material supplied in a sealed vial.", image:"https://getpurelabs.com/assets/products-pure/03_retatrutide_20mg.svg", variants:[{size:"10mg",priceUSD:55.39,bulkListUSD:78.95},{size:"15mg",priceUSD:69.42,bulkListUSD:88.95},{size:"20mg",priceUSD:83.44,bulkListUSD:129.95},{size:"30mg",priceUSD:104.47,bulkListUSD:163.95},{size:"40mg",priceUSD:125.51,bulkListUSD:174.95},{size:"60mg",priceUSD:153.55,bulkListUSD:184.95}], volumeTiers:[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}], coa:{lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null} },
  { id:"tirzepatide", name:"Tirzepatide", category:"Metabolic research", description:"Research material supplied in a sealed vial.", image:"https://getpurelabs.com/assets/products-pure/07_tirzepatide_10mg.svg", variants:[{size:"10mg",priceUSD:31.60,bulkListUSD:50.51},{size:"20mg",priceUSD:62.40,bulkListUSD:79.95},{size:"30mg",priceUSD:76.43,bulkListUSD:84.95},{size:"40mg",priceUSD:90.45,bulkListUSD:149.95},{size:"60mg",priceUSD:125.51,bulkListUSD:159.95}], volumeTiers:[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}], coa:{lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null} },
  { id:"semaglutide", name:"Semaglutide", category:"Metabolic research", description:"Research material supplied in a sealed vial.", image:"https://getpurelabs.com/assets/products-pure/12_semaglutide_10mg.svg", variants:[{size:"10mg",priceUSD:41.37,bulkListUSD:62.95},{size:"20mg",priceUSD:62.40,bulkListUSD:68.95},{size:"30mg",priceUSD:76.43,bulkListUSD:77.95}], volumeTiers:[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}], coa:{lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null} },
  { id:"bpc-157", name:"BPC-157", category:"Research compounds", description:"Research material supplied in a sealed vial.", image:"https://getpurelabs.com/assets/products-pure/20_bpc-157_5mg.svg", variants:[{size:"5mg",priceUSD:24.54,bulkListUSD:29.95},{size:"10mg",priceUSD:34.36,bulkListUSD:67.95}], volumeTiers:[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}], coa:{lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null} },
  { id:"ghk-cu", name:"GHK-Cu", category:"Research compounds", description:"Research material supplied in a sealed vial.", image:"https://getpurelabs.com/assets/products-pure/64_ghk-cu_50mg.svg", variants:[{size:"50mg",priceUSD:21.07,bulkListUSD:35.12},{size:"100mg",priceUSD:41.37,bulkListUSD:50.95}], volumeTiers:[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}], coa:{lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null} },
  { id:"nad", name:"NAD+", category:"Research compounds", description:"Research material supplied in a sealed vial.", image:"https://getpurelabs.com/assets/products-pure/44_nadplus_500mg.svg", variants:[{size:"500mg",priceUSD:84.95},{size:"1000mg",priceUSD:119.95}], volumeTiers:[{units:10,discountFromBulkList:50},{units:50,discountFromBulkList:60}], coa:{lab:null,sampleId:null,reportDate:null,purity:null,pdfUrl:null} }
];
