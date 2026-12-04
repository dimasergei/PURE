'use strict';
const terms=require('../config/launch-commercial-terms.json');
const checkout=require('../config/checkout.json');
const {publicConversion}=require('./new-purchase-policy');
module.exports=function storefrontTerms(){
 const conversion=publicConversion();
 return {version:terms.version,base_currency:terms.base_currency,manual_fulfillment:terms.manual_fulfillment,
  invoice_expiry_hours:terms.invoice_expiry_hours,memberships_enabled:conversion.memberships_enabled,rewards_earning_enabled:true,
  affiliate_commissions_enabled:terms.affiliate_commissions_enabled,gift_cards_enabled:terms.gift_cards_enabled, gift_card_checkout_path:'/gift-cards',
  conversion:{...conversion,free_shipping_threshold_cents:checkout.free_shipping_threshold_cents}};
};
