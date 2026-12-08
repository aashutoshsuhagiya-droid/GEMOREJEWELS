"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { canDo, lineRemaining } from "@/lib/purchase-orders";
import type { PurchaseOrderView } from "@/lib/purchase-order-store";
import { useAdminToast } from "../toast";
import { FieldError, PurchaseStatus, cardClass, fieldClass, postJson, primaryButton, smallButton, useLeaveGuard } from "./purchase-ui";

// Receive the pieces of an ordered purchase order, as often as they arrive. Accepted pieces become Available on
// Inventory. Rejected pieces are recorded and never become Available. The server checks every number again.

type Counts = Record<string, { accept: string; reject: string }>;
const whole = (text: string) => text.trim() === "" ? 0 : Number(text);

export function PurchaseOrderReceive({ id }: { id: string }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const [order, setOrder] = useState<PurchaseOrderView | null>(null);
  const [counts, setCounts] = useState<Counts>({});
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const idBase = useId();

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/purchase-orders/${encodeURIComponent(id)}`, { credentials: "same-origin" })
      .then(async response => { const body = await response.json().catch(() => ({})) as { order?: PurchaseOrderView; error?: string }; if (!response.ok || !body.order) throw new Error(body.error || "The purchase order could not be loaded."); return body.order; })
      .then(next => { if (active) setOrder(next); })
      .catch(failure => { if (active) setLoadError(failure instanceof Error ? failure.message : "The purchase order could not be loaded."); });
    return () => { active = false; };
  }, [id]);

  const entered = Object.values(counts).some(count => count.accept.trim() || count.reject.trim());
  useLeaveGuard(entered && !busy);

  if (loadError) return <section className="mx-auto max-w-[1100px]"><Link href="/admin/purchase-orders" className="text-xs text-[#236339] underline">Purchase orders</Link><p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{loadError}</p></section>;
  if (!order) return <section className="mx-auto max-w-[1100px]" aria-busy="true"><div className="h-10 w-64 animate-pulse rounded bg-[#f1eee9]"/><div className="mt-6 h-72 animate-pulse rounded-md bg-[#f1eee9]"/></section>;

  const open = canDo(order.status, "receive");
  const set = (lineId: string, patch: Partial<{ accept: string; reject: string }>) => { setCounts(current => ({ ...current, [lineId]: { accept: current[lineId]?.accept ?? "", reject: current[lineId]?.reject ?? "", ...patch } })); setError(null); };
  const acceptAll = () => setCounts(Object.fromEntries(order.lines.filter(line => lineRemaining(line) > 0).map(line => [line.id, { accept: String(lineRemaining(line)), reject: "" }])));

  async function save() {
    if (!order) return;
    const lines = order.lines.map(line => ({ lineId: line.id, accept: whole(counts[line.id]?.accept ?? ""), reject: whole(counts[line.id]?.reject ?? "") }));
    for (const line of order.lines) {
      const count = lines.find(item => item.lineId === line.id)!;
      if (!Number.isInteger(count.accept) || count.accept < 0) { setError({ field: `lines.${line.id}.accept`, message: `${line.productName} in ${line.metal}: enter the pieces accepted as a whole number, 0 or more.` }); return; }
      if (!Number.isInteger(count.reject) || count.reject < 0) { setError({ field: `lines.${line.id}.reject`, message: `${line.productName} in ${line.metal}: enter the pieces rejected as a whole number, 0 or more.` }); return; }
      if (count.accept + count.reject > lineRemaining(line)) { setError({ field: `lines.${line.id}.accept`, message: `${line.productName} in ${line.metal}: only ${lineRemaining(line)} still to come, so no more than that can be accepted and rejected together.` }); return; }
    }
    const sent = lines.filter(line => line.accept + line.reject > 0);
    if (!sent.length) { setError({ message: "Enter the pieces accepted or rejected for at least one line." }); return; }
    setBusy(true);
    const result = await postJson<{ order?: PurchaseOrderView }>(`/api/admin/purchase-orders/${order.id}`, { action: "receive", seenUpdatedAt: order.updatedAt, receive: { lines: sent } });
    if (result.ok && result.data.order) {
      const accepted = sent.reduce((sum, line) => sum + line.accept, 0);
      const rejected = sent.reduce((sum, line) => sum + line.reject, 0);
      notify(`${result.data.order.numberText}: ${accepted} accepted into stock, ${rejected} rejected. ${result.data.order.status}.`);
      router.push(`/admin/purchase-orders/${order.id}`);
      return;
    }
    setBusy(false);
    if (result.status === 409 && result.data.order) { setOrder(result.data.order); setCounts({}); }
    setError({ field: result.data.field, message: result.data.error || "The pieces could not be received. Try again." });
  }

  const errorFor = (field: string) => error?.field === field ? error.message : undefined;
  return <section className="mx-auto max-w-[1100px] pb-8">
    <nav aria-label="Breadcrumb" className="mb-2 text-xs text-[#737373]"><Link href="/admin/purchase-orders" className="text-[#236339] underline-offset-2 hover:underline">Purchase orders</Link> <span aria-hidden="true">/</span> <Link href={`/admin/purchase-orders/${order.id}`} className="text-[#236339] underline-offset-2 hover:underline">{order.numberText}</Link> <span aria-hidden="true">/</span> <span>Receive</span></nav>
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-wrap items-center gap-3"><h1 className="font-[family-name:var(--font-cormorant)] text-4xl leading-none text-[#253e2b]">Receive {order.numberText}</h1><PurchaseStatus status={order.status}/></div>
      {open ? <div className="flex flex-wrap gap-2"><button type="button" onClick={acceptAll} className={smallButton}>Accept all remaining</button><button type="button" disabled={busy} onClick={() => void save()} className={primaryButton}>{busy ? "Saving…" : "Save receipt"}</button></div> : null}
    </div>
    {!open ? <p className="rounded-md border border-[#e3e0dc] bg-[#faf6ef] p-4 text-sm text-[#5f5a55]">{order.status === "Draft" ? "Mark this purchase order as ordered before receiving it." : order.status === "Received" ? "Every piece of this purchase order has already been accepted or rejected." : "This purchase order is closed, so nothing more can be received."} <Link href={`/admin/purchase-orders/${order.id}`} className="text-[#236339] underline">Back to {order.numberText}</Link></p> : <>
      <p className="mb-4 text-sm text-[#5f5a55]">Accepted pieces go into stock as Available. Rejected pieces are recorded on the purchase order and never become Available. {order.supplier ? `From ${order.supplier.company}.` : ""}</p>
      {error && !error.field ? <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-[#7a1b12]">{error.message}</p> : null}
      <ul className={`${cardClass} grid divide-y divide-[#eeeae5] p-0 sm:p-0`} aria-label="Lines to receive">{order.lines.map(line => {
        const remaining = lineRemaining(line);
        const acceptField = `lines.${line.id}.accept`;
        const rejectField = `lines.${line.id}.reject`;
        return <li key={line.id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1.4fr)] md:items-center" data-receive-line={`${line.productId}::${line.metal}`}>
          <div className="flex min-w-0 items-center gap-3">
            {line.image ? <img src={line.image} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover"/> : <span className="h-11 w-11 shrink-0 rounded-md bg-[#f1eee9]"/>}
            <span className="min-w-0"><strong className="block text-xs font-semibold text-[#253e2b]">{line.productName}</strong><span className="block text-[11px] text-[#5f5a55]">{line.metal} · <span className="font-mono">{line.sku}</span>{line.supplierSku ? <> · Supplier SKU <span className="font-mono">{line.supplierSku}</span></> : null}</span>{!line.exists ? <span className="block text-[11px] font-medium text-[#b42318]">This product was deleted.</span> : null}</span>
          </div>
          <dl className="grid grid-cols-4 gap-1 text-center text-[11px]">
            {([["Ordered", line.quantity], ["Accepted", line.accepted], ["Rejected", line.rejected], ["To come", remaining]] as const).map(([label, value]) => <div key={label} className="rounded bg-[#faf6ef] px-1 py-1.5"><dt className="text-[10px] text-[#737373]">{label}</dt><dd className="font-semibold tabular-nums text-[#253e2b]">{value}</dd></div>)}
          </dl>
          {remaining > 0 ? <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <label className="min-w-0 text-[11px] font-medium text-[#5f5a55]">Accept<input inputMode="numeric" value={counts[line.id]?.accept ?? ""} placeholder="0" onChange={(event) => set(line.id, { accept: event.target.value })} aria-invalid={Boolean(errorFor(acceptField))} aria-describedby={errorFor(acceptField) ? `${idBase}-${line.id}-a` : undefined} aria-label={`Pieces of ${line.productName} in ${line.metal} accepted`} className={`${fieldClass} mt-1 min-h-9 text-right tabular-nums`}/></label>
            <label className="min-w-0 text-[11px] font-medium text-[#5f5a55]">Reject<input inputMode="numeric" value={counts[line.id]?.reject ?? ""} placeholder="0" onChange={(event) => set(line.id, { reject: event.target.value })} aria-invalid={Boolean(errorFor(rejectField))} aria-describedby={errorFor(rejectField) ? `${idBase}-${line.id}-r` : undefined} aria-label={`Pieces of ${line.productName} in ${line.metal} rejected`} className={`${fieldClass} mt-1 min-h-9 text-right tabular-nums`}/></label>
            <button type="button" onClick={() => set(line.id, { accept: String(remaining), reject: "" })} aria-label={`Accept all ${remaining} remaining of ${line.productName} in ${line.metal}`} className={`${smallButton} min-h-9 px-3`}>All</button>
            <span className="col-span-3"><FieldError id={`${idBase}-${line.id}-a`} message={errorFor(acceptField)}/><FieldError id={`${idBase}-${line.id}-r`} message={errorFor(rejectField)}/></span>
          </div> : <p className="m-0 text-xs text-[#236339]">All accounted for.</p>}
        </li>;
      })}</ul>
      <div className="mt-4 flex flex-wrap justify-end gap-2"><Link href={`/admin/purchase-orders/${order.id}`} className={smallButton}>Cancel</Link><button type="button" disabled={busy} onClick={() => void save()} className={primaryButton}>{busy ? "Saving…" : "Save receipt"}</button></div>
    </>}
  </section>;
}
