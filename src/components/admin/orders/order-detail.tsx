"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { OrderDetailData } from "@/lib/order-admin";
import { CARRIERS, COMMENT_MAX, NOTE_MAX, TAGS_MAX, TAG_MAX, isUnfulfilled, readTags, readTracking, trackingLink } from "@/lib/order-index";
import type { Order } from "@/shared/admin-types";
import { useMounted } from "../discounts/discount-ui";
import { WhitePage, sp, touch } from "../menus/menu-ui";
import { useAdminOperations } from "../shell";
import { useAdminToast } from "../toast";
import { Badge, FulfilmentBadge, LineThumb, OrderIcon, PaymentBadge, SpAction, SpDialog, SpMenu, orderAction, orderDate, plural, usd } from "./order-ui";

// One order, laid out like Shopify's order page: the pieces with their fulfilment, the payment, and the timeline on
// the left; the notes, the customer and the tags on the right. Every change is one action on the server
// (/api/admin/order-actions), which answers with the page's fresh data.

type Answer = { detail: OrderDetailData };
type DialogName = "fulfil" | "tracking" | "paid" | "cancel" | "note" | null;
const cardTitle = "m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]";

export function OrderDetailScreen({ initial }: { initial: OrderDetailData }) {
  const mounted = useMounted();
  const { notify } = useAdminToast();
  const { reload } = useAdminOperations();
  const [detail, setDetail] = useState(initial);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [busy, setBusy] = useState(false);
  const { order, lines, customer, shipTo, invoice } = detail;
  const open = isUnfulfilled(order.status);
  const shipped = order.status === "Shipped" || order.status === "Delivered";
  const pieces = lines.reduce((sum, line) => sum + line.qty, 0);

  // Runs one action and shows the page the server's answer. `done` is the toast for a change of the order's state;
  // a note, a tag or a comment shows up in its own card, so it gets none (toasts sit over the page's buttons).
  // A refusal is thrown to the caller: a dialog shows it and stays open.
  async function run(body: Record<string, unknown>, done?: string) {
    setBusy(true);
    try {
      const answer = await orderAction<Answer>({ ...body, id: order.id });
      setDetail(answer.detail);
      reload();
      if (done) notify(done);
    } finally {
      setBusy(false);
    }
  }
  const quick = (body: Record<string, unknown>, done: string) => { void run(body, done).catch(error => notify(error instanceof Error ? error.message : "The order could not be changed.", "error")); };

  return <div data-shopify-page data-order-detail={order.code} className="mx-auto max-w-[1100px] pb-12 text-[#303030]">
    <WhitePage/>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-1">
        <Link href="/admin/orders" aria-label="Back to orders" className={`${sp.icon} -ml-1.5 mt-0.5`}><OrderIcon name="left" className="h-4 w-4"/></Link>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="m-0 font-[family-name:inherit] text-xl font-bold tracking-normal text-[#303030]">{order.code}</h1>
            <PaymentBadge status={order.paymentStatus}/>
            <FulfilmentBadge status={order.status}/>
            {order.archived ? <Badge>Archived</Badge> : null}
          </div>
          <p className="m-0 mt-1 min-h-5 text-[13px] text-[#616161]">{mounted ? `${orderDate(order.createdAt, mounted, true)} from ${order.source ?? "Online Store"}` : ""}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {invoice ? <a href={`/invoice/${encodeURIComponent(invoice.number)}`} target="_blank" rel="noreferrer" className={sp.secondary}>Print invoice</a> : null}
        <SpMenu label="More actions" text={<>More actions<OrderIcon name="down" className="h-3.5 w-3.5"/></>} align="end" widthClass="sm:w-[220px]">
          {close => <div className="grid gap-0.5">
            <SpAction disabled={busy} onSelect={() => { close(); quick({ action: "archive-one", archived: !order.archived }, order.archived ? `${order.code} unarchived.` : `${order.code} archived.`); }}><OrderIcon name="archive" className="h-4 w-4"/>{order.archived ? "Unarchive" : "Archive"}</SpAction>
            {open ? <SpAction danger disabled={busy} onSelect={() => { close(); setDialog("cancel"); }}><OrderIcon name="close" className="h-4 w-4"/>Cancel order</SpAction> : null}
          </div>}
        </SpMenu>
        <div className="inline-flex overflow-hidden rounded-xl border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.08)]">
          {detail.newerId ? <Link href={`/admin/orders/${encodeURIComponent(detail.newerId)}`} aria-label="Newer order" className={`${sp.icon} rounded-none border-r border-[#e3e3e3]`}><OrderIcon name="left" className="h-4 w-4"/></Link> : <span aria-hidden="true" className={`${sp.icon} rounded-none border-r border-[#e3e3e3] opacity-35`}><OrderIcon name="left" className="h-4 w-4"/></span>}
          {detail.olderId ? <Link href={`/admin/orders/${encodeURIComponent(detail.olderId)}`} aria-label="Older order" className={`${sp.icon} rounded-none`}><OrderIcon name="right" className="h-4 w-4"/></Link> : <span aria-hidden="true" className={`${sp.icon} rounded-none opacity-35`}><OrderIcon name="right" className="h-4 w-4"/></span>}
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="grid min-w-0 content-start gap-4">
        <section className={`${sp.card} p-4`} aria-labelledby="order-fulfilment" data-card="fulfilment">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="order-fulfilment" className="sr-only">Fulfilment</h2>
            <FulfilmentBadge status={order.status}/>
            <span className="text-[13px] text-[#616161]">{plural(pieces, "item")}</span>
          </div>
          {shipped ? <div className="mt-3 rounded-lg border border-[#ebebeb] bg-[#f7f7f7] px-3 py-2 text-[13px]" data-tracking>
            {order.trackingCode || order.carrier ? <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
              <OrderIcon name="truck" className="h-4 w-4 text-[#616161]"/>
              {order.carrier ? <span>{order.carrier}</span> : null}
              {order.trackingCode ? (order.trackingUrl ? <a href={order.trackingUrl} target="_blank" rel="noreferrer noopener" className="break-all font-mono text-[#005bd3] underline-offset-2 hover:underline">{order.trackingCode}</a> : <span className="break-all font-mono">{order.trackingCode}</span>) : <span className="text-[#616161]">No tracking number</span>}
            </p> : <p className="m-0 text-[#616161]">Shipped without tracking.</p>}
          </div> : null}
          <ul className="m-0 mt-3 list-none divide-y divide-[#ebebeb] rounded-lg border border-[#ebebeb] p-0" aria-label="Items">
            {lines.map((line, index) => <li key={`${line.productId}-${index}`} className="flex items-start gap-3 px-3 py-2.5">
              <LineThumb src={line.image}/>
              <div className="min-w-0 flex-1">
                {line.slug ? <Link href={`/admin/products/${encodeURIComponent(line.slug)}`} className={`rounded text-[13px] font-medium text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{line.name}</Link> : <span className="text-[13px] font-medium">{line.name}</span>}
                <p className="m-0 mt-0.5 text-xs text-[#616161]">{line.variant}</p>
              </div>
              <span className="whitespace-nowrap text-[13px] tabular-nums text-[#616161]">{usd(line.unit)} × {line.qty}</span>
              <span className="w-24 whitespace-nowrap text-right text-[13px] tabular-nums">{usd(line.lineTotal)}</span>
            </li>)}
          </ul>
          {order.status !== "Cancelled" && order.status !== "Delivered" ? <div className="mt-3 flex flex-wrap justify-end gap-2">
            {open ? <button type="button" disabled={busy} onClick={() => setDialog("fulfil")} className={sp.primary}>Mark as fulfilled</button> : null}
            {order.status === "Shipped" ? <><button type="button" disabled={busy} onClick={() => setDialog("tracking")} className={sp.secondary}>{order.trackingCode ? "Edit tracking" : "Add tracking"}</button><button type="button" disabled={busy} onClick={() => quick({ action: "delivered" }, `${order.code} is marked as delivered.`)} className={sp.primary}>Mark as delivered</button></> : null}
          </div> : order.status === "Delivered" ? <div className="mt-3 flex justify-end"><button type="button" disabled={busy} onClick={() => setDialog("tracking")} className={sp.secondary}>{order.trackingCode ? "Edit tracking" : "Add tracking"}</button></div> : null}
        </section>

        <section className={`${sp.card} p-4`} aria-labelledby="order-payment" data-card="payment">
          <div className="flex items-center gap-2"><h2 id="order-payment" className="sr-only">Payment</h2><PaymentBadge status={order.paymentStatus}/></div>
          <dl className="m-0 mt-3 grid gap-1.5 rounded-lg border border-[#ebebeb] px-3 py-2.5 text-[13px]">
            <MoneyRow label="Subtotal" note={plural(pieces, "item")} value={usd(order.subtotal)}/>
            {order.discounts?.length ? order.discounts.map(discount => <MoneyRow key={discount.id} label="Discount" note={`${discount.label}${discount.method === "automatic" ? " · automatic" : ""}`} value={discount.type === "free-shipping" ? "Free shipping" : `−${usd(discount.amount)}`}/>)
              : order.discountAmount ? <MoneyRow label="Discount" note={order.discountCode ?? ""} value={`−${usd(order.discountAmount)}`}/> : null}
            <MoneyRow label="Shipping" value={order.shipping ? usd(order.shipping) : "Free"}/>
            <MoneyRow label="Tax" note={`GST ${order.gstRate}%`} value={usd(order.gstAmount)}/>
            <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-[#ebebeb] pt-2 font-semibold"><dt>Total</dt><dd className="m-0 tabular-nums">{usd(order.totalUsd)}</dd></div>
            <div className="flex items-baseline justify-between gap-3 border-t border-[#ebebeb] pt-2">
              <dt>{order.paymentStatus === "Paid" ? "Paid" : order.paymentStatus === "Refunded" ? "Refunded" : "Balance to collect"}</dt>
              <dd className="m-0 flex flex-wrap items-baseline justify-end gap-x-2"><span className="text-[#616161]">{order.paymentStatus === "Pending" ? "" : order.paymentMethod}</span><span className="tabular-nums">{usd(order.totalUsd)}</span></dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {invoice ? <a href={`/invoice/${encodeURIComponent(invoice.number)}`} target="_blank" rel="noreferrer" className={`${sp.link} mr-auto`}>Invoice {invoice.number}</a> : null}
            {order.status === "Cancelled" && order.paymentStatus === "Paid" ? <Link href="/admin/invoices" className={sp.secondary}>Refund from Invoices</Link> : null}
            {order.paymentStatus === "Pending" && order.status !== "Cancelled" ? <button type="button" disabled={busy} onClick={() => setDialog("paid")} className={sp.primary}>Mark as paid</button> : null}
          </div>
        </section>

        <Timeline order={order} mounted={mounted} busy={busy} onComment={comment => run({ action: "comment", comment })}/>
      </div>

      <div className="grid min-w-0 content-start gap-4">
        <section className={`${sp.card} p-4`} aria-labelledby="order-notes" data-card="notes">
          <div className="flex items-center justify-between gap-2"><h2 id="order-notes" className={cardTitle}>Notes</h2><button type="button" onClick={() => setDialog("note")} aria-label="Edit notes" className={sp.icon}><OrderIcon name="edit" className="h-4 w-4"/></button></div>
          {order.notes?.trim() ? <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[13px] leading-5">{order.notes}</p> : <p className="m-0 mt-1 text-[13px] text-[#616161]">No notes</p>}
        </section>

        <section className={`${sp.card} p-4`} aria-labelledby="order-customer" data-card="customer">
          <h2 id="order-customer" className={cardTitle}>Customer</h2>
          {customer ? <>
            <p className="m-0 mt-1 text-[13px]"><Link href="/admin/customers" className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{customer.name}</Link></p>
            <p className="m-0 text-[13px] text-[#616161]">{plural(customer.orderCount, "order")}</p>
            <h3 className={`${cardTitle} mt-4`}>Contact information</h3>
            <p className="m-0 mt-1 break-all text-[13px]"><a href={`mailto:${customer.email}`} className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{customer.email}</a></p>
            {shipTo.phone ? <p className="m-0 text-[13px]"><a href={`tel:${shipTo.phone.replace(/[^+\d]/g, "")}`} className={`rounded text-[#005bd3] underline-offset-2 hover:underline ${sp.ring}`}>{shipTo.phone}</a></p> : null}
          </> : <p className="m-0 mt-1 text-[13px] text-[#616161]">This customer&rsquo;s record no longer exists.</p>}
          <h3 className={`${cardTitle} mt-4`}>Shipping address</h3>
          {shipTo.address.trim() ? <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[13px] leading-5">{shipTo.name ? `${shipTo.name}\n` : ""}{shipTo.address}</p> : <p className="m-0 mt-1 text-[13px] text-[#616161]">No shipping address</p>}
        </section>

        <TagsCard tags={order.tags ?? []} busy={busy} onSave={tags => run({ action: "tags", tags })}/>
      </div>
    </div>

    {dialog === "fulfil" || dialog === "tracking" ? <TrackingDialog order={order} mode={dialog} pieces={pieces} onClose={() => setDialog(null)}
      onSave={tracking => run({ action: dialog === "fulfil" ? "fulfil" : "tracking", tracking }, dialog === "fulfil" ? `${order.code} is marked as fulfilled.` : "Tracking saved.").then(() => setDialog(null))}/> : null}
    {dialog === "paid" ? <ConfirmDialog title="Mark as paid" confirm="Mark as paid" onClose={() => setDialog(null)} onConfirm={() => run({ action: "paid" }, `${order.code} is marked as paid.`).then(() => setDialog(null))}>
      <p className="m-0 text-sm leading-6">This records that you received <strong className="font-semibold">{usd(order.totalUsd)}</strong> for {order.code} outside the site, and creates its invoice. It can&rsquo;t be undone.</p>
    </ConfirmDialog> : null}
    {dialog === "cancel" ? <CancelDialog order={order} pieces={pieces} onClose={() => setDialog(null)} onConfirm={restock => run({ action: "cancel", restock }, restock ? `${order.code} is cancelled. ${plural(pieces, "piece")} went back into stock.` : `${order.code} is cancelled. ${plural(pieces, "piece")} left stock.`).then(() => setDialog(null))}/> : null}
    {dialog === "note" ? <NoteDialog note={order.notes ?? ""} onClose={() => setDialog(null)} onSave={note => run({ action: "note", note }).then(() => setDialog(null))}/> : null}
  </div>;
}

function MoneyRow({ label, note, value }: { label: string; note?: string; value: string }) {
  return <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-baseline gap-3"><dt>{label}</dt><span className="min-w-0 break-words text-[#616161]">{note}</span><dd className="m-0 whitespace-nowrap text-right tabular-nums">{value}</dd></div>;
}

// A dialog's own error line and busy state around one action. The action's refusal stays in the dialog.
function useDialogAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    work().catch(problem => { setError(problem instanceof Error ? problem.message : "The change was not saved. Try again."); setBusy(false); });
  };
  return { busy, error, setError, submit };
}

function ConfirmDialog({ title, confirm, onClose, onConfirm, children }: { title: string; confirm: string; onClose: () => void; onConfirm: () => Promise<void>; children: ReactNode }) {
  const { busy, error, submit } = useDialogAction();
  return <SpDialog title={title} onClose={onClose} busy={busy}
    footer={<><button type="button" data-autofocus onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" onClick={() => submit(onConfirm)} disabled={busy} className={sp.primary}>{busy ? "Saving…" : confirm}</button></>}>
    {children}
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
  </SpDialog>;
}

// Mark as fulfilled, and Edit tracking afterwards: the carrier, the tracking number and the link the customer can
// follow. All three are optional. Choosing a carrier whose tracking page is known fills the link from the number,
// until the admin types a link of their own.
function TrackingDialog({ order, mode, pieces, onClose, onSave }: { order: Order; mode: "fulfil" | "tracking"; pieces: number; onClose: () => void; onSave: (tracking: { carrier: string; trackingCode: string; trackingUrl: string }) => Promise<void> }) {
  const known = CARRIERS.some(carrier => carrier.id === (order.carrier ?? ""));
  const [choice, setChoice] = useState(order.carrier ? (known ? order.carrier : "other") : "");
  const [other, setOther] = useState(known ? "" : order.carrier ?? "");
  const [code, setCode] = useState(order.trackingCode ?? "");
  const carrier = choice === "other" ? other.trim() : choice;
  const suggested = trackingLink(carrier, code.trim());
  const [link, setLink] = useState(order.trackingUrl ?? "");
  // The link follows the carrier and the number until it is typed by hand.
  const [linkTyped, setLinkTyped] = useState(Boolean(order.trackingUrl) && order.trackingUrl !== trackingLink(order.carrier ?? "", order.trackingCode ?? ""));
  useEffect(() => { if (!linkTyped) setLink(suggested); }, [suggested, linkTyped]);
  const { busy, error, setError, submit } = useDialogAction();
  // The server's own rule is run here first, so a wrong number is answered in the dialog without a refused request.
  const save = () => {
    const tracking = { carrier, trackingCode: code, trackingUrl: link };
    const checked = readTracking(tracking);
    if ("error" in checked && checked.error) { setError(checked.error); return; }
    submit(() => onSave(tracking));
  };
  return <SpDialog title={mode === "fulfil" ? `Fulfil ${plural(pieces, "item")}` : "Edit tracking"} onClose={onClose} busy={busy}
    footer={<><button type="button" onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" onClick={save} disabled={busy} className={sp.primary}>{busy ? "Saving…" : mode === "fulfil" ? "Mark as fulfilled" : "Save"}</button></>}>
    <form onSubmit={event => { event.preventDefault(); save(); }} className="grid gap-3" data-tracking-form>
      {mode === "fulfil" ? <p className="m-0 text-[13px] leading-5 text-[#616161]">The pieces leave your stock and {order.code} is marked as fulfilled. Tracking is optional: leave it empty for a piece handed over in person.</p> : null}
      <label className={sp.label}>Shipping carrier
        <select data-autofocus value={choice} onChange={event => { setChoice(event.target.value); setError(""); }} className={sp.field}>
          <option value="">No carrier</option>
          {CARRIERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          <option value="other">Other</option>
        </select>
      </label>
      {choice === "other" ? <label className={sp.label}>Carrier name<input value={other} onChange={event => { setOther(event.target.value); setError(""); }} maxLength={40} autoComplete="off" className={sp.field}/></label> : null}
      <label className={sp.label}>Tracking number
        <input value={code} onChange={event => { setCode(event.target.value); setError(""); }} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} className={`${sp.field} font-mono`}/>
      </label>
      <label className={sp.label}>Tracking link
        <input type="url" inputMode="url" value={link} onChange={event => { setLink(event.target.value); setLinkTyped(event.target.value.trim() !== ""); setError(""); }} placeholder="https://" autoComplete="off" spellCheck={false} className={sp.field}/>
        <span className={sp.hint}>{suggested && !linkTyped ? `Filled in from ${carrier}'s tracking page. Open it once to check it shows this parcel.` : "The carrier's page for this parcel. Optional."}</span>
      </label>
      {error ? <p role="alert" className={`${sp.error} mt-0`}>{error}</p> : null}
      <button type="submit" hidden disabled={busy}/>
    </form>
  </SpDialog>;
}

// Asks before an order is cancelled. The pieces go back into stock unless the box is unticked: then they leave On
// hand, for a piece that was damaged or never made.
function CancelDialog({ order, pieces, onClose, onConfirm }: { order: Order; pieces: number; onClose: () => void; onConfirm: (restock: boolean) => Promise<void> }) {
  const [restock, setRestock] = useState(true);
  const { busy, error, submit } = useDialogAction();
  return <SpDialog title={`Cancel order ${order.code}?`} onClose={onClose} busy={busy}
    footer={<><button type="button" data-autofocus onClick={onClose} disabled={busy} className={sp.secondary}>Keep order</button><button type="button" onClick={() => submit(() => onConfirm(restock))} disabled={busy} className={sp.danger}>{busy ? "Cancelling…" : "Cancel order"}</button></>}>
    <p className="m-0 text-sm leading-6">The order is marked Cancelled and its {plural(pieces, "piece")} {pieces === 1 ? "is" : "are"} no longer held for it. This can&rsquo;t be undone.{order.paymentStatus === "Paid" ? " The payment is not refunded here: refund it afterwards from Invoices." : ""}</p>
    <label className={`mt-3 flex cursor-pointer items-start gap-2.5 text-sm ${touch}`}>
      <input type="checkbox" checked={restock} onChange={event => setRestock(event.target.checked)} className="m-0 mt-0.5 h-4 min-h-0 w-4 shrink-0 accent-[#303030]"/>
      <span>Put the {pieces === 1 ? "piece" : "pieces"} back into stock<span className="block text-[13px] text-[#616161]">Untick this for a piece that was damaged or never made.</span></span>
    </label>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
  </SpDialog>;
}

function NoteDialog({ note, onClose, onSave }: { note: string; onClose: () => void; onSave: (note: string) => Promise<void> }) {
  const [text, setText] = useState(note);
  const { busy, error, submit } = useDialogAction();
  return <SpDialog title="Edit notes" onClose={onClose} busy={busy}
    footer={<><button type="button" onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" onClick={() => submit(() => onSave(text))} disabled={busy || text.length > NOTE_MAX} className={sp.primary}>{busy ? "Saving…" : "Save"}</button></>}>
    <label className={sp.label}>Notes
      <textarea data-autofocus value={text} onChange={event => setText(event.target.value)} rows={5} aria-describedby="order-note-hint" className={`${sp.field} resize-y`}/>
    </label>
    <p id="order-note-hint" className={`${sp.hint} ${text.length > NOTE_MAX ? "text-[#8e1f0b]" : ""}`}>{text.length.toLocaleString("en-US")} of {NOTE_MAX.toLocaleString("en-US")} characters. Only your team sees this.</p>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
  </SpDialog>;
}

// The order's tags. A tag is added with Enter or a comma and removed with its ×; each change is saved at once.
function TagsCard({ tags, busy, onSave }: { tags: string[]; busy: boolean; onSave: (tags: string[]) => Promise<void> }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const save = (next: string[]) => {
    const read = readTags(next);
    if ("error" in read) { setError(read.error); return; }
    setError("");
    onSave(read.values).then(() => setText("")).catch(problem => setError(problem instanceof Error ? problem.message : "The tags were not saved."));
  };
  const add = () => { const typed = text.split(",").map(tag => tag.trim()).filter(Boolean); if (typed.length) save([...tags, ...typed]); };
  return <section className={`${sp.card} p-4`} aria-labelledby="order-tags" data-card="tags">
    <h2 id="order-tags" className={cardTitle}>Tags</h2>
    <label className="sr-only" htmlFor="order-tag-input">Add a tag</label>
    <input id="order-tag-input" value={text} readOnly={busy} maxLength={TAG_MAX * 3} onChange={event => { setText(event.target.value); setError(""); }}
      onKeyDown={event => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); if (!busy) add(); } }}
      aria-invalid={error ? "true" : undefined} aria-describedby="order-tags-hint" placeholder={tags.length >= TAGS_MAX ? "This order has every tag it can" : "Add a tag"} autoComplete="off" className={`${sp.field} mt-2`}/>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
    <p id="order-tags-hint" className={sp.hint}>Press Enter to add a tag.</p>
    {tags.length ? <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0" aria-label="Tags on this order">
      {tags.map(tag => <li key={tag} className="inline-flex items-center rounded-lg bg-[#e3e3e3] pl-2 text-xs font-medium text-[#303030]">
        <span className="max-w-[180px] truncate">{tag}</span>
        <button type="button" disabled={busy} onClick={() => save(tags.filter(item => item !== tag))} aria-label={`Remove tag ${tag}`} className={`inline-flex h-6 min-h-6 w-6 items-center justify-center rounded-lg hover:bg-[#d4d4d4] ${sp.ring} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-9`}><OrderIcon name="close" className="h-3 w-3"/></button>
      </li>)}
    </ul> : null}
  </section>;
}

// The timeline: a box to leave a comment, then everything that happened to the order, newest first.
function Timeline({ order, mounted, busy, onComment }: { order: Order; mounted: boolean; busy: boolean; onComment: (comment: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const entries = [...(order.timeline ?? [])].map((entry, index) => ({ ...entry, index })).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.index - a.index);
  const post = () => {
    if (!text.trim()) { setError("Write a comment first."); return; }
    setError("");
    onComment(text).then(() => setText("")).catch(problem => setError(problem instanceof Error ? problem.message : "The comment was not posted."));
  };
  return <section aria-labelledby="order-timeline" data-card="timeline">
    <h2 id="order-timeline" className={`${cardTitle} px-1`}>Timeline</h2>
    <div className={`${sp.card} mt-2 p-3`}>
      <label className="sr-only" htmlFor="order-comment">Leave a comment</label>
      <textarea id="order-comment" value={text} onChange={event => { setText(event.target.value); setError(""); }} rows={2} maxLength={COMMENT_MAX} placeholder="Leave a comment…" aria-invalid={error ? "true" : undefined} className={`${sp.field} mt-0 resize-y`}/>
      {error ? <p role="alert" className={sp.error}>{error}</p> : null}
      <div className="mt-2 flex items-center justify-between gap-3"><p className="m-0 text-xs text-[#616161]">Only your team can see comments.</p><button type="button" onClick={post} disabled={busy || !text.trim()} className={`${sp.secondary} min-h-8`}>Post</button></div>
    </div>
    <ol className="m-0 mt-3 list-none space-y-3 border-l-2 border-[#e3e3e3] py-1 pl-4" aria-label="What happened to this order">
      {entries.map(entry => <li key={`${entry.at}-${entry.index}`} className="relative text-[13px]" data-timeline={entry.comment ? "comment" : "stage"}>
        <span aria-hidden="true" className={`absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white ${entry.comment ? "bg-[#005bd3]" : "bg-[#8a8a8a]"}`}/>
        {entry.comment ? <div className={`${sp.card} px-3 py-2`}><p className="m-0 text-xs text-[#616161]">{entry.by || "Staff"}</p><p className="m-0 mt-0.5 whitespace-pre-wrap break-words leading-5">{entry.stage}</p></div>
          : <p className="m-0 leading-5">{entry.stage}{entry.by ? <span className="text-[#616161]"> · {entry.by}</span> : null}</p>}
        <p className="m-0 mt-0.5 min-h-4 text-xs text-[#616161]">{orderDate(entry.at, mounted, true)}</p>
      </li>)}
    </ol>
  </section>;
}
