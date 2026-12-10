// The "Collection items" card in the admin collection editor: which members it shows, in what order, and on which
// page. No runtime imports, so tests/domain.test.mjs can load it.

export type ItemStatus = "active" | "draft" | "archived";
export const ITEM_STATUSES: ReadonlyArray<{ id: ItemStatus; label: string }> = [
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "archived", label: "Archived" },
];
// As in Shopify, archived products are left out until the filter is cleared.
export const DEFAULT_ITEM_STATUSES: readonly ItemStatus[] = ["active", "draft"];

export type ItemSort = "featured" | "title-asc" | "title-desc" | "price-asc" | "price-desc";
export const ITEM_SORTS: ReadonlyArray<{ id: ItemSort; label: string }> = [
  { id: "featured", label: "Featured" },
  { id: "title-asc", label: "Title A–Z" },
  { id: "title-desc", label: "Title Z–A" },
  { id: "price-asc", label: "Price, low to high" },
  { id: "price-desc", label: "Price, high to low" },
];
export const isItemSort = (value: unknown): value is ItemSort => ITEM_SORTS.some(sort => sort.id === value);

export const PER_PAGE_CHOICES = [20, 60, 100] as const;
export const DEFAULT_PER_PAGE = 60;
export const COLUMNS = { min: 2, max: 6, initial: 4 } as const;

export function clampColumns(value: unknown) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(COLUMNS.max, Math.max(COLUMNS.min, number)) : COLUMNS.initial;
}

export function perPageChoice(value: unknown) {
  const number = Number(value);
  return (PER_PAGE_CHOICES as readonly number[]).includes(number) ? number : DEFAULT_PER_PAGE;
}

// "Status: Active and Draft", "Status: Active, Draft and Archived". Nothing when every status is shown.
export function statusFilterLabel(statuses: readonly ItemStatus[]) {
  const names = ITEM_STATUSES.filter(status => statuses.includes(status.id)).map(status => status.label);
  if (!names.length || names.length === ITEM_STATUSES.length) return "";
  return `Status: ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}`;
}

export type ViewItem = { name: string; priceUsd: number; status: ItemStatus; siteOrder: number };
export type ItemViewOptions = {
  statuses: readonly ItemStatus[];  // empty, or every status: no filter
  sort: ItemSort;
  perPage: number;
  page: number;                     // 1-based; brought back into range
  // Featured on a built-in page is the order its rule gives, which is the order the items come in. On any other
  // collection it is the order the site lists products in, siteOrder.
  featured: "given" | "site-order";
};

export function itemsView<T extends ViewItem>(items: readonly T[], options: ItemViewOptions) {
  const statuses = options.statuses.length ? options.statuses : ITEM_STATUSES.map(status => status.id);
  const filtered = items.filter(item => statuses.includes(item.status));
  const byTitle = (a: T, b: T) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }) || a.siteOrder - b.siteOrder;
  const sorted = [...filtered];
  if (options.sort === "featured" && options.featured === "site-order") sorted.sort((a, b) => a.siteOrder - b.siteOrder);
  if (options.sort === "title-asc") sorted.sort(byTitle);
  if (options.sort === "title-desc") sorted.sort((a, b) => byTitle(b, a));
  if (options.sort === "price-asc") sorted.sort((a, b) => a.priceUsd - b.priceUsd || byTitle(a, b));
  if (options.sort === "price-desc") sorted.sort((a, b) => b.priceUsd - a.priceUsd || byTitle(a, b));
  const perPage = perPageChoice(options.perPage);
  const pageCount = Math.max(1, Math.ceil(sorted.length / perPage));
  const requested = Math.floor(Number(options.page));
  const page = Number.isFinite(requested) ? Math.min(pageCount, Math.max(1, requested)) : 1;
  return { items: sorted.slice((page - 1) * perPage, page * perPage), total: items.length, matching: sorted.length, page, pageCount, perPage };
}
