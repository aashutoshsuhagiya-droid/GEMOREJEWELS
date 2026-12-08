"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ADJUSTMENT_REASONS, NOTE_MAX_LENGTH, NOTE_REQUIRED_REASON, checkAdjustment, csvSafeText, type AdjustmentRequest, type InventoryListRow, type InventoryStatus } from "@/lib/inventory";
import { StatusPill } from "./catalog/admin-ui";
import { AdminDataTable, AdminPagination, TableSkeleton, downloadAdminCsv, type AdminTableColumn } from "./data-table";
import { EmptyAdminState, PageHeading } from "./orders";
import { useAdminToast } from "./toast";
import { useDialogFocus } from "./use-dialog-focus";

// Admin → Inventory: one row per product and metal with Committed, Available and On hand, as on Shopify's
// Inventory screen. Quantities change only through Adjust, which asks for a reason, so every change is in the
// history (/admin/inventory/history). The rules are in src/lib/inventory.ts and the server checks them again.

export type InventoryTab = "all" | "low" | "out";
type Sort = "name" | "available";

const tabStatus: Record<Exclude<InventoryTab, "all">, InventoryStatus> = { low: "Low", out: "Out of stock" };
const statusTone: Record<InventoryStatus, "green" | "gold" | "red" | "blue" | "neutral"> = { "In stock": "green", Low: "gold", "Out of stock": "red", "Made to order": "blue", "No longer offered": "neutral" };
// The storefront gives every admin button and field a 48px minimum height (globals.css), so small controls set their own.
const smallButton = "inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-full border border-[#d4d0cc] bg-white px-3 text-xs font-medium text-[#253e2b] hover:border-[#236339] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339]";
const fieldClass = "mt-1 block min-h-10 w-full rounded-md border border-[#d4d0cc] bg-white px-3 text-sm text-[#232323] outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20";
const quantity = (value: number) => value.toLocaleString("en-US");

export const historyHref = (row: Pick<InventoryListRow, "productId" | "metal">) => `/admin/inventory/history?${new URLSearchParams({ productId: row.productId, metal: row.metal })}`;

export function InventoryDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(panelRef, onClose);
  return <div className="fixed inset-0 z-[80] overflow-y-auto bg-black/30 p-3 sm:p-6" role="presentation" onMouseDown={onClose}>
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={(event) => event.stopPropagation()} className="mx-auto mt-[6vh] w-full max-w-md rounded-md bg-white shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-[#e3e0dc] px-5 py-4">
        <h2 id={titleId} className="font-[family-name:var(--font-cormorant)] text-2xl leading-tight text-[#253e2b]">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 inline-flex h-9 min-h-0 w-9 shrink-0 items-center justify-center rounded text-lg text-[#737373] hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">×</button>
      </div>
      {children}
    </div>
  </div>;
}

function ProductCell({ row }: { row: InventoryListRow }) {
  return <div className="flex min-w-0 items-center gap-3">
    {row.image ? <img src={row.image} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover"/> : <span className="h-11 w-11 shrink-0 rounded-md bg-[#f1eee9]"/>}
    <span className="min-w-0">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={`/admin/products/${encodeURIComponent(row.slug)}`} className="text-xs font-semibold text-[#253e2b] underline-offset-2 hover:underline">{row.productName}</Link>
        {row.productStatus !== "active" ? <StatusPill>{row.productStatus === "draft" ? "Draft" : "Archived"}</StatusPill> : null}
      </span>
      <span className="mt-0.5 block text-[11px] text-[#737373]">{row.metal}</span>
    </span>
  </div>;
}

export function InventoryScreen({ initialTab = "all", initialQuery = "" }: { initialTab?: InventoryTab; initialQuery?: string }) {
  const { notify } = useAdminToast();
  const [rows, setRows] = useState<InventoryListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState<InventoryTab>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<Sort>("name");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [showingHolds, setShowingHolds] = useState<string | null>(null);
  const [showingIncoming, setShowingIncoming] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed("");
    try {
      const response = await fetch("/api/admin/inventory", { credentials: "same-origin" });
      if (!response.ok) throw new Error("The inventory could not be loaded. Reload the page to try again.");
      setRows((await response.json() as { rows: InventoryListRow[] }).rows);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "The inventory could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // The address keeps the tab and the search, so a reload or a shared link opens the same view.
  useEffect(() => {
    const params = new URLSearchParams();
    if (tab !== "all") params.set("status", tab);
    if (query.trim()) params.set("q", query.trim());
    const search = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
  }, [query, tab]);

  const counts = useMemo(() => ({ all: rows.length, low: rows.filter(row => row.status === "Low").length, out: rows.filter(row => row.status === "Out of stock").length }), [rows]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = rows.filter(row => (tab === "all" || row.status === tabStatus[tab]) && (!needle || `${row.productName} ${row.sku} ${row.metal}`.toLowerCase().includes(needle)));
    // The server sends the rows by product name and then by metal. The sort is stable, so that order breaks ties.
    return sort === "available" ? [...matching].sort((a, b) => a.available - b.available) : matching;
  }, [query, rows, sort, tab]);
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  useEffect(() => setPage(1), [pageSize, query, sort, tab]);
  const shown = visible.slice((Math.min(page, totalPages) - 1) * pageSize, Math.min(page, totalPages) * pageSize);
  const replaceRow = (next: InventoryListRow) => setRows(current => current.map(row => row.id === next.id ? next : row));
  const adjustingRow = rows.find(row => row.id === adjusting);
  const holdsRow = rows.find(row => row.id === showingHolds);
  const incomingRow = rows.find(row => row.id === showingIncoming);

  function exportCsv() {
    downloadAdminCsv("gemoire-inventory.csv", ["Product", "SKU", "Metal", "Status", "Available", "Committed", "On hand", "Incoming"], visible.map(row => [csvSafeText(row.productName), csvSafeText(row.sku), row.metal, row.status, row.available, row.committed, row.onHand, row.incoming]));
    notify(`${visible.length} inventory row${visible.length === 1 ? "" : "s"} exported as CSV.`);
  }

  const committedCell = (row: InventoryListRow) => row.committed > 0
    ? <button type="button" onClick={() => setShowingHolds(row.id)} aria-label={`${quantity(row.committed)} committed. Show the orders holding ${row.productName} in ${row.metal}`} className="inline-flex min-h-8 min-w-8 items-center justify-center rounded px-2 text-sm font-medium tabular-nums text-[#236339] underline underline-offset-2 hover:bg-[#edf7ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">{quantity(row.committed)}</button>
    : <span className="px-2 text-sm tabular-nums text-[#737373]">{quantity(row.committed)}</span>;
  // Incoming: pieces on open purchase orders that have not arrived. Not part of On hand (Admin → Purchase orders).
  const incomingCell = (row: InventoryListRow) => row.incoming > 0
    ? <button type="button" onClick={() => setShowingIncoming(row.id)} aria-label={`${quantity(row.incoming)} incoming. Show the purchase orders for ${row.productName} in ${row.metal}`} className="inline-flex min-h-8 min-w-8 items-center justify-center rounded px-2 text-sm font-medium tabular-nums text-[#1d4f91] underline underline-offset-2 hover:bg-[#e8f0fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">{quantity(row.incoming)}</button>
    : <span className="px-2 text-sm tabular-nums text-[#737373]">{quantity(row.incoming)}</span>;
  const actions = (row: InventoryListRow) => <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => setAdjusting(row.id)} aria-label={`Adjust ${row.productName} in ${row.metal}`} className={smallButton}>Adjust</button>
    <Link href={historyHref(row)} aria-label={`History of ${row.productName} in ${row.metal}`} className={smallButton}>History</Link>
  </div>;

  const columns: AdminTableColumn<InventoryListRow>[] = [
    { id: "product", label: "Product", className: "min-w-[220px]", render: row => <ProductCell row={row}/> },
    { id: "sku", label: "SKU", render: row => <span className="whitespace-nowrap font-mono text-[11px] text-[#5f5a55]">{row.sku}</span> },
    { id: "status", label: "Status", render: row => <span className="whitespace-nowrap"><StatusPill tone={statusTone[row.status]}>{row.status}</StatusPill></span> },
    { id: "committed", label: "Committed", className: "text-right", render: committedCell },
    { id: "available", label: "Available", className: "text-right", render: row => <span className={`px-2 text-sm font-semibold tabular-nums ${row.available <= 0 ? "text-[#b42318]" : "text-[#253e2b]"}`}>{quantity(row.available)}</span> },
    { id: "onHand", label: "On hand", className: "text-right", render: row => <span className="px-2 text-sm tabular-nums text-[#253e2b]">{quantity(row.onHand)}</span> },
    { id: "incoming", label: "Incoming", className: "text-right", render: incomingCell },
    { id: "actions", label: <span className="sr-only">Actions</span>, render: actions },
  ];

  return <section className="mx-auto max-w-[1440px]">
    <PageHeading eyebrow="Catalog" title="Inventory" description="Stock for each piece in each metal. Available can still be sold, Committed is on orders that have not shipped, and On hand is the two together. Incoming is ordered from suppliers and not received yet." action={<div className="flex flex-wrap gap-2"><Link href="/admin/inventory/history" className={`${smallButton} min-h-9 px-4`}>Adjustment history</Link><button type="button" onClick={exportCsv} disabled={loading || !visible.length} className={`${smallButton} min-h-9 px-4 text-[#236339] disabled:opacity-40`}>Export CSV</button></div>}/>
    <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show rows">{([["all", "All"], ["low", "Low"], ["out", "Out of stock"]] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={tab === value} onClick={() => setTab(value)} className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full px-3 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] ${tab === value ? "bg-[#236339] text-white" : "border border-[#d4d0cc] bg-white text-[#5f5a55] hover:border-[#236339]"}`}>{label} <span className="ml-1.5 tabular-nums opacity-80">{loading ? "…" : counts[value]}</span></button>)}</div>
      <label className="min-w-0 flex-1 xl:max-w-sm"><span className="sr-only">Search inventory by product, SKU or metal</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search product, SKU or metal" className="h-10 min-h-0 w-full rounded-md border border-[#d4d0cc] bg-white px-3 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15"/></label>
      <label className="flex items-center gap-2 text-xs text-[#5f5a55] xl:ml-auto">Sort by<select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className="h-10 min-h-0 rounded-md border border-[#d4d0cc] bg-white px-2 text-xs text-[#253e2b] outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15"><option value="name">Product name</option><option value="available">Available, lowest first</option></select></label>
    </div>
    {failed ? <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{failed}</p> : null}
    {loading ? <TableSkeleton columns={6}/> : <>
      <div className="hidden lg:block"><AdminDataTable columns={columns} rows={shown} empty={<EmptyAdminState title="No rows found" body="Clear the search or choose another tab."/>}/></div>
      <ul className="grid gap-3 lg:hidden">{shown.length ? shown.map(row => <li key={row.id} className="rounded-md border border-[#e3e0dc] bg-white p-3">
        <ProductCell row={row}/>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"><StatusPill tone={statusTone[row.status]}>{row.status}</StatusPill><span className="font-mono text-[11px] text-[#5f5a55]">{row.sku}</span></div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-center min-[400px]:grid-cols-4">
          <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">Committed</dt><dd className="mt-1">{committedCell(row)}</dd></div>
          <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">Available</dt><dd className={`mt-1 flex min-h-8 items-center justify-center text-sm font-semibold tabular-nums ${row.available <= 0 ? "text-[#b42318]" : "text-[#253e2b]"}`}>{quantity(row.available)}</dd></div>
          <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">On hand</dt><dd className="mt-1 flex min-h-8 items-center justify-center text-sm tabular-nums text-[#253e2b]">{quantity(row.onHand)}</dd></div>
          <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">Incoming</dt><dd className="mt-1">{incomingCell(row)}</dd></div>
        </dl>
        <div className="mt-3">{actions(row)}</div>
      </li>) : <li className="rounded-md border border-[#e3e0dc] bg-white"><EmptyAdminState title="No rows found" body="Clear the search or choose another tab."/></li>}</ul>
      <AdminPagination page={Math.min(page, totalPages)} totalPages={totalPages} onPageChange={setPage} total={visible.length} pageSize={pageSize} onPageSizeChange={setPageSize}/>
    </>}
    {adjustingRow ? <AdjustDialog row={adjustingRow} onClose={() => setAdjusting(null)} onChanged={replaceRow} onSaved={(row) => { replaceRow(row); setAdjusting(null); notify(`${row.productName} in ${row.metal}: Available ${quantity(row.available)}, On hand ${quantity(row.onHand)}.`); }}/> : null}
    {holdsRow ? <InventoryDialog title={`Committed: ${holdsRow.productName}`} onClose={() => setShowingHolds(null)}>
      <div className="p-5">
        <p className="text-xs leading-5 text-[#5f5a55]">{quantity(holdsRow.committed)} in {holdsRow.metal} {holdsRow.committed === 1 ? "is" : "are"} on orders that have not shipped. Shipping or cancelling an order releases its pieces.</p>
        <ul className="mt-3 divide-y divide-[#eeeae5] rounded-md border border-[#e3e0dc]">{holdsRow.holds.map(hold => <li key={hold.orderId} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"><span className="font-mono font-medium text-[#253e2b]">{hold.code}</span><span className="text-[#5f5a55]">{hold.status}</span><span className="tabular-nums text-[#253e2b]">Qty {quantity(hold.quantity)}</span></li>)}</ul>
        <div className="mt-5 flex flex-wrap justify-end gap-2"><Link href="/admin/orders" className={`${smallButton} min-h-9 px-4`}>Open orders</Link><button data-autofocus type="button" onClick={() => setShowingHolds(null)} className={`${smallButton} min-h-9 px-4`}>Close</button></div>
      </div>
    </InventoryDialog> : null}
    {incomingRow ? <InventoryDialog title={`Incoming: ${incomingRow.productName}`} onClose={() => setShowingIncoming(null)}>
      <div className="p-5">
        <p className="text-xs leading-5 text-[#5f5a55]">{quantity(incomingRow.incoming)} in {incomingRow.metal} {incomingRow.incoming === 1 ? "is" : "are"} ordered from suppliers and not received yet. Receiving a purchase order adds its accepted pieces to Available.</p>
        <ul className="mt-3 divide-y divide-[#eeeae5] rounded-md border border-[#e3e0dc]">{incomingRow.incomingHolds.map(hold => <li key={hold.purchaseOrderId} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-xs"><Link href={`/admin/purchase-orders/${hold.purchaseOrderId}`} className="font-medium text-[#236339] underline underline-offset-2">{hold.number}</Link><span className="min-w-0"><span className="block truncate text-[#253e2b]">{hold.supplier}</span><span className="block text-[11px] text-[#737373]">{hold.estimatedArrival ? `Arriving ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${hold.estimatedArrival}T00:00:00Z`))}` : "No arrival date"}</span></span><span className="tabular-nums text-[#253e2b]">Qty {quantity(hold.quantity)}</span></li>)}</ul>
        <div className="mt-5 flex flex-wrap justify-end gap-2"><Link href="/admin/purchase-orders?status=ordered" className={`${smallButton} min-h-9 px-4`}>Open purchase orders</Link><button data-autofocus type="button" onClick={() => setShowingIncoming(null)} className={`${smallButton} min-h-9 px-4`}>Close</button></div>
      </div>
    </InventoryDialog> : null}
  </section>;
}

// Adjust one row: change Available by an amount, or type the new Available. It shows what On hand will become, and
// asks for a reason. A new Available is sent with the number the admin was looking at, so the server can refuse it
// when a sale changed the number in the meantime.
function AdjustDialog({ row, onClose, onSaved, onChanged }: { row: InventoryListRow; onClose: () => void; onSaved: (row: InventoryListRow) => void; onChanged: (row: InventoryListRow) => void }) {
  const [mode, setMode] = useState<"by" | "new">("by");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const errorId = useId();

  const typed = value.trim() === "" ? null : Number(value);
  const whole = typed !== null && Number.isInteger(typed);
  const nextAvailable = whole ? (mode === "by" ? row.available + typed : typed) : row.available;
  const request: AdjustmentRequest = { reason, note, ...(mode === "by" ? { amount: typed ?? undefined } : { newAvailable: typed ?? undefined, seenAvailable: row.available }) };
  const chosenReason = ADJUSTMENT_REASONS.find(item => item.name === reason);

  async function save() {
    const check = checkAdjustment(request, row);
    if (!check.ok) { setError(typed === null ? (mode === "by" ? "Enter the amount to adjust by." : "Enter the new Available quantity.") : check.error); return; }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/inventory", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: row.productId, metal: row.metal, ...request }) });
      const result = await response.json().catch(() => ({})) as { row?: InventoryListRow; error?: string };
      if (response.ok && result.row) { onSaved(result.row); return; }
      // 409: the stored number changed while the dialog was open. Show the new numbers and let the admin decide again.
      if (result.row) onChanged(result.row);
      setError(result.error || "The stock could not be changed. Try again.");
    } catch {
      setError("The stock could not be changed. Check your connection and try again.");
    }
    setBusy(false);
  }

  return <InventoryDialog title={`Adjust ${row.productName}`} onClose={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }} className="p-5" noValidate>
      <p className="text-xs text-[#5f5a55]">{row.metal} · <span className="font-mono">{row.sku}</span></p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">Available</dt><dd className="mt-1 text-sm font-semibold tabular-nums text-[#253e2b]">{quantity(row.available)}{whole && nextAvailable !== row.available ? <span className="text-[#236339]"> → {quantity(nextAvailable)}</span> : null}</dd></div>
        <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">Committed</dt><dd className="mt-1 text-sm tabular-nums text-[#253e2b]">{quantity(row.committed)}</dd></div>
        <div className="rounded bg-[#faf6ef] px-1 py-2"><dt className="text-[10px] uppercase tracking-[0.08em] text-[#737373]">On hand</dt><dd className="mt-1 text-sm font-semibold tabular-nums text-[#253e2b]" data-on-hand-after={nextAvailable + row.committed}>{quantity(row.onHand)}{whole && nextAvailable !== row.available ? <span className="text-[#236339]"> → {quantity(nextAvailable + row.committed)}</span> : null}</dd></div>
      </dl>
      <div className="mt-4 inline-flex rounded-full border border-[#d4d0cc] bg-white p-0.5" role="group" aria-label="How to change Available">{([["by", "Adjust by"], ["new", "New"]] as const).map(([option, label]) => <button type="button" key={option} aria-pressed={mode === option} onClick={() => { setMode(option); setValue(""); setError(""); }} className={`min-h-8 rounded-full px-4 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] ${mode === option ? "bg-[#236339] text-white" : "text-[#5f5a55]"}`}>{label}</button>)}</div>
      <label className="mt-3 block text-xs font-medium text-[#253e2b]">{mode === "by" ? "Adjust Available by" : "New Available"}
        <input data-autofocus type="number" step="1" inputMode="numeric" value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} placeholder={mode === "by" ? "For example 3 or -2" : String(row.available)} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className={fieldClass}/>
        <span className="mt-1 block text-[11px] font-normal text-[#737373]">{mode === "by" ? "A plus amount adds stock. A minus amount takes it off." : "Type the number counted. The difference is recorded."}</span>
      </label>
      <label className="mt-3 block text-xs font-medium text-[#253e2b]">Reason
        <select value={reason} onChange={(event) => { setReason(event.target.value); setError(""); }} className={fieldClass}><option value="">Choose a reason</option>{ADJUSTMENT_REASONS.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select>
        {chosenReason ? <span className="mt-1 block text-[11px] font-normal text-[#737373]">{chosenReason.direction === "up" ? "Adds stock." : chosenReason.direction === "down" ? "Takes stock off." : "Can add stock or take it off."}</span> : null}
      </label>
      <label className="mt-3 block text-xs font-medium text-[#253e2b]">Note {reason === NOTE_REQUIRED_REASON ? <span className="font-normal text-[#b42318]">(needed for “Other”)</span> : <span className="font-normal text-[#737373]">(optional)</span>}
        <input type="text" value={note} maxLength={NOTE_MAX_LENGTH} onChange={(event) => { setNote(event.target.value); setError(""); }} className={fieldClass}/>
      </label>
      {error ? <p id={errorId} role="alert" className="mt-3 text-xs leading-5 text-[#b42318]">{error}</p> : null}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={`${smallButton} min-h-9 px-4`}>Cancel</button>
        <button type="submit" disabled={busy} className="inline-flex min-h-9 items-center justify-center rounded-full bg-[#236339] px-4 text-xs font-medium text-white hover:bg-[#1b4f2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  </InventoryDialog>;
}
