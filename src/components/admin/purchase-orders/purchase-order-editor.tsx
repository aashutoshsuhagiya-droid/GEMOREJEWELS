"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Metal } from "@/data/products";
import type { RecordStatus } from "@/shared/admin-types";
import { currencyOptions } from "@/lib/currency";
import type { InventoryListRow } from "@/lib/inventory";
import {
  COST_ADJUSTMENT_TYPES, DEFAULT_PURCHASE_CURRENCY, DISCOUNT_ADJUSTMENT, PAYMENT_TERMS, PURCHASE_ORDER_LIMITS,
  canDo, formatPurchaseMoney, isOpenPurchaseOrder, lineRemaining, lineTotal, moneyInputText, parseMoneyText, parsePercentText,
  percentText, purchaseCurrencies, purchaseOrderProblems, purchaseOrderTotals,
  type CostAdjustmentType, type Problem, type PurchaseOrderInput,
} from "@/lib/purchase-orders";
import type { PurchaseOrderView, SupplierRow } from "@/lib/purchase-order-store";
import { StatusPill } from "../catalog/admin-ui";
import { useAdminToast } from "../toast";
import { SupplierCard } from "./supplier-card";
import {
  ConfirmDialog, Counter, FieldError, PurchaseStatus, cardClass, cardTitle, fieldClass, labelClass, postJson,
  primaryButton, shownTime, smallButton, useLeaveGuard,
} from "./purchase-ui";

// Create and edit a purchase order, laid out like Shopify's: supplier, products and costs on the left, the details,
// Deliver to and tags on the right. Every rule is in src/lib/purchase-orders.ts. The screen checks the fields as a
// convenience, and the server checks everything again.

const CURRENCIES = purchaseCurrencies(currencyOptions.map(option => option.code));
const LIMITS = PURCHASE_ORDER_LIMITS;

type LineDraft = {
  key: string; id?: string; productId: string; metal: Metal; productName: string; sku: string; image: string; slug: string;
  exists: boolean; offered: boolean; productStatus: RecordStatus | null;
  supplierSku: string; quantity: string; cost: string; taxRate: string; accepted: number; rejected: number;
};
type AdjustmentDraft = { key: string; type: CostAdjustmentType; amount: string };
type Draft = {
  supplierId: string; currency: string; terms: string; estimatedArrival: string; referenceNumber: string; noteToSupplier: string;
  carrier: string; trackingNumber: string; deliverTo: string; tags: string[]; lines: LineDraft[]; adjustments: AdjustmentDraft[];
};
type Busy = "" | "save" | "order" | "close" | "delete" | "duplicate";
type Answer = { order?: PurchaseOrderView; deleted?: boolean };

let keySeed = 0;
const newKey = () => `k${++keySeed}`;

function draftFrom(order: PurchaseOrderView): Draft {
  return {
    supplierId: order.supplierId ?? "", currency: order.currency, terms: order.terms, estimatedArrival: order.estimatedArrival ?? "",
    referenceNumber: order.referenceNumber ?? "", noteToSupplier: order.noteToSupplier ?? "", carrier: order.carrier ?? "", trackingNumber: order.trackingNumber ?? "",
    deliverTo: order.deliverTo ?? "", tags: [...order.tags],
    lines: order.lines.map(line => ({
      key: line.id, id: line.id, productId: line.productId, metal: line.metal, productName: line.productName, sku: line.sku, image: line.image, slug: line.slug,
      exists: line.exists, offered: line.offered, productStatus: line.productStatus,
      supplierSku: line.supplierSku ?? "", quantity: String(line.quantity), cost: moneyInputText(line.cost), taxRate: percentText(line.taxRate), accepted: line.accepted, rejected: line.rejected,
    })),
    adjustments: order.adjustments.map(adjustment => ({ key: newKey(), type: adjustment.type, amount: moneyInputText(adjustment.amount) })),
  };
}
const emptyDraft = (deliverTo: string): Draft => ({ supplierId: "", currency: DEFAULT_PURCHASE_CURRENCY, terms: "None", estimatedArrival: "", referenceNumber: "", noteToSupplier: "", carrier: "", trackingNumber: "", deliverTo, tags: [], lines: [], adjustments: [] });
// What decides whether there are unsaved changes: the draft without its React keys.
const fingerprint = (draft: Draft | null) => draft ? JSON.stringify({ ...draft, lines: draft.lines.map(({ key: _key, ...line }) => line), adjustments: draft.adjustments.map(({ key: _key, ...adjustment }) => adjustment) }) : "";
const fieldKey = (line: LineDraft, index: number) => line.id ?? String(index);

// The draft as a request, and what is wrong with it. Numbers that cannot be read are reported first.
function toInput(draft: Draft): { input: PurchaseOrderInput; problems: Problem[] } {
  const problems: Problem[] = [];
  const lines = draft.lines.map((line, index) => {
    const field = (name: string) => `lines.${fieldKey(line, index)}.${name}`;
    const quantity = line.quantity.trim() === "" ? Number.NaN : Number(line.quantity);
    if (!Number.isInteger(quantity)) problems.push({ field: field("quantity"), message: `Enter a whole number of pieces from 1 to ${LIMITS.quantity.toLocaleString("en-US")}.` });
    const cost = parseMoneyText(line.cost);
    if (cost === null) problems.push({ field: field("cost"), message: "Enter a cost per piece, or 0." });
    else if (Number.isNaN(cost)) problems.push({ field: field("cost"), message: "Enter the cost as an amount with up to two decimals, such as 1200.50." });
    const taxRate = parsePercentText(line.taxRate) ?? 0;
    if (Number.isNaN(taxRate)) problems.push({ field: field("taxRate"), message: "Enter the tax rate as a number with up to two decimals, such as 3 or 2.5." });
    return { id: line.id, productId: line.productId, metal: line.metal, supplierSku: line.supplierSku.trim() || undefined, quantity, cost: cost ?? 0, taxRate };
  });
  const adjustments = draft.adjustments.map((adjustment, index) => {
    const amount = parseMoneyText(adjustment.amount);
    if (amount === null || Number.isNaN(amount)) problems.push({ field: `adjustments.${index}.amount`, message: "Enter the amount with up to two decimals, such as 40 or 40.50." });
    return { type: adjustment.type, amount: amount ?? 0 };
  });
  const text = (value: string) => value.trim() || undefined;
  const input: PurchaseOrderInput = {
    supplierId: text(draft.supplierId), currency: draft.currency, terms: draft.terms, estimatedArrival: text(draft.estimatedArrival),
    referenceNumber: text(draft.referenceNumber), noteToSupplier: text(draft.noteToSupplier), carrier: text(draft.carrier), trackingNumber: text(draft.trackingNumber),
    deliverTo: text(draft.deliverTo), tags: draft.tags, lines, adjustments,
  };
  return { input, problems: problems.length ? problems : purchaseOrderProblems(input, CURRENCIES) };
}

// Totals of what can be read so far, so the summary follows the typing.
function liveTotals(draft: Draft) {
  const number = (value: number | null) => value === null || Number.isNaN(value) ? 0 : value;
  const lines = draft.lines.map(line => ({ quantity: Number.isInteger(Number(line.quantity)) && line.quantity.trim() ? Math.max(0, Number(line.quantity)) : 0, cost: number(parseMoneyText(line.cost)), taxRate: number(parsePercentText(line.taxRate)) }));
  return { lines, totals: purchaseOrderTotals({ lines, adjustments: draft.adjustments.map(adjustment => ({ type: adjustment.type, amount: number(parseMoneyText(adjustment.amount)) })) }) };
}

export function PurchaseOrderEditor({ id }: { id: string | null }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const [order, setOrder] = useState<PurchaseOrderView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [baseline, setBaseline] = useState("");
  const [loadError, setLoadError] = useState("");
  const [suppliers, setSuppliers] = useState<SupplierRow[] | null>(null);
  const [inventory, setInventory] = useState<InventoryListRow[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState<Busy>("");
  const [confirm, setConfirm] = useState<null | "order" | "close" | "delete">(null);
  const leaving = useRef(false);
  const idBase = useId();

  const show = useCallback((next: PurchaseOrderView) => {
    const fresh = draftFrom(next);
    setOrder(next);
    setDraft(fresh);
    setBaseline(fingerprint(fresh));
  }, []);

  useEffect(() => {
    let active = true;
    const load = id
      ? fetch(`/api/admin/purchase-orders/${encodeURIComponent(id)}`, { credentials: "same-origin" }).then(async response => { const body = await response.json().catch(() => ({})) as { order?: PurchaseOrderView; error?: string }; if (!response.ok || !body.order) throw new Error(body.error || "The purchase order could not be loaded."); if (active) show(body.order); })
      : fetch("/api/admin/purchase-orders", { credentials: "same-origin" }).then(async response => { const body = response.ok ? await response.json() as { deliverTo?: string } : {}; if (!active) return; const fresh = emptyDraft(body.deliverTo ?? ""); setDraft(fresh); setBaseline(fingerprint(fresh)); });
    load.catch(error => { if (active) setLoadError(error instanceof Error ? error.message : "The purchase order could not be loaded."); });
    fetch("/api/admin/suppliers", { credentials: "same-origin" }).then(response => response.ok ? response.json() as Promise<{ suppliers: SupplierRow[] }> : { suppliers: [] }).then(body => { if (active) setSuppliers(body.suppliers); }).catch(() => { if (active) setSuppliers([]); });
    fetch("/api/admin/inventory", { credentials: "same-origin" }).then(response => response.ok ? response.json() as Promise<{ rows: InventoryListRow[] }> : { rows: [] }).then(body => { if (active) setInventory(body.rows); }).catch(() => { if (active) setInventory([]); });
    return () => { active = false; };
  }, [id, show]);

  const dirty = Boolean(draft) && fingerprint(draft) !== baseline;
  useLeaveGuard(dirty && !leaving.current);

  const status = order?.status ?? "Draft";
  const editable = canDo(status, "edit");
  const ordered = isOpenPurchaseOrder(status);
  const live = useMemo(() => draft ? liveTotals(draft) : null, [draft]);
  const currency = draft?.currency ?? DEFAULT_PURCHASE_CURRENCY;
  const money = (hundredths: number) => formatPurchaseMoney(hundredths, currency);

  const update = (patch: Partial<Draft>) => { setDraft(current => current ? { ...current, ...patch } : current); setFormError(""); };
  const updateLine = (key: string, patch: Partial<LineDraft>) => setDraft(current => current ? { ...current, lines: current.lines.map(line => line.key === key ? { ...line, ...patch } : line) } : current);
  const clearError = (field: string) => setErrors(current => { if (!(field in current)) return current; const next = { ...current }; delete next[field]; return next; });

  function refuse(field: string | undefined, message: string) {
    setErrors(field ? { [field]: message } : {});
    setFormError(message);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function checked(): PurchaseOrderInput | null {
    if (!draft) return null;
    const { input, problems } = toInput(draft);
    if (problems.length) {
      setErrors(Object.fromEntries(problems.map(problem => [problem.field, problem.message])));
      setFormError(problems.length === 1 ? problems[0].message : `${problems[0].message} (${problems.length} fields need attention.)`);
      return null;
    }
    setErrors({});
    setFormError("");
    return input;
  }
  // A refused answer: show why, and with 409 show the latest version.
  function refused(result: { status: number; data: Answer & { error?: string; field?: string } }, fallback: string) {
    if (result.data.order && result.status === 409) show(result.data.order);
    refuse(result.data.field, result.data.error || fallback);
  }
  function goTo(path: string) {
    leaving.current = true;
    setBaseline(fingerprint(draft));
    router.push(path);
  }

  async function create(input: PurchaseOrderInput): Promise<PurchaseOrderView | null> {
    const result = await postJson<Answer>("/api/admin/purchase-orders", { value: input });
    if (result.ok && result.data.order) return result.data.order;
    refused(result, "The purchase order could not be saved. Try again.");
    return null;
  }

  async function save() {
    const input = checked();
    if (!input) return;
    setBusy("save");
    if (!order) {
      const created = await create(input);
      setBusy("");
      if (created) { notify(`${created.numberText} saved as a draft.`); leaving.current = true; setBaseline(fingerprint(draft)); router.replace(`/admin/purchase-orders/${created.id}`); }
      return;
    }
    const result = await postJson<Answer>(`/api/admin/purchase-orders/${order.id}`, { action: "save", seenUpdatedAt: order.updatedAt, value: input });
    setBusy("");
    if (result.ok && result.data.order) { show(result.data.order); notify(`${result.data.order.numberText} saved.`); return; }
    refused(result, "The purchase order could not be saved. Try again.");
  }

  async function markOrdered() {
    const input = checked();
    setConfirm(null);
    if (!input) return;
    setBusy("order");
    let target = order;
    if (!target) {
      target = await create(input);
      if (!target) { setBusy(""); return; }
    }
    const result = await postJson<Answer>(`/api/admin/purchase-orders/${target.id}`, { action: "order", seenUpdatedAt: target.updatedAt, value: input });
    setBusy("");
    if (result.ok && result.data.order) {
      notify(`${result.data.order.numberText} marked as ordered. Its pieces show as Incoming on Inventory.`);
      if (!order) { leaving.current = true; setBaseline(fingerprint(draft)); router.replace(`/admin/purchase-orders/${target.id}`); return; }
      show(result.data.order);
      return;
    }
    if (!order) { leaving.current = true; notify(`${target.numberText} was saved as a draft, but could not be marked as ordered: ${result.data.error ?? "try again."}`, "error"); router.replace(`/admin/purchase-orders/${target.id}`); return; }
    refused(result, "The purchase order could not be marked as ordered. Try again.");
  }

  async function simpleAction(action: "close" | "delete" | "duplicate") {
    if (!order) return;
    setConfirm(null);
    setBusy(action);
    const result = await postJson<Answer>(`/api/admin/purchase-orders/${order.id}`, { action, seenUpdatedAt: order.updatedAt });
    setBusy("");
    if (!result.ok) { refused(result, `The purchase order could not be ${action === "close" ? "closed" : action === "delete" ? "deleted" : "duplicated"}. Try again.`); return; }
    if (action === "delete") { notify(`${order.numberText} deleted.`); goTo("/admin/purchase-orders"); return; }
    if (action === "duplicate" && result.data.order) { notify(`${result.data.order.numberText} created as a copy of ${order.numberText}.`); goTo(`/admin/purchase-orders/${result.data.order.id}`); return; }
    if (result.data.order) { show(result.data.order); notify(`${result.data.order.numberText} closed.`); }
  }

  if (loadError) return <section className="mx-auto max-w-[1200px]"><Link href="/admin/purchase-orders" className="text-xs text-[#236339] underline">Purchase orders</Link><p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{loadError}</p></section>;
  if (!draft || !live) return <section className="mx-auto max-w-[1200px]" aria-busy="true"><div className="h-10 w-64 animate-pulse rounded bg-[#f1eee9]"/><div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="h-96 animate-pulse rounded-md bg-[#f1eee9]"/><div className="h-72 animate-pulse rounded-md bg-[#f1eee9]"/></div></section>;

  const errorId = (field: string) => `${idBase}-${field.replace(/[^a-zA-Z0-9-]/g, "-")}`;
  const invalid = (field: string) => ({ "aria-invalid": Boolean(errors[field]), "aria-describedby": errors[field] ? errorId(field) : undefined });
  const toCome = order ? order.lines.reduce((sum, line) => sum + lineRemaining(line), 0) : 0;

  return <section className="mx-auto max-w-[1200px] pb-8">
    <nav aria-label="Breadcrumb" className="mb-2 text-xs text-[#737373]"><Link href="/admin/purchase-orders" className="text-[#236339] underline-offset-2 hover:underline">Purchase orders</Link> <span aria-hidden="true">/</span> <span>{order ? order.numberText : "Create purchase order"}</span></nav>
    <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex flex-wrap items-center gap-3"><h1 className="font-[family-name:var(--font-cormorant)] text-4xl leading-none text-[#253e2b]">{order ? order.numberText : "Create purchase order"}</h1><PurchaseStatus status={status}/>{dirty ? <span className="text-[11px] text-[#8a5a00]">Unsaved changes</span> : null}</div>
      <div className="flex flex-wrap items-center gap-2">
        {order ? <MoreActions order={order} busy={busy} onDuplicate={() => void simpleAction("duplicate")} onDelete={() => setConfirm("delete")}/> : null}
        {order && canDo(status, "close") ? <button type="button" disabled={Boolean(busy)} onClick={() => setConfirm("close")} className={smallButton}>Close</button> : null}
        {order && canDo(status, "receive") ? <Link href={`/admin/purchase-orders/${order.id}/receive`} className={smallButton}>Receive</Link> : null}
        {editable ? <button type="button" disabled={Boolean(busy) || (Boolean(order) && !dirty)} onClick={() => void save()} className={status === "Draft" ? smallButton : primaryButton}>{busy === "save" ? "Saving…" : order ? "Save" : "Save as draft"}</button> : null}
        {status === "Draft" ? <button type="button" disabled={Boolean(busy)} onClick={() => { if (checked()) setConfirm("order"); }} className={primaryButton}>{busy === "order" ? "Marking…" : "Mark as ordered"}</button> : null}
      </div>
    </div>
    {formError ? <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-[#7a1b12]">{formError}</p> : null}
    {!editable ? <p className="mb-4 rounded-md border border-[#e3e0dc] bg-[#faf6ef] p-3 text-xs text-[#5f5a55]">{status === "Received" ? "Every piece of this purchase order has been accepted or rejected." : "This purchase order is closed."} It can no longer be changed. Duplicate it to order the same pieces again.</p> : null}

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 content-start gap-5">
        <SupplierCard suppliers={suppliers} supplierId={draft.supplierId} onChoose={(supplierId) => { update({ supplierId }); clearError("supplierId"); }} onSuppliersChange={setSuppliers} disabled={!editable} error={errors.supplierId} errorId={errorId("supplierId")}/>

        <ProductsCard draft={draft} inventory={inventory} editable={editable} ordered={ordered} money={money} errors={errors} errorId={errorId}
          onAdd={(line) => { update({ lines: [...draft.lines, line] }); clearError("lines"); }}
          onRemove={(key) => { update({ lines: draft.lines.filter(line => line.key !== key) }); clearError("lines"); }}
          onChange={(key, patch, field) => { updateLine(key, patch); clearError(field); setFormError(""); }}/>

        <section className={cardClass} aria-labelledby={`${idBase}-summary`}>
          <h2 id={`${idBase}-summary`} className={cardTitle}>Cost summary</h2>
          <dl className="grid gap-1.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-[#5f5a55]">Subtotal <span className="text-xs text-[#737373]">({live.totals.items.toLocaleString("en-US")} {live.totals.items === 1 ? "item" : "items"})</span></dt><dd className="tabular-nums text-[#253e2b]">{money(live.totals.subtotal)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#5f5a55]">Taxes</dt><dd className="tabular-nums text-[#253e2b]">{money(live.totals.taxes)}</dd></div>
          </dl>
          <div className="mt-3 border-t border-[#eeeae5] pt-3">
            <p className="mb-2 text-xs font-medium text-[#253e2b]">Cost adjustments</p>
            {draft.adjustments.length ? <ul className="grid gap-2">{draft.adjustments.map((adjustment, index) => {
              const field = `adjustments.${index}.amount`;
              return <li key={adjustment.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2">
                <label className="min-w-0 text-[11px] text-[#5f5a55]"><span className="sr-only">Adjustment {index + 1} type</span><select value={adjustment.type} disabled={!editable} onChange={(event) => update({ adjustments: draft.adjustments.map(item => item.key === adjustment.key ? { ...item, type: event.target.value as CostAdjustmentType } : item) })} className={`${fieldClass} mt-0 min-h-9 px-2 text-xs`}>{COST_ADJUSTMENT_TYPES.map(type => <option key={type} value={type}>{type === DISCOUNT_ADJUSTMENT ? "Discount (taken off)" : type}</option>)}</select></label>
                <label className="min-w-0 text-[11px] text-[#5f5a55]"><span className="sr-only">{adjustment.type} amount</span><input inputMode="decimal" value={adjustment.amount} disabled={!editable} placeholder="0.00" onChange={(event) => { update({ adjustments: draft.adjustments.map(item => item.key === adjustment.key ? { ...item, amount: event.target.value } : item) }); clearError(field); }} {...invalid(field)} className={`${fieldClass} mt-0 min-h-9 text-right tabular-nums`}/><FieldError id={errorId(field)} message={errors[field]}/></label>
                {editable ? <button type="button" onClick={() => update({ adjustments: draft.adjustments.filter(item => item.key !== adjustment.key) })} aria-label={`Remove the ${adjustment.type} adjustment`} className="inline-flex h-9 min-h-0 w-9 items-center justify-center rounded text-lg text-[#737373] hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">×</button> : <span/>}
              </li>;
            })}</ul> : <p className="text-xs text-[#737373]">Shipping, customs duties, insurance, other fees or a discount from the supplier.</p>}
            {editable && draft.adjustments.length < LIMITS.adjustments ? <button type="button" onClick={() => update({ adjustments: [...draft.adjustments, { key: newKey(), type: "Shipping", amount: "" }] })} className={`${smallButton} mt-3`}>Add cost adjustment</button> : null}
            <FieldError id={errorId("adjustments")} message={errors.adjustments}/>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-[#eeeae5] pt-3"><span className="text-sm font-semibold text-[#253e2b]">Total</span><strong className="text-base tabular-nums text-[#253e2b]" data-po-total>{money(live.totals.total)}</strong></div>
          <FieldError id={errorId("total")} message={errors.total}/>
          <p className="mb-0 mt-2 text-[11px] text-[#737373]">In {currency}, the purchase order&rsquo;s currency. Amounts are not converted.</p>
        </section>

        <section className={cardClass} aria-labelledby={`${idBase}-shipment`}>
          <h2 id={`${idBase}-shipment`} className={cardTitle}>Shipment</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Shipping carrier" value={draft.carrier} limit={LIMITS.carrier} disabled={!editable} error={errors.carrier} errorId={errorId("carrier")} onChange={(carrier) => { update({ carrier }); clearError("carrier"); }}/>
            <TextField label="Tracking number" value={draft.trackingNumber} limit={LIMITS.trackingNumber} disabled={!editable} error={errors.trackingNumber} errorId={errorId("trackingNumber")} onChange={(trackingNumber) => { update({ trackingNumber }); clearError("trackingNumber"); }}/>
          </div>
        </section>

        {order ? <section className={cardClass} aria-labelledby={`${idBase}-timeline`}>
          <h2 id={`${idBase}-timeline`} className={cardTitle}>Timeline</h2>
          <ol className="grid gap-3">{[...order.timeline].reverse().map((entry, index) => <li key={`${entry.at}-${index}`} className="border-l-2 border-[#e3e0dc] pl-3"><p className="m-0 text-xs leading-5 text-[#253e2b]">{entry.text}</p><p className="m-0 text-[11px] text-[#737373]"><time dateTime={entry.at}>{shownTime(entry.at)}</time> · <span className="break-all">{entry.actor}</span></p></li>)}</ol>
        </section> : null}
      </div>

      <div className="grid min-w-0 content-start gap-5">
        <section className={cardClass} aria-labelledby={`${idBase}-details`}>
          <h2 id={`${idBase}-details`} className={cardTitle}>Purchase order details</h2>
          <div className="grid gap-3">
            <label className={labelClass}>Estimated arrival<input type="date" value={draft.estimatedArrival} disabled={!editable} onChange={(event) => { update({ estimatedArrival: event.target.value }); clearError("estimatedArrival"); }} {...invalid("estimatedArrival")} className={fieldClass}/><FieldError id={errorId("estimatedArrival")} message={errors.estimatedArrival}/></label>
            <TextField label="Reference number" value={draft.referenceNumber} limit={LIMITS.referenceNumber} counter disabled={!editable} error={errors.referenceNumber} errorId={errorId("referenceNumber")} onChange={(referenceNumber) => { update({ referenceNumber }); clearError("referenceNumber"); }}/>
            <TextField label="Note to supplier" value={draft.noteToSupplier} limit={LIMITS.noteToSupplier} counter textarea disabled={!editable} error={errors.noteToSupplier} errorId={errorId("noteToSupplier")} onChange={(noteToSupplier) => { update({ noteToSupplier }); clearError("noteToSupplier"); }}/>
            <div className="flex flex-wrap gap-2 border-t border-[#eeeae5] pt-3">
              <Chip label="Terms" value={draft.terms} options={PAYMENT_TERMS} disabled={!editable} onChange={(terms) => { update({ terms }); clearError("terms"); }}/>
              <Chip label="Currency" value={draft.currency} options={CURRENCIES} disabled={!editable} onChange={(next) => { update({ currency: next }); clearError("currency"); }}/>
            </div>
            <FieldError id={errorId("terms")} message={errors.terms ?? errors.currency}/>
          </div>
        </section>

        <section className={cardClass} aria-labelledby={`${idBase}-deliver`}>
          <h2 id={`${idBase}-deliver`} className={cardTitle}>Deliver to</h2>
          <TextField label="Address for the supplier to deliver to" value={draft.deliverTo} limit={LIMITS.deliverTo} counter textarea rows={3} disabled={!editable} error={errors.deliverTo} errorId={errorId("deliverTo")} onChange={(deliverTo) => { update({ deliverTo }); clearError("deliverTo"); }}/>
        </section>

        <TagsCard tags={draft.tags} disabled={!editable} error={errors.tags} errorId={errorId("tags")} onChange={(tags) => { update({ tags }); clearError("tags"); }}/>
      </div>
    </div>

    {confirm === "order" ? <ConfirmDialog title="Mark as ordered?" confirmLabel="Mark as ordered" busy={busy === "order"} onClose={() => setConfirm(null)} onConfirm={() => void markOrdered()}>
      <p className="m-0">{order ? order.numberText : "This purchase order"} will be saved and marked as ordered. Its {live.totals.items.toLocaleString("en-US")} {live.totals.items === 1 ? "piece" : "pieces"} will show as Incoming on Inventory until they are received.</p>
      <p className="m-0 font-medium text-[#253e2b]">This cannot be undone. An ordered purchase order can still be edited, received and closed, but not deleted.</p>
    </ConfirmDialog> : null}
    {confirm === "close" && order ? <ConfirmDialog title={`Close ${order.numberText}?`} confirmLabel="Close purchase order" busy={busy === "close"} onClose={() => setConfirm(null)} onConfirm={() => void simpleAction("close")}>
      <p className="m-0">{toCome.toLocaleString("en-US")} {toCome === 1 ? "piece is" : "pieces are"} still to come. {toCome === 1 ? "It" : "They"} will no longer show as Incoming. Pieces already received stay in stock.</p>
      <p className="m-0 font-medium text-[#253e2b]">Close it when the supplier will not send the rest. A closed purchase order cannot be reopened.</p>
    </ConfirmDialog> : null}
    {confirm === "delete" && order ? <ConfirmDialog title={`Delete ${order.numberText}?`} confirmLabel="Delete draft" tone="danger" busy={busy === "delete"} onClose={() => setConfirm(null)} onConfirm={() => void simpleAction("delete")}>
      <p className="m-0">The draft and its lines are deleted. Its number is not used again. This cannot be undone.</p>
    </ConfirmDialog> : null}
  </section>;
}

function TextField({ label, value, limit, onChange, disabled, error, errorId, counter = false, textarea = false, rows = 4 }: {
  label: string; value: string; limit: number; onChange: (value: string) => void; disabled: boolean; error?: string; errorId: string; counter?: boolean; textarea?: boolean; rows?: number;
}) {
  const props = { value, disabled, maxLength: limit, "aria-invalid": Boolean(error), "aria-describedby": error ? errorId : undefined, className: fieldClass };
  return <label className={labelClass}>
    <span className="flex items-baseline justify-between gap-2"><span>{label}</span>{counter ? <Counter value={value} limit={limit}/> : null}</span>
    {textarea ? <textarea {...props} rows={rows} onChange={(event) => onChange(event.target.value)} className={`${fieldClass} resize-y`}/> : <input {...props} type="text" onChange={(event) => onChange(event.target.value)}/>}
    <FieldError id={errorId} message={error}/>
  </label>;
}

// A choice shown as a chip, like Shopify's Terms and Currency. It is a native select, so the keyboard and screen
// readers treat it as one.
function Chip({ label, value, options, onChange, disabled }: { label: string; value: string; options: readonly string[]; onChange: (value: string) => void; disabled: boolean }) {
  return <label className="relative inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#f1eee9] pl-3 pr-2 text-xs text-[#5f5a55] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#236339]">
    <span>{label}</span>
    <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="h-7 min-h-0 max-w-[11rem] cursor-pointer appearance-none rounded-md border-0 bg-[#e3e0dc] px-2 text-xs font-medium text-[#253e2b] outline-none disabled:cursor-default">{options.map(option => <option key={option} value={option}>{option}</option>)}</select>
  </label>;
}

function TagsCard({ tags, onChange, disabled, error, errorId }: { tags: string[]; onChange: (tags: string[]) => void; disabled: boolean; error?: string; errorId: string }) {
  const [text, setText] = useState("");
  const inputId = useId();
  const add = () => {
    const tag = text.trim();
    if (!tag) return;
    if (!tags.some(existing => existing.toLowerCase() === tag.toLowerCase())) onChange([...tags, tag]);
    setText("");
  };
  return <section className={cardClass} aria-labelledby={`${inputId}-title`}>
    <h2 id={`${inputId}-title`} className={cardTitle}>Tags</h2>
    {!disabled ? <label htmlFor={inputId} className={labelClass}>
      <span className="flex items-baseline justify-between gap-2"><span>Add a tag, then press Enter</span><Counter value={text} limit={PURCHASE_ORDER_LIMITS.tag}/></span>
      <span className="mt-1 flex gap-2"><input id={inputId} value={text} maxLength={PURCHASE_ORDER_LIMITS.tag} disabled={tags.length >= PURCHASE_ORDER_LIMITS.tags} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); } }} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className={`${fieldClass} mt-0`}/><button type="button" onClick={add} disabled={!text.trim()} className={smallButton}>Add</button></span>
    </label> : null}
    <FieldError id={errorId} message={error}/>
    {tags.length ? <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Tags">{tags.map(tag => <li key={tag} className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#f1eee9] py-0.5 pl-2.5 pr-1 text-xs text-[#253e2b]"><span className="break-all">{tag}</span>{!disabled ? <button type="button" onClick={() => onChange(tags.filter(item => item !== tag))} aria-label={`Remove the tag ${tag}`} className="inline-flex h-6 min-h-0 w-6 items-center justify-center rounded-full text-sm text-[#737373] hover:bg-[#e3e0dc] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">×</button> : null}</li>)}</ul> : disabled ? <p className="text-xs text-[#737373]">No tags.</p> : null}
    {!disabled && tags.length >= PURCHASE_ORDER_LIMITS.tags ? <p className="mb-0 mt-2 text-[11px] text-[#737373]">A purchase order can have up to {PURCHASE_ORDER_LIMITS.tags} tags.</p> : null}
  </section>;
}

function MoreActions({ order, busy, onDuplicate, onDelete }: { order: PurchaseOrderView; busy: Busy; onDuplicate: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (!wrapper.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    window.requestAnimationFrame(() => wrapper.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus());
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  const item = "flex min-h-10 w-full items-center px-3 text-left text-xs text-[#253e2b] hover:bg-[#faf6ef] focus-visible:bg-[#faf6ef] focus-visible:outline-none";
  return <div ref={wrapper} className="relative">
    <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} disabled={Boolean(busy)} onClick={() => setOpen(value => !value)} className={smallButton}>More actions <span aria-hidden="true" className="ml-1">▾</span></button>
    {open ? <div id={menuId} role="menu" aria-label="More actions" className="absolute left-0 z-30 mt-1 w-56 overflow-hidden rounded-md border border-[#e3e0dc] bg-white py-1 shadow-lg lg:left-auto lg:right-0" onKeyDown={(event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
      const index = items.indexOf(document.activeElement as HTMLElement);
      items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    }}>
      <button type="button" role="menuitem" onClick={() => { setOpen(false); onDuplicate(); }} className={item}>Duplicate</button>
      <Link role="menuitem" href={`/admin/purchase-orders/${order.id}/print`} className={item}>Print or save as PDF</Link>
      {canDo(order.status, "delete") ? <button type="button" role="menuitem" onClick={() => { setOpen(false); onDelete(); }} className={`${item} text-[#b42318]`}>Delete draft</button> : null}
    </div> : null}
  </div>;
}

type ProductChoice = { productId: string; productName: string; sku: string; image: string; slug: string; status: RecordStatus; metals: InventoryListRow[] };

function ProductsCard({ draft, inventory, editable, ordered, money, errors, errorId, onAdd, onRemove, onChange }: {
  draft: Draft; inventory: InventoryListRow[] | null; editable: boolean; ordered: boolean; money: (hundredths: number) => string;
  errors: Record<string, string>; errorId: (field: string) => string;
  onAdd: (line: LineDraft) => void; onRemove: (key: string) => void; onChange: (key: string, patch: Partial<LineDraft>, field: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const searchId = useId();
  // The button that added or removed a line is gone or disabled afterwards, so focus moves on: to the new line's
  // quantity, or back to the search.
  useEffect(() => {
    if (!focusTarget) return;
    const timer = window.setTimeout(() => {
      const target = focusTarget === "search" ? document.getElementById(searchId) : document.querySelector<HTMLElement>(`[data-line-key="${focusTarget}"] input[data-field="quantity"]`);
      target?.focus();
      if (target instanceof HTMLInputElement && focusTarget !== "search") target.select();
      setFocusTarget(null);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [focusTarget, searchId]);
  const products = useMemo(() => {
    const grouped = new Map<string, ProductChoice>();
    for (const row of inventory ?? []) {
      if (!row.offered) continue;
      const choice = grouped.get(row.productId) ?? { productId: row.productId, productName: row.productName, sku: row.sku, image: row.image, slug: row.slug, status: row.productStatus, metals: [] };
      choice.metals.push(row);
      grouped.set(row.productId, choice);
    }
    return [...grouped.values()];
  }, [inventory]);
  const needle = query.trim().toLowerCase();
  const results = needle ? products.filter(product => `${product.productName} ${product.sku}`.toLowerCase().includes(needle)).slice(0, 8) : [];
  const onOrder = new Set(draft.lines.map(line => `${line.productId}::${line.metal}`));

  const add = (product: ProductChoice, row: InventoryListRow) => {
    const key = newKey();
    onAdd({
      key, productId: product.productId, metal: row.metal, productName: product.productName, sku: product.sku, image: product.image, slug: product.slug,
      exists: true, offered: true, productStatus: product.status, supplierSku: "", quantity: "1", cost: "", taxRate: "", accepted: 0, rejected: 0,
    });
    setFocusTarget(key);
  };

  return <section className={cardClass} aria-labelledby={`${searchId}-title`}>
    <h2 id={`${searchId}-title`} className={cardTitle}>Products</h2>
    {editable ? <div className="mb-4">
      <label htmlFor={searchId} className={labelClass}>Add products</label>
      <input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={inventory === null ? "Loading products…" : "Search by product name or SKU"} disabled={inventory === null} className={fieldClass}/>
      {needle ? <ul className="mt-2 max-h-[420px] divide-y divide-[#eeeae5] overflow-y-auto rounded-md border border-[#e3e0dc]" aria-label="Products found">
        {results.map(product => <li key={product.productId} className="p-3">
          <div className="flex min-w-0 items-center gap-3">
            {product.image ? <img src={product.image} alt="" className="h-10 w-10 shrink-0 rounded object-cover"/> : <span className="h-10 w-10 shrink-0 rounded bg-[#f1eee9]"/>}
            <span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><strong className="text-xs font-semibold text-[#253e2b]">{product.productName}</strong>{product.status !== "active" ? <StatusPill>{product.status === "draft" ? "Draft" : "Archived"}</StatusPill> : null}</span><span className="block font-mono text-[11px] text-[#737373]">{product.sku}</span></span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">{product.metals.map(row => {
            const already = onOrder.has(`${product.productId}::${row.metal}`);
            return <button type="button" key={row.metal} disabled={already} onClick={() => add(product, row)} aria-label={already ? `${product.productName} in ${row.metal} is already on this purchase order` : `Add ${product.productName} in ${row.metal}. ${row.available} available, ${row.incoming} incoming`} className="inline-flex min-h-9 flex-col items-start justify-center rounded-md border border-[#d4d0cc] bg-white px-2.5 py-1 text-left text-[11px] leading-4 text-[#253e2b] hover:border-[#236339] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-50">
              <span className="font-medium">{already ? "✓ " : "+ "}{row.metal}</span><span className="text-[#737373]">{row.available} available · {row.incoming} incoming</span>
            </button>;
          })}</div>
        </li>)}
        {!results.length ? <li className="px-3 py-2.5 text-xs text-[#737373]">No product matches that search.</li> : null}
      </ul> : null}
    </div> : null}
    <FieldError id={errorId("lines")} message={errors.lines}/>
    {draft.lines.length ? <ul className="grid divide-y divide-[#eeeae5] border-y border-[#eeeae5]" aria-label="Products on this purchase order">{draft.lines.map((line, index) => {
      const key = fieldKey(line, index);
      const field = (name: string) => `lines.${key}.${name}`;
      const accounted = line.accepted + line.rejected;
      const quantity = Number(line.quantity);
      const total = lineTotal({ quantity: Number.isInteger(quantity) ? Math.max(0, quantity) : 0, cost: Math.max(0, parseMoneyText(line.cost) || 0), taxRate: Math.max(0, parsePercentText(line.taxRate) || 0) });
      const lineInput = (name: "supplierSku" | "quantity" | "cost" | "taxRate", label: string, extra: { inputMode?: "numeric" | "decimal"; placeholder?: string; maxLength?: number }) => {
        const id = errorId(field(name));
        return <label className="min-w-0 text-[11px] font-medium text-[#5f5a55]">{label}
          <input data-field={name} value={line[name]} disabled={!editable} inputMode={extra.inputMode} placeholder={extra.placeholder} maxLength={extra.maxLength} onChange={(event) => onChange(line.key, { [name]: event.target.value }, field(name))} aria-invalid={Boolean(errors[field(name)])} aria-describedby={errors[field(name)] ? id : undefined} className={`${fieldClass} mt-1 min-h-9 px-2 ${name === "supplierSku" ? "" : "text-right tabular-nums"}`}/>
          <FieldError id={id} message={errors[field(name)]}/>
        </label>;
      };
      return <li key={line.key} className="py-3" data-line-key={line.key} data-po-line={`${line.productId}::${line.metal}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {line.image ? <img src={line.image} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover"/> : <span className="h-11 w-11 shrink-0 rounded-md bg-[#f1eee9]"/>}
            <span className="min-w-0">
              {line.exists && line.slug ? <Link href={`/admin/products/${encodeURIComponent(line.slug)}`} className="text-xs font-semibold text-[#253e2b] underline-offset-2 hover:underline">{line.productName}</Link> : <strong className="text-xs font-semibold text-[#253e2b]">{line.productName}</strong>}
              <span className="block text-[11px] text-[#5f5a55]">{line.metal} · <span className="font-mono">{line.sku}</span></span>
              {!line.exists ? <span className="mt-0.5 block text-[11px] font-medium text-[#b42318]">This product was deleted.</span> : !line.offered ? <span className="mt-0.5 block text-[11px] font-medium text-[#8a5a00]">No longer offered in {line.metal}.</span> : null}
              <FieldError id={errorId(field("metal"))} message={errors[field("metal")]}/>
            </span>
          </div>
          {editable ? <button type="button" disabled={accounted > 0} title={accounted > 0 ? "Pieces have already arrived for this line. Lower its quantity instead." : undefined} onClick={() => { onRemove(line.key); setFocusTarget("search"); }} aria-label={`Remove ${line.productName} in ${line.metal}`} className="inline-flex h-9 min-h-0 w-9 shrink-0 items-center justify-center rounded text-lg text-[#737373] hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-30">×</button> : null}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {lineInput("supplierSku", "Supplier SKU", { maxLength: LIMITS.supplierSku })}
          {lineInput("quantity", "Quantity", { inputMode: "numeric" })}
          {lineInput("cost", "Cost per piece", { inputMode: "decimal", placeholder: "0.00" })}
          {lineInput("taxRate", "Tax %", { inputMode: "decimal", placeholder: "0" })}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-[#5f5a55]">
          {ordered || accounted > 0 ? <span className="tabular-nums">Accepted {line.accepted} · Rejected {line.rejected} · To come {Math.max(0, (Number.isInteger(quantity) ? quantity : line.accepted + line.rejected) - accounted)}</span> : <span/>}
          <span>Line total <strong className="tabular-nums text-[#253e2b]">{money(total)}</strong></span>
        </div>
      </li>;
    })}</ul> : <p className="text-xs text-[#737373]">{editable ? "Search above to add the pieces you are ordering. Each line is one product in one metal." : "No products."}</p>}
  </section>;
}
