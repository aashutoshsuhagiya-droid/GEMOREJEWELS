"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { CheckoutDetailData } from "@/lib/abandoned-checkout-admin";
import { CHECKOUT_STATE_LABELS, CHECKOUT_VIEWS, checkoutViewCounts, filterCheckouts, mailtoLink, recoveryEmail, type CheckoutRow, type CheckoutState, type CheckoutView } from "@/lib/abandoned-checkouts";
import { useMounted } from "../discounts/discount-ui";
import { rowClick } from "../index-table/index-ui";
import { WhitePage, sp, touch } from "../menus/menu-ui";
import { useAdminToast } from "../toast";
import { Badge, LineThumb, OrderIcon, OrderSections, OrdersTitle, SpAction, SpDialog, SpMenu, orderDate, plural, usd } from "./order-ui";

// Admin → Orders → Abandoned checkouts, like Shopify's: the checkouts shoppers left after typing their details, with
// their recovery status, and one checkout's page with the pieces, the customer and a recovery email the admin sends
// from their own mail app.

const head = "whitespace-nowrap bg-[#f7f7f7] px-3 py-2 text-left text-[13px] font-medium text-[#616161]";
const cell = "border-b border-[#ebebeb] px-3 py-2.5 align-middle text-[13px] text-[#303030]";
const cardTitle = "m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]";

export function StateBadge({ state }: { state: CheckoutState }) {
  const tone = state === "abandoned" ? "warning" : state === "recovered" ? "success" : state === "completed" ? "neutral" : "info";
  return <Badge tone={tone} dot={state === "abandoned" || state === "in-progress" ? "empty" : "full"}>{CHECKOUT_STATE_LABELS[state]}</Badge>;
}

export function AbandonedListScreen({ rows }: { rows: CheckoutRow[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const [view, setView] = useState<CheckoutView>("abandoned");
  const [query, setQuery] = useState("");
  const counts = useMemo(() => checkoutViewCounts(rows), [rows]);
  const shown = useMemo(() => filterCheckouts(rows, view, query), [rows, view, query]);
  const href = (row: CheckoutRow) => `/admin/orders/abandoned/${encodeURIComponent(row.id)}`;

  return <div data-shopify-page data-abandoned-list className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <OrderSections current="abandoned"/>
    <OrdersTitle icon="cart" title="Abandoned checkouts"/>
    {!rows.length ? <section className={`${sp.card} flex flex-col items-center px-6 py-14 text-center`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f1f1] text-[#4a4a4a]"><OrderIcon name="cart"/></span>
      <h2 className="m-0 mt-3 font-[family-name:inherit] text-[15px] font-semibold tracking-normal">Abandoned checkouts will show here</h2>
      <p className="mt-1 max-w-md text-[13px] leading-5 text-[#616161]">When a shopper types their email and address at checkout and leaves without ordering, the checkout appears here an hour later. You can send them a link that puts the pieces back in their bag.</p>
    </section> : <div className={`${sp.card} overflow-hidden`}>
      <div className="flex flex-col gap-2 px-2 py-1.5 md:flex-row md:items-center">
        <div role="group" aria-label="Checkout view" className="flex gap-1 overflow-x-auto">
          {CHECKOUT_VIEWS.map(item => <button type="button" key={item.id} aria-pressed={view === item.id} onClick={() => setView(item.id)}
            className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium ${sp.ring} ${touch} ${view === item.id ? "bg-[#e3e3e3] text-[#303030]" : "text-[#616161] hover:bg-[#f1f1f1]"}`}>{item.label} <span className="tabular-nums text-[#8a8a8a]">{counts[item.id]}</span></button>)}
        </div>
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">Search checkouts by customer, email or order</span>
          <span className="pointer-events-none absolute left-3 text-[#616161]"><OrderIcon name="search" className="h-4 w-4"/></span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search checkouts" autoComplete="off" className={`block min-h-9 w-full min-w-0 rounded-lg border-0 bg-transparent pl-9 pr-2 text-base text-[#303030] outline-none placeholder:text-[#616161] focus:bg-[#f7f7f7] lg:text-sm ${touch}`}/>
        </label>
      </div>
      <p className="sr-only" role="status">{plural(shown.length, "checkout")}</p>
      {shown.length ? <>
        <div className="hidden overflow-x-auto border-t border-[#ebebeb] md:block">
          <table className="w-full min-w-[720px] border-separate border-spacing-0">
            <caption className="sr-only">Abandoned checkouts</caption>
            <thead><tr><th scope="col" className={head}>Checkout</th><th scope="col" className={head}>Date</th><th scope="col" className={head}>Placed by</th><th scope="col" className={head}>Recovery status</th><th scope="col" className={head}>Items</th><th scope="col" className={`${head} text-right`}>Total</th></tr></thead>
            <tbody>{shown.map(row => <tr key={row.id} data-checkout-row={row.email} onClick={rowClick(() => router.push(href(row)))} className="cursor-pointer hover:bg-[#f7f7f7]">
              <td className={cell}><Link href={href(row)} className={`rounded font-semibold hover:underline ${sp.ring}`}>#{row.id.slice(-6).toUpperCase()}</Link></td>
              <td className={`${cell} whitespace-nowrap text-[#616161]`}>{orderDate(row.updatedAt, mounted)}</td>
              <td className={cell}><span className="block max-w-[260px] truncate">{row.name || row.email}</span>{row.name ? <span className="block max-w-[260px] truncate text-xs text-[#616161]">{row.email}</span> : null}</td>
              <td className={cell}><span className="flex flex-wrap items-center gap-2"><StateBadge state={row.state}/>{row.orderId ? <Link href={`/admin/orders/${encodeURIComponent(row.orderId)}`} className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{row.orderCode}</Link> : null}</span></td>
              <td className={`${cell} whitespace-nowrap`}>{plural(row.items, "item")}</td>
              <td className={`${cell} text-right tabular-nums`}>{usd(row.subtotal)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <ul className="m-0 list-none border-t border-[#ebebeb] p-0 md:hidden" aria-label="Abandoned checkouts">{shown.map(row => <li key={row.id} data-checkout-row={row.email} className="border-b border-[#ebebeb] last:border-b-0">
          <Link href={href(row)} className={`block px-4 py-3 hover:bg-[#f7f7f7] ${sp.ring} focus-visible:-outline-offset-2`}>
            <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate text-sm font-semibold">{row.name || row.email}</span><span className="text-sm tabular-nums">{usd(row.subtotal)}</span></span>
            <span className="mt-0.5 block truncate text-[13px] text-[#616161]">{row.email}{mounted ? ` · ${orderDate(row.updatedAt, mounted)}` : ""}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5"><StateBadge state={row.state}/><span className="text-xs text-[#616161]">{plural(row.items, "item")}</span></span>
          </Link>
        </li>)}</ul>
      </> : <p className="m-0 border-t border-[#ebebeb] px-4 py-10 text-center text-sm text-[#616161]">{view === "abandoned" && !query ? "No abandoned checkouts right now." : "No checkouts match. Try another view or search."}</p>}
    </div>}
  </div>;
}

export function AbandonedDetailScreen({ data }: { data: CheckoutDetailData }) {
  const router = useRouter();
  const mounted = useMounted();
  const { notify } = useAdminToast();
  const [deleting, setDeleting] = useState(false);
  const { record, state } = data;
  const link = mounted ? `${window.location.origin}${data.recoveryPath}` : data.recoveryPath;
  const mail = recoveryEmail(record, link, data.storeName);
  const open = !record.orderId;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); notify("Recovery link copied."); }
    catch { window.prompt("Copy this link:", link); }
  };

  return <div data-shopify-page data-abandoned-detail className="mx-auto max-w-[1100px] pb-12 text-[#303030]">
    <WhitePage/>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-1">
        <Link href="/admin/orders/abandoned" aria-label="Back to abandoned checkouts" className={`${sp.icon} -ml-1.5 mt-0.5`}><OrderIcon name="left" className="h-4 w-4"/></Link>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="m-0 font-[family-name:inherit] text-xl font-bold tracking-normal">#{record.id.slice(-6).toUpperCase()}</h1><StateBadge state={state}/></div>
          <p className="m-0 mt-1 min-h-5 text-[13px] text-[#616161]">{mounted ? `Last step ${orderDate(record.updatedAt, mounted, true)}` : ""}</p>
        </div>
      </div>
      <SpMenu label="More actions" text={<>More actions<OrderIcon name="down" className="h-3.5 w-3.5"/></>} align="end" widthClass="sm:w-[220px]">
        {close => <SpAction danger onSelect={() => { close(); setDeleting(true); }}><OrderIcon name="trash" className="h-4 w-4"/>Delete checkout</SpAction>}
      </SpMenu>
    </div>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="grid min-w-0 content-start gap-4">
        <section className={`${sp.card} p-4`} aria-labelledby="checkout-details" data-card="lines">
          <h2 id="checkout-details" className={cardTitle}>Checkout details</h2>
          <ul className="m-0 mt-3 list-none divide-y divide-[#ebebeb] rounded-lg border border-[#ebebeb] p-0" aria-label="Pieces in the bag">
            {record.lines.map((line, index) => <li key={index} className="flex items-start gap-3 px-3 py-2.5">
              <LineThumb src={line.image}/>
              <div className="min-w-0 flex-1"><p className="m-0 text-[13px] font-medium">{line.name}</p><p className="m-0 mt-0.5 text-xs text-[#616161]">{line.variant}</p></div>
              <span className="whitespace-nowrap text-[13px] tabular-nums text-[#616161]">{usd(line.unit)} × {line.quantity}</span>
              <span className="w-24 whitespace-nowrap text-right text-[13px] tabular-nums">{usd(line.unit * line.quantity)}</span>
            </li>)}
          </ul>
          <dl className="m-0 mt-3 grid gap-1.5 text-[13px]">
            <div className="flex justify-between gap-3"><dt>Subtotal</dt><dd className="m-0 tabular-nums">{usd(record.subtotal)}</dd></div>
            {record.codes.length ? <div className="flex justify-between gap-3"><dt>Discount codes</dt><dd className="m-0 font-mono text-xs">{record.codes.join(", ")}</dd></div> : null}
          </dl>
          <p className="m-0 mt-2 text-xs text-[#616161]">Prices as they were at the shopper&rsquo;s last step, before discounts, tax and shipping.</p>
        </section>

        <section className={`${sp.card} p-4`} aria-labelledby="checkout-recovery" data-card="recovery">
          <h2 id="checkout-recovery" className={cardTitle}>{open ? "Send a cart recovery email" : "Recovery"}</h2>
          {open ? <>
            <p className="m-0 mt-1 text-[13px] leading-5 text-[#616161]">The link puts these pieces back in the shopper&rsquo;s bag at today&rsquo;s prices and opens checkout. &ldquo;Email customer&rdquo; opens your own mail app with the message written; this site does not send email itself.</p>
            <div className="mt-3 rounded-lg border border-[#ebebeb] bg-[#f7f7f7] px-3 py-2 text-[13px]" data-recovery-mail>
              <p className="m-0 font-medium">{mail.subject}</p>
              <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[#4a4a4a]">{mail.body}</p>
            </div>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => void copy()} className={sp.secondary}><OrderIcon name="copy" className="h-4 w-4"/>Copy recovery link</button>
              <a href={mailtoLink(record.email, mail)} className={sp.primary}>Email customer</a>
            </div>
            {record.recoveryOpenedAt ? <p className="m-0 mt-2 text-xs text-[#616161]">The shopper opened the recovery link {orderDate(record.recoveryOpenedAt, mounted, true)}.</p> : null}
          </> : <p className="m-0 mt-1 text-[13px]">{state === "recovered" ? "The shopper came back through the recovery link and placed " : "The shopper finished checkout and placed "}<Link href={`/admin/orders/${encodeURIComponent(record.orderId!)}`} className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{record.orderCode}</Link>.</p>}
        </section>
      </div>

      <section className={`${sp.card} h-fit p-4`} aria-labelledby="checkout-customer" data-card="customer">
        <h2 id="checkout-customer" className={cardTitle}>Customer</h2>
        <p className="m-0 mt-1 text-[13px]">{record.name || "No name given"}</p>
        <p className="m-0 text-[13px] text-[#616161]">{data.customerOrders ? plural(data.customerOrders, "order") : "No orders yet"}</p>
        <h3 className={`${cardTitle} mt-4`}>Contact information</h3>
        <p className="m-0 mt-1 break-all text-[13px]"><a href={`mailto:${record.email}`} className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{record.email}</a></p>
        <h3 className={`${cardTitle} mt-4`}>Shipping address</h3>
        <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[13px] leading-5">{record.address || <span className="text-[#616161]">No address given</span>}</p>
      </section>
    </div>

    {deleting ? <DeleteDialog onClose={() => setDeleting(false)} onDeleted={() => { notify("Checkout deleted."); router.push("/admin/orders/abandoned"); router.refresh(); }} id={record.id}/> : null}
  </div>;
}

function DeleteDialog({ id, onClose, onDeleted }: { id: string; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/checkouts", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id }) });
      const answer = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(answer?.error ?? "The checkout could not be deleted.");
      onDeleted();
    } catch (problem) { setError(problem instanceof Error ? problem.message : "The checkout could not be deleted."); setBusy(false); }
  };
  return <SpDialog title="Delete this checkout?" onClose={onClose} busy={busy}
    footer={<><button type="button" data-autofocus onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" onClick={() => void go()} disabled={busy} className={sp.danger}>Delete checkout</button></>}>
    <p className="m-0 text-sm leading-6">The shopper&rsquo;s details and pieces are removed, and the recovery link stops working. This can&rsquo;t be undone.</p>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
  </SpDialog>;
}
