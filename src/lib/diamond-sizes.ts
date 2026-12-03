// Diamond size options for single-stone pieces: solitaire rings, pendants, chain bracelets and studs.
// The admin turns them on for each product and gives every size its own USD price
// (src/components/admin/connected-product-editor.tsx). The product page lists the sizes in a dropdown
// (src/components/commerce/product-detail.tsx), and checkout charges the price of the size the shopper
// chose (selectStorefrontProducts in src/lib/admin-repository.ts).
//
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const DIAMOND_SIZES = ["0.50ct", "0.75ct", "1.00ct", "1.50ct", "2.00ct", "2.50ct", "3.00ct", "3.50ct", "4.00ct", "4.50ct", "5.00ct"] as const;
export type DiamondSize = typeof DIAMOND_SIZES[number];

// The USD price of the whole piece at each size, before the metal surcharge. A size with no price is not offered.
export type DiamondSizePrices = Partial<Record<DiamondSize, number>>;
export type DiamondSizeChoice = { carat: string; usdPrice: number };

type SizedProduct = { carat: string; priceUsd: number; diamondSizeOptions?: boolean; diamondSizePrices?: DiamondSizePrices };

// "1.00ct", "1ct" and "1.0 ct" are all 1. Anything that does not start with a number is NaN.
export const caratValue = (carat: string) => Number.parseFloat(carat);

export const isDiamondSizePrice = (price: unknown): price is number => typeof price === "number" && Number.isFinite(price) && price > 0 && price <= 1_000_000;

// The sizes the product page offers, smallest first, or undefined when the product offers none.
// The product's own carat is always one of them, at the product's own price, so the page opens on the
// price the product card shows. A standard size equal to the product's own carat is left out.
export function diamondSizeChoices(product: SizedProduct): DiamondSizeChoice[] | undefined {
  if (product.diamondSizeOptions !== true) return undefined;
  const own = caratValue(product.carat);
  const choices: DiamondSizeChoice[] = [{ carat: product.carat, usdPrice: product.priceUsd }];
  for (const size of DIAMOND_SIZES) {
    const price = product.diamondSizePrices?.[size];
    if (caratValue(size) !== own && isDiamondSizePrice(price)) choices.push({ carat: size, usdPrice: price });
  }
  if (choices.length < 2) return undefined;
  return choices.sort((a, b) => caratValue(a.carat) - caratValue(b.carat));
}

// Why a product's size settings cannot be saved, or null when they can. The admin editor and the admin
// API (src/app/api/admin/[resource]/route.ts) both call it, so the rules live in one place.
export function diamondSizeError(value: { carat?: unknown; priceUsd?: unknown; diamondSizeOptions?: unknown; diamondSizePrices?: unknown }): string | null {
  const { diamondSizeOptions: enabled, diamondSizePrices: prices } = value;
  if (enabled !== undefined && typeof enabled !== "boolean") return "Diamond size options must be on or off.";
  if (prices !== undefined) {
    if (!prices || typeof prices !== "object" || Array.isArray(prices)) return "Diamond size prices must be a list of sizes and prices.";
    for (const [size, price] of Object.entries(prices)) {
      if (!(DIAMOND_SIZES as readonly string[]).includes(size)) return `${size} is not one of the diamond sizes.`;
      if (!isDiamondSizePrice(price)) return `Enter a price above 0 and up to 1,000,000 for ${size}, or leave it empty.`;
    }
  }
  if (enabled !== true) return null;
  if (typeof value.carat !== "string" || !(caratValue(value.carat) > 0)) return "Set Carat to a size such as 1.00ct before offering diamond sizes.";
  if (typeof value.priceUsd !== "number" || !(value.priceUsd > 0)) return "Set the product price before offering diamond sizes.";
  const choices = diamondSizeChoices({ carat: value.carat, priceUsd: value.priceUsd, diamondSizeOptions: true, diamondSizePrices: prices as DiamondSizePrices | undefined });
  if (!choices) return "Enter a price for at least one diamond size, or turn diamond size options off.";
  // A bigger diamond never costs less, so a price that goes down is almost always a typing mistake.
  for (let index = 1; index < choices.length; index += 1) {
    const smaller = choices[index - 1];
    const bigger = choices[index];
    if (bigger.usdPrice <= smaller.usdPrice) return `The ${bigger.carat} price must be higher than the ${smaller.carat} price (${smaller.usdPrice}).`;
  }
  return null;
}
