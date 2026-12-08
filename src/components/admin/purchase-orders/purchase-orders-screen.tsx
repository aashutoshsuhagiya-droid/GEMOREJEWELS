"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatPurchaseMoney, type PurchaseOrderStatus } from "@/lib/purchase-orders";
import type { PurchaseOrderListRow } from "@/lib/purchase-order-store";
import { AdminDataTable, AdminPagination, TableSkeleton, type AdminTableColumn } from "../data-table";
import { EmptyAdminState, PageHeading } from "../orders";
import { PurchaseStatus, primaryButton, shownDate } from "./purchase-ui";

// Admin → Purchase orders: one row per purchase order, newest number first, as on Shopify's list. A purchase order
// opens in the editor (/admin/purchase-orders/[id]).

export type PurchaseOrderTab = "all" | "draft" | "ordered" | "received" | "closed";
const tabs: ReadonlyArray<[PurchaseOrderTab, string, readonly PurchaseOrderStatus[]]> = [
  ["all", "All", []],
  ["draft", "Draft", ["Draft"]],
  ["ordered", "Ordered", ["Ordered", "Partially received"]],
  ["received", "Received", ["Received"]],
  ["closed", "Closed", ["Closed"]],
];

function EmptyPurchaseOrders() {
  return <div className="flex flex-col items-center rounded-md border border-[#e3e0dc] bg-white px-6 py-14 text-center">
    <svg aria-hidden="true" viewBox="0 0 120 96" className="mb-5 h-24 w-28"><rect x="22" y="10" width="56" height="72" rx="4" fill="#faf6ef" stroke="#d4d0cc"/><rect x="30" y="22" width="12" height="10" rx="2" fill="#c9a962"/><rect x="48" y="24" width="22" height="3" rx="1.5" fill="#d4d0cc"/><rect x="48" y="29" width="16" height="3" rx="1.5" fill="#e3e0dc"/><rect x="30" y="40" width="12" height="10" rx="2" fill="#236339" opacity=".7"/><rect x="48" y="42" width="22" height="3" rx="1.5" fill="#d4d0cc"/><rect x="48" y="47" width="16" height="3" rx="1.5" fill="#e3e0dc"/><rect x="30" y="58" width="12" height="10" rx="2" fill="#c9a962" opacity=".6"/><rect x="48" y="60" width="22" height="3" rx="1.5" fill="#d4d0cc"/><rect x="62" y="44" width="44" height="40" rx="6" fill="#e1c681" opacity=".55"/><path d="M62 58h44" stroke="#c09e55"/></svg>
    <h2 className="font-[family-name:inherit] text-base font-semibold tracking-normal text-[#253e2b]">Manage your purchase orders</h2>
    <p className="mt-1 text-sm text-[#5f5a55]">Track and receive inventory ordered from suppliers.</p>
    <Link href="/admin/purchase-orders/new" className={`${primaryButton} mt-5`}>Create purchase order</Link>
  </div>;
}

export function PurchaseOrdersScreen({ initialTab = "all" }: { initialTab?: PurchaseOrderTab }) {
  const router = useRouter();
  const [rows, setRows] = useState<PurchaseOrderListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState<PurchaseOrderTab>(initialTab);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/purchase-orders", { credentials: "same-origin" })
      .then(async response => { if (!response.ok) throw new Error("The purchase orders could not be loaded. Reload the page to try again."); return response.json() as Promise<{ rows: PurchaseOrderListRow[] }>; })
      .then(body => { if (active) setRows(body.rows); })
      .catch(error => { if (active) setFailed(error instanceof Error ? error.message : "The purchase orders could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  // The address keeps the tab, so ?status= opens it and a reload keeps it.
  useEffect(() => {
    const search = tab === "all" ? "" : `?status=${tab}`;
    window.history.replaceState(null, "", `${window.location.pathname}${search}`);
  }, [tab]);

  const counts = useMemo(() => Object.fromEntries(tabs.map(([key, , statuses]) => [key, statuses.length ? rows.filter(row => statuses.includes(row.status)).length : rows.length])) as Record<PurchaseOrderTab, number>, [rows]);
  const visible = useMemo(() => {
    const statuses = tabs.find(([key]) => key === tab)?.[2] ?? [];
    const needle = query.trim().toLowerCase().replace(/^#/, "");
    return rows.filter(row => (!statuses.length || statuses.includes(row.status)) && (!needle || [row.numberText.slice(1), row.supplier, row.referenceNumber, row.tags.join(" "), row.products].join(" ").toLowerCase().includes(needle)));
  }, [query, rows, tab]);
  useEffect(() => setPage(1), [pageSize, query, tab]);
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const shown = visible.slice((Math.min(page, totalPages) - 1) * pageSize, Math.min(page, totalPages) * pageSize);

  const columns: AdminTableColumn<PurchaseOrderListRow>[] = [
    { id: "number", label: "Purchase order", render: row => <Link href={`/admin/purchase-orders/${row.id}`} onClick={event => event.stopPropagation()} className="font-semibold text-[#253e2b] underline-offset-2 hover:underline">{row.numberText}</Link> },
    { id: "supplier", label: "Supplier", className: "min-w-[160px]", render: row => row.supplier ? <span className="text-xs text-[#253e2b]">{row.supplier}</span> : <span className="text-xs text-[#a09c97]">No supplier yet</span> },
    { id: "status", label: "Status", render: row => <PurchaseStatus status={row.status}/> },
    { id: "received", label: "Received", render: row => <span className="whitespace-nowrap text-xs tabular-nums text-[#5f5a55]">{row.received.accounted.toLocaleString("en-US")} of {row.received.ordered.toLocaleString("en-US")}</span> },
    { id: "total", label: "Total", className: "text-right", render: row => <span className="whitespace-nowrap text-xs font-medium tabular-nums text-[#253e2b]">{formatPurchaseMoney(row.total, row.currency)}</span> },
    { id: "arrival", label: "Estimated arrival", render: row => <span className="whitespace-nowrap text-xs text-[#5f5a55]">{shownDate(row.estimatedArrival) || "—"}</span> },
  ];
  const noMatches = <EmptyAdminState title="No purchase orders found" body="Clear the search or choose another tab."/>;

  return <section className="mx-auto max-w-[1440px]">
    <PageHeading eyebrow="Catalog" title="Purchase orders" description="Pieces ordered from suppliers. Mark a purchase order as ordered to show its pieces as Incoming on Inventory, then receive them into stock as they arrive." action={rows.length ? <Link href="/admin/purchase-orders/new" className={primaryButton}>Create purchase order</Link> : undefined}/>
    {failed ? <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{failed}</p> : null}
    {loading ? <TableSkeleton columns={6}/> : !rows.length && !failed ? <EmptyPurchaseOrders/> : <>
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show purchase orders">{tabs.map(([value, label]) => <button type="button" key={value} aria-pressed={tab === value} onClick={() => setTab(value)} className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full px-3 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] ${tab === value ? "bg-[#236339] text-white" : "border border-[#d4d0cc] bg-white text-[#5f5a55] hover:border-[#236339]"}`}>{label} <span className="ml-1.5 tabular-nums opacity-80">{counts[value]}</span></button>)}</div>
        <label className="min-w-0 flex-1 xl:ml-auto xl:max-w-sm"><span className="sr-only">Search purchase orders</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search number, supplier, reference, tag or product" className="h-10 min-h-0 w-full rounded-md border border-[#d4d0cc] bg-white px-3 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15"/></label>
      </div>
      <div className="hidden lg:block"><AdminDataTable columns={columns} rows={shown} onRowClick={row => router.push(`/admin/purchase-orders/${row.id}`)} empty={noMatches} rowLabel="purchase order"/></div>
      <ul className="grid gap-3 lg:hidden">{shown.length ? shown.map(row => <li key={row.id} className="rounded-md border border-[#e3e0dc] bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><Link href={`/admin/purchase-orders/${row.id}`} className="text-sm font-semibold text-[#253e2b] underline underline-offset-2">{row.numberText}</Link><PurchaseStatus status={row.status}/></div>
        <p className="mb-0 mt-1 text-xs text-[#5f5a55]">{row.supplier || "No supplier yet"}</p>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
          <div><dt className="text-[#737373]">Received</dt><dd className="tabular-nums text-[#253e2b]">{row.received.accounted} of {row.received.ordered}</dd></div>
          <div><dt className="text-[#737373]">Total</dt><dd className="break-words tabular-nums text-[#253e2b]">{formatPurchaseMoney(row.total, row.currency)}</dd></div>
          <div><dt className="text-[#737373]">Arrival</dt><dd className="text-[#253e2b]">{shownDate(row.estimatedArrival) || "—"}</dd></div>
        </dl>
      </li>) : <li className="rounded-md border border-[#e3e0dc] bg-white">{noMatches}</li>}</ul>
      <AdminPagination page={Math.min(page, totalPages)} totalPages={totalPages} onPageChange={setPage} total={visible.length} pageSize={pageSize} onPageSizeChange={setPageSize}/>
    </>}
  </section>;
}
