"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProductCard } from "@/components/commerce/product-card";
import { FilterSidebar } from "@/components/commerce/filter-sidebar";
import { CjButton } from "@/components/cj/cj-button";
import { CjIcon } from "@/components/cj/cj-icon";
import { catalogFacets, filterCatalog, toggleCatalogFilter, type CatalogFilters, type CatalogProduct, type CatalogQuery, type FacetKey } from "@/components/cj/catalog-filters";

export function CollectionClient({ products, initialFilters = {}, search = "", newArrivals = false, noun = "rings" }: { products: CatalogProduct[]; initialFilters?: CatalogFilters; search?: string; newArrivals?: boolean; noun?: string }) {
  const [filters, setFilters] = useState(initialFilters);
  const [query, setQuery] = useState<CatalogQuery>({ search, newArrivals });
  const [sort, setSort] = useState("featured");
  const [shown, setShown] = useState(9);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const closeFilters = useCallback(() => setMobileFiltersOpen(false), []);
  const toggle = (key: FacetKey, value: string) => setFilters(current => toggleCatalogFilter(current, key, value));
  const clear = () => { setFilters({}); setQuery({}); };
  const facets = useMemo(() => catalogFacets(products, filters, query), [products, filters, query]);
  const filtered = useMemo(() => {
    const result = filterCatalog(products, filters, query);
    if (sort === "low") result.sort((a, b) => a.audPrice - b.audPrice);
    if (sort === "high") result.sort((a, b) => b.audPrice - a.audPrice);
    if (sort === "rating") result.sort((a, b) => b.rating - a.rating);
    return result;
  }, [products, filters, query, sort]);
  const activeFilters = Object.entries(filters).flatMap(([key, values]) => (values || []).map(value => ({ key: key as FacetKey, value, label: facets.find(facet => facet.key === key)?.options.find(option => option.value === value)?.label || value })));

  useEffect(() => setShown(9), [filters, query, sort]);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || shown >= filtered.length) return;
    const observer = new IntersectionObserver(entries => { if (entries[0].isIntersecting) setShown(current => Math.min(current + 9, filtered.length)); }, { rootMargin: "160px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [shown, filtered.length]);

  return <>
    <div className="shell collection-toolbar">
      <p className="product-spec" role="status">{filtered.length} {noun}{query.search ? ` for “${query.search}”` : ""}</p>
      <CjButton variant="secondary" small className="mobile-filters" onClick={() => setMobileFiltersOpen(true)} aria-controls="collection-filters" aria-expanded={mobileFiltersOpen}><CjIcon name="filter" size={18}/>Filters{activeFilters.length ? ` (${activeFilters.length})` : ""}</CjButton>
      <select className="sort-select" value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort collection"><option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="rating">Highest rated</option></select>
    </div>
    <div className="shell plp-layout">
      <FilterSidebar facets={facets} filters={filters} onToggle={toggle} onClear={clear} mobileOpen={mobileFiltersOpen} onClose={closeFilters}/>
      <div>
        {activeFilters.length || query.search || query.newArrivals ? <div className="active-filter-pills">
          {activeFilters.map(filter => <button type="button" className="filter-pill" key={`${filter.key}-${filter.value}`} onClick={() => toggle(filter.key, filter.value)} aria-label={`Clear ${filter.label} filter`}>{filter.label}<CjIcon name="close" size={12}/></button>)}
          {query.search ? <button type="button" className="filter-pill" onClick={() => setQuery(current => ({ ...current, search: "" }))}>“{query.search}”<CjIcon name="close" size={12}/></button> : null}
          {query.newArrivals ? <button type="button" className="filter-pill" onClick={() => setQuery(current => ({ ...current, newArrivals: false }))}>New arrivals<CjIcon name="close" size={12}/></button> : null}
          <button type="button" className="clear-filters" onClick={clear}>Clear all</button>
        </div> : null}
        <div className="product-grid">{filtered.slice(0, shown).map(product => <ProductCard key={product.slug} product={product}/>)}</div>
        {!filtered.length ? <div className="empty-state"><h3>No pieces match those details</h3><p>Try another shape, metal or setting to find your piece.</p><CjButton variant="outline" onClick={clear}>Clear filters</CjButton></div> : shown < filtered.length ? <div className="load-more" ref={sentinel}><CjButton variant="secondary" onClick={() => setShown(current => current + 9)}>Load more</CjButton></div> : <div className="load-more"><span className="label">You have seen the full collection</span></div>}
      </div>
    </div>
  </>;
}