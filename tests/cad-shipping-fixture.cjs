'use strict';
const fx = {fx_ppm:1375000,source:'Bank of Canada',series:'FXUSDCAD',rate_date:'2026-11-26',
  quoted_at:'2026-11-26T23:59:59.999Z',expires_at:'2026-11-27T00:29:59.999Z',token:'fixture-signed-cad-shipping-rate'};
const resolver = {async resolve({token, strict}) {
  if (strict && token !== fx.token) throw Object.assign(Error('Refresh the CAD shipping quote.'), {status:409});
  return {...fx};
}};
module.exports = {fx,resolver};
