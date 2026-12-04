// What an order costs: the subtotal of its lines, minus a discount, plus GST on what is left, plus shipping.
// The normal checkout (createStorefrontOrder in src/lib/admin-repository.ts) and the Shop Pay button both
// work their amounts out here, so the two can never charge different amounts for the same piece.
//
// No runtime imports: tests/domain.test.mjs imports this file directly.

// Shipping on an order below the store's free-shipping threshold, in US dollars.
export const STANDARD_SHIPPING_USD = 16;

export type OrderTotalsInput = {
  lines: ReadonlyArray<{ price: number; quantity: number }>;
  discount?: { amount: number; shippingFree: boolean };
  gstRate: number;
  freeShippingThreshold: number;
};

export type OrderTotals = { subtotal: number; discountAmount: number; taxableSubtotal: number; gstAmount: number; shipping: number; totalUsd: number };

export function orderTotals({ lines, discount, gstRate, freeShippingThreshold }: OrderTotalsInput): OrderTotals {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const discountAmount = discount?.amount ?? 0;
  const taxableSubtotal = Math.max(0, subtotal - discountAmount);
  const gstAmount = Math.round(taxableSubtotal * gstRate / 100);
  const shipping = discount?.shippingFree || taxableSubtotal >= freeShippingThreshold ? 0 : STANDARD_SHIPPING_USD;
  const totalUsd = taxableSubtotal + gstAmount + shipping;
  return { subtotal, discountAmount, taxableSubtotal, gstAmount, shipping, totalUsd };
}
