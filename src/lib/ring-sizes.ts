// Ring sizes for every ring (jewelry type "ring"). The product page shows them as buttons where the
// Setting buttons used to be (src/components/commerce/product-detail.tsx), the bag keeps one line per
// size (src/components/commerce/cart-store.tsx), and checkout refuses a ring without one
// (selectStorefrontProducts in src/lib/admin-repository.ts).
//
// These are the India sizes of the ring size guide (src/app/ring-sizing/page.tsx), which tells shoppers
// to measure their finger in millimetres and read off the India size. Keep the two lists the same.
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const RING_SIZES = ["6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18"] as const;
export type RingSize = typeof RING_SIZES[number];

export const isRingSize = (value: unknown): value is RingSize => typeof value === "string" && (RING_SIZES as readonly string[]).includes(value);

// How a ring size is written in the bag, on orders and on invoices.
export const ringSizeText = (size: string) => `Ring size ${size} (India)`;
