// The collection pages the site has by itself, keyed by the last part of /collections/<slug>.
//
// Each has a title, the small line above it (eyebrow), a one-line intro, and a rule for its products that is
// written here in code. Admin → Collections lists these pages beside the collections the admin creates. Their
// title, texts, image and search listing can be edited there (the edit is stored as a collection record with the
// same slug), but their products always come from the rule below, with or without a record.
//
//   products   One plain sentence for the admin that says what the rule selects. Keep it true to the rule.
//
// Read by src/app/collections/[slug]/page.tsx, the admin screens and src/lib/collection-rules.ts.
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

import type { AdminProduct } from "@/shared/admin-types";

type JewelryType = AdminProduct["jewelryType"];

export type BuiltInCollection = {
  title: string;
  eyebrow: string;
  description: string;
  products: string;
  category?: string;
  jewelryType?: JewelryType;
  jewelryTypes?: JewelryType[];
  priceCap?: number;
  settingFilter?: string[];
};

export const builtInCollections: Record<string, BuiltInCollection> = {
  engagement: { title: "Engagement Rings", eyebrow: "A lifetime moment", description: "Lab-grown diamond rings that make the beginning feel entirely like you.", category: "engagement", products: "Active products that are not loose stones, do not have a Three-Stone or Eternity setting and are not named Hoop or Pendant." },
  wedding: { title: "Wedding Rings", eyebrow: "Made to meet in the middle", description: "Considered bands and three-stone designs for the promise you make every day.", category: "wedding", products: "Active products with a Three-Stone or Eternity setting." },
  "fine-jewelry": { title: "Fine Jewellery", eyebrow: "Quietly unforgettable", description: "Diamond details designed to become part of your own signature.", category: "fine-jewelry", products: "Active products with Hoop or Pendant in their name." },
  "ready-to-ship": { title: "Ready-to-Ship", eyebrow: "Ready when you are", description: "Thoughtfully crafted pieces that can begin their next chapter this week.", products: "Active products marked Ready to ship." },
  sale: { title: "Sale", eyebrow: "Limited-time pricing", description: "Considered pieces, priced to be collected.", products: "Every active product, lowest price first." },
  "loose-stones": { title: "Loose Stones", eyebrow: "Certified & ready to set", description: "Loose lab-grown diamonds for bespoke settings.", jewelryType: "loose-stone", products: "Active products whose type is Loose Stone." },
  "best-sellers": { title: "Best Sellers", eyebrow: "Most loved by our clients", description: "The pieces our clients keep coming back for.", products: "The eight active products ranked by the Bestseller badge, then by reviews." },
  gifts: { title: "Gifts", eyebrow: "Meaning, not occasion", description: "Pieces chosen for the people you keep.", category: "fine-jewelry", products: "Active products with Hoop or Pendant in their name, the same pieces as Fine Jewellery." },
  "gift-for-her": { title: "Gift for Her", eyebrow: "For her", description: "Necklaces, earrings and delicate pieces made to be kept.", jewelryTypes: ["earring", "necklace"], products: "Active products whose type is Earring or Necklace." },
  "gift-for-him": { title: "Gift for Him", eyebrow: "For him", description: "Considered signets and bands for the people you keep.", settingFilter: ["Signet", "Band"], products: "Active products with a Signet or Band setting." },
  "under-100": { title: "Gifts under $100", eyebrow: "Gifting", description: "Thoughtful pieces under $100.", priceCap: 100, products: "Active products priced up to $100." },
  "under-200": { title: "Gifts under $200", eyebrow: "Gifting", description: "Thoughtful pieces under $200.", priceCap: 200, products: "Active products priced up to $200." },
  "under-300": { title: "Gifts under $300", eyebrow: "Gifting", description: "Thoughtful pieces under $300.", priceCap: 300, products: "Active products priced up to $300." },
  earrings: { title: "Earrings", eyebrow: "Made to be noticed", description: "Considered earrings from quiet studs to statement drops.", jewelryType: "earring", products: "Active products whose type is Earring." },
  bracelets: { title: "Bracelets", eyebrow: "Everyday, elevated", description: "Delicate bracelets designed to layer with everything.", jewelryType: "bracelet", products: "Active products whose type is Bracelet." },
  necklaces: { title: "Necklaces", eyebrow: "The finishing note", description: "Pendants and chains that finish the way you start.", jewelryType: "necklace", products: "Active products whose type is Necklace." }
};

export const builtInSlugs: readonly string[] = Object.keys(builtInCollections);

export const isBuiltInSlug = (slug: unknown): slug is string => typeof slug === "string" && Object.hasOwn(builtInCollections, slug);

export const builtInCollection = (slug: string): BuiltInCollection | undefined => isBuiltInSlug(slug) ? builtInCollections[slug] : undefined;

// What a built-in rule reads from a product, as the storefront sees it (toStorefrontProduct in src/lib/admin-repository.ts).
export type BuiltInCandidate = {
  jewelryType: string; setting: string; category: string; usdPrice: number; readyToShip: boolean;
  tag?: string; reviewCount: number; rating: number;
};

// The products a built-in page shows, in the order it shows them. Give it the active products only.
// A slug that is not a built-in page selects nothing.
export function selectBuiltInProducts<T extends BuiltInCandidate>(slug: string, products: readonly T[]): T[] {
  const page = builtInCollection(slug);
  if (!page) return [];
  if (slug === "sale") return [...products].sort((a, b) => a.usdPrice - b.usdPrice);
  if (slug === "ready-to-ship") return products.filter(product => product.readyToShip);
  if (slug === "best-sellers") return [...products].sort((a, b) => Number(b.tag === "Bestseller") - Number(a.tag === "Bestseller") || b.reviewCount - a.reviewCount || b.rating - a.rating).slice(0, 8);
  const { settingFilter, jewelryTypes, priceCap, jewelryType, category } = page;
  if (settingFilter) return products.filter(product => settingFilter.includes(product.setting));
  if (jewelryTypes) return products.filter(product => (jewelryTypes as string[]).includes(product.jewelryType));
  if (priceCap !== undefined) return products.filter(product => product.usdPrice <= priceCap);
  if (jewelryType) return products.filter(product => product.jewelryType === jewelryType);
  if (category) return products.filter(product => product.category === category);
  return [];
}
