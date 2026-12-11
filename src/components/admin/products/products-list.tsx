"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CATEGORIES, DAYS_BUCKETS, PRODUCT_COLUMNS, PRODUCT_SORTS, PRODUCT_VIEWS, STATS_PERIODS, STOCK_FILTERS, DEFAULT_STATS_PERIOD,
  categoryLabel, filterProducts, inventoryText, pageOf, percentText, productQueryString, productStats, productViewCounts, readColumns, usdFromCents,
  type DaysBucket, type ProductListRow, type ProductQuery, type ProductStat, type ProductStats,
} from "@/lib/catalog-index";
import { csvSafeText } from "@/lib/inventory";
import type { ProductListData } from "@/lib/product-admin";
import type { RecordStatus } from "@/shared/admin-types";
import { StatusPill } from "../catalog/admin-ui";
import { Popover, ui } from "../collections/editor-ui";
import { downloadAdminCsv } from "../data-table";
import { previewSrc } from "../image-upload";
import { useAdminToast } from "../toast";
import {
  BulkBar, CheckboxCell, CheckboxInput, ChoiceRow, ColumnsMenu, IndexDialog, IndexIcon, IndexTitle, MenuButton, Pager, SearchField, SortMenu, Thumb, ViewMenu,
  bulkButton, dangerButton, rowClick, tableCell, tableHead, useSavedColumns,
} from "../index-table/index-ui";

// Admin → Products, laid out like Shopify's product list: the title row with Export and Add product, a strip of
// numbers worked out from the orders and the stock, and the table with its views, search, filters, sort, columns,
// bulk actions and pages. Every rule is in src/lib/catalog-index.ts. Under 768px the rows become a list.

const statusTone = { active: "green", draft: "blue", archived: "neutral" } as const;
const statusLabel = { active: "Active", draft: "Draft", archived: "Archived" } as const;
const price = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const created = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date); };
const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
const COLUMNS_KEY = "gemoire-admin-products-columns";
const DEFAULT_COLUMNS = PRODUCT_COLUMNS.filter(column => column.shown).map(column => column.id);

function daysLeftText(stat: ProductStat | undefined) {
  if (!stat) return "—";
  if (stat.bucket === "out") return "Out of stock";
  if (stat.daysLeft === null) return "No sales";
  return plural(Math.round(stat.daysLeft), "day");
}

export function ProductsListScreen({ data, initialQuery, initialDays }: { data: ProductListData; initialQuery: ProductQuery; initialDays: number }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const [rows, setRows] = useState(data.rows);
  const [query, setQuery] = useState(initialQuery);
  const [days, setDays] = useState(initialDays);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [filtersOpen, setFiltersOpen] = useState(Boolean(initialQuery.categories.length || initialQuery.collection || initialQuery.stock));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [shown, setShown] = useSavedColumns(COLUMNS_KEY, saved => readColumns(saved, PRODUCT_COLUMNS), DEFAULT_COLUMNS);
  const tableTop = useRef<HTMLDivElement>(null);

  const now = useMemo(() => Date.parse(data.now), [data.now]);
  const stats = useMemo(() => productStats(rows, data.sales, now, days), [rows, data.sales, now, days]);
  const counts = useMemo(() => productViewCounts(rows, query), [rows, query]);
  const filtered = useMemo(() => filterProducts(rows, query), [rows, query]);
  const paged = pageOf(filtered, query.page);
  const chosen = rows.filter(row => selected.has(row.id));
  const pageIds = paged.rows.map(row => row.id);
  const pageAll = pageIds.length > 0 && pageIds.every(id => selected.has(id));
  const pageSome = pageIds.some(id => selected.has(id));
  const filterCount = (query.categories.length ? 1 : 0) + (query.collection ? 1 : 0) + (query.stock ? 1 : 0);
  const collectionName = data.collections.find(collection => collection.id === query.collection)?.name;

  // The address keeps the list's state, so a reload or a shared link opens the same list.
  useEffect(() => {
    const search = productQueryString(query);
    const withDays = days === DEFAULT_STATS_PERIOD ? search : `${search ? `${search}&` : "?"}days=${days}`;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${withDays}`);
  }, [query, days]);

  // A change to what the list holds starts again on page 1 and clears the chosen rows. A new sort keeps them.
  const change = (patch: Partial<ProductQuery>, keepChosen = false) => {
    setQuery(current => ({ ...current, page: 1, ...patch }));
    if (!keepChosen) setSelected(new Set());
  };
  const goToPage = (page: number) => {
    setQuery(current => ({ ...current, page }));
    tableTop.current?.scrollIntoView({ behavior: "instant", block: "start" });
  };
  const toggle = (id: string) => setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const togglePage = () => setSelected(current => { const next = new Set(current); pageIds.forEach(id => { if (pageAll) next.delete(id); else next.add(id); }); return next; });
  const showColumn = (id: string) => { if (!shown.includes(id)) setShown(PRODUCT_COLUMNS.filter(column => column.id === id || shown.includes(column.id)).map(column => column.id)); };

  async function setStatus(status: RecordStatus) {
    const ids = chosen.map(row => row.id);
    if (!ids.length || busy) return;
    setBusy(true);
    setProblems([]);
    try {
      const response = await fetch("/api/admin/product-status", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, status }) });
      const result = await response.json().catch(() => null) as { changed?: Array<{ id: string; status: RecordStatus }>; missing?: string[]; error?: string } | null;
      if (!response.ok || !result?.changed) throw new Error(result?.error || "The products could not be changed. Try again.");
      const changed = new Map(result.changed.map(item => [item.id, item.status]));
      const missing = new Set(result.missing ?? []);
      setRows(current => current.filter(row => !missing.has(row.id)).map(row => changed.has(row.id) ? { ...row, status: changed.get(row.id)! } : row));
      setSelected(new Set());
      notify(status === "archived" ? `${plural(changed.size, "product")} archived.` : `${plural(changed.size, "product")} set as ${statusLabel[status].toLowerCase()}.`);
      if (missing.size) setProblems([`${plural(missing.size, "product")} no longer ${missing.size === 1 ? "exists" : "exist"}, so ${missing.size === 1 ? "it was" : "they were"} taken off the list.`]);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The products could not be changed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function deleteChosen() {
    const targets = chosen;
    if (!targets.length || busy) return;
    setBusy(true);
    setProblems([]);
    const deleted = new Set<string>();
    const refused: string[] = [];
    for (const row of targets) {
      try {
        const response = await fetch("/api/admin/products", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id }) });
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (response.ok) deleted.add(row.id); else refused.push(body.error || `${row.name} could not be deleted.`);
      } catch {
        refused.push(`${row.name} could not be deleted. Check your connection and try again.`);
      }
    }
    setRows(current => current.filter(row => !deleted.has(row.id)));
    // What could not be deleted stays chosen, so the admin can see it and decide.
    setSelected(new Set(targets.filter(row => !deleted.has(row.id)).map(row => row.id)));
    setConfirmDelete(false);
    setBusy(false);
    if (deleted.size) notify(`${plural(deleted.size, "product")} deleted.`);
    setProblems(refused);
  }

  function exportCsv() {
    const date = new Date().toLocaleDateString("en-CA");
    downloadAdminCsv(`products-${date}.csv`,
      ["Product", "SKU", "Status", "Category", "Price (USD)", "In stock", "Metals", "Collections", "Created", `Sold (${days} days)`, "Sell-through", "Days of inventory", "ABC grade"],
      filtered.map(row => {
        const stat = stats.byProduct[row.id];
        return [csvSafeText(row.name), csvSafeText(row.sku), statusLabel[row.status], categoryLabel(row.jewelryType), row.priceUsd, Math.max(0, row.available), row.metals, csvSafeText(row.collections.join(", ")), row.createdAt.slice(0, 10),
          stat?.sold ?? "", stat ? percentText(stat.sellThrough) : "", stat ? daysLeftText(stat) : "", stat?.grade ?? ""];
      }));
    notify(`${plural(filtered.length, "product")} exported as CSV.`);
  }

  const cells: Record<string, { label: string; className?: string; render: (row: ProductListRow) => ReactNode }> = {
    status: { label: "Status", render: row => <StatusPill tone={statusTone[row.status]}>{statusLabel[row.status]}</StatusPill> },
    inventory: { label: "Inventory", render: row => { const text = inventoryText(row); return <span className="whitespace-nowrap"><span className={text.out ? "text-[#b42318]" : ""}>{text.count}</span>{text.rest}</span>; } },
    category: { label: "Category", render: row => categoryLabel(row.jewelryType) },
    price: { label: "Price", className: "text-right", render: row => <span className="tabular-nums">{price(row.priceUsd)}</span> },
    collections: { label: "Collections", render: row => row.collections.length ? <span className="line-clamp-2 max-w-[220px] text-[#5f5a55]">{row.collections.join(", ")}</span> : <span className="text-[#a09c97]">—</span> },
    sku: { label: "SKU", render: row => <span className="whitespace-nowrap font-mono text-[11px] text-[#5f5a55]">{row.sku}</span> },
    rating: { label: "Rating", render: row => row.reviewCount ? <span className="whitespace-nowrap"><span className="text-[#c9a962]" aria-hidden="true">★</span> {row.rating.toFixed(1)} <span className="text-[#737373]">({row.reviewCount})</span></span> : <span className="text-[#a09c97]">—</span> },
    created: { label: "Created", render: row => <span className="whitespace-nowrap">{created(row.createdAt)}</span> },
    sold: { label: `Sold (${days} days)`, className: "text-right", render: row => <span className="tabular-nums">{stats.byProduct[row.id]?.sold ?? "—"}</span> },
    sellThrough: { label: "Sell-through", className: "text-right", render: row => <span className="tabular-nums">{stats.byProduct[row.id] ? percentText(stats.byProduct[row.id].sellThrough) : "—"}</span> },
    daysLeft: { label: "Days of inventory", render: row => <span className="whitespace-nowrap">{daysLeftText(stats.byProduct[row.id])}</span> },
    grade: { label: "ABC grade", render: row => stats.byProduct[row.id] ? <StatusPill tone={stats.byProduct[row.id].grade === "A" ? "green" : stats.byProduct[row.id].grade === "B" ? "gold" : "neutral"}>{stats.byProduct[row.id].grade}</StatusPill> : <span className="text-[#a09c97]">—</span> },
  };
  const columns = PRODUCT_COLUMNS.filter(column => shown.includes(column.id));
  const editHref = (row: ProductListRow) => `/admin/products/${encodeURIComponent(row.slug)}`;
  const anyFilter = Boolean(query.q.trim() || filterCount || query.view !== "all");
  const clearAll = () => change({ q: "", categories: [], collection: "", stock: "", view: "all" });

  const empty = !rows.length
    ? <EmptyList title="Add your first product" text="Products you add appear here, with their status, stock and collections." action={<Link href="/admin/products/new" className={`${ui.pill} ${ui.primary}`}>Add product</Link>}/>
    : !filtered.length ? <EmptyList title="No products found" text="Try another search, or clear the filters." action={anyFilter ? <button type="button" onClick={clearAll} className={`${ui.pill} ${ui.outlined}`}>Clear search and filters</button> : null}/> : null;

  return <section className="mx-auto w-full max-w-[1600px] pb-16 font-sans" aria-label="Products">
    <IndexTitle icon="tag" title="Products">
      <button type="button" onClick={exportCsv} disabled={!filtered.length} className={`${ui.pill} ${ui.quiet}`}><IndexIcon name="export" className="h-4 w-4"/>Export</button>
      <Link href="/admin/products/new" className={`${ui.pill} ${ui.primary}`}>Add product</Link>
    </IndexTitle>

    <StatsStrip stats={stats} days={days} onDays={setDays} onShowColumn={showColumn} shown={shown}/>

    <div ref={tableTop} className={`${ui.card} mt-4 scroll-mt-20`}>
      {chosen.length ? <BulkBar count={chosen.length} total={filtered.length} pageAllChosen={pageAll} onChooseAll={() => setSelected(new Set(filtered.map(row => row.id)))} onClear={() => setSelected(new Set())}>
        {chosen.some(row => row.status !== "active") ? <button type="button" disabled={busy} onClick={() => void setStatus("active")} className={bulkButton}>Set as active</button> : null}
        {chosen.some(row => row.status !== "draft") ? <button type="button" disabled={busy} onClick={() => void setStatus("draft")} className={bulkButton}>Set as draft</button> : null}
        {chosen.some(row => row.status !== "archived") ? <button type="button" disabled={busy} onClick={() => void setStatus("archived")} className={bulkButton}>Archive</button> : null}
        <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={dangerButton}>Delete</button>
      </BulkBar> : <div className="flex flex-wrap items-center gap-2 px-2 py-2 sm:px-3">
        <ViewMenu label="Product view" views={PRODUCT_VIEWS} value={query.view} counts={counts} onChange={view => change({ view })}/>
        <div className="order-last basis-full sm:order-none sm:basis-0 sm:flex-1"><SearchField value={query.q} onChange={q => change({ q })} placeholder="Search and filter" label="Search products by title, SKU, category or collection"/></div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <button type="button" onClick={() => setFiltersOpen(open => !open)} aria-pressed={filtersOpen} aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"} title="Filters" className={`${ui.icon} relative border ${filtersOpen ? "border-[#236339] bg-[#eef5ef] text-[#236339]" : "border-[#e3e0dc] bg-white"}`}>
            <IndexIcon name="filter" className="h-4 w-4"/>
            {filterCount ? <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#236339] px-1 text-[10px] font-semibold leading-none text-white" aria-hidden="true">{filterCount}</span> : null}
          </button>
          <SortMenu sorts={PRODUCT_SORTS} value={query.sort} onChange={sort => change({ sort }, true)}/>
          <ColumnsMenu columns={PRODUCT_COLUMNS} shown={shown} onChange={setShown}/>
        </div>
      </div>}

      {filtersOpen && !chosen.length ? <div className="flex flex-wrap items-center gap-2 border-t border-[#efebe5] px-2 py-2 sm:px-3" role="group" aria-label="Filters">
        <MenuButton label="Category" text={<>{query.categories.length ? `Category: ${query.categories.map(categoryLabel).join(", ")}` : "Category"}<IndexIcon name="down" className="h-3.5 w-3.5"/></>} widthClass="sm:w-[240px]">
          {() => <div className="grid gap-0.5">
            {CATEGORIES.map(category => <label key={category.id} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-[#f6f3ee] ${ui.touch}`}>
              <CheckboxInput checked={query.categories.includes(category.id)} onChange={() => change({ categories: query.categories.includes(category.id) ? query.categories.filter(id => id !== category.id) : CATEGORIES.filter(item => item.id === category.id || query.categories.includes(item.id)).map(item => item.id) })}/>
              <span className="text-sm text-[#253e2b]">{category.label}</span>
            </label>)}
            {query.categories.length ? <button type="button" onClick={() => change({ categories: [] })} className={`${ui.pill} ${ui.quiet} mt-1`}>Clear</button> : null}
          </div>}
        </MenuButton>
        <MenuButton label="Collection" text={<>{collectionName ? `Collection: ${collectionName}` : "Collection"}<IndexIcon name="down" className="h-3.5 w-3.5"/></>} widthClass="sm:w-[260px]">
          {close => <div className="grid gap-0.5">
            <ChoiceRow selected={!query.collection} label="Any collection" onSelect={() => { change({ collection: "" }); close(); }}/>
            {data.collections.map(collection => <ChoiceRow key={collection.id} selected={query.collection === collection.id} label={collection.name} onSelect={() => { change({ collection: collection.id }); close(); }}/>)}
          </div>}
        </MenuButton>
        <MenuButton label="Inventory" text={<>{query.stock ? `Inventory: ${STOCK_FILTERS.find(item => item.id === query.stock)?.label}` : "Inventory"}<IndexIcon name="down" className="h-3.5 w-3.5"/></>} widthClass="sm:w-[220px]">
          {close => <div className="grid gap-0.5">
            <ChoiceRow selected={!query.stock} label="Any stock" onSelect={() => { change({ stock: "" }); close(); }}/>
            {STOCK_FILTERS.map(item => <ChoiceRow key={item.id} selected={query.stock === item.id} label={item.label} onSelect={() => { change({ stock: item.id }); close(); }}/>)}
          </div>}
        </MenuButton>
        {filterCount ? <button type="button" onClick={() => change({ categories: [], collection: "", stock: "" })} className={`${ui.pill} min-h-9 px-2 text-[#236339] underline-offset-2 hover:underline`}>Clear all</button> : null}
      </div> : null}

      {problems.length ? <div role="alert" className="border-t border-red-100 bg-red-50 px-4 py-3 text-[13px] leading-5 text-red-800">
        <p className="font-medium">{problems.length === 1 ? "One product could not be changed:" : `${problems.length} products could not be changed:`}</p>
        <ul className="mt-1 list-disc pl-5">{problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
      </div> : null}

      <p className="sr-only" role="status">{plural(filtered.length, "product")}</p>

      {empty ?? <>
        <div className="hidden overflow-x-auto border-t border-[#efebe5] md:block">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Products</caption>
            <thead className="bg-[#f7f5f1]"><tr>
              <th scope="col" className="w-11 pl-1.5"><CheckboxCell><CheckboxInput checked={pageAll} indeterminate={!pageAll && pageSome} onChange={togglePage} label="Select every product on this page"/></CheckboxCell></th>
              <th scope="col" colSpan={2} className={tableHead}>Product</th>
              {columns.map(column => <th key={column.id} scope="col" className={`${tableHead} ${cells[column.id].className ?? ""}`}>{cells[column.id].label}</th>)}
            </tr></thead>
            <tbody>{paged.rows.map(row => <tr key={row.id} onClick={rowClick(() => router.push(editHref(row)))} className={`cursor-pointer border-t border-[#efebe5] transition-colors hover:bg-[#faf8f5] ${selected.has(row.id) ? "bg-[#f5f9f5]" : ""}`}>
              <td className="w-11 pl-1.5"><CheckboxCell><CheckboxInput checked={selected.has(row.id)} onChange={() => toggle(row.id)} label={`Select ${row.name}`}/></CheckboxCell></td>
              <td className="w-[52px] py-2 pl-1 pr-0"><Thumb src={row.image ? previewSrc(row.image, 96) : ""}/></td>
              <td className={`${tableCell} min-w-[220px] max-w-[440px]`}><Link href={editHref(row)} className={`line-clamp-2 rounded font-medium text-[#232323] hover:underline ${ui.focusRing}`}>{row.name}</Link></td>
              {columns.map(column => <td key={column.id} className={`${tableCell} ${cells[column.id].className ?? ""}`}>{cells[column.id].render(row)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>

        <div className="border-t border-[#efebe5] md:hidden">
          <div className="flex items-center gap-1 bg-[#f7f5f1] pl-1.5 pr-3 text-xs text-[#5f5a55]">
            <CheckboxCell><CheckboxInput checked={pageAll} indeterminate={!pageAll && pageSome} onChange={togglePage} label="Select every product on this page"/></CheckboxCell>
            <span>{pageAll ? "All on this page selected" : "Select all"}</span>
          </div>
          <ul className="divide-y divide-[#efebe5]" aria-label="Products">{paged.rows.map(row => {
            const text = inventoryText(row);
            return <li key={row.id} className={`flex items-start gap-2 py-2.5 pl-1.5 pr-3 ${selected.has(row.id) ? "bg-[#f5f9f5]" : ""}`}>
              <CheckboxCell><CheckboxInput checked={selected.has(row.id)} onChange={() => toggle(row.id)} label={`Select ${row.name}`}/></CheckboxCell>
              <div className="relative flex min-w-0 flex-1 items-start gap-2">
              <Thumb src={row.image ? previewSrc(row.image, 96) : ""} size={44}/>
              <div className="min-w-0 flex-1">
                {/* The link covers the row beside the check box, so a tap anywhere else opens the product. It stops at
                    the check box: Chrome on a phone moves a tap to the bigger target when the two overlap. */}
                <Link href={editHref(row)} className={`line-clamp-2 text-sm font-medium leading-5 text-[#232323] after:absolute after:inset-0 after:content-[''] ${ui.focusRing}`}>{row.name}</Link>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5f5a55]">
                  <StatusPill tone={statusTone[row.status]}>{statusLabel[row.status]}</StatusPill>
                  <span>{categoryLabel(row.jewelryType)}</span>
                </p>
                <p className="mt-0.5 text-xs text-[#5f5a55]"><span className={text.out ? "text-[#b42318]" : ""}>{text.count}</span>{text.rest}</p>
              </div>
              <span className="self-center pt-0.5 text-[13px] tabular-nums text-[#4a4744]">{price(row.priceUsd)}</span>
              </div>
            </li>;
          })}</ul>
        </div>
      </>}
    </div>

    {!empty ? <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={goToPage} noun={paged.total === 1 ? "product" : "products"}/> : null}

    {confirmDelete ? <IndexDialog title={`Delete ${plural(chosen.length, "product")}?`} onClose={() => { if (!busy) setConfirmDelete(false); }} closable={!busy}
      footer={<>
        <button type="button" data-autofocus onClick={() => setConfirmDelete(false)} disabled={busy} className={`${ui.pill} ${ui.outlined}`}>Cancel</button>
        <button type="button" onClick={() => void deleteChosen()} disabled={busy} className={`${ui.pill} bg-[#b42318] text-white hover:bg-[#912018]`}>{busy ? "Deleting…" : `Delete ${plural(chosen.length, "product")}`}</button>
      </>}>
      <p className="text-sm leading-6 text-[#4a4744]">This can&rsquo;t be undone. Their reviews and search listings are deleted with them, and they leave their collections. Orders keep their lines.</p>
      <ul className="mt-3 max-h-48 list-disc overflow-y-auto pl-5 text-[13px] leading-6 text-[#232323]">{chosen.slice(0, 8).map(row => <li key={row.id}>{row.name}</li>)}{chosen.length > 8 ? <li className="list-none text-[#737373]">and {plural(chosen.length - 8, "more product")}</li> : null}</ul>
    </IndexDialog> : null}
  </section>;
}

function EmptyList({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return <div className="border-t border-[#efebe5] px-6 py-14 text-center">
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f3efe9] text-[#4a4744]"><IndexIcon name="tag" className="h-5 w-5"/></span>
    <p className="mt-3 text-[15px] font-semibold text-[#232323]">{title}</p>
    <p className="mx-auto mt-1 max-w-sm text-[13px] leading-5 text-[#737373]">{text}</p>
    {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
  </div>;
}

// The strip above the table: the period, then three numbers. Each name opens what it means and can add its column.
function StatsStrip({ stats, days, onDays, onShowColumn, shown }: { stats: ProductStats; days: number; onDays: (days: number) => void; onShowColumn: (id: string) => void; shown: readonly string[] }) {
  const hasSales = stats.sold > 0;
  // Under 640px the three numbers are one row that scrolls sideways; from 640px three columns; from 1024px one strip
  // with the period, as on Shopify.
  return <div className={`${ui.card} mt-4 lg:grid lg:grid-cols-[auto_repeat(3,minmax(0,1fr))]`} role="group" aria-label={`Product numbers for the last ${days} days`}>
    <div className="flex items-center border-b border-[#efebe5] px-3 py-2 lg:border-b-0 lg:border-r lg:px-4 lg:py-3">
      <MenuButton label="Period for these numbers" text={<><IndexIcon name="calendar" className="h-4 w-4"/>{days} days</>} widthClass="sm:w-[220px]">
        {close => <div className="grid gap-0.5">{STATS_PERIODS.map(period => <ChoiceRow key={period} selected={period === days} label={`Last ${period} days`} onSelect={() => { onDays(period); close(); }}/>)}</div>}
      </MenuButton>
    </div>
    <div className="flex snap-x snap-mandatory divide-x divide-[#efebe5] overflow-x-auto overscroll-x-contain sm:grid sm:grid-cols-3 sm:overflow-visible lg:contents">
    <Metric label="Average sell-through rate" value={percentText(stats.sellThrough)} sub={`${plural(stats.sold, "piece")} sold`} column="sellThrough" columnLabel="Sell-through" shown={shown} onShowColumn={onShowColumn}>
      <p>For each product: the pieces sold in the last {days} days, divided by those pieces plus the pieces still available now. This is the average over {plural(stats.counted, "product")}: the active ones, and any other that sold in the period.</p>
      <p className="mt-2">Cancelled orders are left out.</p>
    </Metric>
    <Metric label="Products by days of inventory remaining" value={hasSales ? `${plural(stats.buckets["under-30"], "product")} under 30 days` : "No sales"} sub={`${stats.buckets.out.toLocaleString("en-US")} out of stock · ${stats.buckets["no-sales"].toLocaleString("en-US")} with no sales`} column="daysLeft" columnLabel="Days of inventory" shown={shown} onShowColumn={onShowColumn}>
      <p>How long the pieces available now last at the pace of the last {days} days.</p>
      <dl className="mt-2 grid gap-1">{DAYS_BUCKETS.map(bucket => <div key={bucket.id} className="flex justify-between gap-3"><dt>{bucket.label}</dt><dd className="tabular-nums text-[#232323]">{stats.buckets[bucket.id as DaysBucket].toLocaleString("en-US")}</dd></div>)}</dl>
    </Metric>
    <Metric label="ABC product analysis" value={usdFromCents(stats.revenueCents)} sub={`A ${stats.grades.A} · B ${stats.grades.B} · C ${stats.grades.C}`} column="grade" columnLabel="ABC grade" shown={shown} onShowColumn={onShowColumn}>
      <p>Sales in the last {days} days, before discounts, with the products graded by them: <strong className="font-medium text-[#232323]">A</strong> are the best sellers that together make 80% of the sales, <strong className="font-medium text-[#232323]">B</strong> the next 15%, and <strong className="font-medium text-[#232323]">C</strong> the rest, with every product that did not sell.</p>
    </Metric>
    </div>
  </div>;
}

function Metric({ label, value, sub, column, columnLabel, shown, onShowColumn, children }: { label: string; value: string; sub: string; column: string; columnLabel: string; shown: readonly string[]; onShowColumn: (id: string) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <div className="relative w-[min(78vw,280px)] shrink-0 snap-start px-4 py-3 sm:w-auto sm:min-w-0">
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-haspopup="dialog"
      className={`min-h-0 rounded text-left text-[13px] font-semibold leading-5 text-[#253e2b] underline decoration-[#b8b2aa] decoration-dotted underline-offset-4 hover:decoration-[#253e2b] ${ui.focusRing} [@media(pointer:coarse)]:min-h-11`}>{label}</button>
    <p className="mt-1 text-[15px] font-semibold tabular-nums leading-6 text-[#232323]">{value}</p>
    <p className="text-xs leading-5 text-[#737373]">{sub}</p>
    <Popover open={open} onClose={() => setOpen(false)} label={label} widthClass="sm:w-[320px]">
      <div className="px-1 text-[13px] leading-5 text-[#4a4744]">
        <p className="mb-2 hidden font-medium text-[#232323] sm:block">{label}</p>
        {children}
        {shown.includes(column)
          ? <p className="mt-3 hidden text-xs text-[#737373] md:block">The {columnLabel} column is in the table.</p>
          : <button type="button" onClick={() => { onShowColumn(column); setOpen(false); }} className={`${ui.pill} ${ui.outlined} mt-3 hidden md:inline-flex`}>Show the {columnLabel} column</button>}
      </div>
    </Popover>
  </div>;
}
