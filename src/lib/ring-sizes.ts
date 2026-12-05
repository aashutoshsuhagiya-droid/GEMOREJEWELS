// Ring sizes for every ring (jewelry type "ring"). The product page lists them in a dropdown under the
// diamond size (src/components/commerce/product-detail.tsx), the bag keeps one line per
// size (src/components/commerce/cart-store.tsx), and checkout refuses a ring without one
// (selectStorefrontProducts in src/lib/admin-repository.ts).
//
// These are US sizes, 3 to 13 in half sizes. The ring size guide (src/app/ring-sizing/page.tsx) prints this
// same chart and tells shoppers to measure their finger in millimetres and read off the US size.
// A US size is an inside diameter of 11.63 mm plus 0.8128 mm per size, and the circumference is that
// times pi. tests/domain.test.mjs checks every row against this, so a row cannot drift from its millimetres.
// Orders placed before 2026-12-05 used India sizes 6 to 18 and say "(India)" in their own text.
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const RING_SIZE_CHART = [
  { us: "3", diameter: "14.1", circumference: "44.2" },
  { us: "3.5", diameter: "14.5", circumference: "45.5" },
  { us: "4", diameter: "14.9", circumference: "46.8" },
  { us: "4.5", diameter: "15.3", circumference: "48.0" },
  { us: "5", diameter: "15.7", circumference: "49.3" },
  { us: "5.5", diameter: "16.1", circumference: "50.6" },
  { us: "6", diameter: "16.5", circumference: "51.9" },
  { us: "6.5", diameter: "16.9", circumference: "53.1" },
  { us: "7", diameter: "17.3", circumference: "54.4" },
  { us: "7.5", diameter: "17.7", circumference: "55.7" },
  { us: "8", diameter: "18.1", circumference: "57.0" },
  { us: "8.5", diameter: "18.5", circumference: "58.2" },
  { us: "9", diameter: "18.9", circumference: "59.5" },
  { us: "9.5", diameter: "19.4", circumference: "60.8" },
  { us: "10", diameter: "19.8", circumference: "62.1" },
  { us: "10.5", diameter: "20.2", circumference: "63.3" },
  { us: "11", diameter: "20.6", circumference: "64.6" },
  { us: "11.5", diameter: "21.0", circumference: "65.9" },
  { us: "12", diameter: "21.4", circumference: "67.2" },
  { us: "12.5", diameter: "21.8", circumference: "68.5" },
  { us: "13", diameter: "22.2", circumference: "69.7" },
] as const;

export const RING_SIZES = RING_SIZE_CHART.map(row => row.us);
export type RingSize = typeof RING_SIZES[number];

export const isRingSize = (value: unknown): value is RingSize => typeof value === "string" && (RING_SIZES as readonly string[]).includes(value);

// How a ring size is written in the bag, on orders and on invoices.
export const ringSizeText = (size: string) => `Ring size ${size} (US)`;
