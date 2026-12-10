import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { collectionListRows } from "@/lib/collection-admin";
import { getDiscount, listDiscounts, type DiscountRow } from "@/lib/discount-store";
import { collectionRefKey, type CollectionRef, type Discount, type DiscountType } from "@/lib/discounts";
import type { RecordStatus } from "@/shared/admin-types";

// What the two Admin → Discounts screens are given by their server pages.

export type PickerProduct = { id: string; name: string; sku: string; status: RecordStatus; image: string; price: number };
// A built-in page is named by its slug, any other collection by its record's id (src/lib/discounts.ts).
export type PickerCollection = { key: string; ref: CollectionRef; title: string; image: string; count: number; builtIn: boolean };
export type PickerCustomer = { id: string; name: string; email: string; tags: string[] };

export type DiscountEditorData = {
  discount: DiscountRow | null;      // null for a new discount
  type: DiscountType;
  products: PickerProduct[];
  collections: PickerCollection[];
  customers: PickerCustomer[];
  customerTags: string[];            // every tag customers have: the segments
  takenCodes: string[];              // every other discount's code, in capitals
  others: Array<Pick<Discount, "id" | "type" | "combinesWith">>;
  welcomeDiscountId: string;         // the welcome offer's code, so deleting it can say what happens
};

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

function pickers() {
  const products: PickerProduct[] = adminRepository.listProducts()
    .map(product => ({ id: product.id, name: product.name, sku: product.sku, status: product.status, image: product.images.find(image => image.isPrimary)?.src ?? product.images[0]?.src ?? "", price: product.priceUsd }))
    .sort((a, b) => byName(a.name, b.name));
  const collections: PickerCollection[] = collectionListRows().map(row => {
    const ref: CollectionRef = row.kind === "built-in" ? { builtIn: row.slug } : { id: row.recordId ?? row.key };
    return { key: collectionRefKey(ref), ref, title: row.title, image: row.image, count: row.count, builtIn: row.kind === "built-in" };
  });
  const customers: PickerCustomer[] = adminRepository.list("customers")
    .map(customer => ({ id: customer.id, name: customer.name, email: customer.email, tags: customer.tags ?? [] }))
    .sort((a, b) => byName(a.name, b.name));
  const tags = new Map<string, string>();
  for (const customer of customers) for (const tag of customer.tags) if (!tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  return { products, collections, customers, customerTags: [...tags.values()].sort(byName) };
}

function editorData(type: DiscountType, discount: DiscountRow | null): DiscountEditorData {
  const all = adminRepository.discounts(db => listDiscounts(db));
  const others = all.filter(item => item.id !== discount?.id);
  return {
    discount, type, ...pickers(),
    takenCodes: others.filter(item => item.method === "code" && item.code).map(item => item.code.toUpperCase()),
    others: others.map(({ id, type: otherType, combinesWith }) => ({ id, type: otherType, combinesWith })),
    welcomeDiscountId: adminRepository.getSettings().welcomeOffer.discountId,
  };
}

export const newDiscountEditorData = (type: DiscountType) => editorData(type, null);

export function discountEditorData(id: string): DiscountEditorData | undefined {
  const discount = adminRepository.discounts(db => getDiscount(db, id));
  return discount ? editorData(discount.type, discount) : undefined;
}

export const discountListRows = () => adminRepository.discounts(db => listDiscounts(db));
