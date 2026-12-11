"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DRAFT_VIEWS, draftViewCounts, filterDrafts, type DraftListRow, type DraftView } from "@/lib/draft-orders";
import { useMounted } from "../discounts/discount-ui";
import { rowClick } from "../index-table/index-ui";
import { WhitePage, sp, touch } from "../menus/menu-ui";
import { Badge, OrderIcon, OrderSections, OrdersTitle, orderDate, plural, usd } from "./order-ui";

// Admin → Orders → Drafts, like Shopify's list of draft orders: the drafts still open, the ones that became orders,
// a search, and a row that opens the draft. "Create order" starts a new one.

const head = "whitespace-nowrap bg-[#f7f7f7] px-3 py-2 text-left text-[13px] font-medium text-[#616161]";
const cell = "border-b border-[#ebebeb] px-3 py-2.5 align-middle text-[13px] text-[#303030]";

export function DraftListScreen({ rows }: { rows: DraftListRow[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const [view, setView] = useState<DraftView>("open");
  const [query, setQuery] = useState("");
  const counts = useMemo(() => draftViewCounts(rows), [rows]);
  const shown = useMemo(() => filterDrafts(rows, view, query), [rows, view, query]);
  const href = (row: DraftListRow) => `/admin/orders/drafts/${encodeURIComponent(row.id)}`;
  const status = (row: DraftListRow) => row.status === "completed" ? <Badge tone="success" dot="full">Completed</Badge> : <Badge tone="attention" dot="empty">Open</Badge>;
  const customer = (row: DraftListRow) => row.customerName || row.customerEmail || "No customer yet";

  return <div data-shopify-page data-draft-list className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <OrderSections current="drafts"/>
    <OrdersTitle icon="draft" title="Drafts"><Link href="/admin/orders/drafts/new" className={sp.primary}>Create order</Link></OrdersTitle>

    {!rows.length ? <section className={`${sp.card} flex flex-col items-center px-6 py-14 text-center`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f1f1] text-[#4a4a4a]"><OrderIcon name="draft"/></span>
      <h2 className="m-0 mt-3 font-[family-name:inherit] text-[15px] font-semibold tracking-normal text-[#303030]">Create an order for a customer</h2>
      <p className="mt-1 max-w-md text-[13px] leading-5 text-[#616161]">Use a draft for an order taken by phone, by message or in the showroom. Add the pieces and the customer, then create the order as paid or to be paid later.</p>
      <Link href="/admin/orders/drafts/new" className={`${sp.primary} mt-4`}>Create order</Link>
    </section> : <div className={`${sp.card} overflow-hidden`}>
      <div className="flex flex-col gap-2 px-2 py-1.5 md:flex-row md:items-center">
        <div role="group" aria-label="Draft view" className="flex gap-1 overflow-x-auto">
          {DRAFT_VIEWS.map(item => <button type="button" key={item.id} aria-pressed={view === item.id} onClick={() => setView(item.id)}
            className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium ${sp.ring} ${touch} ${view === item.id ? "bg-[#e3e3e3] text-[#303030]" : "text-[#616161] hover:bg-[#f1f1f1]"}`}>{item.label} <span className="tabular-nums text-[#8a8a8a]">{counts[item.id]}</span></button>)}
        </div>
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">Search drafts by number, customer or email</span>
          <span className="pointer-events-none absolute left-3 text-[#616161]"><OrderIcon name="search" className="h-4 w-4"/></span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search drafts" autoComplete="off" className={`block min-h-9 w-full min-w-0 rounded-lg border-0 bg-transparent pl-9 pr-2 text-base text-[#303030] outline-none placeholder:text-[#616161] focus:bg-[#f7f7f7] lg:text-sm ${touch}`}/>
        </label>
      </div>
      <p className="sr-only" role="status">{plural(shown.length, "draft")}</p>
      {shown.length ? <>
        <div className="hidden overflow-x-auto border-t border-[#ebebeb] md:block">
          <table className="w-full min-w-[720px] border-separate border-spacing-0">
            <caption className="sr-only">Draft orders</caption>
            <thead><tr><th scope="col" className={head}>Draft</th><th scope="col" className={head}>Updated</th><th scope="col" className={head}>Customer</th><th scope="col" className={head}>Status</th><th scope="col" className={head}>Items</th><th scope="col" className={`${head} text-right`}>Total</th></tr></thead>
            <tbody>{shown.map(row => <tr key={row.id} data-draft-row={row.code} onClick={rowClick(() => router.push(href(row)))} className="cursor-pointer hover:bg-[#f7f7f7]">
              <td className={`${cell} whitespace-nowrap`}><Link href={href(row)} className={`rounded font-semibold text-[#303030] hover:underline ${sp.ring}`}>{row.code}</Link></td>
              <td className={`${cell} whitespace-nowrap text-[#616161]`}>{orderDate(row.editedAt, mounted)}</td>
              <td className={cell}><span className={`block max-w-[240px] truncate ${row.customerName || row.customerEmail ? "" : "text-[#8a8a8a]"}`}>{customer(row)}</span></td>
              <td className={cell}><span className="flex flex-wrap items-center gap-2">{status(row)}{row.orderId ? <Link href={`/admin/orders/${encodeURIComponent(row.orderId)}`} className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{row.orderCode}</Link> : null}</span></td>
              <td className={`${cell} whitespace-nowrap`}>{plural(row.items, "item")}</td>
              <td className={`${cell} text-right tabular-nums`}>{row.totalUsd === null ? <span className="text-[#8a8a8a]">—</span> : usd(row.totalUsd)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <ul className="m-0 list-none border-t border-[#ebebeb] p-0 md:hidden" aria-label="Draft orders">{shown.map(row => <li key={row.id} data-draft-row={row.code} className="border-b border-[#ebebeb] last:border-b-0">
          <Link href={href(row)} className={`block px-4 py-3 hover:bg-[#f7f7f7] ${sp.ring} focus-visible:-outline-offset-2`}>
            <span className="flex items-baseline justify-between gap-3"><span className="text-sm font-semibold">{row.code}</span><span className="text-sm tabular-nums">{row.totalUsd === null ? "—" : usd(row.totalUsd)}</span></span>
            <span className="mt-0.5 block truncate text-[13px] text-[#616161]">{customer(row)}{mounted ? ` · ${orderDate(row.editedAt, mounted)}` : ""}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">{status(row)}{row.orderCode ? <span className="text-xs text-[#616161]">{row.orderCode}</span> : null}<span className="text-xs text-[#616161]">{plural(row.items, "item")}</span></span>
          </Link>
        </li>)}</ul>
      </> : <p className="m-0 border-t border-[#ebebeb] px-4 py-10 text-center text-sm text-[#616161]">No drafts match. Try another view or search.</p>}
    </div>}
  </div>;
}
