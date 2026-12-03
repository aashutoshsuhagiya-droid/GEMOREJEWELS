// A collection page keeps everything that decides its list in the URL: ?filter= (repeated),
// ?shape=, ?sort= and ?page=. These helpers read the filters and the sort order and write the
// query string. Pure, with no imports, so tests/domain.test.mjs can import this file directly
// (Node strips the types but does not resolve the "@/" alias).

export const SORT_VALUES = ["featured", "low", "high", "rating"] as const;
export type SortValue = typeof SORT_VALUES[number];

// `?sort=` as a sort order. Anything else (a missing value, "LOW", "price") is undefined, and
// the caller falls back to the collection's default order.
export function parseSort(value: string | null | undefined): SortValue | undefined {
  return SORT_VALUES.find(sort => sort === value);
}

// The active filters, in the order the visitor chose them: every ?filter= value, then the
// ?setting= of an older link (the homepage quiz still writes it). Blank values and repeats are
// dropped. A value need not be a sidebar option: the page matches it as text, as it always has.
export function readFilters(params: { getAll(name: string): string[]; get(name: string): string | null }): string[] {
  const filters: string[] = [];
  for (const value of [...params.getAll("filter"), params.get("setting") ?? ""]) {
    const filter = value.trim();
    if (filter && !filters.includes(filter)) filters.push(filter);
  }
  return filters;
}

export type CollectionView = { filters: readonly string[]; shape?: string; sort?: string; page?: number };

// The query string for a view: "?filter=…&shape=…&sort=…&page=…", or "" when nothing is set.
// The five keys the page owns are rewritten, always in that order, and every other parameter in
// `current` (a campaign tag, say) is kept. ?setting= is never written back: once the visitor
// changes anything, its value lives on as a ?filter=. Leave `sort` out for the collection's
// default order. Page 1 is left out here.
export function collectionSearch(current: string, view: CollectionView): string {
  const params = new URLSearchParams(current);
  for (const key of ["filter", "setting", "shape", "sort", "page"]) params.delete(key);
  for (const filter of view.filters) params.append("filter", filter);
  if (view.shape) params.set("shape", view.shape);
  if (view.sort) params.set("sort", view.sort);
  if (view.page && view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return query ? `?${query}` : "";
}
