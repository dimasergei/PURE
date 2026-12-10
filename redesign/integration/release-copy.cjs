'use strict';

// The portable demo keeps its own explanatory copy. Only the integrated
// storefront uses these phrases, where the native PURE cart is available.
const releaseText = new Map([
  ['© 2026 PURE · Private preview', '© 2026 PURE'],
  ['Which currency does the catalogue show?', 'How do I see the price for a vial size?'],
  ['Catalogue prices in this preview are in US dollars. Each vial size displays its own price.', 'Select a size to see its price and currency. Your cart shows the subtotal for the quantity selected.'],
  ['This preview catalog displays US dollars. On a real order, check the final total, payment currency, delivery charge and taxes at checkout.', 'Compare prices in the same currency. At checkout, confirm the order total, payment currency, delivery charge and taxes.'],
  ['Ce catalogue de démonstration affiche les prix en dollars américains. Pour une commande réelle, vérifiez le montant, la devise de paiement, les frais de livraison et les taxes à la caisse.', 'Comparez les prix dans la même devise. À la caisse, vérifiez le montant total, la devise de paiement, les frais de livraison et les taxes.'],
  ['There is no size-matched supplier record in this preview.', 'We have not published a supplier report for this labelled size.'],
  ['to demo cart', 'to cart'],
]);

function polishReleaseCopy(source) {
  for (const [review, integrated] of releaseText) source=source.replaceAll(review, integrated);
  return source;
}

module.exports = {polishReleaseCopy};
