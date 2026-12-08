"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { INVENTORY_EVENTS, csvSafeText, type InventoryLogEntry, type QuantityChange } from "@/lib/inventory";
import { metalOptions } from "@/lib/product-options";
import { AdminDataTable, AdminPagination, TableSkeleton, downloadAdminCsv, type AdminTableColumn } from "./data-table";
import { EmptyAdminState, PageHeading } from "./orders";
import { useAdminToast } from "./toast";

// The inventory history: every change to Available, Committed or On hand, newest first. Nothing here can be
// edited. A mistake is corrected with a new adjustment on Admin → Inventory. The server does the paging, because
// the history only grows.

type HistoryAnswer = { entries: InventoryLogEntry[]; total: number; products: Array<{ id: string; name: string }> };
type Filters = { productId: string; metal: string; event: string; from: string; to: string };
// AdminDataTable keys its rows by a string id. A history entry's id is its number in the table.
type HistoryRow = Omit<InventoryLogEntry, "id"> & { id: string };

const selectClass = "mt-1 block h-10 min-h-0 w-full rounded-md border border-[#d4d0cc] bg-white px-2 text-xs text-[#253e2b] outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15";
const smallButton = "inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-full border border-[#d4d0cc] bg-white px-4 text-xs font-medium text-[#253e2b] hover:border-[#236339] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:opacity-40";
const signed = (value: number) => value > 0 ? `+${value.toLocaleString("en-US")}` : value < 0 ? `−${Math.abs(value).toLocaleString("en-US")}` : "0";
const two = (value: number) => String(value).padStart(2, "0");
// Dates are shown in the browser's time zone. A date filter covers that whole day there.
const shownTime = (at: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
const csvTime = (at: string) => { const date = new Date(at); return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`; };
const dayStart = (day: string) => new Date(`${day}T00:00:00`).toISOString();
const dayEnd = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

function searchFor(filters: Filters, extra: Record<string, string>) {
  const params = new URLSearchParams(extra);
  if (filters.productId) params.set("productId", filters.productId);
  if (filters.metal) params.set("metal", filters.metal);
  if (filters.event) params.set("event", filters.event);
  if (filters.from) params.set("from", dayStart(filters.from));
  if (filters.to) params.set("to", dayEnd(filters.to));
  return params.toString();
}

// The quantity after the change, with the change in brackets when there was one.
function Quantity({ value }: { value: QuantityChange }) {
  return <span className="whitespace-nowrap tabular-nums"><strong className="text-sm font-semibold text-[#253e2b]">{value.after.toLocaleString("en-US")}</strong>{value.change !== 0 ? <span className={`ml-1 text-[11px] ${value.change > 0 ? "text-[#236339]" : "text-[#b42318]"}`}>({signed(value.change)})</span> : null}</span>;
}

function What({ entry }: { entry: Pick<InventoryLogEntry, "event" | "reason" | "note" | "orderCode" | "purchaseOrderId" | "purchaseOrderNumber"> }) {
  return <span className="block min-w-0">
    <strong className="block text-xs font-medium text-[#253e2b]">{entry.event}{entry.reason ? `: ${entry.reason}` : ""}</strong>
    {entry.orderCode ? <span className="block font-mono text-[11px] text-[#5f5a55]">{entry.orderCode}</span> : null}
    {entry.purchaseOrderNumber ? entry.purchaseOrderId ? <Link href={`/admin/purchase-orders/${entry.purchaseOrderId}`} className="block text-[11px] font-medium text-[#236339] underline underline-offset-2">{entry.purchaseOrderNumber}</Link> : <span className="block text-[11px] text-[#5f5a55]">{entry.purchaseOrderNumber}</span> : null}
    {entry.note ? <span className="block break-words text-[11px] text-[#5f5a55]">{entry.note}</span> : null}
  </span>;
}

export function InventoryHistoryScreen({ initialProductId = "", initialMetal = "" }: { initialProductId?: string; initialMetal?: string }) {
  const { notify } = useAdminToast();
  const [filters, setFilters] = useState<Filters>({ productId: initialProductId, metal: initialMetal, event: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [answer, setAnswer] = useState<HistoryAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState("");
  const [exporting, setExporting] = useState(false);
  const change = (patch: Partial<Filters>) => { setFilters(current => ({ ...current, ...patch })); setPage(1); };
  const filtered = Boolean(filters.productId || filters.metal || filters.event || filters.from || filters.to);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed("");
    fetch(`/api/admin/inventory/history?${searchFor(filters, { page: String(page), pageSize: String(pageSize) })}`, { credentials: "same-origin" })
      .then(async response => { const body = await response.json().catch(() => ({})) as HistoryAnswer & { error?: string }; if (!response.ok) throw new Error(body.error || "The history could not be loaded."); return body; })
      .then(body => { if (active) setAnswer(body); })
      .catch(error => { if (active) setFailed(error instanceof Error ? error.message : "The history could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, page, pageSize]);

  // The address keeps the product and the metal, which is how a row of the inventory list links here.
  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.productId) params.set("productId", filters.productId);
    if (filters.metal) params.set("metal", filters.metal);
    const search = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
  }, [filters.metal, filters.productId]);

  // A product that was filtered by the address may have no entry yet, so it is still offered in the list.
  const products = useMemo(() => {
    const known = answer?.products ?? [];
    return filters.productId && !known.some(product => product.id === filters.productId) ? [...known, { id: filters.productId, name: filters.productId }] : known;
  }, [answer?.products, filters.productId]);
  const total = answer?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const entries = answer?.entries ?? [];

  // Every entry the filters leave, not only the page on screen.
  async function exportCsv() {
    setExporting(true);
    try {
      const response = await fetch(`/api/admin/inventory/history?${searchFor(filters, { all: "1" })}`, { credentials: "same-origin" });
      if (!response.ok) throw new Error();
      const all = (await response.json() as HistoryAnswer).entries;
      downloadAdminCsv("gemoire-inventory-history.csv",
        ["Date", "Product", "SKU", "Metal", "What happened", "Reason", "Note", "Order", "Purchase order", "Who", "Available change", "Available after", "Committed change", "Committed after", "On hand change", "On hand after", "Incoming change", "Incoming after"],
        all.map(entry => [csvTime(entry.at), csvSafeText(entry.productName), csvSafeText(entry.sku), entry.metal, entry.event, entry.reason ?? "", csvSafeText(entry.note ?? ""), csvSafeText(entry.orderCode ?? ""), csvSafeText(entry.purchaseOrderNumber ?? ""), csvSafeText(entry.actor), entry.available.change, entry.available.after, entry.committed.change, entry.committed.after, entry.onHand.change, entry.onHand.after, entry.incoming.change, entry.incoming.after]));
      notify(`${all.length} history ${all.length === 1 ? "entry" : "entries"} exported as CSV.`);
    } catch {
      notify("The history could not be exported. Try again.", "error");
    }
    setExporting(false);
  }

  const columns: AdminTableColumn<HistoryRow>[] = [
    { id: "at", label: "Date", render: entry => <time dateTime={entry.at} className="whitespace-nowrap text-xs text-[#5f5a55]">{shownTime(entry.at)}</time> },
    { id: "product", label: "Product", className: "min-w-[170px]", render: entry => <span className="block"><strong className="block text-xs font-medium text-[#253e2b]">{entry.productName}</strong><span className="block text-[11px] text-[#737373]">{entry.metal}</span></span> },
    { id: "what", label: "What happened", className: "min-w-[190px] max-w-[280px]", render: entry => <What entry={entry}/> },
    { id: "who", label: "Who", className: "max-w-[190px]", render: entry => <span className="block break-all text-xs text-[#5f5a55]">{entry.actor}</span> },
    { id: "available", label: "Available", className: "text-right", render: entry => <Quantity value={entry.available}/> },
    { id: "committed", label: "Committed", className: "text-right", render: entry => <Quantity value={entry.committed}/> },
    { id: "onHand", label: "On hand", className: "text-right", render: entry => <Quantity value={entry.onHand}/> },
    { id: "incoming", label: "Incoming", className: "text-right", render: entry => <Quantity value={entry.incoming}/> },
  ];
  const empty = <EmptyAdminState title="No entries found" body={filtered ? "Clear a filter to see more of the history." : "Changes to stock will be listed here."}/>;

  return <section className="mx-auto max-w-[1440px]">
    <PageHeading eyebrow="Catalog" title="Inventory history" description="Every change to stock and to what is Incoming from suppliers, newest first. Each quantity is shown as it was after the change, with the change in brackets. Entries cannot be edited: correct a mistake with a new adjustment." action={<div className="flex flex-wrap gap-2"><Link href="/admin/inventory" className={smallButton}>Back to inventory</Link><button type="button" onClick={() => void exportCsv()} disabled={exporting || !total} className={`${smallButton} text-[#236339]`}>{exporting ? "Exporting…" : "Export CSV"}</button></div>}/>
    <div className="mb-4 grid gap-3 rounded-md border border-[#e3e0dc] bg-white p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto_auto_auto] xl:items-end">
      <label className="min-w-0 text-xs font-medium text-[#253e2b]">Product<select value={filters.productId} onChange={(event) => change({ productId: event.target.value })} className={selectClass}><option value="">All products</option>{products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
      <label className="min-w-0 text-xs font-medium text-[#253e2b]">Metal<select value={filters.metal} onChange={(event) => change({ metal: event.target.value })} className={selectClass}><option value="">All metals</option>{metalOptions.map(option => <option key={option.name} value={option.name}>{option.name}</option>)}</select></label>
      <label className="min-w-0 text-xs font-medium text-[#253e2b]">What happened<select value={filters.event} onChange={(event) => change({ event: event.target.value })} className={selectClass}><option value="">Everything</option>{INVENTORY_EVENTS.map(event => <option key={event} value={event}>{event}</option>)}</select></label>
      <label className="min-w-0 text-xs font-medium text-[#253e2b]">From<input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => change({ from: event.target.value })} className={selectClass}/></label>
      <label className="min-w-0 text-xs font-medium text-[#253e2b]">To<input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change({ to: event.target.value })} className={selectClass}/></label>
      <button type="button" disabled={!filtered} onClick={() => change({ productId: "", metal: "", event: "", from: "", to: "" })} className={`${smallButton} h-10`}>Clear filters</button>
    </div>
    {failed ? <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{failed}</p> : null}
    {loading && !answer ? <TableSkeleton columns={6}/> : <div aria-busy={loading} className={loading ? "opacity-60" : undefined}>
      <div className="hidden lg:block"><AdminDataTable columns={columns} rows={entries.map(entry => ({ ...entry, id: String(entry.id) }))} empty={empty}/></div>
      <ul className="grid gap-3 lg:hidden">{entries.length ? entries.map(entry => <li key={entry.id} className="rounded-md border border-[#e3e0dc] bg-white p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><strong className="text-xs font-semibold text-[#253e2b]">{entry.productName}</strong><time dateTime={entry.at} className="text-[11px] text-[#737373]">{shownTime(entry.at)}</time></div>
        <p className="mb-2 mt-0.5 text-[11px] text-[#737373]">{entry.metal}</p>
        <What entry={entry}/>
        <p className="mb-0 mt-1 break-all text-[11px] text-[#737373]">By {entry.actor}</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-center min-[400px]:grid-cols-4">{([["Available", entry.available], ["Committed", entry.committed], ["On hand", entry.onHand], ["Incoming", entry.incoming]] as const).map(([label, value]) => <div key={label} className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">{label}</dt><dd className="mt-1"><Quantity value={value}/></dd></div>)}</dl>
      </li>) : <li className="rounded-md border border-[#e3e0dc] bg-white">{empty}</li>}</ul>
      <AdminPagination page={Math.min(page, totalPages)} totalPages={totalPages} onPageChange={setPage} total={total} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}/>
    </div>}
  </section>;
}
