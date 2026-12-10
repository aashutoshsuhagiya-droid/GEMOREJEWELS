import "server-only";

import type Database from "better-sqlite3";
import type { AdminProduct, Collection, Customer, Order } from "@/shared/admin-types";
import { isBuiltInSlug } from "@/data/built-in-collections";
import {
  checkDiscount, discountLabel, discountStatus, fromCents, isLegacyDiscount, migrateLegacyDiscount, ordersUsing, priceBag,
  type AppliedDiscount, type BagPrice, type Discount, type DiscountCheckContext, type DiscountErrors, type DiscountItems,
  type DiscountQuote, type DiscountStatus, type OrderDiscount, type PricingCustomer, type PricingLine,
} from "@/lib/discounts";

// The server side of Admin → Discounts and of the bag's discounts. The rules are in src/lib/discounts.ts; this module
// reads and writes the records, knows which products a collection holds, finds the customer behind an email, and
// counts uses. Discounts are entity_store rows of the kind "discounts" (so the settings export keeps them), and they
// change only through the functions here: the generic admin route and adminRepository.upsert refuse the kind.

type Sqlite = Database.Database;
export const DISCOUNT_KIND = "discounts";

// A built-in page's products come from its rule, which reads the storefront's view of a product. Only
// src/lib/admin-repository.ts has that view, so it hands this in.
export type Membership = { builtInProductIds: (slug: string) => string[] };

export type DiscountRow = Discount & { status: DiscountStatus };
export type Refusal = { status: 400 | 404 | 409; error: string; errors?: DiscountErrors; discount?: DiscountRow };

export const STALE_DISCOUNT = "This discount was changed in another tab. Reload to see the changes.";
export const MISSING_DISCOUNT = "That discount does not exist.";

const readAll = <T>(db: Sqlite, kind: string) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(kind) as Array<{ json: string }>).map(row => JSON.parse(row.json) as T);
const readOne = <T>(db: Sqlite, kind: string, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(kind, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as T : undefined; };
const write = (db: Sqlite, value: Discount) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(DISCOUNT_KIND, value.id, JSON.stringify(value), new Date().toISOString());
// Strictly later than the stored time, so two saves within one millisecond still tell a stale tab apart.
const later = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();

const readDiscounts = (db: Sqlite) => readAll<Discount>(db, DISCOUNT_KIND).filter(discount => !isLegacyDiscount(discount));
const withStatus = (discount: Discount, now: number): DiscountRow => ({ ...discount, status: discountStatus(discount, now) });

// ── Records from before this change ──

// Converts every record in the old shape; records in the new shape are left alone. Returns how many moved.
export function moveLegacyDiscounts(db: Sqlite, now: string = new Date().toISOString()): number {
  const legacy = readAll<unknown>(db, DISCOUNT_KIND).filter(isLegacyDiscount);
  if (!legacy.length) return 0;
  const context = {
    now,
    products: readAll<AdminProduct>(db, "products").map(({ id, slug }) => ({ id, slug })),
    collections: readAll<Collection>(db, "collections").map(({ id, slug }) => ({ id, slug })),
    isBuiltInSlug,
  };
  db.transaction(() => { for (const old of legacy) write(db, migrateLegacyDiscount(old, context)); })();
  return legacy.length;
}

// ── Reading ──

// Newest first, by when each was created: checkout rewrites a discount on every order, so the write time is no order.
export function listDiscounts(db: Sqlite, now: number = Date.now()): DiscountRow[] {
  return readDiscounts(db).map(discount => withStatus(discount, now)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

export function getDiscount(db: Sqlite, id: string, now: number = Date.now()): DiscountRow | undefined {
  const stored = readOne<Discount>(db, DISCOUNT_KIND, id);
  return stored && !isLegacyDiscount(stored) ? withStatus(stored, now) : undefined;
}

// ── Saving ──

// What a save is checked against. A collection record that is a built-in page's own record is no collection to name:
// its products come from the page's rule, so a discount names the page itself.
function checkContext(db: Sqlite, id: string, stored: Discount | undefined, now: string): DiscountCheckContext {
  const others = readDiscounts(db).filter(discount => discount.id !== id);
  const products = new Set(readAll<AdminProduct>(db, "products").map(product => product.id));
  const records = new Set(readAll<Collection>(db, "collections").filter(collection => !isBuiltInSlug(collection.slug)).map(collection => collection.id));
  const customers = new Set(readAll<Customer>(db, "customers").map(customer => customer.id));
  return {
    id, stored, now,
    takenCodes: new Set(others.filter(discount => discount.method === "code" && discount.code).map(discount => discount.code.toUpperCase())),
    productExists: productId => products.has(productId),
    collectionExists: ref => "builtIn" in ref ? isBuiltInSlug(ref.builtIn) : records.has(ref.id),
    customerExists: customerId => customers.has(customerId),
  };
}

const refused = (errors: DiscountErrors): Refusal => ({ status: 400, error: Object.values(errors)[0] ?? "Check the discount's fields.", errors });

export function createDiscount(db: Sqlite, value: unknown): { status: 200; discount: DiscountRow } | Refusal {
  return db.transaction((): { status: 200; discount: DiscountRow } | Refusal => {
    const check = checkDiscount(value, checkContext(db, `discount-${crypto.randomUUID()}`, undefined, new Date().toISOString()));
    if (check.errors) return refused(check.errors);
    write(db, check.discount);
    return { status: 200, discount: withStatus(check.discount, Date.now()) };
  }).immediate();
}

// seenEditedAt is the editedAt the page was opened with. Out of date, nothing changes and the answer is 409 with the
// stored record, so the page can keep what was typed and say why.
export function updateDiscount(db: Sqlite, id: string, value: unknown, seenEditedAt: unknown): { status: 200; discount: DiscountRow } | Refusal {
  return db.transaction((): { status: 200; discount: DiscountRow } | Refusal => {
    const stored = getDiscount(db, id);
    if (!stored) return { status: 404, error: MISSING_DISCOUNT };
    if (seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_DISCOUNT, discount: stored };
    const { status: _status, ...record } = stored;
    const check = checkDiscount(value, checkContext(db, id, record, later(stored.editedAt)));
    if (check.errors) return refused(check.errors);
    write(db, check.discount);
    return { status: 200, discount: withStatus(check.discount, Date.now()) };
  }).immediate();
}

export type DiscountAction = "activate" | "deactivate" | "delete";
export const isDiscountAction = (value: unknown): value is DiscountAction => value === "activate" || value === "deactivate" || value === "delete";

// Deactivate ends it now (and starts it now if it had not started). Activate starts it now if it had not started, and
// clears the end. Delete is always allowed: orders keep their own copy of what they used.
export function discountAction(db: Sqlite, id: string, action: DiscountAction, seenEditedAt?: unknown): { status: 200; discount?: DiscountRow; deleted?: true } | Refusal {
  return db.transaction((): { status: 200; discount?: DiscountRow; deleted?: true } | Refusal => {
    const stored = getDiscount(db, id);
    if (!stored) return { status: 404, error: MISSING_DISCOUNT };
    if (seenEditedAt !== undefined && seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_DISCOUNT, discount: stored };
    if (action === "delete") {
      db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(DISCOUNT_KIND, id);
      return { status: 200, deleted: true };
    }
    const { status: _status, ...record } = stored;
    const now = new Date().toISOString();
    const startsAt = Date.parse(record.startsAt) > Date.parse(now) ? now : record.startsAt;
    const changed: Discount = { ...record, startsAt, endsAt: action === "deactivate" ? now : null, editedAt: later(record.editedAt) };
    write(db, changed);
    return { status: 200, discount: withStatus(changed, Date.now()) };
  }).immediate();
}

// ── Pricing a bag ──

// Which pieces a discount's list covers: a product by its id, a collection record by the products' collectionIds
// (kept true for hand-picked and automatic collections by the collection rules), a built-in page by its rule now.
export function coversFor(db: Sqlite, membership: Membership): (items: DiscountItems, productId: string) => boolean {
  const collectionIds = new Map(readAll<AdminProduct>(db, "products").map(product => [product.id, new Set(product.collectionIds)]));
  const pages = new Map<string, Set<string>>();
  const pageIds = (slug: string) => {
    let ids = pages.get(slug);
    if (!ids) { ids = new Set(membership.builtInProductIds(slug)); pages.set(slug, ids); }
    return ids;
  };
  return (items, productId) => items.kind === "products"
    ? items.productIds.includes(productId)
    : items.collections.some(ref => "builtIn" in ref ? pageIds(ref.builtIn).has(productId) : collectionIds.get(productId)?.has(ref.id) === true);
}

// The customer behind an email: the record in Admin → Customers with it, or a customer with no record and no tags.
export function findCustomer(db: Sqlite, email: unknown): PricingCustomer | null {
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!clean) return null;
  const record = readAll<Customer>(db, "customers").find(customer => customer.email.trim().toLowerCase() === clean);
  return record ? { email: clean, id: record.id, tags: record.tags ?? [] } : { email: clean, tags: [] };
}

export function priceBagFor(db: Sqlite, membership: Membership, input: { lines: PricingLine[]; codes: unknown; email?: unknown; now?: number }): BagPrice {
  const codes = Array.isArray(input.codes) ? input.codes.filter((code): code is string => typeof code === "string") : [];
  const customer = findCustomer(db, input.email);
  // One customer's orders, read once: a use is an order placed with the discount, cancelled or not.
  const orders = customer?.id ? readAll<Order>(db, "orders").filter(order => order.customerId === customer.id) : [];
  return priceBag({
    lines: input.lines, discounts: readDiscounts(db), codes, customer,
    customerUses: discount => ordersUsing(discount, orders),
    now: input.now ?? Date.now(),
    covers: coversFor(db, membership),
  });
}

// What an order keeps of the discounts it used, in USD.
export const orderDiscounts = (applied: readonly AppliedDiscount[]): OrderDiscount[] =>
  applied.map(({ id, label, method, type, amount }) => ({ id, label, method, type, amount: fromCents(amount) }));

// Inside the order's transaction: each discount on the order is used once more. Only checkout changes `used`.
export function recordDiscountUse(db: Sqlite, applied: readonly AppliedDiscount[]) {
  for (const item of applied) {
    const stored = readOne<Discount>(db, DISCOUNT_KIND, item.id);
    if (stored && !isLegacyDiscount(stored)) write(db, { ...stored, used: stored.used + 1 });
  }
}

// Thrown inside the order's transaction when the bag would now get less off than the shopper saw. No order is placed.
export class DiscountsChangedError extends Error {
  readonly quote: DiscountQuote;
  constructor(quote: DiscountQuote) {
    super("The discounts in your bag changed. Check the new total and place your order again.");
    this.quote = quote;
  }
}

// ── What a discount names ──

const lists = (discount: Discount) => [discount.appliesTo, discount.buys?.items, discount.gets?.items].filter((items): items is DiscountItems => Boolean(items));
function namedBy(db: Sqlite, test: (items: DiscountItems) => boolean): string[] {
  return readDiscounts(db).filter(discount => lists(discount).some(test)).map(discountLabel).sort((a, b) => a.localeCompare(b));
}
const sentence = (labels: string[], what: string) => labels.length === 1
  ? `The discount ${labels[0]} names this ${what}, so it cannot be deleted. Remove the ${what} from the discount, or delete the discount, first.`
  : `The discounts ${labels.join(", ")} name this ${what}, so it cannot be deleted. Remove the ${what} from those discounts, or delete them, first.`;

// Why a collection record cannot be deleted while a discount names it, or null.
export function collectionDiscountProblem(db: Sqlite, collectionId: string): string | null {
  const labels = namedBy(db, items => items.kind === "collections" && items.collections.some(ref => "id" in ref && ref.id === collectionId));
  return labels.length ? sentence(labels, "collection") : null;
}

// Why a product cannot be deleted while a discount names it, or null.
export function productDiscountProblem(db: Sqlite, productId: string): string | null {
  const labels = namedBy(db, items => items.kind === "products" && items.productIds.includes(productId));
  return labels.length ? sentence(labels, "product") : null;
}
