"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { EditorProduct } from "@/lib/collection-admin";
import { COLUMNS, DEFAULT_ITEM_STATUSES, ITEM_SORTS, ITEM_STATUSES, PER_PAGE_CHOICES, clampColumns, isItemSort, itemsView, perPageChoice, statusFilterLabel, type ItemSort, type ItemStatus } from "@/lib/collection-items-view";
import { StatusPill } from "../catalog/admin-ui";
import { previewSrc } from "../image-upload";
import { Icon, Popover, ui } from "./editor-ui";

// "Collection items": the collection's products as a grid or a list, as in Shopify. The view, the number of columns
// and the page size are remembered in this browser. Archived products are left out until the status filter is
// cleared. On a manual collection each product has a Remove button, which a touch screen always shows.

const STORE_KEY = "gemoire.admin.collection-items";
const price = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

type Remembered = { view: "grid" | "list"; columns: number; perPage: number };
const DEFAULTS: Remembered = { view: "grid", columns: COLUMNS.initial, perPage: 60 };

function Badge({ status }: { status: EditorProduct["status"] }) {
  if (status === "draft") return <StatusPill tone="gold">Draft</StatusPill>;
  if (status === "archived") return <StatusPill tone="neutral">Archived</StatusPill>;
  return null;
}

function Thumb({ product, size }: { product: EditorProduct; size: number }) {
  return product.image
    ? <img src={previewSrc(product.image, size)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover"/>
    : <span className="flex h-full w-full items-center justify-center text-[#b8b2aa]"><Icon name="image" className="h-6 w-6"/></span>;
}

export function CollectionItems({ members, removable, featured, onRemove, emptyText, hint }: {
  members: EditorProduct[];
  removable: boolean;
  featured: "given" | "site-order";
  onRemove: (id: string) => void;
  emptyText: string;
  hint: string;
}) {
  const [remembered, setRemembered] = useState<Remembered>(DEFAULTS);
  const [statuses, setStatuses] = useState<ItemStatus[]>([...DEFAULT_ITEM_STATUSES]);
  const [sort, setSort] = useState<ItemSort>("featured");
  const [page, setPage] = useState(1);
  const [filterOpen, setFilterOpen] = useState(false);

  // Read after mount: the server has no localStorage, and the first render must match the server's.
  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "{}") as Partial<Remembered>;
      setRemembered({ view: stored.view === "list" ? "list" : "grid", columns: clampColumns(stored.columns ?? COLUMNS.initial), perPage: perPageChoice(stored.perPage) });
    } catch { /* private mode or bad JSON: the defaults */ }
  }, []);
  const remember = (patch: Partial<Remembered>) => setRemembered(current => {
    const next = { ...current, ...patch };
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* not kept */ }
    return next;
  });

  const view = useMemo(() => itemsView(members, { statuses, sort, perPage: remembered.perPage, page, featured }), [featured, members, page, remembered.perPage, sort, statuses]);
  const filterLabel = statusFilterLabel(statuses);
  const toggleStatus = (status: ItemStatus) => { setStatuses(current => current.includes(status) ? current.filter(item => item !== status) : ITEM_STATUSES.map(item => item.id).filter(id => id === status || current.includes(id))); setPage(1); };
  const clearFilter = () => { setStatuses(ITEM_STATUSES.map(item => item.id)); setPage(1); };
  const hiddenByFilter = members.length - view.matching;

  const removeButton = (product: EditorProduct, placement: string) => removable
    ? <button type="button" onClick={() => onRemove(product.id)} aria-label={`Remove ${product.name} from the collection`} title="Remove from the collection"
      className={`${placement} inline-flex h-8 min-h-8 w-8 items-center justify-center rounded-full border border-[#e3e0dc] bg-white/95 text-[#5f5a55] shadow-sm transition hover:border-red-300 hover:text-red-700 focus-visible:opacity-100 ${ui.focusRing} [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11`}><Icon name="close" className="h-4 w-4"/></button>
    : null;

  const segment = (active: boolean) => `inline-flex h-8 min-h-8 w-9 items-center justify-center rounded-full transition ${active ? "bg-white text-[#253e2b] shadow-sm" : "text-[#6b6661] hover:text-[#253e2b]"} ${ui.focusRing} ${ui.touch}`;
  // Its own sizes, not ui.pill: a select under 16px makes Safari on an iPhone zoom the page.
  const selectPill = `inline-flex min-h-9 min-w-0 cursor-pointer appearance-none items-center rounded-full bg-[#f3efe9] pr-8 text-base font-medium text-[#253e2b] transition hover:bg-[#ebe5dc] lg:text-[13px] ${ui.focusRing} ${ui.touch}`;

  return <div className={ui.card}>
    <div className="flex flex-wrap items-center gap-2 border-b border-[#efebe5] px-3 py-2.5 sm:px-4">
      <div role="group" aria-label="Show as" className="inline-flex items-center rounded-full bg-[#f3efe9] p-0.5">
        <button type="button" aria-pressed={remembered.view === "grid"} aria-label="Grid" title="Grid" onClick={() => remember({ view: "grid" })} className={segment(remembered.view === "grid")}><Icon name="grid" className="h-4 w-4"/></button>
        <button type="button" aria-pressed={remembered.view === "list"} aria-label="List" title="List" onClick={() => remember({ view: "list" })} className={segment(remembered.view === "list")}><Icon name="list" className="h-4 w-4"/></button>
      </div>
      <div className="relative">
        <button type="button" onClick={() => setFilterOpen(open => !open)} aria-expanded={filterOpen} aria-haspopup="dialog" aria-label="Filter by status" title="Filter by status" className={`${ui.icon} bg-[#f3efe9]`}><Icon name="filter" className="h-4 w-4"/></button>
        <Popover open={filterOpen} onClose={() => setFilterOpen(false)} label="Filter by status" widthClass="sm:w-[220px]">
          <fieldset className="min-w-0">
            <legend className="mb-1 px-1 text-xs font-medium uppercase tracking-[0.08em] text-[#737373] max-sm:sr-only">Status</legend>
            {ITEM_STATUSES.map(status => <label key={status.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-[#253e2b] hover:bg-[#f6f3ee] lg:min-h-10">
              <input type="checkbox" checked={statuses.includes(status.id)} onChange={() => toggleStatus(status.id)} data-autofocus={status.id === "active" ? true : undefined} className="h-4 min-h-0 w-4 accent-[#236339]"/>{status.label}
            </label>)}
          </fieldset>
        </Popover>
      </div>
      {remembered.view === "grid" ? <label className="relative hidden sm:inline-flex" title="Columns">
        <span className="sr-only">Columns</span>
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f5a55]"><Icon name="columns" className="h-4 w-4"/></span>
        <select value={remembered.columns} onChange={event => remember({ columns: clampColumns(event.target.value) })} className={`${selectPill} pl-9`}>
          {Array.from({ length: COLUMNS.max - COLUMNS.min + 1 }, (_, index) => COLUMNS.min + index).map(count => <option key={count} value={count}>{count}</option>)}
        </select>
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5f5a55]"><Icon name="updown" className="h-4 w-4"/></span>
      </label> : null}
      <label className="relative ml-auto inline-flex min-w-0">
        <span className="sr-only">Sort by</span>
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f5a55]"><Icon name="sort" className="h-4 w-4"/></span>
        <select value={sort} onChange={event => { if (isItemSort(event.target.value)) { setSort(event.target.value); setPage(1); } }} className={`${selectPill} max-w-[13rem] truncate pl-9`}>
          {ITEM_SORTS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5f5a55]"><Icon name="updown" className="h-4 w-4"/></span>
      </label>
    </div>

    {filterLabel ? <div className="flex flex-wrap items-center gap-2 px-3 pt-3 sm:px-4">
      <span className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[#d4d0cc] bg-white py-0.5 pl-3 pr-1 text-xs text-[#253e2b]">
        {filterLabel}
        <button type="button" onClick={clearFilter} aria-label={`Remove the filter ${filterLabel}`} className={`inline-flex h-7 min-h-7 w-7 items-center justify-center rounded-full hover:bg-[#f3efe9] ${ui.focusRing} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11`}><Icon name="close" className="h-3.5 w-3.5"/></button>
      </span>
      <button type="button" onClick={clearFilter} className={`min-h-8 rounded-full px-2 text-xs font-medium text-[#236339] underline-offset-2 hover:underline ${ui.focusRing} ${ui.touch}`}>Clear all</button>
    </div> : null}

    {members.length === 0 ? <p className="px-5 py-12 text-center text-sm text-[#737373]">{emptyText}</p>
      : view.items.length === 0 ? <p className="px-5 py-12 text-center text-sm text-[#737373]">No product here has the status chosen in the filter. <button type="button" onClick={clearFilter} className="font-medium text-[#236339] underline underline-offset-2">Show every status</button></p>
      : remembered.view === "grid"
        ? <ul aria-label="Products in this collection" style={{ "--cols": remembered.columns } as CSSProperties} className="grid grid-cols-2 gap-x-3 gap-y-4 p-3 sm:gap-x-4 sm:p-4 sm:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]">
          {view.items.map(product => <li key={product.id} className="group relative min-w-0" data-product-id={product.id}>
            <Link href={`/admin/products/${product.slug}`} title={product.name} className={`block rounded-xl ${ui.focusRing}`}>
              <span className="relative block aspect-square overflow-hidden rounded-xl border border-[#efebe5] bg-[#f6f3ee]">
                <Thumb product={product} size={360}/>
                <span className="absolute bottom-2 right-2"><Badge status={product.status}/></span>
              </span>
              <span className="mt-2 block truncate px-0.5 text-[13px] text-[#232323] group-hover:underline">{product.name}</span>
            </Link>
            {removeButton(product, "absolute right-2 top-2")}
          </li>)}
        </ul>
        : <ul aria-label="Products in this collection" className="divide-y divide-[#f0ece6]">
          {view.items.map(product => <li key={product.id} className="group flex min-w-0 items-center gap-3 px-3 py-2.5 sm:px-4" data-product-id={product.id}>
            <Link href={`/admin/products/${product.slug}`} className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg ${ui.focusRing}`}>
              <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#efebe5] bg-[#f6f3ee]"><Thumb product={product} size={96}/></span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-sm font-medium text-[#232323] group-hover:underline">{product.name}</strong>
                <span className="block truncate font-mono text-[11px] text-[#737373]">{product.sku}</span>
              </span>
            </Link>
            <Badge status={product.status}/>
            <span className="hidden w-20 shrink-0 text-right text-sm tabular-nums text-[#3f3c39] sm:block">{price.format(product.priceUsd)}</span>
            {removable ? <span className="relative shrink-0">{removeButton(product, "")}</span> : null}
          </li>)}
        </ul>}

    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#efebe5] px-3 py-2.5 sm:px-4">
      <p className="min-w-0 text-xs leading-5 text-[#737373]">{hint}{hiddenByFilter > 0 ? ` ${hiddenByFilter} ${hiddenByFilter === 1 ? "product is" : "products are"} hidden by the filter.` : ""}</p>
      <div className="ml-auto flex items-center gap-2">
        {view.pageCount > 1 ? <nav aria-label="Pages" className="flex items-center gap-1">
          <button type="button" onClick={() => setPage(view.page - 1)} disabled={view.page <= 1} aria-label="Previous page" className={ui.icon}><Icon name="left" className="h-4 w-4"/></button>
          <span className="min-w-[4.5rem] text-center text-xs tabular-nums text-[#5f5a55]" aria-live="polite">{view.page} of {view.pageCount}</span>
          <button type="button" onClick={() => setPage(view.page + 1)} disabled={view.page >= view.pageCount} aria-label="Next page" className={ui.icon}><Icon name="right" className="h-4 w-4"/></button>
        </nav> : null}
        <label className="flex items-center gap-2 text-xs text-[#5f5a55]">
          <select value={remembered.perPage} onChange={event => { remember({ perPage: perPageChoice(event.target.value) }); setPage(1); }} className={`min-h-9 rounded-[10px] border border-[#d4d0cc] bg-white px-2.5 text-base text-[#232323] lg:min-h-8 lg:text-[13px] ${ui.focusRing} ${ui.touch}`}>
            {PER_PAGE_CHOICES.map(count => <option key={count} value={count}>{count}</option>)}
          </select>
          per page
        </label>
      </div>
    </div>
  </div>;
}
