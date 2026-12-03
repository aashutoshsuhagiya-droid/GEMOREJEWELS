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
