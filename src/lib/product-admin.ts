import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import type { ProductListRow, ProductSale } from "@/lib/catalog-index";
import type { AdminProduct, RecordStatus } from "@/shared/admin-types";

// What Admin → Products (src/components/admin/products/products-list.tsx) is given by its server page, and the one
// change the list makes itself: a product's status. Every other change goes through the product editor.

export type ProductListData = {
  rows: ProductListRow[];
  // The order lines of the last 90 days, from orders that were not cancelled: the stats strip works out its numbers
  // for 7, 30 or 90 days from these, without asking again.
  sales: ProductSale[];
  now: string;
  // The collection records a product can belong to, for the Collection filter.
  collections: Array<{ id: string; name: string }>;
};

const STATS_WINDOW_DAYS = 90;
const DAY = 86_400_000;

export function productListData(now = Date.now()): ProductListData {
  const products = adminRepository.listProducts();
  const collections = adminRepository.list("collections")
    .map(collection => ({ id: collection.id, name: collection.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const names = new Map(collections.map(collection => [collection.id, collection.name]));

  // Inventory: the offered metals only. A metal sold with nothing in stock (below 0) adds nothing.
  const stock = new Map<string, { available: number; metals: number }>();
  for (const row of adminRepository.listInventory()) {
    if (!row.offered) continue;
    const total = stock.get(row.productId) ?? { available: 0, metals: 0 };
    stock.set(row.productId, { available: total.available + Math.max(0, row.available), metals: total.metals + 1 });
  }

  const rows: ProductListRow[] = products.map((product, order) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    sku: product.sku,
    status: product.status,
    image: product.images?.find(image => image.isPrimary)?.src ?? product.images?.[0]?.src ?? "",
    jewelryType: product.jewelryType,
    priceUsd: product.priceUsd,
    collectionIds: product.collectionIds ?? [],
    collections: (product.collectionIds ?? []).flatMap(id => names.get(id) ?? []),
    available: stock.get(product.id)?.available ?? 0,
    metals: stock.get(product.id)?.metals ?? 0,
    continueSelling: product.continueSelling === true,
    rating: Number(product.rating) || 0,
    reviewCount: Number(product.reviewCount) || 0,
    createdAt: product.createdAt,
    order,
  }));

  const since = now - STATS_WINDOW_DAYS * DAY;
  const sales: ProductSale[] = adminRepository.list("orders")
    .filter(order => order.status !== "Cancelled" && Date.parse(order.createdAt) > since && Date.parse(order.createdAt) <= now)
    .flatMap(order => (order.items ?? []).map(item => ({ productId: item.productId, at: order.createdAt, quantity: Number(item.qty) || 0, revenue: Number(item.lineTotal) || 0 })));

  return { rows, sales, now: new Date(now).toISOString(), collections };
}

export const PRODUCT_STATUSES: readonly RecordStatus[] = ["active", "draft", "archived"];
const MAX_IDS = 250;

export type StatusChange = { status: 200; changed: Array<{ id: string; status: RecordStatus }>; missing: string[] } | { status: 400; error: string };

// Set as active, Set as draft and Archive on the Products list. Only the status changes: the rest of each product is
// read from the stored record, so a list that was opened before an edit in the product editor cannot undo it, and
// the stock stays as it is (the product save in src/lib/inventory-store.ts keeps the stored quantities).
export function setProductsStatus(ids: unknown, status: unknown, actor: string): StatusChange {
  if (!PRODUCT_STATUSES.includes(status as RecordStatus)) return { status: 400, error: "Choose Active, Draft or Archived." };
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IDS || ids.some(id => typeof id !== "string" || !id)) return { status: 400, error: "Choose the products to change." };
  const changed: Array<{ id: string; status: RecordStatus }> = [];
  const missing: string[] = [];
  for (const id of [...new Set(ids as string[])]) {
    const stored = adminRepository.get("products", id) as AdminProduct | undefined;
    if (!stored) { missing.push(id); continue; }
    // Only the status is written (updateProductFields): the product's collections are not checked again, so a
    // product that is in none can still be set as draft or archived.
    if (stored.status !== status) adminRepository.updateProductFields(id, { status: status as RecordStatus }, actor);
    changed.push({ id, status: status as RecordStatus });
  }
  return { status: 200, changed, missing };
}
