"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DraftCustomerChoice, DraftEditorData, DraftPrice } from "@/lib/draft-order-admin";
import { DRAFT_CODES_MAX, DRAFT_LINES_MAX, DRAFT_QUANTITY_MAX, draftPieces, draftProblem, type DraftInput, type DraftLine, type DraftOrder } from "@/lib/draft-orders";
import { ENGRAVING_MAX_LENGTH } from "@/lib/engraving";
import { NOTE_MAX, TAG_MAX, readTags } from "@/lib/order-index";
import { RING_SIZES } from "@/lib/ring-sizes";
import { SaveBar, WhitePage, sp, touch } from "../menus/menu-ui";
import { useLeaveGuard } from "../purchase-orders/purchase-ui";
import { useAdminOperations } from "../shell";
import { useAdminToast } from "../toast";
import { Badge, LineThumb, OrderIcon, SpAction, SpDialog, SpMenu, plural, usd } from "./order-ui";

// Admin → Orders → Drafts → one draft, laid out like Shopify's "Create order": the products and the payment on the
// left, the notes, the customer and the tags on the right, and the dark save pill while there are changes. The
// totals are the server's (POST /api/admin/draft-orders, action "price"), worked out as checkout would; "Create order"
// makes the real order through checkout's own code.

type Catalog = DraftEditorData["catalog"];
type CatalogProduct = Catalog[number];
const EMPTY: DraftInput = { lines: [], customer: { name: "", email: "", phone: "", address: "" }, codes: [], note: "", tags: [] };
const inputOf = (draft: DraftOrder | null): DraftInput => draft ? { lines: draft.lines, customer: draft.customer, codes: draft.codes, note: draft.note, tags: draft.tags } : EMPTY;
const cardTitle = "m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]";
const small = `min-h-8 rounded-lg border border-[#d4d4d4] bg-white px-2 text-base text-[#303030] outline-none focus:border-[#303030] focus:ring-2 focus:ring-[#005bd3]/25 lg:text-[13px] ${touch}`;

const CODE_REASONS: Record<string, string> = {
  unknown: "No discount has this code.", scheduled: "This code is not active yet.", expired: "This code has expired.", "used-up": "This code has been used up.",
  items: "This code does not apply to these products.", minimum: "The order does not reach this code's minimum.", "email-needed": "Add the customer's email to use this code.",
  customer: "This code is not for this customer.", "used-by-customer": "This customer has already used this code.", combination: "This code can't be combined with another discount on the order.",
  "no-effect": "This code takes nothing off this order.", "too-many": "Too many codes on one order.",
};

async function post<T>(body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: T & { error?: string; draft?: DraftOrder } }> {
  try {
    const response = await fetch("/api/admin/draft-orders", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({ error: "The answer could not be read." }));
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "The change was not saved. Check your connection and try again." } as T & { error: string } };
  }
}

export function DraftEditorScreen({ data }: { data: DraftEditorData }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const { reload } = useAdminOperations();
  const [stored, setStored] = useState<DraftOrder | null>(data.draft);
  const [form, setForm] = useState<DraftInput>(() => inputOf(data.draft));
  const [saved, setSaved] = useState<DraftInput>(() => inputOf(data.draft));
  const [price, setPrice] = useState<DraftPrice>(data.price);
  const [pricing, setPricing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [dialog, setDialog] = useState<"pick" | "create" | "delete" | "discard" | null>(null);
  const leaving = useRef(false);
  const completed = stored?.status === "completed";
  const dirty = !completed && JSON.stringify(form) !== JSON.stringify(saved);
  const typedSomething = JSON.stringify(form) !== JSON.stringify(EMPTY);
  useLeaveGuard(dirty && !leaving.current, "Leave this draft? Your changes have not been saved.");
  const byId = useMemo(() => new Map(data.catalog.map(product => [product.id, product])), [data.catalog]);

  // The save pill sits under the admin's fixed top bar, whatever its height.
  const [barTop, setBarTop] = useState(56);
  useEffect(() => {
    const measure = () => setBarTop(document.querySelector<HTMLElement>(".admin-root header")?.getBoundingClientRect().height ?? 56);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // The server prices the draft again a moment after its products, codes or email change. An older answer that
  // arrives late is ignored.
  const priceKey = JSON.stringify({ lines: form.lines, codes: form.codes, email: form.customer.email });
  const asked = useRef(0);
  useEffect(() => {
    if (completed) return;
    if (!form.lines.length) { setPrice({ quote: null, error: null }); return; }
    const ticket = ++asked.current;
    setPricing(true);
    const timer = window.setTimeout(async () => {
      const answer = await post<{ price?: DraftPrice }>({ action: "price", value: form });
      if (ticket !== asked.current) return;
      setPricing(false);
      setPrice(answer.ok && answer.data.price ? answer.data.price : { quote: null, error: answer.data.error ?? "This draft could not be priced." });
    }, 350);
    return () => window.clearTimeout(timer);
    // form is read through priceKey: a note or a tag does not change the price.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceKey, completed]);

  const setLine = (index: number, patch: Partial<DraftLine>) => setForm(current => ({ ...current, lines: current.lines.map((line, at) => at === index ? { ...line, ...patch } : line) }));
  const removeLine = (index: number) => setForm(current => ({ ...current, lines: current.lines.filter((_, at) => at !== index) }));
  const addProducts = (ids: string[]) => setForm(current => ({
    ...current,
    lines: [...current.lines, ...ids.flatMap(id => { const product = byId.get(id); return product ? [{ productId: id, metal: product.metal, carat: product.carat, ringSize: "", engraving: "", quantity: 1 }] : []; })].slice(0, DRAFT_LINES_MAX),
  }));
  const setCustomer = (patch: Partial<DraftInput["customer"]>) => setForm(current => ({ ...current, customer: { ...current.customer, ...patch } }));

  // Saves the draft (a new one is created) and answers with the stored draft, or with why it was refused. A new
  // draft's page moves to its own address, unless the save is the first step of Create order.
  async function save(navigate = true): Promise<DraftOrder | string> {
    if (saving) return "The draft is being saved.";
    setSaving(true);
    setProblem("");
    const answer = await post<{ draft?: DraftOrder; price?: DraftPrice }>({ action: "save", ...(stored ? { id: stored.id, editedAt: stored.editedAt } : {}), value: form });
    setSaving(false);
    if (!answer.ok || !answer.data.draft) {
      const message = answer.data.error ?? "The draft could not be saved.";
      setProblem(message);
      if (answer.status === 409 && answer.data.draft) setStored(answer.data.draft);
      notify(message, "error");
      return message;
    }
    const next = answer.data.draft;
    if (!stored) {
      setStored(next);
      setSaved(form);
      if (navigate) {
        leaving.current = true;
        notify(`Draft ${next.code} saved.`);
        router.replace(`/admin/orders/drafts/${encodeURIComponent(next.id)}`);
      }
      return next;
    }
    const input = inputOf(next);
    setStored(next); setForm(input); setSaved(input);
    if (answer.data.price) setPrice(answer.data.price);
    notify(`Draft ${next.code} saved.`);
    return next;
  }

  async function createOrder(paid: boolean) {
    const current = dirty || !stored ? await save(false) : stored;
    if (typeof current === "string") throw new Error(current);
    const answer = await post<{ orderId?: string; orderCode?: string }>({ action: "complete", id: current.id, editedAt: current.editedAt, paid });
    if (!answer.ok || !answer.data.orderId) throw new Error(answer.data.error ?? "The order could not be created.");
    leaving.current = true;
    reload();
    notify(`Order ${answer.data.orderCode} created.`);
    router.push(`/admin/orders/${encodeURIComponent(answer.data.orderId)}`);
  }

  async function remove() {
    if (!stored) return;
    const answer = await post({ action: "delete", id: stored.id });
    if (!answer.ok) throw new Error(answer.data.error ?? "The draft could not be deleted.");
    leaving.current = true;
    notify(`Draft ${stored.code} deleted.`);
    router.push("/admin/orders/drafts");
  }
  const discard = () => { setForm(saved); setProblem(""); };

  // Ctrl/⌘+S saves.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void saveRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const missing = draftProblem(form);
  const quote = price.quote;
  const showBar = dirty && (stored !== null || typedSomething);

  return <div data-shopify-page data-draft-editor={stored?.code ?? "new"} className="mx-auto max-w-[1100px] pb-12 text-[#303030]">
    <WhitePage/>
    {showBar ? <SaveBar top={barTop} text={stored ? "Unsaved changes" : "Unsaved draft order"} saving={saving} onSave={() => void save()} onDiscard={() => { if (!stored) { discard(); return; } setDialog("discard"); }}/> : null}
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-1">
        <Link href="/admin/orders/drafts" aria-label="Back to drafts" className={`${sp.icon} -ml-1.5`}><OrderIcon name="left" className="h-4 w-4"/></Link>
        <h1 className="m-0 font-[family-name:inherit] text-xl font-bold tracking-normal text-[#303030]">{stored ? `Draft ${stored.code}` : "Create order"}</h1>
        {stored ? <span className="ml-1">{completed ? <Badge tone="success" dot="full">Completed</Badge> : <Badge tone="attention" dot="empty">Open</Badge>}</span> : null}
      </div>
      {stored && !completed ? <SpMenu label="More actions" text={<>More actions<OrderIcon name="down" className="h-3.5 w-3.5"/></>} align="end" widthClass="sm:w-[200px]">
        {close => <SpAction danger onSelect={() => { close(); setDialog("delete"); }}><OrderIcon name="trash" className="h-4 w-4"/>Delete draft</SpAction>}
      </SpMenu> : null}
    </div>

    {completed && stored?.orderId ? <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#b4fed2] bg-[#ebfff3] px-4 py-3 text-sm" data-draft-done>
      <span>This draft became order <strong className="font-semibold">{stored.orderCode}</strong>. It is kept as a record and can no longer change.</span>
      <Link href={`/admin/orders/${encodeURIComponent(stored.orderId)}`} className={sp.secondary}>View order</Link>
    </div> : null}
    {problem ? <p role="alert" className="mb-4 rounded-xl border border-[#fedad9] bg-[#fff4f4] px-4 py-3 text-sm text-[#8e1f0b]">{problem}</p> : null}

    <fieldset disabled={completed} className="m-0 min-w-0 border-0 p-0">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-4">
          <section className={`${sp.card} p-4`} aria-labelledby="draft-products" data-card="products">
            <div className="flex items-center justify-between gap-2">
              <h2 id="draft-products" className={cardTitle}>Products</h2>
              {!completed ? <button type="button" onClick={() => setDialog("pick")} disabled={form.lines.length >= DRAFT_LINES_MAX} className={`${sp.secondary} min-h-8`}>Browse</button> : null}
            </div>
            {form.lines.length ? <ul className="m-0 mt-3 list-none divide-y divide-[#ebebeb] rounded-lg border border-[#ebebeb] p-0" aria-label="Products on this draft">
              {form.lines.map((line, index) => <DraftLineRow key={index} index={index} line={line} product={byId.get(line.productId)} discount={quote?.lines[index]?.discount ?? 0} onChange={patch => setLine(index, patch)} onRemove={() => removeLine(index)} readOnly={completed}/>)}
            </ul> : <button type="button" onClick={() => setDialog("pick")} className={`mt-3 flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-[#c9c9c9] px-4 py-8 text-center text-[13px] text-[#616161] hover:bg-[#f7f7f7] ${sp.ring}`}>
              <OrderIcon name="plus" className="h-5 w-5"/><span className="font-medium text-[#303030]">Add products</span><span>Choose the pieces the customer is buying.</span>
            </button>}
          </section>

          <PaymentCard form={form} price={price} pricing={pricing} completed={completed} onCodes={codes => setForm(current => ({ ...current, codes }))}
            footer={completed ? null : <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {missing ? <p className="m-0 mr-auto text-[13px] text-[#616161]">{missing}</p> : price.error ? <p className="m-0 mr-auto text-[13px] text-[#8e1f0b]">Fix the problem above to create the order.</p> : null}
              <button type="button" onClick={() => setDialog("create")} disabled={Boolean(missing || price.error || pricing || !quote || saving)} className={sp.primary}>Create order</button>
            </div>}/>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <section className={`${sp.card} p-4`} aria-labelledby="draft-notes" data-card="notes">
            <h2 id="draft-notes" className={cardTitle}>Notes</h2>
            <label className="sr-only" htmlFor="draft-note">Notes</label>
            <textarea id="draft-note" value={form.note} maxLength={NOTE_MAX} onChange={event => setForm(current => ({ ...current, note: event.target.value }))} rows={3} placeholder="Add a note" className={`${sp.field} resize-y`}/>
            <p className={sp.hint}>Only your team sees this. It goes on the order.</p>
          </section>
          <CustomerCard customer={form.customer} customers={data.customers} onChange={setCustomer} readOnly={completed}/>
          <DraftTags tags={form.tags} onChange={tags => setForm(current => ({ ...current, tags }))} readOnly={completed}/>
        </div>
      </div>
    </fieldset>

    {dialog === "pick" ? <ProductPicker catalog={data.catalog} room={DRAFT_LINES_MAX - form.lines.length} onClose={() => setDialog(null)} onAdd={ids => { addProducts(ids); setDialog(null); }}/> : null}
    {dialog === "create" ? <CreateDialog total={quote?.totalUsd ?? 0} pieces={draftPieces(form)} email={form.customer.email} onClose={() => setDialog(null)} onCreate={createOrder}/> : null}
    {dialog === "delete" && stored ? <ConfirmDialog title={`Delete draft ${stored.code}?`} confirm="Delete draft" danger onClose={() => setDialog(null)} onConfirm={remove}>This can&rsquo;t be undone. No order or stock is affected.</ConfirmDialog> : null}
    {dialog === "discard" ? <ConfirmDialog title="Discard all unsaved changes?" confirm="Discard changes" danger onClose={() => setDialog(null)} onConfirm={async () => { discard(); setDialog(null); }}>The draft goes back to how it was last saved.</ConfirmDialog> : null}
  </div>;
}

// One line of the draft: the piece, its options as the product page offers them, the quantity and the price.
function DraftLineRow({ index, line, product, discount, onChange, onRemove, readOnly }: { index: number; line: DraftLine; product: CatalogProduct | undefined; discount: number; onChange: (patch: Partial<DraftLine>) => void; onRemove: () => void; readOnly: boolean }) {
  if (!product) return <li className="flex items-center gap-3 px-3 py-2.5 text-[13px]" data-draft-line={index}>
    <LineThumb src=""/><span className="flex-1 text-[#8e1f0b]">This product is no longer for sale.</span>
    {!readOnly ? <button type="button" onClick={onRemove} aria-label="Remove this line" className={sp.icon}><OrderIcon name="close" className="h-4 w-4"/></button> : null}
  </li>;
  const unit = product.prices[`${line.metal}|${line.carat}`] ?? 0;
  const id = `draft-line-${index}`;
  return <li className="px-3 py-3" data-draft-line={index}>
    <div className="flex items-start gap-3">
      <LineThumb src={product.image}/>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13px] font-medium">{product.name}</p>
        <p className="m-0 text-xs text-[#616161]">{product.sku}</p>
      </div>
      <div className="text-right">
        <p className="m-0 whitespace-nowrap text-[13px] tabular-nums">{usd(unit * line.quantity)}</p>
        {discount > 0 ? <p className="m-0 whitespace-nowrap text-xs tabular-nums text-[#0c5132]">−{usd(discount)}</p> : null}
      </div>
      {!readOnly ? <button type="button" onClick={onRemove} aria-label={`Remove ${product.name}`} className={`${sp.icon} -mr-1.5 -mt-1`}><OrderIcon name="close" className="h-4 w-4"/></button> : null}
    </div>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(120px,1fr))] sm:pl-[52px]">
      <label className="min-w-0 text-xs text-[#616161]" htmlFor={`${id}-metal`}>Metal
        <select id={`${id}-metal`} value={line.metal} onChange={event => onChange({ metal: event.target.value })} className={`${small} mt-0.5 block w-full`}>{product.metals.map(metal => <option key={metal} value={metal}>{metal}</option>)}</select>
      </label>
      {product.carats.length > 1 ? <label className="min-w-0 text-xs text-[#616161]" htmlFor={`${id}-carat`}>Diamond size
        <select id={`${id}-carat`} value={line.carat} onChange={event => onChange({ carat: event.target.value })} className={`${small} mt-0.5 block w-full`}>{product.carats.map(carat => <option key={carat} value={carat}>{carat}</option>)}</select>
      </label> : null}
      {product.isRing ? <label className="min-w-0 text-xs text-[#616161]" htmlFor={`${id}-size`}>Ring size (US)
        <select id={`${id}-size`} value={line.ringSize} onChange={event => onChange({ ringSize: event.target.value })} aria-invalid={!line.ringSize ? "true" : undefined} className={`${small} mt-0.5 block w-full ${!line.ringSize ? "border-[#e51c00]" : ""}`}>
          <option value="">Choose…</option>{RING_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
        </select>
      </label> : null}
      <label className="min-w-0 text-xs text-[#616161]" htmlFor={`${id}-qty`}>Quantity
        <input id={`${id}-qty`} type="number" inputMode="numeric" min={1} max={DRAFT_QUANTITY_MAX} value={line.quantity} onChange={event => { const value = Math.floor(Number(event.target.value)); if (Number.isFinite(value)) onChange({ quantity: Math.min(DRAFT_QUANTITY_MAX, Math.max(1, value)) }); }} className={`${small} mt-0.5 block w-full tabular-nums`}/>
      </label>
      {product.isRing ? <label className="col-span-2 min-w-0 text-xs text-[#616161] sm:col-span-full" htmlFor={`${id}-engraving`}>Engraving (free, optional)
        <input id={`${id}-engraving`} value={line.engraving} maxLength={ENGRAVING_MAX_LENGTH} onChange={event => onChange({ engraving: event.target.value })} placeholder="Leave empty for none" autoComplete="off" className={`${small} mt-0.5 block w-full`}/>
      </label> : null}
    </div>
    <p className="m-0 mt-1.5 text-xs text-[#616161] sm:pl-[52px]">{usd(unit)} each{product.continueSelling ? "" : ` · ${Math.max(0, product.available[line.metal] ?? 0)} available in ${line.metal}`}</p>
  </li>;
}

function PaymentCard({ form, price, pricing, completed, onCodes, footer }: { form: DraftInput; price: DraftPrice; pricing: boolean; completed: boolean; onCodes: (codes: string[]) => void; footer: ReactNode }) {
  const [code, setCode] = useState("");
  const quote = price.quote;
  const add = () => { const typed = code.trim(); if (!typed || form.codes.some(item => item.toLowerCase() === typed.toLowerCase()) || form.codes.length >= DRAFT_CODES_MAX) return; onCodes([...form.codes, typed]); setCode(""); };
  const status = (typed: string) => quote?.codes.find(item => item.code.toLowerCase() === typed.toLowerCase());
  return <section className={`${sp.card} p-4`} aria-labelledby="draft-payment" data-card="payment" aria-busy={pricing}>
    <h2 id="draft-payment" className={cardTitle}>Payment</h2>
    {price.error ? <p role="alert" className="m-0 mt-2 rounded-lg bg-[#fff4f4] px-3 py-2 text-[13px] text-[#8e1f0b]" data-price-error>{price.error}</p> : null}
    <dl className={`m-0 mt-3 grid gap-1.5 rounded-lg border border-[#ebebeb] px-3 py-2.5 text-[13px] ${pricing ? "opacity-60" : ""}`}>
      <Row label="Subtotal" note={plural(draftPieces(form), "item")} value={quote ? usd(quote.subtotal) : "—"}/>
      {quote?.applied.length ? quote.applied.map((discount, index) => <Row key={index} label="Discount" note={`${discount.label}${discount.method === "automatic" ? " · automatic" : ""}`} value={discount.type === "free-shipping" ? "Free shipping" : `−${usd(discount.amount)}`}/>) : null}
      <Row label="Shipping" value={quote ? (quote.shipping ? usd(quote.shipping) : "Free") : "—"}/>
      <Row label="Tax" note={quote ? `GST ${quote.gstRate}%` : ""} value={quote ? usd(quote.gstAmount) : "—"}/>
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-[#ebebeb] pt-2 font-semibold"><dt>Total</dt><dd className="m-0 tabular-nums" data-draft-total>{quote ? usd(quote.totalUsd) : "—"}</dd></div>
    </dl>
    <div className="mt-3">
      {!completed ? <div className="flex gap-2">
        <label className="sr-only" htmlFor="draft-code">Discount code</label>
        <input id="draft-code" value={code} onChange={event => setCode(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} placeholder="Discount code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} className={`${sp.field} mt-0 flex-1`}/>
        <button type="button" onClick={add} disabled={!code.trim() || form.codes.length >= DRAFT_CODES_MAX} className={sp.secondary}>Apply</button>
      </div> : null}
      {form.codes.length ? <ul className="m-0 mt-2 grid list-none gap-1 p-0" aria-label="Discount codes on this draft">{form.codes.map(typed => { const result = status(typed); return <li key={typed} className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="inline-flex items-center rounded-lg bg-[#e3e3e3] pl-2 font-mono text-xs font-medium">{typed}{!completed ? <button type="button" onClick={() => onCodes(form.codes.filter(item => item !== typed))} aria-label={`Remove code ${typed}`} className={`inline-flex h-6 min-h-6 w-6 items-center justify-center rounded-lg hover:bg-[#d4d4d4] ${sp.ring} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-9`}><OrderIcon name="close" className="h-3 w-3"/></button> : <span className="w-2"/>}</span>
        {result ? <span className={result.status === "applied" ? "text-[#0c5132]" : "text-[#8e1f0b]"} data-code-status={result.status}>{result.status === "applied" ? "Applied" : CODE_REASONS[result.status] ?? "This code can't be used."}</span> : null}
      </li>; })}</ul> : null}
    </div>
    {footer}
  </section>;
}

function Row({ label, note, value }: { label: string; note?: string; value: string }) {
  return <div className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_auto] items-baseline gap-3"><dt>{label}</dt><span className="min-w-0 break-words text-[#616161]">{note}</span><dd className="m-0 whitespace-nowrap text-right tabular-nums">{value}</dd></div>;
}

// The customer: found among the store's customers, or typed in. The email is what finds a customer's record.
function CustomerCard({ customer, customers, onChange, readOnly }: { customer: DraftInput["customer"]; customers: DraftCustomerChoice[]; onChange: (patch: Partial<DraftInput["customer"]>) => void; readOnly: boolean }) {
  const [search, setSearch] = useState("");
  const filled = Boolean(customer.name || customer.email || customer.phone || customer.address);
  const [editing, setEditing] = useState(filled);
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = words.length ? customers.filter(item => words.every(word => `${item.name} ${item.email}`.toLowerCase().includes(word))).slice(0, 6) : [];
  const choose = (item: DraftCustomerChoice) => { onChange({ name: item.name, email: item.email, address: item.address }); setSearch(""); setEditing(true); };
  return <section className={`${sp.card} p-4`} aria-labelledby="draft-customer" data-card="customer">
    <div className="flex items-center justify-between gap-2">
      <h2 id="draft-customer" className={cardTitle}>Customer</h2>
      {editing && !readOnly ? <button type="button" onClick={() => { onChange({ name: "", email: "", phone: "", address: "" }); setEditing(false); }} aria-label="Remove the customer" className={sp.icon}><OrderIcon name="close" className="h-4 w-4"/></button> : null}
    </div>
    {!editing ? <>
      <label className="sr-only" htmlFor="draft-customer-search">Search customers</label>
      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#616161]"><OrderIcon name="search" className="h-4 w-4"/></span>
        <input id="draft-customer-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search or create a customer" autoComplete="off" className={`${sp.field} mt-0 pl-9`}/>
      </div>
      {matches.length ? <ul className="m-0 mt-1 grid list-none gap-0.5 rounded-lg border border-[#e3e3e3] p-1" aria-label="Matching customers">{matches.map(item => <li key={item.id}>
        <button type="button" onClick={() => choose(item)} className={`flex min-h-9 w-full flex-col items-start rounded-lg px-2.5 py-1.5 text-left hover:bg-[#f1f1f1] ${sp.ring} ${touch}`}><span className="text-[13px] font-medium">{item.name}</span><span className="text-xs text-[#616161]">{item.email}</span></button>
      </li>)}</ul> : words.length ? <p className="m-0 mt-1 text-[13px] text-[#616161]">No customer matches.</p> : null}
      <button type="button" onClick={() => { setEditing(true); if (search.includes("@")) onChange({ email: search.trim() }); else if (search.trim()) onChange({ name: search.trim() }); }} className={`${sp.link} mt-2`}><OrderIcon name="plus" className="h-4 w-4"/>Add a new customer</button>
    </> : <div className="mt-2 grid gap-2.5">
      <label className={sp.label}>Name<input value={customer.name} onChange={event => onChange({ name: event.target.value })} autoComplete="off" maxLength={120} className={sp.field}/></label>
      <label className={sp.label}>Email<input type="email" inputMode="email" value={customer.email} onChange={event => onChange({ email: event.target.value })} autoComplete="off" spellCheck={false} maxLength={254} className={sp.field}/></label>
      <label className={sp.label}>Phone<input type="tel" inputMode="tel" value={customer.phone} onChange={event => onChange({ phone: event.target.value })} autoComplete="off" maxLength={30} placeholder="Optional" className={sp.field}/></label>
      <label className={sp.label}>Shipping address<textarea value={customer.address} onChange={event => onChange({ address: event.target.value })} rows={3} maxLength={500} placeholder="Street, city, state and postcode" className={`${sp.field} resize-y`}/></label>
    </div>}
  </section>;
}

function DraftTags({ tags, onChange, readOnly }: { tags: string[]; onChange: (tags: string[]) => void; readOnly: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    const typed = text.split(",").map(tag => tag.trim()).filter(Boolean);
    if (!typed.length) return;
    const read = readTags([...tags, ...typed]);
    if ("error" in read) { setError(read.error); return; }
    setError(""); setText(""); onChange(read.values);
  };
  return <section className={`${sp.card} p-4`} aria-labelledby="draft-tags" data-card="tags">
    <h2 id="draft-tags" className={cardTitle}>Tags</h2>
    {!readOnly ? <>
      <label className="sr-only" htmlFor="draft-tag-input">Add a tag</label>
      <input id="draft-tag-input" value={text} maxLength={TAG_MAX * 3} onChange={event => { setText(event.target.value); setError(""); }} onKeyDown={event => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); } }} aria-invalid={error ? "true" : undefined} placeholder="Add a tag" autoComplete="off" className={sp.field}/>
      {error ? <p role="alert" className={sp.error}>{error}</p> : <p className={sp.hint}>Press Enter to add a tag.</p>}
    </> : null}
    {tags.length ? <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0" aria-label="Tags on this draft">{tags.map(tag => <li key={tag} className="inline-flex items-center rounded-lg bg-[#e3e3e3] pl-2 text-xs font-medium">
      <span className="max-w-[180px] truncate">{tag}</span>
      {!readOnly ? <button type="button" onClick={() => onChange(tags.filter(item => item !== tag))} aria-label={`Remove tag ${tag}`} className={`inline-flex h-6 min-h-6 w-6 items-center justify-center rounded-lg hover:bg-[#d4d4d4] ${sp.ring} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-9`}><OrderIcon name="close" className="h-3 w-3"/></button> : <span className="w-2"/>}
    </li>)}</ul> : null}
  </section>;
}

// "Browse": the products that can be sold, with a search; the chosen ones are added as lines.
function ProductPicker({ catalog, room, onClose, onAdd }: { catalog: Catalog; room: number; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = catalog.filter(product => words.every(word => `${product.name} ${product.sku}`.toLowerCase().includes(word))).slice(0, 60);
  const toggle = (id: string) => setChosen(current => current.includes(id) ? current.filter(item => item !== id) : current.length >= room ? current : [...current, id]);
  return <SpDialog title="Add products" onClose={onClose}
    footer={<><span className="mr-auto self-center text-[13px] text-[#616161]">{plural(chosen.length, "product")} chosen</span><button type="button" onClick={onClose} className={sp.secondary}>Cancel</button><button type="button" onClick={() => onAdd(chosen)} disabled={!chosen.length} className={sp.primary}>Add</button></>}>
    <label className="sr-only" htmlFor="draft-product-search">Search products</label>
    <input id="draft-product-search" data-autofocus type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search products" autoComplete="off" className={`${sp.field} mt-0`}/>
    <ul className="m-0 mt-2 grid list-none gap-0.5 p-0" aria-label="Products" data-picker>
      {shown.map(product => <li key={product.id}>
        <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-[#f7f7f7] ${chosen.includes(product.id) ? "bg-[#f1f1f1]" : ""}`}>
          <input type="checkbox" checked={chosen.includes(product.id)} onChange={() => toggle(product.id)} className="m-0 h-4 min-h-0 w-4 shrink-0 accent-[#303030]"/>
          <LineThumb src={product.image} size={36}/>
          <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{product.name}</span><span className="block text-xs text-[#616161]">{product.sku}</span></span>
          <span className="whitespace-nowrap text-[13px] tabular-nums">{usd(product.prices[`${product.metal}|${product.carat}`] ?? 0)}</span>
        </label>
      </li>)}
      {!shown.length ? <li className="px-2 py-6 text-center text-[13px] text-[#616161]">No product matches.</li> : null}
    </ul>
    {room <= chosen.length ? <p className={sp.hint}>A draft can have up to {DRAFT_LINES_MAX} lines.</p> : null}
  </SpDialog>;
}

// "Create order": the money was already collected (the order is Paid and gets its invoice), or it is to be paid later.
function CreateDialog({ total, pieces, email, onClose, onCreate }: { total: number; pieces: number; email: string; onClose: () => void; onCreate: (paid: boolean) => Promise<void> }) {
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = () => { setBusy(true); setError(""); onCreate(paid).catch(problem => { setError(problem instanceof Error ? problem.message : "The order could not be created."); setBusy(false); }); };
  const option = (value: boolean, title: string, text: string) => <label className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 ${paid === value ? "border-[#303030] bg-[#f7f7f7]" : "border-[#e3e3e3]"}`}>
    <input type="radio" name="draft-paid" checked={paid === value} onChange={() => setPaid(value)} className="m-0 mt-0.5 h-4 min-h-0 w-4 shrink-0 accent-[#303030]"/>
    <span><span className="block text-sm font-medium">{title}</span><span className="block text-[13px] text-[#616161]">{text}</span></span>
  </label>;
  return <SpDialog title="Create order" onClose={onClose} busy={busy}
    footer={<><button type="button" onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" data-autofocus onClick={go} disabled={busy} className={sp.primary}>{busy ? "Creating…" : "Create order"}</button></>}>
    <p className="m-0 text-sm leading-6">An order for {plural(pieces, "item")} coming to <strong className="font-semibold">{usd(total)}</strong> is made for {email}. The pieces are taken from stock.</p>
    <div className="mt-3 grid gap-2" role="radiogroup" aria-label="Payment">
      {option(true, "Payment received", "Cash, bank transfer or card in the showroom. The order is Paid and its invoice is made.")}
      {option(false, "Payment pending", "Collect it later with Mark as paid on the order.")}
    </div>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
  </SpDialog>;
}

function ConfirmDialog({ title, confirm, danger = false, onClose, onConfirm, children }: { title: string; confirm: string; danger?: boolean; onClose: () => void; onConfirm: () => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = () => { setBusy(true); setError(""); onConfirm().catch(problem => { setError(problem instanceof Error ? problem.message : "That did not work. Try again."); setBusy(false); }); };
  return <SpDialog title={title} onClose={onClose} busy={busy}
    footer={<><button type="button" data-autofocus onClick={onClose} disabled={busy} className={sp.secondary}>Cancel</button><button type="button" onClick={go} disabled={busy} className={danger ? sp.danger : sp.primary}>{confirm}</button></>}>
    <p className="m-0 text-sm leading-6">{children}</p>
    {error ? <p role="alert" className={sp.error}>{error}</p> : null}
  </SpDialog>;
}
