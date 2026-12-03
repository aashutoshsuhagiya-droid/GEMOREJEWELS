# Codex prompt: keep collection filters, sort and shape in the URL

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`; the admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The problem

Collection pages (`/collections/<slug>`) got numbered pages in commit `813b3f2`. The page number lives in the URL (`?page=2`). The sidebar filters, the sort order and, on most collections, the diamond shape live only in React state. A review measured two results of that split on a production build:

1. **The homepage quiz link.** The quiz sends visitors to `/collections/engagement?setting=<style>`. A visitor lands on `?setting=Halo` (6 pieces), removes the "Halo ×" pill (31 pieces), goes to page 2, opens a ring and presses Back. They land on the 6 Halo pieces with the pill back. The URL kept `setting=Halo` after the pill was removed, so a reload or a shared link does the same.
2. **Sidebar filters.** On `/collections/sale` with Rose Gold and White Gold ticked (18 pieces, page 2 of 2), a visitor opens a product and presses Back. They see page 2 of all 45 pieces with the filters gone.

This task puts everything that decides the list into the URL, so that Back from a product, a reload and a shared link all show the list the visitor was looking at.

## What to build

These points are decided. I built this change in a copy of the repo, ran a production build and drove it in headless Chrome with real mouse and key input. Every number in this brief comes from that build.

1. **The URL owns four things:** the sidebar filters, the shape, the sort and the page. The component reads all four from `useSearchParams` on every render. None of them is kept in `useState`, and none comes from a server prop.
2. **The keys:**
   - `filter` holds one ticked option and is repeated for each one, in the order the visitor ticked them (`?filter=Rose+Gold&filter=White+Gold`). The value is the label shown in the sidebar.
   - `shape` keeps its current meaning.
   - `sort` is `low`, `high` or `rating`. It is left out when it is the collection's default: `low` on Sale, `featured` everywhere else.
   - `page` is left out on page 1.
3. **One fixed order: `filter`, `shape`, `sort`, `page`.** Any other parameter in the URL (a campaign tag, say) is kept, ahead of these four.
4. **`?setting=` still works.** The quiz link keeps its URL. Its value becomes the first filter, so it still ticks Halo and shows the "Halo ×" pill. It is never written back: on the visitor's first change it becomes a `filter=` (or disappears, if they removed it).
5. **Every change is one history entry**, written with `window.history.pushState`. That covers ticking or unticking a filter, removing a pill, "Clear all", "Clear filters", the sort menu, a shape (row button, strip tile or pill) and a page link. Back undoes exactly one step, and the sidebar, the pills and the sort menu show the restored state.
6. **A change to the result set returns to page 1, in the same history entry.** That covers a filter, a pill, Clear, the sort and the shape.
7. **No change asks the server**, including the engagement shape tiles. Those become client links that keep the visitor's filters and sort.
8. **The shape row on pages without the subcategory strip** (`sale`, `ready-to-ship` and the rest) now writes `?shape=` too, so it survives Back and a reload. A second click on the pressed button still clears it.
9. **What a filter matches does not change.** It is still the same case-sensitive text match, an OR across every ticked option, including the options that can never match anything. The bracketed numbers in the sidebar are still not counts. See "Leave these as they are".

Why `filter=<label>` and not one key per group with short codes (`?metal=rose-gold`): the page has no groups. Every ticked option is one entry in one list, matched as text against the product. The quiz writes free text that is not a sidebar option at all ("Toi et Moi", "East-West"). Labels round-trip exactly through `URLSearchParams`, including "1–1.5ct", "$3,000–$5,000" and "2ct+", and the domain test below checks that. Short codes would need a mapping table and would still need an escape hatch for the quiz.

Why a history entry per change: Baymard's usability testing found that shoppers expect Back to step through each filter and sort state, "even when the filters or sorting directions don't invoke a page reload", and that 27% of the sites they benchmarked fail this ([Baymard, 2020](https://baymard.com/research-articles/back-button-expectations)). Next.js's own example of `pushState` is sorting a product list ([Next.js 15 docs](https://nextjs.org/docs/15/app/getting-started/linking-and-navigating)).

## Four traps

I measured each of these, either in the prototype or in a separate study of the installed Next.js 15.5.29 source and its vendored React 19.2 build. The code below already handles them. They matter if you write it another way.

1. **On Back from a product, the collection component's props are stale.** Leaving the page unmounts it. Back mounts it fresh, with its `useState` values reset, and makes no server request. Its props come from the server payload cached for the URL the visitor first arrived on, not from the current URL. After a hard load of `?setting=Halo`, Back brings back `initialFilter="Halo"` however often the app has rewritten the URL since. Only `useSearchParams()` returns the current URL. That is rough edge 1. So nothing that decides the list may come from a server prop or from state seeded by one. `page.tsx` stops reading the query altogether.
2. **`useSearchParams` reaches the component a moment after `pushState`, and `useOptimistic` covers the gap.** Next patches `history.pushState` and `replaceState`. It updates its router state in a promise callback right after the call, outside any transition. With a real click, key press or change event, that update still commits in the same task as the event, but after any ordinary `setState` made in the handler. With an event dispatched from a script (`element.click()`, `dispatchEvent`) it lands in a later task. That is why the pagination brief measured two commits for a sort change: its probe changed the select from a script. The pagination brief explained this as Next applying the URL "inside `startTransition`". That explanation is wrong, but the cure it gave is right: keep the whole view in `useOptimistic`. The optimistic value must equal exactly what the written URL parses to, because React drops it one render after the new URL arrives. If the two differ, the visitor sees a flash of the wrong state.
3. **One history write per event, carrying the whole URL.** Next keeps a queue of router actions. A second write in the same handler discards the first, and any history write discards a router navigation that is still waiting for the server. That is why "change the filter" and "go back to page 1" have to be one write. It is also why the strip tiles stop using a server navigation: today a tile click is a `<Link>` round trip, and a filter clicked before it returns would silently cancel the shape change. Two more rules from Next's patch: pass `null` as the state argument (an object carrying Next's `__NA` key is treated as Next's own call and the router is not told), and never pass an empty string as the URL (pass the pathname to clear every parameter).
4. **Server-rendered parts of the page do not follow a `pushState`.** The strip's current tile used to be worked out on the server from the request's query, so after a client-side URL change it stayed on the old tile. Each tile's link is now a small client component that reads `useSearchParams`.

## The change

Six files: two new, four edited.

| File | Change |
| --- | --- |
| `src/lib/collection-url.ts` | New. Reads the filters and the sort from the URL and writes the query string. Pure, no imports. |
| `src/components/commerce/subcategory-tile-link.tsx` | New. One strip tile's link, a client component. |
| `src/app/collections/[slug]/collection-client.tsx` | Reads the whole view from the URL and writes it with `pushState`. |
| `src/components/commerce/collection-subcategories.tsx` | Uses the tile link. No `query` prop. |
| `src/app/collections/[slug]/page.tsx` | Stops reading the query; passes the default sort. |
| `tests/domain.test.mjs` | One new test for `collection-url.ts`. |

The same change may still be on this machine:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\filters\reference\filters-in-url.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\filters\reference\files\
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\filters\reference\apply-edits.mjs
```

The patch is against `1fa72d4` and applies there; I checked it in a clean worktree. It will **not** apply on top of the collection description and FAQ change (`codex-prompt-collection-description-faq.md`), because both edit the same long JSX line in `page.tsx`. That change was being applied in the working tree when I wrote this. If it has landed, do this instead:

- Copy the four other files from `files\` (the two new ones, `collection-client.tsx` and `collection-subcategories.tsx`). Neither change touches them.
- Make the `page.tsx` and test-file edits by hand from sections 5 and 6, or run `node apply-edits.mjs <page.tsx> <page.tsx> <domain.test.mjs> <domain.test.mjs> test-block.mjs` from that folder. The script makes exactly those edits as string replacements and stops if any target text is not found exactly once.

I applied those edits on top of the FAQ change's finished files and got a clean typecheck, and both new tests passed. On this machine `git apply` writes every file it touches with CRLF, and five of these six files are LF; run `sed -i 's/\r$//'` on them afterwards. If none of this is on the machine, make the edits by hand. The sections below are the same change.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The nine points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/collection-url.ts` (new)

```ts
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
```

### 2. `src/components/commerce/subcategory-tile-link.tsx` (new)

```tsx
"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { collectionSearch, parseSort, readFilters } from "@/lib/collection-url";
import { parseShape } from "@/lib/product-options";

const base = "http://localhost";
// `?shape=oval` and `?shape=Oval` are the same filter, so shapes are compared after parseShape.
const comparable = (key: string, value: string | null) => key === "shape" ? parseShape(value ?? undefined) ?? value : value;

// One tile of the subcategory strip. A tile that links to another page is an ordinary link. A tile that links to the
// page it is on (the engagement shape tiles, ?shape=Oval) changes only that page's URL: it keeps the visitor's
// filters and sort, goes back to page 1, and is one history entry written with history.pushState, like every other
// change on the collection page. No server request, so it cannot cancel or be cancelled by one.
export function SubcategoryTileLink({ href, linked, children }: { href: string; linked: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const target = new URL(href, base);
  const samePage = target.pathname === pathname;
  let resolved = href;
  let current = false;
  if (samePage) {
    // The visitor's filters and sort stay, the tile's shape replaces theirs, and the list starts again at page 1.
    const params = new URLSearchParams(query);
    resolved = `${pathname}${collectionSearch(query, { filters: readFilters(params), shape: target.searchParams.get("shape") ?? undefined, sort: parseSort(params.get("sort")) })}`;
    // Current: the tile has its own link and every parameter in it matches the URL. Tiles without a link never are.
    const now = new URLSearchParams(query);
    current = linked && [...target.searchParams.keys()].every(key => comparable(key, target.searchParams.get(key)) === comparable(key, now.get(key)));
  }
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!samePage || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (resolved !== `${pathname}${query ? `?${query}` : ""}`) window.history.pushState(null, "", resolved);
  };
  return <Link className="subcat-tile" href={resolved} scroll={!samePage} prefetch={false} aria-current={current ? "true" : undefined} onClick={onClick}>{children}</Link>;
}
```

The `href` is the real filtered URL, so the tile still works as a link: Ctrl+click opens that view in a new tab. The tile does not call `useOptimistic`. That is safe because its click changes only the URL, with no `setState` to get ahead of it: with real input the whole page updates in one task.

### 3. `src/app/collections/[slug]/collection-client.tsx`

Most of this file changes, so here it is in full. What stays the same: the matching rule in `filtered`, the page jump and focus after a page-link click, and the JSX apart from the handlers.

```tsx
"use client";

import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState, type MouseEvent } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { Product } from "@/data/products";
import { ProductCard } from "@/components/commerce/product-card";
import { FilterSidebar } from "@/components/commerce/filter-sidebar";
import { Pagination } from "@/components/commerce/pagination";
import { ShapeSelector } from "@/components/commerce/shape-selector";
import { collectionSearch, parseSort, readFilters, type SortValue } from "@/lib/collection-url";
import { PRODUCTS_PER_PAGE, clampPage, pageCount as countPages, parsePage } from "@/lib/pagination";
import { parseShape, type DiamondShape } from "@/lib/product-options";

type View = { filters: string[]; shape: DiamondShape | undefined; sort: SortValue; page: number };

export function CollectionClient({ products, defaultSort = "featured", hasStrip = false }: { products: Product[]; defaultSort?: SortValue; hasStrip?: boolean }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  // The URL owns everything that decides the list: ?filter= (repeated), ?shape=, ?sort= and ?page=. Nothing of it is
  // kept in state or taken from server props, because after Back from a product this component is a fresh mount whose
  // props are the ones the server sent for the URL the visitor first arrived on. Only useSearchParams is current.
  const fromUrl = useMemo<View>(() => {
    const params = new URLSearchParams(query);
    return { filters: readFilters(params), shape: parseShape(params.get("shape") ?? undefined), sort: parseSort(params.get("sort")) ?? defaultSort, page: parsePage(params.get("page")) };
  }, [query, defaultSort]);
  // history.pushState changes the URL without a server request, and Next mirrors it into useSearchParams a moment
  // later. The optimistic value shows the new view in the render before that, so a ticked box, the sort menu and the
  // list never show the old view. It must equal what the written URL parses to: it is dropped a render after the URL
  // arrives.
  const [view, setView] = useOptimistic(fromUrl);
  const { filters: active, shape, sort } = view;
  const hrefFor = (next: View) => `${pathname}${collectionSearch(query, { ...next, sort: next.sort === defaultSort ? undefined : next.sort })}`;
  // Every change is one history entry, so Back undoes exactly one step. One write per event, carrying the whole URL:
  // of two writes in one handler the router keeps only the second.
  const show = (next: View) => {
    const href = hrefFor(next);
    if (href === hrefFor(view)) return;
    startTransition(() => { setView(next); window.history.pushState(null, "", href); });
  };
  // Any change to the result set (filters, sort, shape) returns to page 1 in the same entry.
  const change = (patch: Partial<View>) => show({ ...view, ...patch, page: 1 });
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const toolbar = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const jumpToResults = useRef(false);
  const toggle = (filter: string) => change({ filters: active.includes(filter) ? active.filter(item => item !== filter) : [...active, filter] });
  const filtered = useMemo(() => {
    let result = products.filter(product => (!shape || product.shape === shape) && (active.length === 0 || active.some(filter => `${product.metal} ${product.carat} ${product.shape} ${product.setting} ${product.clarity}`.includes(filter.replace("Yellow Gold", "18ct Yellow Gold").replace("Rose Gold", "18ct Rose Gold").replace("White Gold", "18ct White Gold")))));
    if (sort === "low") result = [...result].sort((a, b) => a.usdPrice - b.usdPrice);
    if (sort === "high") result = [...result].sort((a, b) => b.usdPrice - a.usdPrice);
    if (sort === "rating") result = [...result].sort((a, b) => b.rating - a.rating);
    return result;
  }, [products, active, sort, shape]);
  const pageCount = countPages(filtered.length);
  // A page past the end (an old link, or Back to a page the current filters no longer have) shows the last page.
  const page = clampPage(view.page, pageCount);
  const onPageLink = (target: number, event: MouseEvent<HTMLAnchorElement>) => {
    // A modified click opens the link's own href in a new tab or window, like any link.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    jumpToResults.current = true;
    show({ ...view, page: target });
  };
  // After a click on a page link: put the toolbar directly under the sticky header and move focus to the grid, so
  // the next Tab reaches the first piece of the new page. Back and Forward keep the browser's own scroll position.
  useEffect(() => {
    if (!jumpToResults.current) return;
    jumpToResults.current = false;
    const bar = toolbar.current;
    if (bar) window.scrollTo({ top: window.scrollY + bar.getBoundingClientRect().top - (document.querySelector<HTMLElement>(".site-header")?.offsetHeight ?? 0), behavior: "instant" });
    grid.current?.focus({ preventScroll: true });
  }, [page]);
  return <>
    {!hasStrip && <section className="shell collection-shapes" aria-label="Choose a diamond shape">
      <ShapeSelector selected={shape} onSelect={value => change({ shape: shape === value ? undefined : value })}/>
    </section>}
    <div className="shell collection-toolbar" ref={toolbar}>
      {hasStrip && <h2 className="sr-only">Products</h2>}
      <p className="product-spec" role="status">{filtered.length} pieces{shape ? ` · ${shape}` : ""}{pageCount > 1 && <span className="sr-only">, page {page} of {pageCount}</span>}</p>
      <select className="sort-select" value={sort} onChange={event => change({ sort: parseSort(event.target.value) ?? defaultSort })} aria-label="Sort collection">
        <option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="rating">Highest rated</option>
      </select>
    </div>
    <div className="shell plp-layout">
      <FilterSidebar active={active} onToggle={toggle} onClear={() => change({ filters: [] })} resultCount={filtered.length} mobileOpen={mobileFiltersOpen} onClose={() => setMobileFiltersOpen(false)}/>
      <div>
        <button className="button button-outline button-small mobile-filters" onClick={() => setMobileFiltersOpen(true)}>Filters {active.length ? `(${active.length})` : ""}</button>
        {(active.length > 0 || shape) && <div className="active-filter-pills">
          {shape && <button className="filter-pill" onClick={() => change({ shape: undefined })} aria-label={`Clear ${shape} shape filter`}>{shape} ×</button>}
          {active.map(filter => <button className="filter-pill" onClick={() => toggle(filter)} key={filter}>{filter} ×</button>)}
        </div>}
        <div className="product-grid" ref={grid} tabIndex={-1}>{filtered.slice((page - 1) * PRODUCTS_PER_PAGE, page * PRODUCTS_PER_PAGE).map(product => <ProductCard product={product} key={product.slug}/>)}</div>
        {filtered.length === 0 && <div className="empty-state"><h3>No pieces match those details</h3><button className="button button-outline" onClick={() => change({ filters: [], shape: undefined })}>Clear filters</button></div>}
        <Pagination page={page} pageCount={pageCount} hrefFor={target => hrefFor({ ...view, page: target })} onNavigate={onPageLink}/>
      </div>
    </div>
  </>;
}
```

What went, and why:

- **The props `initialFilter`, `initialShape` and `initialSort`.** Trap 1.
- **`localShape`, `urlShape`, `active` and `sort` as state, and the two effects that copied props into state.** The URL replaces all of them.
- **`useRouter`, `clearShape`, `resetPage`, `pageHref` and `showPage`.** `show` and `change` replace them. `change` is the single path for every result-set change, so the return to page 1 can no longer be forgotten in one handler.
- **The `replaceState` for the reset to page 1.** It is now part of the same `pushState` as the change, per point 6.

`show` does nothing when the new URL equals the current one. That keeps the dead entries out of history: unticking a box that was never ticked, or picking the sort that is already selected.

### 4. `src/components/commerce/collection-subcategories.tsx`

The strip stays a server component. The `query` prop, `isCurrent`, `pathOf`, `firstValue`, `comparable` and the `next/link` import go; `SubcategoryTileLink` takes over the link. The whole file:

```tsx
import Image from "next/image";
import type { CollectionSubcategoryGroup } from "@/data/collection-subcategories";
import { SubcategoryTileLink } from "./subcategory-tile-link";

// next/image throws for a remote host that is not in images.remotePatterns (next.config.ts), which
// would take the whole collection page down. Local files and Unsplash are resized; any other
// source is served as it is.
const needsUnoptimizedImage = (src: string) => !(src.startsWith("/") && !src.startsWith("//")) && !src.startsWith("https://images.unsplash.com/");

// The strip itself is a server component. Each tile's link is a small client component, because a tile that points at
// this page has to follow the URL as the visitor filters: it keeps their filters and shows which tile is current.
export function CollectionSubcategories({ slug, group }: { slug: string; group: CollectionSubcategoryGroup }) {
  const parent = `/collections/${slug}`;
  const headingId = `subcat-heading-${slug}`;

  return <nav className="shell subcat" aria-labelledby={headingId}>
    <h2 className="subcat-heading" id={headingId}>{group.heading}</h2>
    <ul className="subcat-list" role="list">
      {group.items.map(item => <li className="subcat-item" key={item.name}>
        {/* No link from the client yet: the tile leads to its own collection page, so nothing 404s. */}
        <SubcategoryTileLink href={item.href ?? parent} linked={item.href !== undefined}>
          <span className={`subcat-frame subcat-frame--${item.image ? group.imageFit : "empty"}`}>
            {item.image
              ? <Image className="subcat-image" src={item.image} alt="" fill sizes="(max-width: 767px) 100px, (max-width: 1023px) 96px, 120px" loading="eager" unoptimized={needsUnoptimizedImage(item.image)}/>
              : <svg className="subcat-placeholder" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M5 12 11 5h10l6 7-11 15Z M5 12h22 M11 5l5 7 5-7 M12 12l4 15 4-15"/></svg>}
          </span>
          <span className="subcat-name">{item.name}</span>
        </SubcategoryTileLink>
      </li>)}
    </ul>
  </nav>;
}
```

The image and its placeholder are rendered on the server and passed to the client link as children, so the strip sends no more JavaScript than before apart from the link itself. `src/data/collection-subcategories.ts` and its domain test do not change: a tile's own `href` is still `/collections/engagement?shape=Oval`. The filters and sort are added at render time.

### 5. `src/app/collections/[slug]/page.tsx`

This file is written as long single-line JSX. Make surgical edits and don't reformat lines you are not changing. There are five edits, and none of them touches a line the description and FAQ change adds.

**The `parseShape` import goes.** Delete this line:

```tsx
import { parseShape } from "@/lib/product-options";
```

**The page no longer reads `searchParams`.** Before:

```tsx
export default async function CollectionPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ setting?: string | string[]; shape?: string | string[] }> }) {
  const { slug } = await params; const query = await searchParams; const { record, details } = collectionDetails(slug);
```

After:

```tsx
export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const { record, details } = collectionDetails(slug);
```

**The `initialFilter` line goes.** Delete:

```tsx
  const initialFilter = Array.isArray(query.setting) ? query.setting[0] : query.setting;
```

**In the `return` line,** two replacements. `<CollectionSubcategories slug={slug} group={subcategories} query={query}/>` becomes:

```tsx
<CollectionSubcategories slug={slug} group={subcategories}/>
```

and `<CollectionClient products={collection} initialFilter={initialFilter} initialShape={parseShape(query.shape)} initialSort={slug === "sale" ? "low" : "featured"} hasStrip={Boolean(subcategories)}/>` becomes:

```tsx
<CollectionClient products={collection} defaultSort={slug === "sale" ? "low" : "featured"} hasStrip={Boolean(subcategories)}/>
```

The route stays `force-dynamic`. During the server render `useSearchParams` returns the request's query string, so the first HTML already shows the filtered, sorted page (Verify, step 3), and hydration matches it. No Suspense boundary is needed. That holds for a dynamically rendered route, and the pagination change already relies on it.

### 6. `tests/domain.test.mjs`

Add the import under the `pagination.ts` import:

```js
import { collectionSearch, parseSort, readFilters } from "../src/lib/collection-url.ts";
```

Add this test at the end of the file:

```js
test("collection URLs carry the filters, the shape and the sort, and read old quiz links", () => {
  const read = query => readFilters(new URLSearchParams(query));
  assert.deepEqual(read(""), []);
  assert.deepEqual(read("filter=Rose+Gold&filter=White%20Gold"), ["Rose Gold", "White Gold"], "repeated keys, in the order chosen");
  assert.deepEqual(read("setting=Halo"), ["Halo"], "the homepage quiz link still filters");
  assert.deepEqual(read("filter=Platinum&setting=Halo"), ["Platinum", "Halo"]);
  assert.deepEqual(read("filter=Halo&setting=Halo&filter=Halo"), ["Halo"], "repeats are dropped");
  assert.deepEqual(read("filter=&filter=%20&setting="), [], "blank values are dropped");
  assert.deepEqual(read("filter=1%E2%80%931.5ct&filter=%243%2C000%E2%80%93%245%2C000&filter=2ct%2B"), ["1–1.5ct", "$3,000–$5,000", "2ct+"], "labels with dashes, $, commas and + survive");

  for (const sort of ["featured", "low", "high", "rating"]) assert.equal(parseSort(sort), sort);
  for (const value of [null, undefined, "", "LOW", "price", "low "]) assert.equal(parseSort(value), undefined, `parseSort(${JSON.stringify(value)})`);

  assert.equal(collectionSearch("", { filters: [] }), "");
  assert.equal(collectionSearch("page=3&shape=Oval&sort=high&setting=Halo", { filters: [] }), "", "every key the page owns is rewritten");
  assert.equal(collectionSearch("", { filters: ["Rose Gold", "2ct+"], shape: "Oval", sort: "high", page: 2 }), "?filter=Rose+Gold&filter=2ct%2B&shape=Oval&sort=high&page=2", "fixed order: filter, shape, sort, page");
  assert.equal(collectionSearch("", { filters: ["Halo"], page: 1 }), "?filter=Halo", "page 1 is left out");
  assert.equal(collectionSearch("utm_source=mail&setting=Halo", { filters: ["Halo"], page: 2 }), "?utm_source=mail&filter=Halo&page=2", "other parameters stay; setting becomes a filter");
  const view = { filters: ["Rose Gold", "$3,000–$5,000", "VS"], shape: "Pear", sort: "rating", page: 4 };
  const back = new URLSearchParams(collectionSearch("", view));
  assert.deepEqual(readFilters(back), view.filters, "filters round-trip");
  assert.deepEqual([back.get("shape"), parseSort(back.get("sort")), back.get("page")], ["Pear", "rating", "4"]);
});
```

## Leave these as they are

They look related and are not part of this task.

- **What a filter matches.** The rule stays a case-sensitive text match, OR across every ticked option with no groups. Several things about the sidebar are wrong today and stay wrong in this change. Mention them in your report, because the client will see them as soon as filters are shareable:
  - Ten options can never match anything: all four Carat options, all three Price options, both Colour options and "IGI Certified". Carat is stored as "0.95ct", and price, colour and certificate are not in the matched text.
  - "VS" matches every product, because every clarity contains "VS".
  - The bracketed numbers beside each option are `12 + index * 4`, not counts.
  - The sidebar's Shape group is not the shape row: it is one more text filter, ORed with the rest.

  Fixing the filters is a separate task.
- **`src/components/commerce/filter-sidebar.tsx`.** No change. It already takes `active` and `onToggle`.
- **`src/components/marketing/quiz-band.tsx`.** The quiz keeps writing `?setting=`, and point 4 keeps that working. The quiz can also send "Toi et Moi" or "East-West", which have no checkbox. They show as a pill and filter as text, as before.
- **`src/lib/pagination.ts`, `src/components/commerce/pagination.tsx` and the page jump and focus after a page click.**
- **`src/data/collection-subcategories.ts` and its test.**
- **SEO.** The canonical URL stays the bare collection path for every query, and `robots.txt` and the sitemap stay as they are. Filter URLs are reachable only through checkboxes, and Google does not click buttons. If the client later wants filtered pages indexed or blocked, that is a separate decision.
- **The count line's `aria-atomic`.** WCAG technique ARIA22 suggests adding `aria-atomic="true"` to a `role="status"` line. That is a separate accessibility change.
- **The phone filter drawer.** Each tick in the drawer is its own history entry, as on desktop (see the report notes).
- **No extras:** no `replaceState` for quick ticks, no debounce, no "apply" button on desktop, no `history.state` payload, no `router.push` or `router.replace` for a filter, no new dependency.

## Before you start

1. Run `git status` and `git log --oneline -3`. When I wrote this, `HEAD` was `1fa72d4 fix: remove the AR try-on from the admin and product pages` on branch `feat/collection-description-faq`. The description and FAQ change was modified but not committed in the working tree (`page.tsx`, `storefront.css`, `storefront-structured-data.tsx`, `seo.ts`, `tests/domain.test.mjs`, and two new files).
   - If any of those are still modified and not committed, stop and say so. That is another session's unfinished work, and this task edits two of the same files.
   - If `collection-client.tsx` or `collection-subcategories.tsx` is modified, also stop and say so.
2. Confirm the starting point:
   - `grep -c "initialFilter" "src/app/collections/[slug]/page.tsx"` prints 2.
   - `ls src/lib/collection-url.ts` finds nothing.
   - `ls src/lib/pagination.ts` finds the file.

   If pagination is missing, or the filters are already in the URL, stop and say so.
3. Create `feat/collection-filters-in-url` from the current `HEAD`. Leave untracked `codex-prompt*.md` files out of your commit.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. The typecheck can take several minutes here, because the repo is in a OneDrive folder. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. At `1fa72d4` I get a clean typecheck and 32 tests, 29 passing and 3 failing; with the FAQ change committed, 33 tests and 30 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". They are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus one passing test. Then:
   - `grep -rn "initialFilter\|initialShape\|initialSort\|clearShape\|resetPage" src` finds nothing.
   - `grep -rn "query={query}" src` finds nothing.
2. **Server.** Look at what is listening before you build: `netstat -ano | grep -E ":(3000|3100|3101) .*LISTENING"`.
   - **Port 3100 is free:** run `npm run build` (about two minutes), then `npx next start -p 3100`, and stop that server by PID when you finish.
     - If the build dies at once with `EINVAL: invalid argument, readlink '.next\diagnostics\build-diagnostics.json'`, delete `.next` and build again. This happens to an old `.next` folder in OneDrive.
     - Check that `.next/BUILD_ID` exists before you start the server.
     - If the build fails in a file you did not touch, don't fix it. Report it.
   - **Port 3100 is in use:** another session is serving `.next`. Don't run `npm run build` in the repo, and don't stop that server. Build an isolated copy instead:
     1. `git archive HEAD | tar -x -C <temp>/site`, then copy your six files over it.
     2. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
     3. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
     4. From `<temp>/site`: `npx next build`, then `GEMOIRE_DATA_DIR=data npx next start -p <a free port>`.
     5. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.
   - **Port 3000 belongs to the user.** Never stop or restart it. Never start a second `next dev` in this folder, because both would write `.next-dev`. If no server is usable, report the static checks and say that the browser checks were not run.
3. **Server HTML.** The first page of each URL is server-rendered, so `curl` is enough. Read the count line (`role="status"`, with `<!-- -->` removed), the pills (`class="filter-pill"`), the selected `<option>` of the sort menu, the first card's product slug, and the tile and page-link `href`s.

   | Path | Count line | Pills | Sort selected | First card |
   | --- | --- | --- | --- | --- |
   | `/collections/engagement?setting=Halo` | 6 pieces | Halo | featured | `aaria-east-west-oval` |
   | `/collections/engagement?filter=Halo&filter=Bezel` | 12 pieces | Halo, Bezel | featured | `aaria-east-west-oval` |
   | `/collections/sale?filter=Rose+Gold&filter=White+Gold&page=2` | 18 pieces, page 2 of 2 | Rose Gold, White Gold | low | `kavya-double-halo` |
   | `/collections/sale?sort=high` | 45 pieces, page 1 of 4 | none | high | `mira-brilliance-band` |
   | `/collections/sale?shape=Oval` | 7 pieces · Oval | Oval | low | `aaria-east-west-oval` |
   | `/collections/engagement?shape=Cushion&filter=Platinum` | 3 pieces · Cushion | Cushion, Platinum | featured | `aaria-emerald-line` |
   | `/collections/engagement?sort=low&shape=Oval` | 4 pieces · Oval | Oval | low | `aaria-east-west-oval` |
   | `/collections/engagement?filter=Halo&page=9` | 6 pieces | Halo | featured | `aaria-east-west-oval` |
   | `/collections/engagement?setting=Toi%20et%20Moi` | 5 pieces | Toi et Moi | featured | |
   | `/collections/sale?sort=LOW&filter=&filter=%20` | 45 pieces, page 1 of 4 | none | low | `gold-initials-charm` |

   Also:
   - The first strip tile on `/collections/engagement?setting=Halo&sort=high` links to `/collections/engagement?filter=Halo&shape=Round&sort=high`.
   - On `/collections/engagement?shape=Oval` exactly one tile has `aria-current="true"`, and it is Oval.
   - On `/collections/sale?filter=Rose+Gold&filter=White+Gold&page=2` the link to page 1 is `/collections/sale?filter=Rose+Gold&filter=White+Gold`.
   - On `/collections/sale?sort=high` the link to page 2 is `/collections/sale?sort=high&page=2`.
   - On `/collections/sale?sort=low` the link to page 2 is `/collections/sale?page=2`, because the default sort is left out.
   - Every URL the pagination brief listed still gives the same cards and the same page links. `html-checks.mjs` below prints all 30, and the output should be identical to `pagination-html.log`.
4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`; Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies). Five things cost me time:
   - **Use real input events** (`Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`). A click or a `change` event dispatched from a script reaches the router a task later than a real one (trap 2), so a frame count taken that way is wrong. For the sort menu, focus the `<select>` and send ArrowDown or ArrowUp key events.
   - **The sidebar's filter groups are `<details>`, and only Metal and Carat start open.** A click on a checkbox in a closed group (Setting, for Halo) does nothing. Open the group first.
   - **Scroll with `behavior: "instant"`** before you measure or click, because `html` has `scroll-behavior: smooth`.
   - **Wait for network idle** before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can hang that image until the server restarts.
   - **Send `Emulation.setFocusEmulationEnabled` first.** Without it, `element.focus()` fires no focus events in headless Chrome.

   **The two rough edges.**
   - On `/collections/engagement?setting=Halo` (6 pieces, Halo ticked, one pill), remove the Halo pill:
     - The URL is `/collections/engagement` and the line reads 31 pieces.
     - No request goes to a path that starts with `/collections/`.
     - Go to page 2, open the second card's product, press Back. The URL is `/collections/engagement?page=2`, the line reads "31 pieces, page 2 of 3", there are no pills, and the first card is `mira-pav-curve` as before.
     - Reload: the same.
   - On `/collections/sale`, tick Rose Gold and White Gold:
     - The URL is `/collections/sale?filter=Rose+Gold&filter=White+Gold`.
     - Go to page 2: 6 cards, first `kavya-double-halo`.
     - Open the third card's product and press Back: the same URL, "18 pieces, page 2 of 2", both boxes ticked, both pills, first card `kavya-double-halo`.

   **History**, on `/collections/sale`. Tick Platinum, tick Halo, choose "Price: high to low", click page 2:
   - `history.length` has grown by exactly 4, and the URL is `/collections/sale?filter=Platinum&filter=Halo&sort=high&page=2`.
   - Back four times. Each step restores the URL, the count line, the ticked boxes, the sort menu and the first card of the step before:
     1. `?filter=Platinum&filter=Halo&sort=high`, sort high.
     2. `?filter=Platinum&filter=Halo`, sort low.
     3. `?filter=Platinum`.
     4. `/collections/sale`.
   - Forward twice: `?filter=Platinum`, then `?filter=Platinum&filter=Halo`.
   - Now tick Bezel. The URL is `?filter=Platinum&filter=Halo&filter=Bezel` and `history.length` is one more than it was on the Halo step: the forward entries are gone, as with any new navigation.

   **One paint per change.** Record every distinct state of the grid's first card, the number of ticked boxes, the sort value and the pill count, from a `MutationObserver` on `<main>` and on every animation frame. Each of these should change the page exactly once:
   - On `/collections/sale?page=3`, choose "Price: high to low" with the keyboard. The page goes from `mira-emerald-trio` straight to `mira-brilliance-band`, sort high, URL `?sort=high`.
   - From page 2 of that order, tick Yellow Gold. In one commit: 11 cards starting at `kavya-heart-halo`, one box ticked, one pill, URL `?filter=Yellow+Gold&sort=high`.
   - Remove that pill. In one commit: no box ticked and no pills.

   **The strip**, on `/collections/engagement`:
   - Tick Platinum and Rose Gold and go to page 2. The Oval tile's `href` is `/collections/engagement?filter=Platinum&filter=Rose+Gold&shape=Oval`.
   - Click it:
     - The URL is that `href`, and the line reads "2 pieces · Oval".
     - The pills are Oval, Platinum and Rose Gold, and Oval is the current tile.
     - No request goes to a path that starts with `/collections/`. The grid changes at most twice: I measured one commit.
   - Untick Rose Gold: the URL is `?filter=Platinum&shape=Oval` and Oval stays current.
   - Remove the Oval pill: the URL is `?filter=Platinum` and no tile is current.
   - Back: Oval and its tile come back.
   - Open the first card's product and press Back: the URL is still `?filter=Platinum&shape=Oval`, Platinum is ticked and Oval is current.
   - A Ctrl+click on a tile is not prevented by the page.

   **The shape row**, on `/collections/sale`:
   - Click Oval: the URL is `/collections/sale?shape=Oval`, the line reads "7 pieces · Oval", and Oval is pressed.
   - Click it again: the URL is `/collections/sale` and nothing is pressed.
   - Back: Oval is pressed again.

   **Odd URLs.** Load each URL in the table in step 3 in the browser. Each shows the same count, the same sort and the same ticked boxes as the server HTML: Halo and Bezel are ticked on their rows, and nothing is ticked for "Toi et Moi", which has no checkbox. On `?setting=Toi%20et%20Moi`, removing the pill gives `/collections/engagement` and 31 pieces.

   **Keyboard.** Focus the Platinum checkbox and press Space (send `text: " "` with the key event, or Chrome does nothing). The box is ticked, the URL is `?filter=Platinum`, and focus stays on the box.

   **The phone drawer**, at 375×800: open Filters, tick Platinum, Yellow Gold and Rose Gold, and press "Show 36 results". The line reads 36 pieces. Each tick added a history entry (3 in all). Back gives `?filter=Platinum&filter=Yellow+Gold`, 27 pieces, with the drawer closed. That is the expected behaviour for now; see the report notes.

   **Pagination still works.** Run the pagination brief's checks again. Everything that is not a filter, sort or shape should match its reference:
   - Page links, the jump under the header, focus on the grid, Back and Forward between pages, deep links, `?page=99`, Ctrl+click, layout at every width, the seven-box row.
   - Product pages and their Back.

   Expect these differences, all of them intended:
   - The URL now carries `filter`, `shape` and `sort`.
   - `history.length` is higher, because filter, sort and shape changes are now history entries.
   - Removing a shape pill on the strip page paints once instead of twice.
   - Forward after a new filter has nothing to go to.
   - Different footer links are prefetched.

   **No console errors** on any page in any of these runs.
5. **No screenshots are needed.** The change is not visual. Look at `/collections/engagement?filter=Halo&shape=Oval` at 1536 and 375 once, to confirm that the pills, the ticked box, the current tile and the count line agree.

The scripts I used may still be on this machine, in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\filters\scripts\` (`probe.mjs`, which imports `..\..\sub\cdp3.mjs`) and `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\pagination\scripts\` (`html-checks.mjs`, `probe.mjs`, `compare-claude.mjs`). Run them on your build as:

```
ORIGIN=http://localhost:3100 node probe.mjs
ORIGIN=http://localhost:3100 node html-checks.mjs
ORIGIN=http://localhost:3100 OUT=<an absolute folder> node probe.mjs behave flicker keys product strip empty layout stress
node compare-claude.mjs <that run's log>
```

The first is in the `filters` folder and the other three in the `pagination` folder. The first prints a PASS or FAIL line per check and ends with `40 passed, 0 failed` and `page errors: []` on my build. My output is in `filters\reference\`:

- `behaviour.log`, from the filters probe.
- `pagination-html.log`, which matches the pagination brief's own reference exactly.
- `pagination-suite.log`. Compared with the pagination brief's reference it has 109 identical lines, 1 that differs only in scroll position, and 32 of the intended differences listed above.

Recreate the scripts if the folders are gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix the command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script.

Five things I did not check, so say so if you cannot either:

- **Firefox and Safari.** Trap 2's same-task timing depends on Chrome keeping the event through a promise callback. `useOptimistic` is there so that a browser which does not keep it still shows no wrong frame, but I did not run one.
- **A real phone.**
- **A screen reader.**
- **The dev server.** Every number here is from `next build` and `next start`.
- **The deployed site on Vercel.**

## Commit

One commit with the six files. Add the two new files, then commit by path, which leaves out whatever else is staged:

```
git add src/lib/collection-url.ts src/components/commerce/subcategory-tile-link.tsx
git commit -m "feat: keep collection filters, sort and shape in the URL" -- src/lib/collection-url.ts src/components/commerce/subcategory-tile-link.tsx "src/app/collections/[slug]/collection-client.tsx" src/components/commerce/collection-subcategories.tsx "src/app/collections/[slug]/page.tsx" tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 6 files changed, 162 insertions and 92 deletions:

| File | Insertions | Deletions |
| --- | --- | --- |
| `collection-client.tsx` | 38 | 49 |
| `collection-url.ts` | 43 | 0 |
| `subcategory-tile-link.tsx` | 38 | 0 |
| `collection-subcategories.tsx` | 15 | 38 |
| `tests/domain.test.mjs` | 25 | 0 |
| `page.tsx` | 3 | 5 |

The numbers are the same on top of the FAQ change. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers;
- which server you used for the browser checks;
- the measured result of each check;
- anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **What changed for shoppers.** Filters, sort and shape are now part of the page address. Back from a product, a reload and a shared link all show the same list. Back also steps through each filter or sort change, one at a time.
- **The homepage quiz link still works.** Once the visitor removes its pill, it stays removed.
- **The engagement shape tiles now keep the shopper's filters and sort.** They no longer reload the list from the server.
- **The phone filter drawer.** Each tick in it is its own Back step, so after three ticks and "Show results", Back undoes the last tick rather than all three. Baymard suggests that Back from a separate filter screen should leave that screen. If the client prefers that, it is a small follow-up: one entry per drawer session.
- **Sharing a filtered link now shows the sidebar's existing faults to anyone it is sent to.** Ten options never match anything (all Carat, all Price, both Colour options, IGI Certified). "VS" matches every product. The numbers beside each option are not counts. Options combine as "any of" across groups. Fixing the filters is a separate task, and it should come next.
- **SEO is unchanged.** Every filtered address keeps the collection's canonical URL, and nothing new is listed in the sitemap.
