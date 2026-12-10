/* Public examples use the same unit conversion and quantity discount as checkout. */
(function(root,factory){
  'use strict';
  if(typeof module==='object'&&module.exports){module.exports=factory(require('./quantity-pricing.js'));return;}
  const api=factory(root.PureQuantityPricing);
  function connect(){
    const locale=root.AltaLocale;
    if(!locale||typeof locale.convertUsdCents!=='function')return;
    const format=(cents,currency)=>new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(cents/100);
    function update(){
      const currency=locale.effectiveCurrency||locale.currency;
      if(!['CAD','USD'].includes(currency))return;
      for(const label of document.querySelectorAll('[data-bulk-example-currency]'))label.textContent=currency;
      for(const row of document.querySelectorAll('[data-bulk-example]')){
        for(const cell of row.querySelectorAll('[data-example-qty]')){
          const qty=Number(cell.dataset.exampleQty),unit=Number(qty===1?row.dataset.retailUsdCents:row.dataset.bulkUsdCents);
          const result=api.quote(unit,qty,locale.convertUsdCents.bind(locale));
          cell.querySelector('[data-example-total]').textContent=format(result.totalCents,currency);
          const average=cell.querySelector('[data-example-unit]');
          if(average)average.textContent=format(result.totalCents/qty,currency)+'/vial';
        }
      }
    }
    update();locale.onChange?.(update);Promise.resolve(locale.ready).then(update).catch(()=>{});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',connect,{once:true});else connect();
})(typeof globalThis==='object'?globalThis:this,function(quantity){
  'use strict';
  function quote(unitUsdCents,qty,convert){
    if(!Number.isSafeInteger(unitUsdCents)||unitUsdCents<0||![1,10,50].includes(qty))throw Error('Invalid bulk price example');
    const unitCents=convert(unitUsdCents);
    if(!Number.isSafeInteger(unitCents)||unitCents<0)throw Error('Invalid converted unit price');
    const gross=unitCents*qty;
    return {unitCents,totalCents:gross-(qty===1?0:quantity.bulkDiscountCents(gross,qty))};
  }
  return {quote};
});
