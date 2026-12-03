import type { Metal, Product } from "@/data/products";

export type MetalPurity = "10K" | "14K" | "18K" | "Silver" | "Platinum";
export type MetalTone = "Yellow" | "Rose" | "White";
export type MetalOption = { name: Metal; purity: MetalPurity; tone?: MetalTone; swatch: string };

// Every metal a product can be offered in, in the order the product page, the product card and the admin
// list them. The admin ticks the ones each product comes in (src/components/admin/connected-product-editor.tsx).
export const metalOptions: ReadonlyArray<MetalOption> = [
  { name: "10K Yellow Gold", purity: "10K", tone: "Yellow", swatch: "swatch-yellow" },
  { name: "10K Rose Gold", purity: "10K", tone: "Rose", swatch: "swatch-rose" },
  { name: "10K White Gold", purity: "10K", tone: "White", swatch: "swatch-white" },
  { name: "14K Yellow Gold", purity: "14K", tone: "Yellow", swatch: "swatch-yellow" },
  { name: "14K Rose Gold", purity: "14K", tone: "Rose", swatch: "swatch-rose" },
  { name: "14K White Gold", purity: "14K", tone: "White", swatch: "swatch-white" },
  { name: "18K Yellow Gold", purity: "18K", tone: "Yellow", swatch: "swatch-yellow" },
  { name: "18K Rose Gold", purity: "18K", tone: "Rose", swatch: "swatch-rose" },
  { name: "18K White Gold", purity: "18K", tone: "White", swatch: "swatch-white" },
  { name: "Silver (925)", purity: "Silver", swatch: "swatch-silver" },
  { name: "Platinum (950)", purity: "Platinum", swatch: "swatch-platinum" },
];

// The purity buttons on the product page. Silver and platinum have no tone.
export const purityLabels: Record<MetalPurity, string> = { "10K": "10K Gold", "14K": "14K Gold", "18K": "18K Gold", Silver: "Silver (925)", Platinum: "Platinum (950)" };

// The names used before 10K, 14K and silver were added. Older product records, the seed and old
// ?metal= links still carry them.
const legacyMetalNames = new Map<string, Metal>([["18ct Yellow Gold", "18K Yellow Gold"], ["18ct Rose Gold", "18K Rose Gold"], ["18ct White Gold", "18K White Gold"], ["Platinum", "Platinum (950)"]]);

// The four metals every product was offered in before the admin set a price for each metal. A product
// saved without metal prices still offers these four.
export const legacyMetals: readonly Metal[] = ["18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Platinum (950)"];

export const diamondShapes = ["Round", "Oval", "Emerald", "Pear", "Cushion", "Marquise", "Radiant", "Princess", "Asscher", "Heart"] as const;
export type DiamondShape = typeof diamondShapes[number];
// Heart is a valid shape filter, but the repo has no heart artwork yet.
export type ShapeWithArtwork = Exclude<DiamondShape, "Heart">;

// Per-shape engagement ring photos, stored locally so they always load — used in the large left panel.
const shapeRing = (shape: string) => `/images/shapes/${shape}.png`;

export const ringImages = {
  Round: shapeRing("round"),
  Oval: shapeRing("oval"),
  Emerald: shapeRing("emerald"),
  Pear: shapeRing("pear"),
  Cushion: shapeRing("cushion"),
  Marquise: shapeRing("marquise"),
  Radiant: shapeRing("radiant"),
  Princess: shapeRing("princess"),
  Asscher: shapeRing("asscher"),
} satisfies Record<ShapeWithArtwork, string>;

export function parseMetal(value: string | string[] | undefined): Metal | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== "string") return undefined;
  return metalOptions.find(option => option.name === candidate)?.name ?? legacyMetalNames.get(candidate);
}

export const metalOption = (name: Metal): MetalOption => metalOptions.find(option => option.name === name)!;

export function parseShape(value: string | string[] | undefined): DiamondShape | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate) return undefined;
  if (candidate.toLowerCase() === "elongated cushion" || candidate.toLowerCase() === "elongated-cushion") {
    return "Cushion";
  }
  return diamondShapes.find(shape => shape.toLowerCase() === candidate.toLowerCase());
}

// USD is canonical; adjustments preserve the approximate value of the former AUD configurator increments.
// It is the price difference of a product saved before the admin set one for each metal.
export function metalSurcharge(metal: string): number {
  const name = parseMetal(metal);
  return name === "Platinum (950)" ? 182 : name === "18K Rose Gold" ? 59 : 0;
}

// What each metal adds to the product price in USD, negative when it costs less. Saved on the product.
export type MetalPrices = Partial<Record<Metal, number>>;
export type MetalChoice = { name: Metal; usdAdjustment: number };

export const isMetalAdjustment = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1_000_000;

// The metals a product is offered in. The first is the one its card and page open on.
export function metalChoices(product: { metal: readonly string[]; metalPrices?: MetalPrices }): MetalChoice[] {
  const choices: MetalChoice[] = [];
  if (product.metalPrices) {
    for (const value of product.metal) {
      const name = parseMetal(value);
      const usdAdjustment = name ? product.metalPrices[name] : undefined;
      if (name && isMetalAdjustment(usdAdjustment) && !choices.some(choice => choice.name === name)) choices.push({ name, usdAdjustment });
    }
  }
  if (choices.length) return choices;
  // Saved before metal prices: the four metals the site has always offered, opening on the first saved one.
  const first = parseMetal(product.metal[0]);
  const opening = first && legacyMetals.includes(first) ? first : legacyMetals[0];
  return [opening, ...legacyMetals.filter(name => name !== opening)].map(name => ({ name, usdAdjustment: metalSurcharge(name) }));
}

const missingMetalPrice = (name: Metal) => `Enter a price difference for ${name}. Use 0 if it costs the same as the product price.`;

// Why a product's metals cannot be saved, or null when they can. The admin editor and the admin API
// (src/app/api/admin/[resource]/route.ts) both call it, so the rules live in one place.
export function metalError(value: { metal?: unknown; metalPrices?: unknown; priceUsd?: unknown; diamondSizeOptions?: unknown; diamondSizePrices?: unknown }): string | null {
  const { metal: list, metalPrices: prices } = value;
  if (!Array.isArray(list) || !list.length) return "Choose at least one metal.";
  const names: Metal[] = [];
  for (const item of list) {
    const name = typeof item === "string" ? parseMetal(item) : undefined;
    if (!name) return `${String(item)} is not one of the metals.`;
    if (names.includes(name)) return `${name} is listed twice.`;
    names.push(name);
  }
  // An older record without prices offers the four metals it always has. Any other metal needs a price.
  if (prices === undefined) {
    const unpriced = names.find(name => !legacyMetals.includes(name));
    return unpriced ? missingMetalPrice(unpriced) : null;
  }
  if (!prices || typeof prices !== "object" || Array.isArray(prices)) return "Metal prices must be a list of metals and amounts.";
  const extra = Object.keys(prices).find(name => !(names as string[]).includes(name));
  if (extra !== undefined) return `${extra} has a price but is not one of the metals this piece is offered in.`;
  // No metal may take the cheapest version of the piece (its price, or its lowest diamond size price) to 0 or below.
  const sizePrices = value.diamondSizeOptions === true && value.diamondSizePrices && typeof value.diamondSizePrices === "object" ? Object.values(value.diamondSizePrices).filter((price): price is number => typeof price === "number" && price > 0) : [];
  const lowest = typeof value.priceUsd === "number" && value.priceUsd > 0 ? Math.min(value.priceUsd, ...sizePrices) : undefined;
  for (const name of names) {
    const amount = (prices as Record<string, unknown>)[name];
    if (!isMetalAdjustment(amount)) return missingMetalPrice(name);
    if (lowest !== undefined && lowest + amount <= 0) return `${name} takes off more than the piece costs. Its price difference must be above -${lowest}.`;
  }
  return null;
}

// The product card shows one swatch per colour: yellow, rose and white gold, silver, platinum. A gold colour
// offered in several purities stands for the purity the product opens on, when it comes in that purity.
const cardSwatchOrder = ["swatch-yellow", "swatch-rose", "swatch-white", "swatch-silver", "swatch-platinum"];
export function cardMetalOptions(metals: readonly MetalChoice[]): MetalOption[] {
  const offered = metalOptions.filter(option => metals.some(choice => choice.name === option.name));
  const opening = metals[0] ? metalOption(metals[0].name) : undefined;
  return cardSwatchOrder.flatMap(swatch => {
    const colour = offered.filter(option => option.swatch === swatch);
    const pick = colour.find(option => option.purity === opening?.purity) ?? colour[0];
    return pick ? [pick] : [];
  });
}

// The diamond carats a product page offers: the admin's diamond sizes, or the old buttons.
export function caratChoices(product: Pick<Product, "carat" | "diamondSizes">): string[] {
  return product.diamondSizes ? product.diamondSizes.map(size => size.carat) : [...new Set([product.carat, "1.50ct", "2.00ct"])];
}

// The price of a piece in a metal and a diamond carat. The product card, the product page and checkout
// (selectStorefrontProducts in src/lib/admin-repository.ts) all call it. A product with diamond sizes charges
// the admin's price for the chosen size. Any other product keeps the old configurator rule, where only 2.00ct
// adds to the price. The metal's price difference comes on top.
export function productPrice(product: Pick<Product, "usdPrice" | "diamondSizes"> & Partial<Pick<Product, "metals">>, metal: string, carat: string): number {
  const base = product.diamondSizes
    ? product.diamondSizes.find(size => size.carat === carat)?.usdPrice ?? product.usdPrice
    : product.usdPrice + (carat === "2.00ct" ? 813 : 0);
  const name = parseMetal(metal);
  return base + (product.metals?.find(choice => choice.name === name)?.usdAdjustment ?? metalSurcharge(metal));
}

// One bag line per product, metal, diamond size, ring size and engraving, so the same ring with two engravings is two lines.
export function cartLineKey(line: { slug: string; metal: string; carat: string; ringSize?: string; engraving?: string }): string {
  return JSON.stringify([line.slug, line.metal, line.carat, line.ringSize ?? "", line.engraving ?? ""]);
}

export function productHref(slug: string, metal: Metal): string {
  return `/products/${encodeURIComponent(slug)}?${new URLSearchParams({ metal })}`;
}
