// The two Shopify-style lists in the admin, Products and Collections: which rows a view, a search and the filters
// leave, in what order and on which page; what the Inventory and Conditions cells say; which columns are shown; and
// the numbers in the stats strip above the Products table.
//
// The screens (src/components/admin/products/products-list.tsx, src/components/admin/collections/collections-list.tsx),
// their server pages and tests/domain.test.mjs use this module. Its imports carry their .ts ending and need neither
// the server nor the browser, so the domain tests can load it with Node.

import type { AdminProduct, CollectionRule, RecordStatus } from "@/shared/admin-types";
import { ruleField } from "./collection-rules.ts";
import { jewelryTypeOptions } from "./jewelry-type.ts";

type JewelryType = AdminProduct["jewelryType"];
type Params = Record<string, string | string[] | undefined>;

export const PER_PAGE = 50;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const fold = (value: string) => value.trim().toLowerCase();
const byTitle = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

// ── Pages ──

export type Paged<T> = { rows: T[]; page: number; pages: number; from: number; to: number; total: number };

// One page of rows. A page past the end shows the last page, and a list with no rows has one empty page.
export function pageOf<T>(rows: readonly T[], page: number, perPage = PER_PAGE): Paged<T> {
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const current = Math.min(pages, Math.max(1, Math.floor(Number.isFinite(page) ? page : 1)));
  const start = (current - 1) * perPage;
  const shown = rows.slice(start, start + perPage);
  return { rows: shown, page: current, pages, from: shown.length ? start + 1 : 0, to: start + shown.length, total: rows.length };
}

const readPage = (value: string | string[] | undefined) => {
  const page = Number(first(value));
  return Number.isInteger(page) && page > 1 ? page : 1;
};

// ── Columns ──

export type ColumnChoice = { id: string; label: string; shown: boolean };

// The columns the admin chose, read from what the browser saved. Unknown ids are dropped and the list keeps the
// table's own order. Anything unreadable gives the default columns.
export function readColumns(saved: unknown, columns: readonly ColumnChoice[]): string[] {
  const fallback = columns.filter(column => column.shown).map(column => column.id);
  let value = saved;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return fallback; }
  }
  if (!Array.isArray(value)) return fallback;
  const wanted = new Set(value.filter((id): id is string => typeof id === "string"));
  return columns.filter(column => wanted.has(column.id)).map(column => column.id);
}

// ── Products ──

// A product as the Products list shows it. The server page builds the rows (src/lib/product-admin.ts).
export type ProductListRow = {
  id: string; slug: string; name: string; sku: string; status: RecordStatus; image: string;
  jewelryType: JewelryType; priceUsd: number; collectionIds: string[]; collections: string[];
  // What can still be sold: the offered metals' Available added up, a metal below 0 counted as 0.
  available: number;
  // How many metals it is offered in.
  metals: number;
  continueSelling: boolean;
  rating: number; reviewCount: number; createdAt: string;
  // Its place in the server's order, last edited first: the list's first sort.
  order: number;
};

export const PRODUCT_VIEWS = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "archived", label: "Archived" },
] as const;
export type ProductView = typeof PRODUCT_VIEWS[number]["id"];

export const PRODUCT_SORTS = [
  { id: "updated", label: "Last edited" },
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "title-asc", label: "Title A–Z" },
  { id: "title-desc", label: "Title Z–A" },
  { id: "inventory-asc", label: "Inventory, lowest first" },
  { id: "inventory-desc", label: "Inventory, highest first" },
  { id: "price-asc", label: "Price, low to high" },
  { id: "price-desc", label: "Price, high to low" },
] as const;
export type ProductSort = typeof PRODUCT_SORTS[number]["id"];

export const STOCK_FILTERS = [
  { id: "in", label: "In stock" },
  { id: "out", label: "Out of stock" },
] as const;
export type StockFilter = typeof STOCK_FILTERS[number]["id"];

export const CATEGORY_LABELS: Record<JewelryType, string> = { ring: "Rings", earring: "Earrings", bracelet: "Bracelets", necklace: "Necklaces", "loose-stone": "Loose stones" };
export const categoryLabel = (type: unknown) => CATEGORY_LABELS[type as JewelryType] ?? "Uncategorized";
export const CATEGORIES: ReadonlyArray<{ id: JewelryType; label: string }> = jewelryTypeOptions.map(option => ({ id: option.value, label: CATEGORY_LABELS[option.value] }));

export type ProductQuery = { view: ProductView; q: string; categories: JewelryType[]; collection: string; stock: StockFilter | ""; sort: ProductSort; page: number };
export const DEFAULT_PRODUCT_QUERY: ProductQuery = { view: "all", q: "", categories: [], collection: "", stock: "", sort: "updated", page: 1 };

// The list's state from the address: ?view=draft&q=oval&category=ring,earring&collection=aaria&stock=out&sort=title-asc&page=2.
// A value it does not know is left at its default.
export function readProductQuery(params: Params): ProductQuery {
  const view = first(params.view);
  const sort = first(params.sort);
  const stock = first(params.stock);
  const categories = first(params.category).split(",").filter((type): type is JewelryType => CATEGORIES.some(category => category.id === type));
  return {
    view: PRODUCT_VIEWS.some(item => item.id === view) ? view as ProductView : "all",
    q: first(params.q).slice(0, 200),
    categories: [...new Set(categories)],
    collection: first(params.collection).slice(0, 200),
    stock: STOCK_FILTERS.some(item => item.id === stock) ? stock as StockFilter : "",
    sort: PRODUCT_SORTS.some(item => item.id === sort) ? sort as ProductSort : "updated",
    page: readPage(params.page),
  };
}

// The address for a state. Defaults are left out, so the plain list is /admin/products.
export function productQueryString(query: ProductQuery): string {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.categories.length) params.set("category", query.categories.join(","));
  if (query.collection) params.set("collection", query.collection);
  if (query.stock) params.set("stock", query.stock);
  if (query.sort !== "updated") params.set("sort", query.sort);
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

const isOut = (row: Pick<ProductListRow, "available">) => row.available <= 0;

// The rows a search and the filters leave, before the view. The views' counts are taken from these.
function matching(rows: readonly ProductListRow[], query: ProductQuery): ProductListRow[] {
  const words = fold(query.q).split(/\s+/).filter(Boolean);
  return rows.filter(row => {
    if (query.categories.length && !query.categories.includes(row.jewelryType)) return false;
    if (query.collection && !row.collectionIds.includes(query.collection)) return false;
    if (query.stock === "out" && !isOut(row)) return false;
    if (query.stock === "in" && isOut(row)) return false;
    if (!words.length) return true;
    const text = fold(`${row.name} ${row.sku} ${categoryLabel(row.jewelryType)} ${row.collections.join(" ")}`);
    return words.every(word => text.includes(word));
  });
}

// How many products each view holds with the current search and filters.
export function productViewCounts(rows: readonly ProductListRow[], query: ProductQuery): Record<ProductView, number> {
  const left = matching(rows, query);
  return { all: left.length, active: left.filter(row => row.status === "active").length, draft: left.filter(row => row.status === "draft").length, archived: left.filter(row => row.status === "archived").length };
}

// Every row the view, the search and the filters leave, in the chosen order. Ties keep the server's order.
export function filterProducts(rows: readonly ProductListRow[], query: ProductQuery): ProductListRow[] {
  const left = matching(rows, query).filter(row => query.view === "all" || row.status === query.view);
  const compare: Record<ProductSort, (a: ProductListRow, b: ProductListRow) => number> = {
    updated: () => 0,
    newest: (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    oldest: (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    "title-asc": (a, b) => byTitle(a.name, b.name),
    "title-desc": (a, b) => byTitle(b.name, a.name),
    "inventory-asc": (a, b) => a.available - b.available,
    "inventory-desc": (a, b) => b.available - a.available,
    "price-asc": (a, b) => a.priceUsd - b.priceUsd,
    "price-desc": (a, b) => b.priceUsd - a.priceUsd,
  };
  return [...left].sort((a, b) => (compare[query.sort](a, b) || 0) || a.order - b.order);
}

// The Inventory cell, as Shopify writes it: "0 in stock", "12 in stock for 4 metals". The first part is red at 0.
export function inventoryText(row: Pick<ProductListRow, "available" | "metals">): { count: string; rest: string; out: boolean } {
  const count = `${Math.max(0, row.available).toLocaleString("en-US")} in stock`;
  return { count, rest: row.metals > 1 ? ` for ${row.metals} metals` : "", out: row.available <= 0 };
}

export const PRODUCT_COLUMNS: readonly ColumnChoice[] = [
  { id: "status", label: "Status", shown: true },
  { id: "inventory", label: "Inventory", shown: true },
  { id: "category", label: "Category", shown: true },
  { id: "price", label: "Price", shown: true },
  { id: "collections", label: "Collections", shown: true },
  { id: "sku", label: "SKU", shown: false },
  { id: "rating", label: "Rating", shown: false },
  { id: "created", label: "Created", shown: false },
  { id: "sold", label: "Sold", shown: false },
  { id: "sellThrough", label: "Sell-through", shown: false },
  { id: "daysLeft", label: "Days of inventory", shown: false },
  { id: "grade", label: "ABC grade", shown: false },
];

// ── The Products stats strip ──

// What one order line adds to the numbers. The server sends the lines of the last 90 days, from orders that were not cancelled.
export type ProductSale = { productId: string; at: string; quantity: number; revenue: number };

export const STATS_PERIODS = [7, 30, 90] as const;
export const DEFAULT_STATS_PERIOD = 30;
export const readStatsPeriod = (value: unknown) => {
  const days = Number(first(value as string | string[] | undefined));
  return (STATS_PERIODS as readonly number[]).includes(days) ? days : DEFAULT_STATS_PERIOD;
};

export const DAYS_BUCKETS = [
  { id: "out", label: "Out of stock" },
  { id: "under-30", label: "Under 30 days" },
  { id: "30-90", label: "30 to 90 days" },
  { id: "over-90", label: "Over 90 days" },
  { id: "no-sales", label: "No sales" },
] as const;
export type DaysBucket = typeof DAYS_BUCKETS[number]["id"];
export type Grade = "A" | "B" | "C";

export type ProductStat = {
  sold: number;
  revenueCents: number;
  // Pieces sold ÷ (pieces sold + pieces still available). Null when the product had neither.
  sellThrough: number | null;
  // How long what is available lasts at the period's pace. Null without sales.
  daysLeft: number | null;
  bucket: DaysBucket;
  grade: Grade;
};

export type ProductStats = {
  days: number;
  // The products the numbers are about: the active ones, and any other that sold in the period.
  counted: number;
  // The average of the counted products' sell-through. Null when no product had stock or sales.
  sellThrough: number | null;
  buckets: Record<DaysBucket, number>;
  grades: Record<Grade, number>;
  revenueCents: number;
  sold: number;
  byProduct: Record<string, ProductStat>;
};

const DAY = 86_400_000;

// The numbers of the stats strip for the `days` up to `now`, from the order lines and what is available now.
//   Sell-through: pieces sold in the period ÷ (pieces sold + pieces still available), averaged over the products.
//   Days of inventory: pieces available ÷ pieces sold per day in the period, put in the buckets of DAYS_BUCKETS.
//   ABC: the products by sales, highest first. A while the products before it made less than 80% of the period's
//   sales, B while less than 95%, C after that. A product with no sales is C.
export function productStats(rows: readonly Pick<ProductListRow, "id" | "name" | "status" | "available">[], sales: readonly ProductSale[], now: number, days: number): ProductStats {
  const start = now - days * DAY;
  const sold = new Map<string, { quantity: number; cents: number }>();
  for (const sale of sales) {
    const at = Date.parse(sale.at);
    if (!Number.isFinite(at) || at <= start || at > now) continue;
    const quantity = Number.isFinite(sale.quantity) ? Math.max(0, Math.trunc(sale.quantity)) : 0;
    const cents = Number.isFinite(sale.revenue) ? Math.round(sale.revenue * 100) : 0;
    const total = sold.get(sale.productId) ?? { quantity: 0, cents: 0 };
    sold.set(sale.productId, { quantity: total.quantity + quantity, cents: total.cents + cents });
  }

  const counted = rows.filter(row => row.status === "active" || (sold.get(row.id)?.quantity ?? 0) > 0);
  const buckets = Object.fromEntries(DAYS_BUCKETS.map(bucket => [bucket.id, 0])) as Record<DaysBucket, number>;
  const grades: Record<Grade, number> = { A: 0, B: 0, C: 0 };
  const byProduct: Record<string, ProductStat> = {};
  const rates: number[] = [];
  let revenueCents = 0;
  let soldTotal = 0;

  for (const row of counted) {
    const { quantity, cents } = sold.get(row.id) ?? { quantity: 0, cents: 0 };
    const available = Math.max(0, row.available);
    const sellThrough = quantity + available > 0 ? quantity / (quantity + available) : null;
    const daysLeft = quantity > 0 ? available / (quantity / days) : null;
    const bucket: DaysBucket = available <= 0 ? "out" : daysLeft === null ? "no-sales" : daysLeft < 30 ? "under-30" : daysLeft <= 90 ? "30-90" : "over-90";
    if (sellThrough !== null) rates.push(sellThrough);
    buckets[bucket] += 1;
    revenueCents += cents;
    soldTotal += quantity;
    byProduct[row.id] = { sold: quantity, revenueCents: cents, sellThrough, daysLeft, bucket, grade: "C" };
  }

  const ranked = [...counted].sort((a, b) => byProduct[b.id].revenueCents - byProduct[a.id].revenueCents || byTitle(a.name, b.name) || a.id.localeCompare(b.id));
  let before = 0;
  for (const row of ranked) {
    const stat = byProduct[row.id];
    stat.grade = stat.revenueCents <= 0 ? "C" : before * 100 < revenueCents * 80 ? "A" : before * 100 < revenueCents * 95 ? "B" : "C";
    grades[stat.grade] += 1;
    before += stat.revenueCents;
  }

  return {
    days,
    counted: counted.length,
    sellThrough: rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : null,
    buckets, grades, revenueCents, sold: soldTotal, byProduct,
  };
}

// "12%", "0.5%", "—". Under 10% keeps one decimal, so a small rate does not read as 0%.
export function percentText(value: number | null): string {
  if (value === null) return "—";
  const percent = value * 100;
  if (percent > 0 && percent < 10) return `${(Math.round(percent * 10) / 10).toLocaleString("en-US")}%`;
  return `${Math.round(percent)}%`;
}

export const usdFromCents = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

// ── Collections ──

// What the Collections list needs to know about a row to choose and order it (CollectionListRow in collection-admin.ts).
export type CollectionIndexRow = { title: string; slug: string; kind: "built-in" | "automatic" | "manual"; count: number; hidden: boolean; conditions: string };

export const COLLECTION_VIEWS = [
  { id: "all", label: "All" },
  { id: "manual", label: "Manual" },
  { id: "automatic", label: "Automatic" },
  { id: "built-in", label: "Built-in pages" },
  { id: "hidden", label: "Hidden" },
] as const;
export type CollectionView = typeof COLLECTION_VIEWS[number]["id"];

export const COLLECTION_SORTS = [
  { id: "title-asc", label: "Title A–Z" },
  { id: "title-desc", label: "Title Z–A" },
  { id: "products-desc", label: "Most products" },
  { id: "products-asc", label: "Fewest products" },
] as const;
export type CollectionSort = typeof COLLECTION_SORTS[number]["id"];

export type CollectionQuery = { view: CollectionView; q: string; sort: CollectionSort; page: number };
export const DEFAULT_COLLECTION_QUERY: CollectionQuery = { view: "all", q: "", sort: "title-asc", page: 1 };

export function readCollectionQuery(params: Params): CollectionQuery {
  const view = first(params.view);
  const sort = first(params.sort);
  return {
    view: COLLECTION_VIEWS.some(item => item.id === view) ? view as CollectionView : "all",
    q: first(params.q).slice(0, 200),
    sort: COLLECTION_SORTS.some(item => item.id === sort) ? sort as CollectionSort : "title-asc",
    page: readPage(params.page),
  };
}

export function collectionQueryString(query: CollectionQuery): string {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.sort !== "title-asc") params.set("sort", query.sort);
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

const inView = (row: CollectionIndexRow, view: CollectionView) => view === "all" || (view === "hidden" ? row.hidden : row.kind === view);

function matchingCollections<T extends CollectionIndexRow>(rows: readonly T[], q: string): T[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return words.length ? rows.filter(row => { const text = fold(`${row.title} ${row.slug} ${row.conditions}`); return words.every(word => text.includes(word)); }) : [...rows];
}

export function collectionViewCounts(rows: readonly CollectionIndexRow[], q: string): Record<CollectionView, number> {
  const left = matchingCollections(rows, q);
  return Object.fromEntries(COLLECTION_VIEWS.map(view => [view.id, left.filter(row => inView(row, view.id)).length])) as Record<CollectionView, number>;
}

export function filterCollections<T extends CollectionIndexRow>(rows: readonly T[], query: CollectionQuery): T[] {
  const left = matchingCollections(rows, query.q).filter(row => inView(row, query.view));
  const compare: Record<CollectionSort, (a: T, b: T) => number> = {
    "title-asc": (a, b) => byTitle(a.title, b.title),
    "title-desc": (a, b) => byTitle(b.title, a.title),
    "products-desc": (a, b) => b.count - a.count || byTitle(a.title, b.title),
    "products-asc": (a, b) => a.count - b.count || byTitle(a.title, b.title),
  };
  return left.sort(compare[query.sort]);
}

// The Conditions cell of an automatic collection: "Product type is Ring and Price (USD) is greater than 1,000".
// A condition the rules no longer know is written as it is stored.
// detailLabels: what a "Product detail" condition's value is called ("Ring design: Halo", src/lib/metaobjects.ts).
export function conditionsText(rule: CollectionRule | undefined | null, detailLabels: Readonly<Record<string, string>> = {}): string {
  if (!rule?.conditions?.length) return "";
  const parts = rule.conditions.map(condition => {
    const field = ruleField(condition.field);
    if (!field) return `${condition.field} ${condition.relation} ${condition.value}`;
    const relation = field.relations.find(item => item.id === condition.relation)?.label ?? condition.relation;
    const value = field.input === "choice" ? field.options?.find(option => option.value === condition.value)?.label ?? condition.value
      : field.input === "detail" ? detailLabels[condition.value] ?? "a detail that was removed"
      : field.input === "number" && condition.value.trim() !== "" && Number.isFinite(Number(condition.value)) ? Number(condition.value).toLocaleString("en-US")
      : `"${condition.value}"`;
    return `${field.label} ${relation} ${value}`;
  });
  return parts.join(rule.match === "any" ? " or " : " and ");
}

export const COLLECTION_COLUMNS: readonly ColumnChoice[] = [
  { id: "products", label: "Products", shown: true },
  { id: "conditions", label: "Conditions", shown: true },
  { id: "type", label: "Type", shown: true },
  { id: "menu", label: "Header menu", shown: false },
  { id: "url", label: "URL", shown: false },
];

// The bulk Delete of the Collections list: a built-in page can never be deleted, so it cannot be selected.
export const canSelectCollection = (row: Pick<CollectionIndexRow, "kind">) => row.kind !== "built-in";
