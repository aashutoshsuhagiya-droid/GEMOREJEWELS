"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_STATS_PERIOD, STATS_PERIODS, pageOf, readColumns } from "@/lib/catalog-index";
import { csvSafeText } from "@/lib/inventory";
import type { OrderListData } from "@/lib/order-admin";
import {
  FULFILMENTS, ORDER_COLUMNS, ORDER_SORTS, ORDER_VIEWS, PAYMENTS, changePercent, durationText, filterOrders, fulfilmentLabel, orderQueryString,
  orderStats, orderTags, orderViewCounts, paymentLabel, type OrderListRow, type OrderNumbers, type OrderQuery,
} from "@/lib/order-index";
import { downloadAdminCsv } from "../data-table";
import { useMounted } from "../discounts/discount-ui";
import { rowClick, useSavedColumns } from "../index-table/index-ui";
import { WhitePage, sp, touch } from "../menus/menu-ui";
import { useAdminOperations } from "../shell";
import { useAdminToast } from "../toast";
import { Badge, CheckCell, FulfilmentBadge, OrderIcon, OrderSections, OrdersTitle, PaymentBadge, SpCheckbox, SpChoice, SpDialog, SpMenu, SpPager, orderAction, orderDate, plural, usd } from "./order-ui";

// Admin → Orders, laid out like Shopify's order list: the title row with Export and Create order, a strip of numbers
// for the chosen period, and the table with its views as tabs, a search, filters, a sort, columns, bulk actions and
// pages. Every rule is in src/lib/order-index.ts. Under 768px the rows become a list.

const COLUMNS_KEY = "gemoire-admin-orders-columns";
const DEFAULT_COLUMNS = ORDER_COLUMNS.filter(column => column.shown).map(column => column.id);
const head = "whitespace-nowrap bg-[#f7f7f7] px-3 py-2 text-left text-[13px] font-medium text-[#616161]";
const cell = "border-b border-[#ebebeb] px-3 py-2.5 align-middle text-[13px] text-[#303030]";

export function OrdersListScreen({ data, initialQuery, initialDays }: { data: OrderListData; initialQuery: OrderQuery; initialDays: number }) {
  const router = useRouter();
  const mounted = useMounted();
  const { notify } = useAdminToast();
  const { reload } = useAdminOperations();
  const [rows, setRows] = useState(data.rows);
  const [query, setQuery] = useState(initialQuery);
  const [days, setDays] = useState(initialDays);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [filtersOpen, setFiltersOpen] = useState(Boolean(initialQuery.q || initialQuery.payment || initialQuery.fulfilment || initialQuery.tag));
  const [busy, setBusy] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [shown, setShown] = useSavedColumns(COLUMNS_KEY, saved => readColumns(saved, ORDER_COLUMNS), DEFAULT_COLUMNS);
  const tableTop = useRef<HTMLDivElement>(null);

  const now = useMemo(() => Date.parse(data.now), [data.now]);
  const stats = useMemo(() => orderStats(rows, now, days), [rows, now, days]);
  const counts = useMemo(() => orderViewCounts(rows, query), [rows, query]);
  const filtered = useMemo(() => filterOrders(rows, query), [rows, query]);
  const tags = useMemo(() => orderTags(rows), [rows]);
  const paged = pageOf(filtered, query.page);
  const chosen = rows.filter(row => selected.has(row.id));
  const pageIds = paged.rows.map(row => row.id);
  const pageAll = pageIds.length > 0 && pageIds.every(id => selected.has(id));
  const pageSome = pageIds.some(id => selected.has(id));
  const filterCount = (query.payment ? 1 : 0) + (query.fulfilment ? 1 : 0) + (query.tag ? 1 : 0);

  // The address keeps the list's state, so a reload or a shared link opens the same list.
  useEffect(() => {
    const search = orderQueryString(query);
    const withDays = days === DEFAULT_STATS_PERIOD ? search : `${search ? `${search}&` : "?"}days=${days}`;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${withDays}`);
  }, [query, days]);

  // A change to what the list holds starts again on page 1 and clears the chosen rows. A new sort keeps them.
  const change = (patch: Partial<OrderQuery>, keepChosen = false) => {
    setQuery(current => ({ ...current, page: 1, ...patch }));
    if (!keepChosen) setSelected(new Set());
  };
  const goToPage = (page: number) => {
    setQuery(current => ({ ...current, page }));
    tableTop.current?.scrollIntoView({ behavior: "instant", block: "start" });
  };
  const toggle = (id: string) => setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const togglePage = () => setSelected(current => { const next = new Set(current); pageIds.forEach(id => { if (pageAll) next.delete(id); else next.add(id); }); return next; });

  // The server answers with the changed rows; an order that no longer exists leaves the list.
  function merge(answer: { rows: OrderListRow[]; missing: string[] }) {
    const changed = new Map(answer.rows.map(row => [row.id, row]));
    const missing = new Set(answer.missing);
    setRows(current => current.filter(row => !missing.has(row.id)).map(row => changed.get(row.id) ?? row));
    setSelected(new Set());
    reload();
    return { changed: changed.size, missing: missing.size };
  }
  async function archive(archived: boolean) {
    const ids = chosen.filter(row => row.archived !== archived).map(row => row.id);
    if (!ids.length || busy) return;
    setBusy(true);
    try {
      const done = merge(await orderAction<{ rows: OrderListRow[]; missing: string[] }>({ action: "archive", ids, archived }));
      notify(`${plural(done.changed, "order")} ${archived ? "archived" : "unarchived"}.${done.missing ? ` ${plural(done.missing, "order")} no longer ${done.missing === 1 ? "exists" : "exist"}.` : ""}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The orders could not be changed.", "error");
    } finally {
      setBusy(false);
    }
  }

  function exportCsv(records: readonly OrderListRow[]) {
    const date = new Date().toLocaleDateString("en-CA");
    downloadAdminCsv(`orders-${date}.csv`,
      ["Order", "Date", "Customer", "Email", "Total (USD)", "Payment status", "Fulfilment status", "Items", "Carrier", "Tracking number", "Tags", "Channel", "Archived"],
      records.map(row => [row.code, row.createdAt.slice(0, 10), csvSafeText(row.customerName), csvSafeText(row.customerEmail), row.totalUsd, paymentLabel(row.paymentStatus), fulfilmentLabel(row.status), row.items,
        csvSafeText(row.carrier), csvSafeText(row.trackingCode), csvSafeText(row.tags.join(", ")), row.source, row.archived ? "Yes" : "No"]));
    notify(`${plural(records.length, "order")} exported as CSV.`);
  }

  const cells: Record<string, { label: string; className?: string; render: (row: OrderListRow) => ReactNode }> = {
    date: { label: "Date", render: row => <span className="whitespace-nowrap text-[#616161]">{orderDate(row.createdAt, mounted)}</span> },
    customer: { label: "Customer", render: row => <span className="block max-w-[220px] truncate">{row.customerName}</span> },
    total: { label: "Total", className: "text-right", render: row => <span className="tabular-nums">{usd(row.totalUsd)}</span> },
    payment: { label: "Payment status", render: row => <PaymentBadge status={row.paymentStatus}/> },
    fulfilment: { label: "Fulfilment status", render: row => <FulfilmentBadge status={row.status}/> },
    items: { label: "Items", render: row => <span className="whitespace-nowrap">{plural(row.items, "item")}</span> },
    tracking: { label: "Tracking", render: row => row.trackingCode ? <span className="whitespace-nowrap"><span className="text-[#616161]">{row.carrier ? `${row.carrier} · ` : ""}</span><span className="font-mono text-xs">{row.trackingCode}</span></span> : <span className="text-[#8a8a8a]">—</span> },
    tags: { label: "Tags", render: row => row.tags.length ? <span className="flex max-w-[220px] flex-wrap gap-1">{row.tags.map(tag => <Badge key={tag}>{tag}</Badge>)}</span> : <span className="text-[#8a8a8a]">—</span> },
    channel: { label: "Channel", render: row => <span className="whitespace-nowrap text-[#616161]">{row.source}</span> },
  };
  const columns = ORDER_COLUMNS.filter(column => shown.includes(column.id));
  const href = (row: OrderListRow) => `/admin/orders/${encodeURIComponent(row.id)}`;
  const anyFilter = Boolean(query.q.trim() || filterCount || query.view !== "all");
  const clearAll = () => change({ q: "", payment: "", fulfilment: "", tag: "", view: "all" });

  return <div data-shopify-page data-orders-list className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <OrderSections current="orders"/>
    <OrdersTitle icon="orders" title="Orders">
      <button type="button" onClick={() => exportCsv(filtered)} disabled={!filtered.length} className={sp.secondary}>Export</button>
      <Link href="/admin/orders/drafts/new" className={sp.primary}>Create order</Link>
    </OrdersTitle>

    <StatsStrip stats={stats} previous={stats.previous} days={days} onDays={setDays}/>

    <div ref={tableTop} className={`${sp.card} mt-4 scroll-mt-20 overflow-hidden`}>
      {chosen.length ? <div className="flex flex-wrap items-center gap-2 px-3 py-2" role="region" aria-label="Bulk actions">
        <span className="pr-1 text-[13px] font-semibold" role="status">{chosen.length.toLocaleString("en-US")} selected</span>
        {pageAll && chosen.length < filtered.length ? <button type="button" onClick={() => setSelected(new Set(filtered.map(row => row.id)))} className={sp.link}>Select all {filtered.length.toLocaleString("en-US")}</button> : null}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {chosen.some(row => !row.archived) ? <button type="button" disabled={busy} onClick={() => void archive(true)} className={`${sp.secondary} min-h-8`}>Archive</button> : null}
          {chosen.some(row => row.archived) ? <button type="button" disabled={busy} onClick={() => void archive(false)} className={`${sp.secondary} min-h-8`}>Unarchive</button> : null}
          <button type="button" disabled={busy} onClick={() => setTagging(true)} className={`${sp.secondary} min-h-8`}>Add tags</button>
          <button type="button" disabled={busy} onClick={() => exportCsv(chosen)} className={`${sp.secondary} min-h-8`}>Export</button>
          <button type="button" onClick={() => setSelected(new Set())} className={`${sp.link} px-2`}>Cancel</button>
        </div>
      </div> : <div className="flex flex-wrap items-center gap-2 px-2 py-1.5">
        <div role="group" aria-label="Order view" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {ORDER_VIEWS.map(view => <button type="button" key={view.id} aria-pressed={query.view === view.id} onClick={() => change({ view: view.id })}
            className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium ${sp.ring} ${touch} ${query.view === view.id ? "bg-[#e3e3e3] text-[#303030]" : "text-[#616161] hover:bg-[#f1f1f1]"}`}>{view.label} <span className="tabular-nums text-[#8a8a8a]">{counts[view.id]}</span></button>)}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setFiltersOpen(open => !open)} aria-pressed={filtersOpen} aria-label={filterCount ? `Search and filter, ${filterCount} on` : "Search and filter"} title="Search and filter"
            className={`${sp.icon} relative w-auto gap-0.5 border px-2 shadow-[0_1px_0_rgba(0,0,0,0.08)] [@media(pointer:coarse)]:w-auto [@media(pointer:coarse)]:px-3 ${filtersOpen ? "border-[#303030] bg-[#f1f1f1]" : "border-[#e3e3e3] bg-white"}`}>
            <OrderIcon name="search" className="h-4 w-4"/><OrderIcon name="filter" className="h-4 w-4"/>
            {filterCount ? <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#303030] px-1 text-[10px] font-semibold leading-none text-white" aria-hidden="true">{filterCount}</span> : null}
          </button>
          <SpMenu label="Sort" icon="sort" align="end">
            {close => <div className="grid gap-0.5">{ORDER_SORTS.map(sort => <SpChoice key={sort.id} selected={query.sort === sort.id} label={sort.label} onSelect={() => { change({ sort: sort.id }, true); close(); }}/>)}</div>}
          </SpMenu>
          <div className="hidden md:block"><SpMenu label="Columns" icon="columns" align="end">
            {() => <div className="grid gap-0.5">{ORDER_COLUMNS.map(column => <label key={column.id} className={`flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-[#f1f1f1] ${touch}`}>
              <SpCheckbox checked={shown.includes(column.id)} onChange={() => setShown(ORDER_COLUMNS.filter(item => item.id === column.id ? !shown.includes(item.id) : shown.includes(item.id)).map(item => item.id))}/>{column.label}
            </label>)}</div>}
          </SpMenu></div>
        </div>
      </div>}

      {filtersOpen && !chosen.length ? <div className="border-t border-[#ebebeb] px-2 py-2">
        <label className="relative flex min-w-0 items-center">
          <span className="sr-only">Search orders by number, customer, email, tracking number or tag</span>
          <span className="pointer-events-none absolute left-3 text-[#616161]"><OrderIcon name="search" className="h-4 w-4"/></span>
          <input type="search" value={query.q} onChange={event => change({ q: event.target.value })} placeholder="Search orders" autoComplete="off" spellCheck={false}
            className={`block min-h-9 w-full min-w-0 rounded-lg border border-[#d4d4d4] bg-white pl-9 pr-3 text-base text-[#303030] outline-none placeholder:text-[#8a8a8a] focus:border-[#303030] focus:ring-2 focus:ring-[#005bd3]/25 lg:text-sm ${touch}`}/>
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
          <SpMenu label="Payment status" text={<>{query.payment ? `Payment: ${paymentLabel(query.payment)}` : "Payment status"}<OrderIcon name="down" className="h-3.5 w-3.5"/></>}>
            {close => <div className="grid gap-0.5">
              <SpChoice selected={!query.payment} label="Any payment status" onSelect={() => { change({ payment: "" }); close(); }}/>
              {PAYMENTS.map(item => <SpChoice key={item.id} selected={query.payment === item.id} label={item.label} onSelect={() => { change({ payment: item.id }); close(); }}/>)}
            </div>}
          </SpMenu>
          <SpMenu label="Fulfilment status" text={<>{query.fulfilment ? `Fulfilment: ${FULFILMENTS.find(item => item.id === query.fulfilment)?.label}` : "Fulfilment status"}<OrderIcon name="down" className="h-3.5 w-3.5"/></>}>
            {close => <div className="grid gap-0.5">
              <SpChoice selected={!query.fulfilment} label="Any fulfilment status" onSelect={() => { change({ fulfilment: "" }); close(); }}/>
              {FULFILMENTS.map(item => <SpChoice key={item.id} selected={query.fulfilment === item.id} label={item.label} onSelect={() => { change({ fulfilment: item.id }); close(); }}/>)}
            </div>}
          </SpMenu>
          {tags.length || query.tag ? <SpMenu label="Tagged with" text={<>{query.tag ? `Tagged with: ${query.tag}` : "Tagged with"}<OrderIcon name="down" className="h-3.5 w-3.5"/></>}>
            {close => <div className="grid max-h-64 gap-0.5 overflow-y-auto">
              <SpChoice selected={!query.tag} label="Any tag" onSelect={() => { change({ tag: "" }); close(); }}/>
              {tags.map(tag => <SpChoice key={tag} selected={query.tag.toLowerCase() === tag.toLowerCase()} label={tag} onSelect={() => { change({ tag }); close(); }}/>)}
            </div>}
          </SpMenu> : null}
          {query.q.trim() || filterCount ? <button type="button" onClick={() => change({ q: "", payment: "", fulfilment: "", tag: "" })} className={sp.link}>Clear all</button> : null}
        </div>
      </div> : null}

      <p className="sr-only" role="status">{plural(filtered.length, "order")}</p>

      {!rows.length ? <EmptyList title="Your orders will show here" text="When a customer places an order, or you create one yourself, it appears on this page." action={<Link href="/admin/orders/drafts/new" className={sp.primary}>Create order</Link>}/>
      : !filtered.length ? <EmptyList title="No orders found" text="Try another view or search, or clear the filters." action={anyFilter ? <button type="button" onClick={clearAll} className={sp.secondary}>Clear search and filters</button> : null}/>
      : <>
        <div className="hidden overflow-x-auto border-t border-[#ebebeb] md:block">
          <table className="w-full min-w-[820px] border-separate border-spacing-0">
            <caption className="sr-only">Orders</caption>
            <thead><tr>
              <th scope="col" className="w-10 bg-[#f7f7f7] pl-1.5"><CheckCell><SpCheckbox checked={pageAll} indeterminate={!pageAll && pageSome} onChange={togglePage} label="Select every order on this page"/></CheckCell></th>
              <th scope="col" className={head}>Order</th>
              {columns.map(column => <th key={column.id} scope="col" className={`${head} ${cells[column.id].className ?? ""}`}>{cells[column.id].label}</th>)}
            </tr></thead>
            <tbody>{paged.rows.map(row => <tr key={row.id} data-order-row={row.code} onClick={rowClick(() => router.push(href(row)))} className={`cursor-pointer hover:bg-[#f7f7f7] ${selected.has(row.id) ? "bg-[#f3f3f3]" : ""}`}>
              <td className="w-10 border-b border-[#ebebeb] pl-1.5"><CheckCell><SpCheckbox checked={selected.has(row.id)} onChange={() => toggle(row.id)} label={`Select order ${row.code}`}/></CheckCell></td>
              <td className={`${cell} whitespace-nowrap`}>
                <Link href={href(row)} className={`rounded font-semibold text-[#303030] hover:underline ${sp.ring}`}>{row.code}</Link>
                {row.archived ? <span className="ml-2 align-middle"><Badge>Archived</Badge></span> : null}
              </td>
              {columns.map(column => <td key={column.id} className={`${cell} ${cells[column.id].className ?? ""}`}>{cells[column.id].render(row)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>

        <div className="border-t border-[#ebebeb] md:hidden">
          <div className="flex items-center gap-1 bg-[#f7f7f7] pl-1.5 pr-3 text-xs text-[#616161]">
            <CheckCell><SpCheckbox checked={pageAll} indeterminate={!pageAll && pageSome} onChange={togglePage} label="Select every order on this page"/></CheckCell>
            <span>{pageAll ? "All on this page selected" : "Select all"}</span>
          </div>
          <ul className="m-0 list-none p-0" aria-label="Orders">{paged.rows.map(row => <li key={row.id} data-order-row={row.code} className={`flex items-start gap-1 border-b border-[#ebebeb] py-2.5 pl-1.5 pr-3 last:border-b-0 ${selected.has(row.id) ? "bg-[#f3f3f3]" : ""}`}>
            <CheckCell><SpCheckbox checked={selected.has(row.id)} onChange={() => toggle(row.id)} label={`Select order ${row.code}`}/></CheckCell>
            <div className="relative min-w-0 flex-1 pt-1.5">
              <div className="flex items-baseline justify-between gap-3">
                {/* The link covers the row beside the check box, so a tap anywhere else opens the order. It stops at
                    the check box: Chrome on a phone moves a tap to the bigger target when the two overlap. */}
                <Link href={href(row)} className={`text-sm font-semibold text-[#303030] after:absolute after:inset-0 after:content-[''] ${sp.ring}`}>{row.code}</Link>
                <span className="text-sm tabular-nums">{usd(row.totalUsd)}</span>
              </div>
              <p className="m-0 mt-0.5 truncate text-[13px] text-[#616161]">{row.customerName}{mounted ? ` · ${orderDate(row.createdAt, mounted)}` : ""}</p>
              <p className="m-0 mt-1.5 flex flex-wrap items-center gap-1.5"><PaymentBadge status={row.paymentStatus}/><FulfilmentBadge status={row.status}/>{row.archived ? <Badge>Archived</Badge> : null}<span className="text-xs text-[#616161]">{plural(row.items, "item")}</span></p>
            </div>
          </li>)}</ul>
        </div>
      </>}
    </div>

    {filtered.length ? <SpPager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={goToPage} noun={paged.total === 1 ? "order" : "orders"}/> : null}

    {tagging ? <AddTagsDialog orders={chosen} known={tags} onClose={() => setTagging(false)} onSaved={answer => { const done = merge(answer); setTagging(false); notify(`Tags added to ${plural(done.changed, "order")}.`); }}/> : null}
  </div>;
}

function EmptyList({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return <div className="border-t border-[#ebebeb] px-6 py-14 text-center">
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f1f1] text-[#4a4a4a]"><OrderIcon name="orders"/></span>
    <p className="m-0 mt-3 text-[15px] font-semibold text-[#303030]">{title}</p>
    <p className="mx-auto mt-1 max-w-sm text-[13px] leading-5 text-[#616161]">{text}</p>
    {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
  </div>;
}

// Add tags to the chosen orders: type them with commas between, or pick ones already in use.
function AddTagsDialog({ orders, known, onClose, onSaved }: { orders: OrderListRow[]; known: string[]; onClose: () => void; onSaved: (answer: { rows: OrderListRow[]; missing: string[] }) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const typed = text.split(",").map(tag => tag.trim()).filter(Boolean);
  async function save() {
    if (!typed.length) { setError("Type at least one tag."); return; }
    setBusy(true);
    setError("");
    try {
      onSaved(await orderAction<{ rows: OrderListRow[]; missing: string[] }>({ action: "add-tags", ids: orders.map(order => order.id), tags: typed }));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The tags could not be added.");
      setBusy(false);
    }
  }
  const unused = known.filter(tag => !typed.some(item => item.toLowerCase() === tag.toLowerCase())).slice(0, 12);
  return <SpDialog title={`Add tags to ${plural(orders.length, "order")}`} onClose={onClose} busy={busy}
    footer={<><button type="button" onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" onClick={() => void save()} disabled={busy} className={sp.primary}>{busy ? "Saving…" : "Add tags"}</button></>}>
    <label className={sp.label}>Tags
      <input data-autofocus value={text} onChange={event => { setText(event.target.value); setError(""); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} aria-invalid={error ? "true" : undefined} aria-describedby="add-tags-hint" placeholder="gift, rush" autoComplete="off" className={sp.field}/>
    </label>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
    <p id="add-tags-hint" className={sp.hint}>Put a comma between tags. Tags the orders already have are kept.</p>
    {unused.length ? <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Tags in use">
      {unused.map(tag => <button type="button" key={tag} onClick={() => setText(current => current.trim() ? `${current.trim().replace(/,$/, "")}, ${tag}` : tag)} className={`inline-flex min-h-7 items-center rounded-lg bg-[#e3e3e3] px-2 text-xs font-medium text-[#303030] hover:bg-[#d4d4d4] ${sp.ring} ${touch}`}>{tag}</button>)}
    </div> : null}
  </SpDialog>;
}

// The strip above the table: the period, then six numbers, each with how it moved against the period before.
function StatsStrip({ stats, previous, days, onDays }: { stats: OrderNumbers; previous: OrderNumbers; days: number; onDays: (days: number) => void }) {
  const metrics: Array<{ label: string; value: string; change: number | null; lowerIsBetter?: boolean; note?: string }> = [
    { label: "Orders", value: stats.orders.toLocaleString("en-US"), change: changePercent(stats.orders, previous.orders) },
    { label: "Items ordered", value: stats.items.toLocaleString("en-US"), change: changePercent(stats.items, previous.items) },
    { label: "Cancelled", value: stats.cancelled.toLocaleString("en-US"), change: changePercent(stats.cancelled, previous.cancelled), lowerIsBetter: true },
    { label: "Orders fulfilled", value: stats.fulfilled.toLocaleString("en-US"), change: changePercent(stats.fulfilled, previous.fulfilled) },
    { label: "Orders delivered", value: stats.delivered.toLocaleString("en-US"), change: changePercent(stats.delivered, previous.delivered) },
    { label: "Order to fulfilment time", value: durationText(stats.fulfilHours), change: stats.fulfilHours !== null && previous.fulfilHours !== null ? changePercent(stats.fulfilHours, previous.fulfilHours) : null, lowerIsBetter: true },
  ];
  return <div className={`${sp.card} flex flex-col lg:flex-row`} role="group" aria-label={`Order numbers for the last ${days} days`} data-order-stats>
    <div className="flex items-center border-b border-[#ebebeb] px-2 py-2 lg:border-b-0 lg:border-r lg:px-3">
      <SpMenu label="Period for these numbers" text={<><OrderIcon name="calendar" className="h-4 w-4"/>{days} days</>} widthClass="sm:w-[200px]">
        {close => <div className="grid gap-0.5">{STATS_PERIODS.map(period => <SpChoice key={period} selected={period === days} label={`Last ${period} days`} onSelect={() => { onDays(period); close(); }}/>)}</div>}
      </SpMenu>
    </div>
    <dl className="relative m-0 flex min-w-0 flex-1 snap-x snap-mandatory divide-x divide-[#ebebeb] overflow-x-auto overscroll-x-contain">
      {metrics.map(metric => {
        const good = metric.change === null || metric.change === 0 ? null : (metric.change > 0) !== Boolean(metric.lowerIsBetter);
        return <div key={metric.label} className="min-w-[150px] flex-1 shrink-0 snap-start px-4 py-2.5" data-stat={metric.label}>
          <dt className="whitespace-nowrap text-[13px] font-medium text-[#303030]">{metric.label}</dt>
          <dd className="m-0 mt-0.5 flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-[15px] font-semibold tabular-nums">{metric.value}</span>
            {metric.change === null ? <span className="text-xs text-[#8a8a8a]" title="Nothing to compare with in the period before">—</span>
              : <span className={`text-xs tabular-nums ${good === null ? "text-[#616161]" : good ? "text-[#0c5132]" : "text-[#8e1f0b]"}`}><span aria-hidden="true">{metric.change > 0 ? "↑" : metric.change < 0 ? "↓" : ""}</span><span className="sr-only">{metric.change > 0 ? "up" : metric.change < 0 ? "down" : "no change"} </span>{Math.abs(metric.change)}%</span>}
          </dd>
        </div>;
      })}
    </dl>
  </div>;
}
