// The free engraving offered on every ring, in a box under the ring size buttons
// (src/components/commerce/product-detail.tsx). The bag keeps one line per engraving (cartLineKey in
// src/lib/product-options.ts), and checkout and discount quotes check it again with the same rules
// (selectStorefrontProducts in src/lib/admin-repository.ts) before it is written on the order and the invoice.
// Engraving is free: it never changes the price.
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const ENGRAVING_MAX_LENGTH = 30;

// Letters (accents are fine), numbers, spaces and a little punctuation. No emoji, no double quotes (the order
// writes the engraving between quotes) and no "·" (it separates the parts of an order line).
const ENGRAVING_CHARACTERS = /^[\p{Script=Latin}0-9 .,'&!?/+-]*$/u;

// What the shopper meant: one space between words and none at either end, composed accents, and straight
// apostrophes for the curly ones that phone keyboards type.
export function normalizeEngraving(value: string): string {
  return value.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
}

// Why an engraving cannot be ordered, or null when it can. The product page and checkout both call it.
export function engravingError(value: string): string | null {
  const text = normalizeEngraving(value);
  if (!text) return "Enter your engraving, or untick Add engraving.";
  if (text.length > ENGRAVING_MAX_LENGTH) return `An engraving can be up to ${ENGRAVING_MAX_LENGTH} characters.`;
  if (!ENGRAVING_CHARACTERS.test(text)) return "An engraving can use letters, numbers, spaces and . , ' & - ! ? / + only.";
  return null;
}

// How an engraving is written in the bag, on orders and on invoices.
export const engravingText = (text: string) => `Engraving “${text}”`;
