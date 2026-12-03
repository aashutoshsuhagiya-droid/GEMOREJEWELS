import type { AdminProduct } from "@/shared/admin-types";

// How many pieces "You may also like" offers on a product page. Five show at a time on a
// wide screen and the arrows slide through the rest (src/components/commerce/related-carousel.tsx).
export const RELATED_PRODUCT_LIMIT = 12;

type Candidate = Pick<AdminProduct, "id" | "collectionIds" | "jewelryType" | "status">;

// Active pieces other than the product itself: first those that share one of its collections,
// then those of the same jewellery type (ring, necklace…), then the rest. Inside each group the
// order of `products` is kept, which is the repository's most-recently-saved-first.
export function relatedProducts<T extends Candidate>(product: Candidate, products: readonly T[], limit = RELATED_PRODUCT_LIMIT): T[] {
  const rank = (item: Candidate) =>
    item.collectionIds.some(id => product.collectionIds.includes(id)) ? 0 : item.jewelryType === product.jewelryType ? 1 : 2;
  return products
    .filter(item => item.id !== product.id && item.status === "active")
    .map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(entry => entry.item);
}
