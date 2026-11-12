"use client";

import { useEffect, useRef } from "react";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { CjButton } from "@/components/cj/cj-button";
import { CjIcon } from "@/components/cj/cj-icon";
import type { CatalogFacet, CatalogFilters, FacetKey } from "@/components/cj/catalog-filters";

export function FilterSidebar({ facets, filters, onToggle, onClear, mobileOpen = false, onClose }: { facets: CatalogFacet[]; filters: CatalogFilters; onToggle: (key: FacetKey, value: string) => void; onClear: () => void; mobileOpen?: boolean; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useDialogFocus(panel, onClose, mobileOpen);
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const media = window.matchMedia("(min-width: 720px)");
    const resized = () => { if (media.matches) onClose(); };
    media.addEventListener("change", resized);
    return () => { document.body.style.overflow = previous; media.removeEventListener("change", resized); };
  }, [mobileOpen, onClose]);
  return <>{mobileOpen ? <div className="filter-backdrop" onClick={onClose} aria-hidden="true"/> : null}
    <aside ref={panel} id="collection-filters" className={`filters${mobileOpen ? " mobile-open" : ""}`} aria-label="Filter collection" role={mobileOpen ? "dialog" : undefined} aria-modal={mobileOpen ? true : undefined}>
      <div className="filter-mobile-head"><strong>Filters</strong><button type="button" className="icon-link" data-autofocus onClick={onClose} aria-label="Close filters"><CjIcon name="close"/></button></div>
      {facets.map(facet => <details className="filter-group" key={facet.key} open={["metal", "shape", "carat", "price"].includes(facet.key)}><summary>{facet.label}<CjIcon name="chevron" size={14}/></summary>{facet.options.map(option => <label className="filter-option" key={option.value}><input type="checkbox" checked={Boolean(filters[facet.key]?.includes(option.value))} onChange={() => onToggle(facet.key, option.value)}/><span>{option.label}</span><small>({option.count})</small></label>)}</details>)}
      <div className="filter-actions"><button type="button" className="clear-filters" onClick={onClear}>Clear all</button><CjButton small onClick={onClose}>View results</CjButton></div>
    </aside>
  </>;
}