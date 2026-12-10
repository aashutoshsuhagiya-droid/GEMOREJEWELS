"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { DiscountEditorData } from "@/lib/discount-admin";
import type { DiscountRow } from "@/lib/discount-store";
import {
  DISCOUNT_KIND_NAMES, DISCOUNT_TYPE_INFO, checkDiscount, collectionRefKey, combinationsSentence, combiningCountText, discountDetails,
  discountStatus, randomDiscountCode,
  type CollectionRef, type Discount, type DiscountErrors, type DiscountField, type DiscountItems, type DiscountKind, type DiscountType,
} from "@/lib/discounts";
import { useAdminToast } from "../toast";
import { useLeaveGuard } from "../purchase-orders/purchase-ui";
import {
  CheckRow, FieldError, Icon, RadioRow, Section, Segmented, Sheet, StatusPill, StepperField, TYPE_ICONS, cardClass, dangerButton,
  fieldClass, hintClass, iconButton, labelClass, linkButton, primaryButton, quietButton, touch, useMounted,
} from "./discount-ui";
import { ItemPicker, type PickerItem } from "./item-picker";

// One discount: /admin/discounts/new?type=… and /admin/discounts/<id>. Laid out like Shopify's Create discount page,
// in the admin's colours. Every rule is in src/lib/discounts.ts: the page checks the fields with checkDiscount as they
// are typed, and the server checks them again (src/lib/discount-store.ts).

type ItemsKind = DiscountItems["kind"];
type Draft = {
  method: "code" | "automatic"; code: string; title: string;
  valueKind: "percentage" | "fixed"; valueText: string; oncePerOrder: boolean;
  appliesKind: ItemsKind; appliesProducts: string[]; appliesCollections: string[];
  buysRequirement: "quantity" | "amount"; buysQuantity: string; buysAmount: string; buysKind: ItemsKind; buysProducts: string[]; buysCollections: string[];
  getsQuantity: string; getsKind: ItemsKind; getsProducts: string[]; getsCollections: string[];
  getsValueKind: "percentage" | "amount-off-each" | "free"; getsPercent: string; getsAmount: string; maxUsesOn: boolean; maxUses: string;
  eligibilityKind: "all" | "segments" | "customers"; segments: string[]; customerIds: string[];
  minimumKind: "none" | "amount" | "quantity"; minimumAmount: string; minimumQuantity: string;
  limitTotal: boolean; usageLimit: string; oncePerCustomer: boolean;
  combines: Discount["combinesWith"];
  starts: string; hasEnd: boolean; ends: string;
  tags: string[];
};

// ── Dates: the page shows the browser's time; the record keeps UTC ──

const pad = (value: number) => String(value).padStart(2, "0");
const toLocal = (iso: string) => { const date = new Date(iso); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`; };
// A datetime-local value has no zone: it is read as the browser's local time.
const fromLocal = (local: string) => { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return ""; const time = new Date(local).getTime(); return Number.isFinite(time) ? new Date(time).toISOString() : ""; };
const nowToTheMinute = () => { const date = new Date(); date.setSeconds(0, 0); return toLocal(date.toISOString()); };
// "GMT+5:30" for the moment a field holds, so a change of summer time shows on the dates it affects.
function offsetLabel(local: string) {
  const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ? new Date(local) : new Date();
  const minutes = -time.getTimezoneOffset();
  const sign = minutes < 0 ? "-" : "+";
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `GMT${sign}${hours}${rest ? `:${pad(rest)}` : ""}`;
}
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(new Date(iso).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });

// ── The draft and the record ──

const numberText = (value: number | undefined) => value === undefined ? "" : String(value);
const itemsParts = (items: DiscountItems | undefined, fallback: ItemsKind) => ({
  kind: items?.kind ?? fallback,
  products: items?.kind === "products" ? items.productIds : [],
  collections: items?.kind === "collections" ? items.collections.map(collectionRefKey) : [],
});

function draftFrom(discount: DiscountRow | null): Draft {
  const applies = itemsParts(discount?.appliesTo, "collections");
  const buys = itemsParts(discount?.buys?.items, "products");
  const gets = itemsParts(discount?.gets?.items, "products");
  const value = discount?.value;
  const getsValue = discount?.gets?.value;
  return {
    method: discount?.method ?? "code", code: discount?.code ?? "", title: discount?.title ?? "",
    valueKind: value?.kind ?? "percentage", valueText: value ? numberText(value.kind === "percentage" ? value.percent : value.amount) : "", oncePerOrder: value?.kind === "fixed" ? value.oncePerOrder : false,
    appliesKind: applies.kind, appliesProducts: applies.products, appliesCollections: applies.collections,
    buysRequirement: discount?.buys?.requirement ?? "quantity",
    buysQuantity: discount?.buys?.requirement === "quantity" ? numberText(discount.buys.quantity) : "",
    buysAmount: discount?.buys?.requirement === "amount" ? numberText(discount.buys.amount) : "",
    buysKind: buys.kind, buysProducts: buys.products, buysCollections: buys.collections,
    getsQuantity: numberText(discount?.gets?.quantity), getsKind: gets.kind, getsProducts: gets.products, getsCollections: gets.collections,
    getsValueKind: getsValue?.kind ?? "percentage",
    getsPercent: getsValue?.kind === "percentage" ? numberText(getsValue.percent) : "",
    getsAmount: getsValue?.kind === "amount-off-each" ? numberText(getsValue.amount) : "",
    maxUsesOn: (discount?.gets?.maxUsesPerOrder ?? null) !== null, maxUses: numberText(discount?.gets?.maxUsesPerOrder ?? undefined),
    eligibilityKind: discount?.eligibility.kind ?? "all",
    segments: discount?.eligibility.kind === "segments" ? discount.eligibility.tags : [],
    customerIds: discount?.eligibility.kind === "customers" ? discount.eligibility.customerIds : [],
    minimumKind: discount?.minimum.kind ?? "none",
    minimumAmount: discount?.minimum.kind === "amount" ? numberText(discount.minimum.amount) : "",
    minimumQuantity: discount?.minimum.kind === "quantity" ? numberText(discount.minimum.quantity) : "",
    limitTotal: (discount?.usageLimit ?? null) !== null, usageLimit: numberText(discount?.usageLimit ?? undefined), oncePerCustomer: discount?.oncePerCustomer ?? false,
    combines: discount?.combinesWith ?? { product: false, order: false, shipping: false },
    starts: discount ? toLocal(discount.startsAt) : nowToTheMinute(), hasEnd: Boolean(discount?.endsAt), ends: discount?.endsAt ? toLocal(discount.endsAt) : "",
    tags: discount?.tags ?? [],
  };
}

// What is typed, read as numbers. Something that is not a number stays NaN, so the check refuses it at its field.
const num = (text: string) => text.trim() === "" ? Number.NaN : Number(text.trim().replace(/,/g, ""));

function inputFrom(draft: Draft, type: DiscountType, refs: Map<string, CollectionRef>): Record<string, unknown> {
  const items = (kind: ItemsKind, products: string[], collections: string[]): DiscountItems => kind === "products"
    ? { kind: "products", productIds: products }
    : { kind: "collections", collections: collections.flatMap(key => refs.get(key) ? [refs.get(key)!] : []) };
  const value = draft.valueKind === "percentage" ? { kind: "percentage", percent: num(draft.valueText) } : { kind: "fixed", amount: num(draft.valueText), oncePerOrder: draft.oncePerOrder };
  return {
    type, method: draft.method, code: draft.code, title: draft.title,
    ...(type === "amount-off-products" || type === "amount-off-order" ? { value } : {}),
    ...(type === "amount-off-products" ? { appliesTo: items(draft.appliesKind, draft.appliesProducts, draft.appliesCollections) } : {}),
    ...(type === "buy-x-get-y" ? {
      buys: draft.buysRequirement === "quantity"
        ? { requirement: "quantity", quantity: num(draft.buysQuantity), items: items(draft.buysKind, draft.buysProducts, draft.buysCollections) }
        : { requirement: "amount", amount: num(draft.buysAmount), items: items(draft.buysKind, draft.buysProducts, draft.buysCollections) },
      gets: {
        quantity: num(draft.getsQuantity), items: items(draft.getsKind, draft.getsProducts, draft.getsCollections),
        maxUsesPerOrder: draft.maxUsesOn ? num(draft.maxUses) : null,
        value: draft.getsValueKind === "percentage" ? { kind: "percentage", percent: num(draft.getsPercent) } : draft.getsValueKind === "amount-off-each" ? { kind: "amount-off-each", amount: num(draft.getsAmount) } : { kind: "free" },
      },
    } : {}),
    eligibility: draft.eligibilityKind === "segments" ? { kind: "segments", tags: draft.segments } : draft.eligibilityKind === "customers" ? { kind: "customers", customerIds: draft.customerIds } : { kind: "all" },
    minimum: type === "buy-x-get-y" || draft.minimumKind === "none" ? { kind: "none" } : draft.minimumKind === "amount" ? { kind: "amount", amount: num(draft.minimumAmount) } : { kind: "quantity", quantity: num(draft.minimumQuantity) },
    usageLimit: draft.method === "code" && draft.limitTotal ? num(draft.usageLimit) : null,
    oncePerCustomer: draft.method === "code" && draft.oncePerCustomer,
    combinesWith: draft.combines,
    startsAt: fromLocal(draft.starts) || "not a date",
    endsAt: draft.hasEnd ? (fromLocal(draft.ends) || "not a date") : null,
    tags: draft.tags,
  };
}

// The summary column reads what is typed even before it is complete: a value that is not a number yet is left out.
function previewFrom(input: Record<string, unknown>, stored: DiscountRow | null): Discount {
  const valid = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;
  const raw = input as Record<string, never>;
  const value = raw.value as { kind: string; percent?: number; amount?: number; oncePerOrder?: boolean } | undefined;
  const buys = raw.buys as { requirement: string; quantity?: number; amount?: number; items: DiscountItems } | undefined;
  const gets = raw.gets as { quantity: number; items: DiscountItems; maxUsesPerOrder: number | null; value: { kind: string; percent?: number; amount?: number } } | undefined;
  const minimum = raw.minimum as Discount["minimum"];
  const usageLimit = raw.usageLimit as number | null;
  const startsAt = Number.isFinite(Date.parse(raw.startsAt)) ? raw.startsAt as string : new Date().toISOString();
  const endsAt = typeof raw.endsAt === "string" && Number.isFinite(Date.parse(raw.endsAt)) ? raw.endsAt as string : null;
  return {
    id: stored?.id ?? "new", type: raw.type, method: raw.method, code: (raw.code as string).trim().toUpperCase(), title: (raw.title as string).trim(),
    ...(value && valid(value.kind === "percentage" ? value.percent : value.amount) ? { value: value as Discount["value"] } : {}),
    ...(raw.appliesTo ? { appliesTo: raw.appliesTo as DiscountItems } : {}),
    ...(buys && valid(buys.requirement === "quantity" ? buys.quantity : buys.amount) && gets && valid(gets.quantity) && (gets.value.kind === "free" || valid(gets.value.kind === "percentage" ? gets.value.percent : gets.value.amount))
      ? { buys: buys as Discount["buys"], gets: { ...gets, maxUsesPerOrder: valid(gets.maxUsesPerOrder) ? gets.maxUsesPerOrder : null } as Discount["gets"] } : {}),
    eligibility: raw.eligibility, minimum: minimum.kind === "none" || valid(minimum.kind === "amount" ? minimum.amount : minimum.quantity) ? minimum : { kind: "none" },
    usageLimit: valid(usageLimit) ? usageLimit : null, oncePerCustomer: raw.oncePerCustomer, combinesWith: raw.combinesWith,
    startsAt, endsAt: endsAt && Date.parse(endsAt) > Date.parse(startsAt) ? endsAt : null, tags: raw.tags,
    used: stored?.used ?? 0, createdAt: stored?.createdAt ?? "", editedAt: stored?.editedAt ?? "", baseCurrency: "USD",
  };
}

// ── The page ──

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "error"; message: string };

export function DiscountEditor({ data }: { data: DiscountEditorData }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const type = data.type;
  const kind = DISCOUNT_TYPE_INFO[type].kind;
  const [stored, setStored] = useState<DiscountRow | null>(data.discount);
  const [saved, setSaved] = useState<Draft>(() => draftFrom(data.discount));
  const [draft, setDraft] = useState<Draft>(saved);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<DiscountErrors>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [confirming, setConfirming] = useState<null | "discard" | "delete">(null);
  const [combinationsOpen, setCombinationsOpen] = useState(false);
  const leaving = useRef(false);
  const ids = useId();

  const refs = useMemo(() => new Map(data.collections.map(collection => [collection.key, collection.ref])), [data.collections]);
  const productIds = useMemo(() => new Set(data.products.map(product => product.id)), [data.products]);
  const customerIds = useMemo(() => new Set(data.customers.map(customer => customer.id)), [data.customers]);
  const productItems: PickerItem[] = useMemo(() => data.products.map(product => ({ key: product.id, title: product.name, sub: `${product.sku} · $${product.price.toLocaleString("en-US")}`, image: product.image, badge: product.status === "active" ? undefined : product.status === "draft" ? "Draft" : "Archived" })), [data.products]);
  const collectionItems: PickerItem[] = useMemo(() => data.collections.map(collection => ({ key: collection.key, title: collection.title, sub: `${collection.count} ${collection.count === 1 ? "product" : "products"}${collection.builtIn ? " · built-in page" : ""}`, image: collection.image })), [data.collections]);
  const customerItems: PickerItem[] = useMemo(() => data.customers.map(customer => ({ key: customer.id, title: customer.name, sub: `${customer.email}${customer.tags.length ? ` · ${customer.tags.join(", ")}` : ""}` })), [data.customers]);

  const input = useMemo(() => inputFrom(draft, type, refs), [draft, type, refs]);
  const check = useMemo(() => {
    const { status: _status, ...record } = stored ?? ({} as DiscountRow);
    return checkDiscount(input, {
      id: stored?.id ?? "new", stored: stored ? record as Discount : undefined, now: new Date().toISOString(),
      takenCodes: new Set(data.takenCodes), productExists: id => productIds.has(id), collectionExists: ref => refs.has(collectionRefKey(ref)), customerExists: id => customerIds.has(id),
    });
  }, [input, stored, data.takenCodes, productIds, refs, customerIds]);
  const errors: DiscountErrors = attempted ? { ...(check.errors ?? {}), ...serverErrors } : {};
  const errorId = (field: DiscountField) => `${ids}-${field}-error`;
  const invalid = (field: DiscountField) => errors[field] ? { "aria-invalid": true, "aria-describedby": errorId(field) } as const : {};
  const preview = useMemo(() => previewFrom(input, stored), [input, stored]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const isNew = stored === null;
  const typedSomething = isNew && dirty;
  useLeaveGuard(dirty, "Leave this discount? Your changes have not been saved.");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setDraft(current => ({ ...current, [key]: value })); setServerErrors(current => Object.keys(current).length ? {} : current); };

  // The save bar sits under the admin's fixed top bar, whatever its height.
  const [barTop, setBarTop] = useState(56);
  useEffect(() => {
    const measure = () => setBarTop(document.querySelector<HTMLElement>(".admin-root header")?.getBoundingClientRect().height ?? 56);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const save = useCallback(async () => {
    if (saveState.kind === "saving") return;
    setAttempted(true);
    setServerErrors({});
    if (check.errors) {
      const first = Object.keys(check.errors)[0];
      setSaveState({ kind: "error", message: `${Object.keys(check.errors).length === 1 ? "1 field needs" : `${Object.keys(check.errors).length} fields need`} attention.` });
      window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.scrollIntoView({ behavior: "instant", block: "center" }));
      return;
    }
    setSaveState({ kind: "saving" });
    const response = await fetch(stored ? `/api/admin/discounts/${encodeURIComponent(stored.id)}` : "/api/admin/discounts", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stored ? { action: "save", value: input, seenEditedAt: stored.editedAt } : { value: input }),
    }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { discount?: DiscountRow; error?: string; errors?: DiscountErrors } | null;
    if (!response || !response.ok || !answer?.discount) {
      const message = answer?.error ?? "The discount could not be saved. Check your connection and try again.";
      if (answer?.errors) setServerErrors(answer.errors);
      setSaveState({ kind: "error", message });
      notify(message, "error");
      return;
    }
    const next = answer.discount;
    notify(`${next.method === "code" ? next.code : next.title} saved.`);
    setSaveState({ kind: "idle" });
    setAttempted(false);
    if (!stored) { leaving.current = true; setSaved(draft); router.replace(`/admin/discounts/${encodeURIComponent(next.id)}`); router.refresh(); return; }
    const nextDraft = draftFrom(next);
    setStored(next); setSaved(nextDraft); setDraft(nextDraft);
  }, [saveState.kind, check.errors, stored, input, notify, router, draft]);

  // Ctrl/⌘+S saves.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void saveRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function act(action: "activate" | "deactivate" | "delete") {
    if (!stored) return;
    const response = await fetch(`/api/admin/discounts/${encodeURIComponent(stored.id)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, seenEditedAt: stored.editedAt }) }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { discount?: DiscountRow; deleted?: boolean; error?: string } | null;
    if (!response?.ok || !answer) { notify(answer?.error ?? "That did not work. Check your connection and try again.", "error"); return; }
    const label = stored.method === "code" ? stored.code : stored.title;
    if (action === "delete") { leaving.current = true; notify(`${label} deleted.`); router.push("/admin/discounts"); router.refresh(); return; }
    if (answer.discount) { const nextDraft = draftFrom(answer.discount); setStored(answer.discount); setSaved(nextDraft); setDraft(nextDraft); }
    notify(action === "activate" ? `${label} is active.` : `${label} is deactivated.`);
  }

  function discard() {
    setConfirming(null);
    if (isNew) { leaving.current = true; setSaved(draft); router.push("/admin/discounts"); return; }
    setDraft(saved); setAttempted(false); setServerErrors({}); setSaveState({ kind: "idle" });
  }

  const status = stored ? discountStatus(stored, Date.now()) : null;
  const heading = isNew ? "Create discount" : stored.method === "code" ? stored.code : stored.title;
  const showBar = isNew || dirty || saveState.kind !== "idle";
  const barText = saveState.kind === "saving" ? "Saving…" : saveState.kind === "error" ? saveState.message : isNew ? "Unsaved discount" : "Unsaved changes";
  const welcomeCode = stored && data.welcomeDiscountId === stored.id;

  const itemsField = (prefix: "applies" | "buys" | "gets", label: string, field: DiscountField) => {
    const kindKey = `${prefix}Kind` as const;
    const productsKey = `${prefix}Products` as const;
    const collectionsKey = `${prefix}Collections` as const;
    const itemsKind = draft[kindKey];
    return <div className="min-w-0" data-field={field}>
      <label htmlFor={`${ids}-${prefix}-kind`} className={labelClass}>{label}</label>
      <select id={`${ids}-${prefix}-kind`} value={itemsKind} onChange={event => set(kindKey, event.target.value as ItemsKind)} className={fieldClass}>
        <option value="collections">Specific collections</option>
        <option value="products">Specific products</option>
      </select>
      {itemsKind === "products"
        ? <ItemPicker id={`${ids}-${prefix}-products`} noun={{ one: "product", many: "products" }} items={productItems} chosen={draft[productsKey]} onChange={keys => set(productsKey, keys)} error={errors[field]} errorId={errorId(field)}/>
        : <ItemPicker id={`${ids}-${prefix}-collections`} noun={{ one: "collection", many: "collections" }} items={collectionItems} chosen={draft[collectionsKey]} onChange={keys => set(collectionsKey, keys)} error={errors[field]} errorId={errorId(field)}/>}
      <FieldError id={errorId(field)} message={errors[field]}/>
    </div>;
  };

  const kindName = (other: DiscountKind) => ({ product: "Product discounts", order: "Order discounts", shipping: "Shipping discounts" })[other];

  // The dates are the browser's (its time zone), so the page is drawn in the browser only.
  const mounted = useMounted();
  if (!mounted) return <div className="mx-auto max-w-[1360px] pb-16"><p role="status" className="m-0 text-sm text-[#6d6a66]">Loading the discount…</p></div>;

  return <div className="mx-auto max-w-[1360px] pb-16">
    {showBar ? <div role="region" aria-label="Save" style={{ top: barTop }} className="sticky z-30 -mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1f2b22] bg-[#1f2b22] px-4 py-2 text-white shadow-md lg:-mx-6 lg:px-6 xl:-mx-8 xl:px-8">
      <p role="status" aria-live="polite" className="m-0 min-w-0 text-sm font-medium">{barText}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => { if (isNew && !typedSomething) { discard(); return; } setConfirming("discard"); }} disabled={saveState.kind === "saving"} className={`inline-flex min-h-9 items-center rounded-full border border-white/40 px-4 text-sm font-medium text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50 ${touch}`}>Discard</button>
        <button type="button" onClick={() => void save()} disabled={saveState.kind === "saving"} className={`inline-flex min-h-9 items-center rounded-full bg-white px-4 text-sm font-semibold text-[#1f2b22] hover:bg-[#f1f0ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60 ${touch}`}>{saveState.kind === "saving" ? "Saving…" : "Save"}</button>
      </div>
    </div> : null}

    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-[#4a4a4a]">
      <Link href="/admin/discounts" aria-label="Back to Discounts" className={`${iconButton} border border-[#e3e0dc] bg-white`}><Icon name="back" className="h-4 w-4"/></Link>
      <Icon name={TYPE_ICONS[type]} className="h-4 w-4"/>
      <Link href="/admin/discounts" className={`inline-flex min-h-8 items-center rounded px-1 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339] ${touch}`}>Discounts</Link>
    </nav>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="m-0 min-w-0 break-words font-[family-name:inherit] text-[26px] font-semibold leading-tight tracking-normal text-[#1f2b22] sm:text-[30px]">{heading}</h1>
        {status ? <StatusPill status={status}/> : null}
      </div>
      {stored ? <button type="button" className={quietButton} disabled={dirty} title={dirty ? "Save or discard your changes first." : undefined} onClick={() => void act(status === "active" ? "deactivate" : "activate")}>{status === "active" ? "Deactivate" : "Activate"}</button> : null}
    </div>

    <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,350px)]">
      <div className="grid min-w-0 content-start gap-6">
        <Section id={`${ids}-method`} title={DISCOUNT_TYPE_INFO[type].name}>
          <span className={labelClass}>Method</span>
          <div className="mt-1"><Segmented label="Method" value={draft.method} disabled={!isNew} onChange={value => set("method", value)} options={[{ value: "code", label: "Discount code" }, { value: "automatic", label: "Automatic discount" }]}/></div>
          {!isNew ? <span className={hintClass}>The method can&apos;t change after the first save.</span> : null}
          {draft.method === "code" ? <div className="mt-4" data-field="code">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor={`${ids}-code`} className={labelClass}>Discount code</label>
              <button type="button" className={linkButton} onClick={() => {
                let code = "";
                do { code = randomDiscountCode(crypto.getRandomValues(new Uint8Array(12))); } while (data.takenCodes.includes(code));
                set("code", code);
              }}>Generate random code</button>
            </div>
            <input id={`${ids}-code`} value={draft.code} onChange={event => set("code", event.target.value.toUpperCase())} autoComplete="off" autoCapitalize="characters" spellCheck={false} className={`${fieldClass} font-mono tracking-wide`} {...invalid("code")}/>
            <FieldError id={errorId("code")} message={errors.code}/>
            <span className={hintClass}>Customers enter this code in their bag.</span>
          </div> : <div className="mt-4" data-field="title">
            <label htmlFor={`${ids}-title`} className={labelClass}>Title</label>
            <input id={`${ids}-title`} value={draft.title} onChange={event => set("title", event.target.value)} autoComplete="off" maxLength={200} className={fieldClass} {...invalid("title")}/>
            <FieldError id={errorId("title")} message={errors.title}/>
            <span className={hintClass}>Customers will see this in their bag and at checkout.</span>
          </div>}
          {type === "free-shipping" ? <p className="mt-4 rounded-[10px] bg-[#faf6ef] p-3 text-sm text-[#4a4a4a]">Removes the shipping charge at checkout. Shipping is free on every order today, so this saves nothing until shipping is charged.</p> : null}
        </Section>

        {type === "amount-off-products" || type === "amount-off-order" ? <Section id={`${ids}-value`} title="Discount value">
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,220px)]" data-field="value">
            <div className="min-w-0">
              <label htmlFor={`${ids}-value-kind`} className="sr-only">Discount value type</label>
              <select id={`${ids}-value-kind`} value={draft.valueKind} onChange={event => set("valueKind", event.target.value as Draft["valueKind"])} className={`${fieldClass} mt-0 sm:mt-1`}>
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed amount</option>
              </select>
            </div>
            <StepperField id={`${ids}-value-amount`} label={draft.valueKind === "percentage" ? "Percentage" : "Amount"} srLabel value={draft.valueText} onChange={value => set("valueText", value)} decimal step={draft.valueKind === "percentage" ? 1 : 10}
              suffix={draft.valueKind === "percentage" ? "%" : undefined} prefix={draft.valueKind === "fixed" ? "$" : undefined} invalid={Boolean(errors.value)} describedBy={errors.value ? errorId("value") : undefined}/>
          </div>
          <FieldError id={errorId("value")} message={errors.value}/>
          {type === "amount-off-products" && draft.valueKind === "fixed" ? <div className="mt-3"><CheckRow checked={draft.oncePerOrder} onChange={value => set("oncePerOrder", value)} label="Only apply discount once per order" hint="If not selected, the amount is taken off each eligible item."/></div> : null}
          {type === "amount-off-products" ? <div className="mt-4">{itemsField("applies", "Applies to", "appliesTo")}</div> : null}
        </Section> : null}

        {type === "buy-x-get-y" ? <Section id={`${ids}-value`} title="Discount value">
          <h3 className="m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]">Customer buys</h3>
          <div className="mt-2 grid gap-1" data-field={draft.buysRequirement === "quantity" ? "buysQuantity" : "buysAmount"}>
            <RadioRow name={`${ids}-buys`} checked={draft.buysRequirement === "quantity"} onChange={() => set("buysRequirement", "quantity")} label="Minimum quantity of items"/>
            <RadioRow name={`${ids}-buys`} checked={draft.buysRequirement === "amount"} onChange={() => set("buysRequirement", "amount")} label="Minimum purchase amount"/>
          </div>
          <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
            <div className="min-w-0">
              {draft.buysRequirement === "quantity"
                ? <StepperField id={`${ids}-buys-quantity`} label="Quantity" value={draft.buysQuantity} onChange={value => set("buysQuantity", value)} invalid={Boolean(errors.buysQuantity)} describedBy={errors.buysQuantity ? errorId("buysQuantity") : undefined}/>
                : <StepperField id={`${ids}-buys-amount`} label="Amount" value={draft.buysAmount} onChange={value => set("buysAmount", value)} prefix="$" decimal step={10} invalid={Boolean(errors.buysAmount)} describedBy={errors.buysAmount ? errorId("buysAmount") : undefined}/>}
              <FieldError id={errorId("buysQuantity")} message={errors.buysQuantity}/>
              <FieldError id={errorId("buysAmount")} message={errors.buysAmount}/>
            </div>
            {itemsField("buys", "Any items from", "buysItems")}
          </div>
          <hr className="my-5 border-[#eeeae5]"/>
          <h3 className="m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]">Customer gets</h3>
          <p className={hintClass}>Customers must add the quantity of items specified below to their cart.</p>
          <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
            <div className="min-w-0" data-field="getsQuantity">
              <StepperField id={`${ids}-gets-quantity`} label="Quantity" value={draft.getsQuantity} onChange={value => set("getsQuantity", value)} invalid={Boolean(errors.getsQuantity)} describedBy={errors.getsQuantity ? errorId("getsQuantity") : undefined}/>
              <FieldError id={errorId("getsQuantity")} message={errors.getsQuantity}/>
            </div>
            {itemsField("gets", "Any items from", "getsItems")}
          </div>
          <h4 className="m-0 mt-5 font-[family-name:inherit] text-[13px] font-semibold tracking-normal text-[#303030]">At a discounted value</h4>
          <div className="mt-2 grid gap-1" data-field="getsValue">
            <RadioRow name={`${ids}-gets-value`} checked={draft.getsValueKind === "percentage"} onChange={() => set("getsValueKind", "percentage")} label="Percentage">
              <StepperField id={`${ids}-gets-percent`} label="Percentage" srLabel value={draft.getsPercent} onChange={value => set("getsPercent", value)} suffix="%" decimal invalid={Boolean(errors.getsValue)} describedBy={errors.getsValue ? errorId("getsValue") : undefined}/>
            </RadioRow>
            <RadioRow name={`${ids}-gets-value`} checked={draft.getsValueKind === "amount-off-each"} onChange={() => set("getsValueKind", "amount-off-each")} label="Amount off each">
              <StepperField id={`${ids}-gets-amount`} label="Amount off each" srLabel value={draft.getsAmount} onChange={value => set("getsAmount", value)} prefix="$" decimal step={10} invalid={Boolean(errors.getsValue)} describedBy={errors.getsValue ? errorId("getsValue") : undefined}/>
            </RadioRow>
            <RadioRow name={`${ids}-gets-value`} checked={draft.getsValueKind === "free"} onChange={() => set("getsValueKind", "free")} label="Free"/>
            <FieldError id={errorId("getsValue")} message={errors.getsValue}/>
          </div>
          <hr className="my-5 border-[#eeeae5]"/>
          <div data-field="maxUsesPerOrder">
            <CheckRow checked={draft.maxUsesOn} onChange={value => set("maxUsesOn", value)} label="Set a maximum number of uses per order">
              <StepperField id={`${ids}-max-uses`} label="Maximum uses per order" srLabel value={draft.maxUses} onChange={value => set("maxUses", value)} invalid={Boolean(errors.maxUsesPerOrder)} describedBy={errors.maxUsesPerOrder ? errorId("maxUsesPerOrder") : undefined}/>
            </CheckRow>
            <FieldError id={errorId("maxUsesPerOrder")} message={errors.maxUsesPerOrder}/>
          </div>
        </Section> : null}

        <Section id={`${ids}-eligibility`} title="Eligibility">
          <div data-field="eligibility">
            <label htmlFor={`${ids}-eligibility-kind`} className="sr-only">Who can use this discount</label>
            <select id={`${ids}-eligibility-kind`} value={draft.eligibilityKind} onChange={event => set("eligibilityKind", event.target.value as Draft["eligibilityKind"])} className={`${fieldClass} mt-0`}>
              <option value="all">All customers</option>
              <option value="segments">Specific customer segments</option>
              <option value="customers">Specific customers</option>
            </select>
            {draft.eligibilityKind === "segments" ? <div className="mt-3">
              <span className={labelClass}>Customer segments (customer tags)</span>
              {data.customerTags.length ? <div role="group" aria-label="Customer segments" className="mt-2 flex flex-wrap gap-2">{data.customerTags.map(tag => {
                const on = draft.segments.some(segment => segment.toLowerCase() === tag.toLowerCase());
                return <button type="button" key={tag} aria-pressed={on} onClick={() => set("segments", on ? draft.segments.filter(segment => segment.toLowerCase() !== tag.toLowerCase()) : [...draft.segments, tag])}
                  className={`inline-flex min-h-8 items-center rounded-full border px-3 text-sm ${touch} ${on ? "border-[#236339] bg-[#e3f1e7] text-[#1d5c33]" : "border-[#d4d0cc] bg-white text-[#303030] hover:bg-[#f7f6f4]"}`}>{tag}</button>;
              })}</div> : <p className={hintClass}>No customer has a tag yet. Add tags in Admin → Customers.</p>}
            </div> : null}
            {draft.eligibilityKind === "customers" ? <ItemPicker id={`${ids}-customers`} noun={{ one: "customer", many: "customers" }} items={customerItems} chosen={draft.customerIds} onChange={keys => set("customerIds", keys)} withImages={false} error={errors.eligibility} errorId={errorId("eligibility")}/> : null}
            <FieldError id={errorId("eligibility")} message={errors.eligibility}/>
            {draft.eligibilityKind !== "all" ? <span className={hintClass}>Checked against the email used at checkout.</span> : null}
          </div>
        </Section>

        {type !== "buy-x-get-y" ? <Section id={`${ids}-minimum`} title="Minimum purchase requirements">
          <div className="grid gap-1" data-field="minimum">
            <RadioRow name={`${ids}-minimum`} checked={draft.minimumKind === "none"} onChange={() => set("minimumKind", "none")} label="No minimum requirements"/>
            <RadioRow name={`${ids}-minimum`} checked={draft.minimumKind === "amount"} onChange={() => set("minimumKind", "amount")} label="Minimum purchase amount ($)">
              <StepperField id={`${ids}-minimum-amount`} label="Minimum purchase amount" srLabel value={draft.minimumAmount} onChange={value => set("minimumAmount", value)} prefix="$" decimal step={10} invalid={Boolean(errors.minimum)} describedBy={errors.minimum ? errorId("minimum") : undefined}/>
              {type === "amount-off-products" ? <span className={hintClass}>Applies only to selected {draft.appliesKind}.</span> : null}
            </RadioRow>
            <RadioRow name={`${ids}-minimum`} checked={draft.minimumKind === "quantity"} onChange={() => set("minimumKind", "quantity")} label="Minimum quantity of items">
              <StepperField id={`${ids}-minimum-quantity`} label="Minimum quantity of items" srLabel value={draft.minimumQuantity} onChange={value => set("minimumQuantity", value)} invalid={Boolean(errors.minimum)} describedBy={errors.minimum ? errorId("minimum") : undefined}/>
              {type === "amount-off-products" ? <span className={hintClass}>Applies only to selected {draft.appliesKind}.</span> : null}
            </RadioRow>
            <FieldError id={errorId("minimum")} message={errors.minimum}/>
          </div>
        </Section> : null}

        {draft.method === "code" ? <Section id={`${ids}-uses`} title="Maximum discount uses">
          <div className="grid gap-2" data-field="usageLimit">
            <CheckRow checked={draft.limitTotal} onChange={value => set("limitTotal", value)} label="Limit number of times this discount can be used in total">
              <StepperField id={`${ids}-usage-limit`} label="Total usage limit" srLabel value={draft.usageLimit} onChange={value => set("usageLimit", value)} invalid={Boolean(errors.usageLimit)} describedBy={errors.usageLimit ? errorId("usageLimit") : undefined}/>
            </CheckRow>
            <FieldError id={errorId("usageLimit")} message={errors.usageLimit}/>
            <CheckRow checked={draft.oncePerCustomer} onChange={value => set("oncePerCustomer", value)} label="Limit to one use per customer" hint="Tracked by the email used at checkout."/>
          </div>
        </Section> : null}

        <Section id={`${ids}-combinations`} title="Combinations" action={<button type="button" className={iconButton} aria-expanded={combinationsOpen} aria-controls={`${ids}-combinations-body`} aria-label="Edit combinations" onClick={() => setCombinationsOpen(open => !open)}><Icon name="plus-circle" className="h-5 w-5"/></button>}>
          <div id={`${ids}-combinations-body`}>
            {combinationsOpen ? <div className="grid gap-3">
              <p className="m-0 text-sm text-[#303030]">This {DISCOUNT_KIND_NAMES[kind].toLowerCase()} can be combined with:</p>
              {(["product", "order", "shipping"] as const).map(other => <CheckRow key={other} checked={draft.combines[other]} onChange={value => set("combines", { ...draft.combines, [other]: value })}
                label={kindName(other)} hint={combiningCountText(kind, other, data.others, stored?.id ?? "")}/>)}
            </div> : <p className="m-0 text-sm text-[#303030]">{combinationsSentence(draft.combines)}</p>}
          </div>
        </Section>

        <Section id={`${ids}-schedule`} title="Schedule">
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <div className="min-w-0 w-full sm:w-auto sm:flex-1 sm:max-w-[340px]" data-field="startsAt">
              <label htmlFor={`${ids}-starts`} className={labelClass}>Start date</label>
              <DateField id={`${ids}-starts`} value={draft.starts} onChange={value => set("starts", value)} invalid={Boolean(errors.startsAt)} describedBy={errors.startsAt ? errorId("startsAt") : undefined}/>
              <FieldError id={errorId("startsAt")} message={errors.startsAt}/>
            </div>
            {draft.hasEnd ? <div className="min-w-0 w-full sm:w-auto sm:flex-1 sm:max-w-[340px]" data-field="endsAt">
              <label htmlFor={`${ids}-ends`} className={labelClass}>End date</label>
              <div className="flex items-center gap-1">
                <DateField id={`${ids}-ends`} value={draft.ends} onChange={value => set("ends", value)} invalid={Boolean(errors.endsAt)} describedBy={errors.endsAt ? errorId("endsAt") : undefined}/>
                <button type="button" className={`${iconButton} mt-1`} aria-label="Remove the end date" onClick={() => setDraft(current => ({ ...current, hasEnd: false, ends: "" }))}><Icon name="close" className="h-4 w-4"/></button>
              </div>
              <FieldError id={errorId("endsAt")} message={errors.endsAt}/>
            </div> : <button type="button" className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#efedea] px-4 text-sm font-medium text-[#303030] hover:bg-[#e6e3df] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] ${touch}`} onClick={() => setDraft(current => {
              const start = Date.parse(fromLocal(current.starts)) || Date.now();
              return { ...current, hasEnd: true, ends: current.ends || toLocal(new Date(start + 7 * 24 * 60 * 60 * 1000).toISOString()) };
            })}><Icon name="plus" className="h-4 w-4"/>Set end date</button>}
          </div>
        </Section>

        {stored ? <div className="pt-2"><button type="button" className={dangerButton} onClick={() => setConfirming("delete")}><Icon name="trash" className="h-4 w-4"/>Delete discount</button></div> : null}
      </div>

      <aside aria-label="Summary" className={`${cardClass} h-fit divide-y divide-[#eeeae5] p-0 sm:p-0 lg:sticky`} style={{ top: barTop + (showBar ? 64 : 16) }}>
        <SummaryPart>
          {preview.method === "code"
            ? <><p className={`m-0 break-words text-[15px] font-semibold text-[#1f2b22] ${preview.code ? "font-mono" : ""}`}>{preview.code || "No discount code yet"}</p><p className="m-0 text-sm text-[#6d6a66]">Code</p></>
            : <><p className="m-0 break-words text-[15px] font-semibold text-[#1f2b22]">{preview.title || "No title yet"}</p><p className="m-0 text-sm text-[#6d6a66]">Automatic</p></>}
        </SummaryPart>
        <SummaryPart title="Type">
          <p className="m-0 text-sm text-[#303030]">{DISCOUNT_TYPE_INFO[type].name}</p>
          <p className="m-0 mt-1 flex items-center gap-1.5 text-sm text-[#303030]"><Icon name={TYPE_ICONS[type]} className="h-4 w-4"/>{DISCOUNT_KIND_NAMES[kind]}</p>
        </SummaryPart>
        <SummaryPart title="Details">
          <ul className="m-0 list-disc space-y-1 pl-5 text-sm text-[#303030]">{discountDetails(preview, new Date().toISOString(), shortDate).map(line => <li key={line}>{line}</li>)}</ul>
          {stored ? <p className="m-0 mt-3 text-xs text-[#6d6a66]">Used {stored.usageLimit === null ? stored.used : `${stored.used} of ${stored.usageLimit}`} {stored.used === 1 ? "time" : "times"}</p> : null}
        </SummaryPart>
        <SummaryPart title="Tags">
          <TagsField id={`${ids}-tags`} tags={draft.tags} onChange={tags => set("tags", tags)} error={errors.tags} errorId={errorId("tags")}/>
          <span className={hintClass}>Only you see these. Search the list by them.</span>
        </SummaryPart>
      </aside>
    </div>

    {confirming === "discard" ? <Sheet title={isNew ? "Discard this discount?" : "Discard all unsaved changes?"} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={quietButton} onClick={() => setConfirming(null)}>Keep editing</button>
      <button type="button" className={dangerButton} data-autofocus onClick={discard}>Discard</button>
    </>}><p className="px-5 pb-4 text-sm text-[#4a4a4a]">{isNew ? "What you typed is not saved." : "The fields go back to how they were last saved."}</p></Sheet> : null}
    {confirming === "delete" && stored ? <Sheet title={`Delete ${stored.method === "code" ? stored.code : stored.title}?`} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={quietButton} onClick={() => setConfirming(null)}>Cancel</button>
      <button type="button" className={dangerButton} data-autofocus onClick={() => { setConfirming(null); void act("delete"); }}>Delete discount</button>
    </>}>
      <div className="px-5 pb-4 text-sm text-[#4a4a4a]">
        <p className="m-0">Orders that used it keep their discount. Shoppers can&apos;t use it any more.</p>
        {welcomeCode ? <p className="m-0 mt-2 font-medium text-[#7a5a12]">The welcome offer popup stops showing until another code is chosen.</p> : null}
      </div>
    </Sheet> : null}
  </div>;
}

function SummaryPart({ title, children }: { title?: string; children: ReactNode }) {
  return <div className="px-4 py-4 sm:px-5">{title ? <h2 className="m-0 mb-2 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#1f2b22]">{title}</h2> : null}{children}</div>;
}

// A start or end: the browser's date and time picker, with its offset from UTC written inside, as Shopify's.
function DateField({ id, value, onChange, invalid, describedBy }: { id: string; value: string; onChange: (value: string) => void; invalid?: boolean; describedBy?: string }) {
  return <div className={`mt-1 flex min-h-10 min-w-0 flex-1 items-center rounded-[10px] border bg-white pl-3 pr-2 focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20 ${invalid ? "border-[#b42318]" : "border-[#cfcac4]"} ${touch}`}>
    <input id={id} type="datetime-local" value={value} onChange={event => onChange(event.target.value)} aria-invalid={invalid || undefined} aria-describedby={describedBy} className="min-h-9 w-full min-w-0 flex-1 bg-transparent text-base text-[#232323] outline-none lg:text-sm"/>
    <span className="ml-2 whitespace-nowrap text-sm text-[#6d6a66]">{offsetLabel(value)}</span>
  </div>;
}

// The admin's own labels: what is typed becomes a chip on Enter or a comma.
function TagsField({ id, tags, onChange, error, errorId }: { id: string; tags: string[]; onChange: (tags: string[]) => void; error?: string; errorId: string }) {
  const [typed, setTyped] = useState("");
  const add = (raw: string) => {
    const tag = raw.replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (tag && !tags.some(item => item.toLowerCase() === tag.toLowerCase())) onChange([...tags, tag]);
    setTyped("");
  };
  return <div className="min-w-0" data-field="tags">
    <label htmlFor={id} className="sr-only">Add tags</label>
    <input id={id} value={typed} placeholder="Add tags" autoComplete="off" onChange={event => { const value = event.target.value; if (value.endsWith(",")) add(value); else setTyped(value); }}
      onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(typed); } }} onBlur={() => { if (typed.trim()) add(typed); }}
      aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className={`${fieldClass} mt-0`}/>
    {tags.length ? <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Tags">{tags.map(tag => <li key={tag} className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[#efedea] pl-2.5 text-[13px] text-[#303030]">
      <span className="min-w-0 break-words">{tag}</span>
      <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => onChange(tags.filter(item => item !== tag))} className={`${iconButton} h-7 min-h-7 w-7`}><Icon name="close" className="h-3.5 w-3.5"/></button>
    </li>)}</ul> : null}
    <FieldError id={errorId} message={error}/>
  </div>;
}
