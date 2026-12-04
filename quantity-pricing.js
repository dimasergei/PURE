/* PURE quantity savings: regular cart uses ordinary unit prices.
   Bulk Orders apply one rate to the quantity per compound across strengths. */
(function(){
'use strict';
const TIERS=Object.freeze([{min:50,bps:6000},{min:10,bps:5000},{min:1,bps:0}]);
const regularTiers=Object.freeze(TIERS.map(tier=>Object.freeze({min:tier.min,bps:0})));
function promotionsPaused(){
 if(typeof module==='object'&&module.exports)return require('./config/checkout.json').promotions.paused;
 return typeof document!=='undefined'&&document.documentElement?.hasAttribute('data-promotions-paused');
}
function bulkRate(units){if(!Number.isSafeInteger(units)||units<0||units>6000)throw Error('Invalid bulk quantity');return promotionsPaused()?0:units>=50?6000:units>=10?5000:0;}
function bulkDiscountCents(grossCents,units){if(!Number.isSafeInteger(grossCents)||grossCents<0||grossCents>100000000)throw Error('Invalid bulk amount');return Math.round(grossCents*bulkRate(units)/10000);}
function basisPoints(qty){if(!Number.isSafeInteger(qty)||qty<1||qty>100)throw Error('Invalid regular quantity');return 0;}
function discountCents(unitCents,qty){if(!Number.isSafeInteger(unitCents)||unitCents<1||unitCents>1000000||!Number.isSafeInteger(qty)||qty<1||qty>100)throw Error('Invalid product price or quantity');return 0;}
function totalCents(unitCents,qty){return unitCents*qty-discountCents(unitCents,qty);}
const api=Object.freeze({get TIERS(){return promotionsPaused()?regularTiers:TIERS;},bulkRate,bulkDiscountCents,basisPoints,discountCents,totalCents,VERSION:'pure-bulk-2026-11-v2'});
if(typeof module==='object'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.PureQuantityPricing=api;
})();
