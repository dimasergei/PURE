import type { Tier } from './tiers';
export interface Job {id: string; tier: Tier; cron: string | null; tools: readonly string[]; maxWrites: number; snapshot: readonly string[]; judgment: boolean; writtenAsset?: boolean; contested?: boolean; instruction: string}
const READ = ['read_snapshot','calculate','read_connection','list_connections','find_connection_tools','web_fetch'];
const job = (id: string, tier: Tier, cron: string | null, snapshot: string[], instruction: string, options: Partial<Job> = {}): Job =>
  Object.freeze({id,tier,cron,tools: Object.freeze([...READ]),maxWrites:1,snapshot:Object.freeze(snapshot),judgment:false,instruction,...options});
export const JOBS: Readonly<Record<string, Job>> = Object.freeze(Object.fromEntries([
  job('stock-cover','T0','0 13 * * *',['stock_cover'],'Report stock cover and missing demand links. Use on_hand / avg_daily_units_14d. Never treat unknown demand as zero.',{tools:[...READ,'read_inventory_item']}),
  job('reorder-point','T0','15 13 * * *',['stock_cover','supplier_orders'],'Calculate reorder thresholds only from verified demand and lead times. Stage changes with their evidence.',{tools:[...READ,'read_inventory_item','propose_inventory_change']}),
  job('price-watch','T0','0 14 * * *',['catalog_prices'],'Compare verified catalog prices with observed competitor prices. Report old net, new net and units required to hold contribution for every proposal. Missing costs make net null.'),
  job('cart-recovery','T0','0 15 * * *',['cart_recovery'],'Prepare recovery drafts only for eligible consented recipients in the snapshot. No invented carts, discounts or recipients.',{writtenAsset:true,tools:[...READ,'propose_connection_change']}),
  job('winback','T0','0 15 * * 1',['winback'],'Prepare winback drafts from verified purchase and consent data. Preserve suppression lists.',{writtenAsset:true,tools:[...READ,'propose_connection_change']}),
  job('review-request','T0','30 15 * * *',['review_candidates'],'Prepare review requests only where delivery is confirmed and contact is permitted. Do not claim shipment or delivery from an order status alone.',{writtenAsset:true,tools:[...READ,'propose_connection_change']}),
  job('daily-brief','T0','0 13 * * *',['orders_14d','margin_14d','stock_cover','support_queue'],'State the next decision and the two verified numbers that justify it. Prioritize gross margin, then cash velocity. Flag fewer than 14 days of coverage.'),
  job('ad-copy','T2',null,['catalog_prices'],'Draft research-use-only advertising from verified product facts. No disease or human-use claims. No unsupported purity, testing, availability or promotion claims.',{judgment:true,writtenAsset:true}),
  job('supplier-chase','T2','0 16 * * 1-5',['supplier_orders'],'Assess outstanding supplier commitments and draft a precise follow-up using actual order references and agreed dates.',{judgment:true,writtenAsset:true,tools:[...READ,'propose_connection_change']}),
  job('stockout-risk','T0','30 13 * * *',['stock_cover','supplier_orders'],'Rank stockout risks from verified cover and inbound dates. Missing links or lead times remain null.',{tools:[...READ,'read_inventory_item']}),
  job('margin-audit','T2','0 17 * * *',['margin_14d','orders_14d','catalog_prices'],'Audit realized contribution after actual discounts, cost, shipping and fees. Separate currencies. BOGO is a unit lever; compare net before bulk tiers. State old net/new net/hold-contribution units for every price proposal.',{judgment:true}),
  job('support-triage','T0','0 * * * *',['support_queue'],'Classify support requests from the snapshot, identify missing information, and prepare replies. Never claim a refund, shipment or sent message without a receipt.',{tools:[...READ,'propose_connection_change']}),
  job('chat','T2',null,['operator_context'],'Answer the owner using the supplied message and verified context. Research business facts through read tools. Stage any requested change for approval.',{judgment:true,tools:[...READ,'read_inventory_item','propose_inventory_change','propose_connection_change']})
].map(value => [value.id,value])));
export function getJob(id: string): Job | undefined { return Object.hasOwn(JOBS, id) ? JOBS[id] : undefined; }
export function publicJobs(): Omit<Job,'instruction'>[] { return Object.values(JOBS).map(({instruction: _instruction,...value}) => value); }
