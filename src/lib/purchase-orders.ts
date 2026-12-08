import type { Metal } from "@/data/products";

// Admin → Purchase orders: pieces ordered from a supplier, received into stock per product and metal. This file
// decides everything about a purchase order that needs no database: its fields and their limits, the totals and
// their rounding, what each status allows, marking as ordered, editing an ordered one, receiving and closing, and
// what Incoming is. The server (src/lib/purchase-order-store.ts), the screens and the tests all use it. Like
// src/lib/inventory.ts it has no runtime imports: callers hand it the currencies and the products it needs.
//
// Money is kept in whole hundredths of the purchase order's own currency (120050 is 1,200.50) and is never
// converted. A tax rate is kept in whole hundredths of a percent (1800 is 18%).
//
// Incoming, as Shopify uses it: pieces on an Ordered or Partially received purchase order that have not been
// accepted or rejected yet. It is computed from the purchase orders and never stored, like Committed.

export const PURCHASE_ORDER_KIND = "purchaseOrders";
export const SUPPLIER_KIND = "suppliers";
export const PURCHASE_ORDER_COUNTER_KEY = "purchase-order-counter";

export const PURCHASE_ORDER_STATUSES = ["Draft", "Ordered", "Partially received", "Received", "Closed"] as const;
export type PurchaseOrderStatus = typeof PURCHASE_ORDER_STATUSES[number];
// The statuses whose pieces still to come count as Incoming.
export const OPEN_PURCHASE_ORDER_STATUSES: readonly PurchaseOrderStatus[] = ["Ordered", "Partially received"];
export const isOpenPurchaseOrder = (status: unknown) => OPEN_PURCHASE_ORDER_STATUSES.includes(status as PurchaseOrderStatus);

export const PAYMENT_TERMS = ["None", "Payment in advance", "Cash on delivery", "Payment on receipt", "Net 7", "Net 15", "Net 30", "Net 45", "Net 60", "Net 90"] as const;
export type PaymentTerms = typeof PAYMENT_TERMS[number];

export const COST_ADJUSTMENT_TYPES = ["Shipping", "Customs duties", "Insurance", "Other fees", "Discount"] as const;
export type CostAdjustmentType = typeof COST_ADJUSTMENT_TYPES[number];
// The one adjustment that is taken off the total. Every other one is added.
export const DISCOUNT_ADJUSTMENT: CostAdjustmentType = "Discount";

export const DEFAULT_PURCHASE_CURRENCY = "USD";

export const PURCHASE_ORDER_LIMITS = {
  quantity: 100_000,
  money: 1_000_000_000,          // 10,000,000.00 in hundredths, for a cost per piece and for an adjustment
  taxRate: 10_000,               // 100% in hundredths of a percent
  total: 100_000_000_000_000,    // 1,000,000,000,000.00: far above any real order, and well inside safe integers
  lines: 200,
  adjustments: 20,
  tags: 20,
  tag: 40,
  referenceNumber: 255,
  noteToSupplier: 5_000,
  deliverTo: 500,
  carrier: 100,
  trackingNumber: 100,
  supplierSku: 100,
} as const;

export const SUPPLIER_LIMITS = {
  company: 100, contactName: 100, email: 254, phone: 30,
  address1: 255, address2: 255, city: 100, state: 100, postalCode: 20, country: 100,
} as const;

export type Supplier = {
  id: string;
  company: string;
  contactName?: string; email?: string; phone?: string;
  address1?: string; address2?: string; city?: string; state?: string; postalCode?: string; country?: string;
  createdAt: string; updatedAt: string;
};
export type SupplierInput = Omit<Supplier, "id" | "createdAt" | "updatedAt">;

export type PurchaseOrderLine = {
  id: string;
  productId: string; metal: Metal;
  productName: string; sku: string;       // kept as text, so the line still reads after the product is renamed or deleted
  supplierSku?: string;
  quantity: number;                       // whole, 1..100,000
  cost: number;                           // whole hundredths, per piece
  taxRate: number;                        // whole hundredths of a percent
  accepted: number; rejected: number;     // whole, 0 on a draft
};

export type CostAdjustment = { type: CostAdjustmentType; amount: number };

export type PurchaseOrderTimelineEntry = { at: string; actor: string; text: string };

export type PurchaseOrder = {
  id: string; number: number;
  status: PurchaseOrderStatus;
  supplierId?: string;
  lines: PurchaseOrderLine[];
  adjustments: CostAdjustment[];
  currency: string; terms: PaymentTerms;
  estimatedArrival?: string;
  referenceNumber?: string; noteToSupplier?: string;
  carrier?: string; trackingNumber?: string; deliverTo?: string;
  tags: string[];
  timeline: PurchaseOrderTimelineEntry[];
  createdAt: string; orderedAt?: string; updatedAt: string;
};

// What a request may set. Status, number, received quantities, dates and the timeline are the server's.
export type PurchaseOrderLineInput = { id?: string; productId: string; metal: string; supplierSku?: string; quantity: number; cost: number; taxRate: number };
export type PurchaseOrderInput = {
  supplierId?: string;
  lines: PurchaseOrderLineInput[];
  adjustments: Array<{ type: string; amount: number }>;
  currency: string; terms: string;
  estimatedArrival?: string; referenceNumber?: string; noteToSupplier?: string;
  carrier?: string; trackingNumber?: string; deliverTo?: string;
  tags: string[];
};

// A field and what is wrong with it, so a screen can show the message beside the field. Field names:
// "supplierId", "currency", "terms", "estimatedArrival", "referenceNumber", "noteToSupplier", "carrier",
// "trackingNumber", "deliverTo", "tags", "lines", "lines.<line id or index>.<quantity|cost|taxRate|supplierSku|metal>",
// "adjustments", "adjustments.<index>.<type|amount>", "total".
export type Problem = { field: string; message: string };

// What the checks need to know about a product.
export type ProductFacts = { id: string; name: string; sku: string; offered: readonly Metal[] };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const count = (value: number) => value.toLocaleString("en-US");
const plural = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
const lineKey = (productId: string, metal: string) => `${productId}::${metal}`;
// One line of text: no line breaks, tabs or other control characters.
const ONE_LINE_FORBIDDEN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
// Several lines: line breaks are allowed, other control characters are not.
const MANY_LINES_FORBIDDEN = /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/;
const length = (text: string) => [...text].length;

// ---- Numbers as text ----

// "1,200.50", "1200.5" or "1200" as whole hundredths. null for an empty box, NaN for anything that is not money
// with up to two decimals.
export function parseMoneyText(text: string): number | null {
  const plain = text.trim().replace(/,/g, "");
  if (!plain) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return Number.NaN;
  const [whole, fraction = ""] = plain.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
// 120050 as "1200.50", for a field the admin types into.
export function moneyInputText(hundredths: number): string {
  const sign = hundredths < 0 ? "-" : "";
  const value = Math.abs(hundredths);
  return `${sign}${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}
// A tax rate typed as "18" or "2.5" as whole hundredths of a percent.
export const parsePercentText = parseMoneyText;
export function percentText(hundredths: number): string {
  const text = moneyInputText(hundredths);
  return text.endsWith(".00") ? text.slice(0, -3) : text.endsWith("0") ? text.slice(0, -1) : text;
}
// An amount in the purchase order's own currency, never converted. INR is grouped the Indian way.
export function formatPurchaseMoney(hundredths: number, currency: string): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(hundredths / 100);
  } catch {
    return `${currency} ${moneyInputText(hundredths)}`;
  }
}

export const purchaseOrderNumberText = (number: number) => `#PO${number}`;

// The currencies a purchase order may be in: the store's list plus INR, which the storefront does not offer.
export function purchaseCurrencies(storeCurrencies: readonly string[]): string[] {
  return [...new Set([...storeCurrencies, "INR"])].sort();
}

// A real calendar date written YYYY-MM-DD.
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && year >= 2000 && year <= 2100;
}

// ---- Totals ----

// Integers throughout. A line can reach 10^14 hundredths and a tax product 10^18, past what a JavaScript number
// holds exactly, so the multiplication is done with BigInt.
export function lineSubtotal(line: Pick<PurchaseOrderLine, "quantity" | "cost">): number {
  return Number(BigInt(line.quantity) * BigInt(line.cost));
}
// The tax on a line, rounded to the hundredth, a half rounded up: 999.99 at 18% is 179.9982, so 180.00.
export function lineTax(line: Pick<PurchaseOrderLine, "quantity" | "cost" | "taxRate">): number {
  const product = BigInt(line.quantity) * BigInt(line.cost) * BigInt(line.taxRate);
  return Number((product + 5_000n) / 10_000n);
}
export const lineTotal = (line: Pick<PurchaseOrderLine, "quantity" | "cost" | "taxRate">) => lineSubtotal(line) + lineTax(line);

export type PurchaseOrderTotals = { items: number; subtotal: number; taxes: number; added: number; discounts: number; total: number };
export function purchaseOrderTotals(order: { lines: ReadonlyArray<Pick<PurchaseOrderLine, "quantity" | "cost" | "taxRate">>; adjustments: ReadonlyArray<{ type: string; amount: number }> }): PurchaseOrderTotals {
  let items = 0n, subtotal = 0n, taxes = 0n, added = 0n, discounts = 0n;
  for (const line of order.lines) {
    items += BigInt(line.quantity);
    subtotal += BigInt(lineSubtotal(line));
    taxes += BigInt(lineTax(line));
  }
  for (const adjustment of order.adjustments) {
    if (adjustment.type === DISCOUNT_ADJUSTMENT) discounts += BigInt(adjustment.amount);
    else added += BigInt(adjustment.amount);
  }
  const total = subtotal + taxes + added - discounts;
  return { items: Number(items), subtotal: Number(subtotal), taxes: Number(taxes), added: Number(added), discounts: Number(discounts), total: Number(total) };
}

// ---- Lines ----

export const lineRemaining = (line: Pick<PurchaseOrderLine, "quantity" | "accepted" | "rejected">) => Math.max(0, line.quantity - line.accepted - line.rejected);
export const lineAccounted = (line: Pick<PurchaseOrderLine, "accepted" | "rejected">) => line.accepted + line.rejected;
// "5 of 7": pieces accepted or rejected, of the pieces ordered.
export function receivedCount(order: Pick<PurchaseOrder, "lines">): { accounted: number; ordered: number } {
  return order.lines.reduce((sum, line) => ({ accounted: sum.accounted + lineAccounted(line), ordered: sum.ordered + line.quantity }), { accounted: 0, ordered: 0 });
}

// ---- What each status allows ----

export type PurchaseOrderAction = "edit" | "editLines" | "order" | "receive" | "close" | "delete" | "duplicate" | "print";
const allowed: Record<PurchaseOrderAction, readonly PurchaseOrderStatus[]> = {
  edit: ["Draft", "Ordered", "Partially received"],
  editLines: ["Draft", "Ordered", "Partially received"],
  order: ["Draft"],
  receive: ["Ordered", "Partially received"],
  close: ["Ordered", "Partially received"],
  delete: ["Draft"],
  duplicate: PURCHASE_ORDER_STATUSES,
  print: PURCHASE_ORDER_STATUSES,
};
export const canDo = (status: PurchaseOrderStatus, action: PurchaseOrderAction) => allowed[action].includes(status);

// Why an action is refused in a status, in words.
export function statusRefusal(order: Pick<PurchaseOrder, "number" | "status">, action: PurchaseOrderAction): string | null {
  if (canDo(order.status, action)) return null;
  const name = purchaseOrderNumberText(order.number);
  const state = order.status === "Draft" ? "is a draft" : order.status === "Ordered" ? "has been ordered" : order.status === "Partially received" ? "is partially received" : order.status === "Received" ? "has been received in full" : "is closed";
  const what: Record<PurchaseOrderAction, string> = {
    edit: "can no longer be changed", editLines: "can no longer be changed", order: "cannot be marked as ordered again",
    receive: "cannot be received", close: "cannot be closed", delete: "cannot be deleted. Only a draft can be deleted",
    duplicate: "cannot be duplicated", print: "cannot be printed",
  };
  return `${name} ${state} and ${what[action]}.`;
}

// ---- Reading a request ----

function text(value: unknown, field: string): { ok: true; value: string | undefined } | { ok: false; problem: Problem } {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  if (typeof value !== "string") return { ok: false, problem: { field, message: "This must be text." } };
  const trimmed = value.trim();
  return { ok: true, value: trimmed || undefined };
}

// A request body as a PurchaseOrderInput, or the first thing that is the wrong kind of value. Texts are trimmed and
// tags are kept once each, compared without case. The limits are checked by purchaseOrderProblems.
export function readPurchaseOrderInput(value: unknown): { ok: true; input: PurchaseOrderInput } | { ok: false; problem: Problem } {
  if (!isRecord(value)) return { ok: false, problem: { field: "", message: "Send the purchase order's details." } };
  const texts: Partial<Record<keyof PurchaseOrderInput, string | undefined>> = {};
  for (const field of ["supplierId", "currency", "terms", "estimatedArrival", "referenceNumber", "noteToSupplier", "carrier", "trackingNumber", "deliverTo"] as const) {
    const read = text(value[field], field);
    if (!read.ok) return read;
    texts[field] = read.value;
  }
  const lines: PurchaseOrderLineInput[] = [];
  if (value.lines !== undefined && !Array.isArray(value.lines)) return { ok: false, problem: { field: "lines", message: "The products must be a list." } };
  for (const [index, raw] of (Array.isArray(value.lines) ? value.lines : []).entries()) {
    if (!isRecord(raw)) return { ok: false, problem: { field: "lines", message: `Product line ${index + 1} could not be read.` } };
    const id = text(raw.id, `lines.${index}.id`); if (!id.ok) return id;
    const productId = text(raw.productId, `lines.${index}.productId`); if (!productId.ok) return productId;
    const metal = text(raw.metal, `lines.${index}.metal`); if (!metal.ok) return metal;
    const supplierSku = text(raw.supplierSku, `lines.${index}.supplierSku`); if (!supplierSku.ok) return supplierSku;
    const field = (name: string) => `lines.${id.value ?? index}.${name}`;
    for (const name of ["quantity", "cost", "taxRate"] as const) {
      if (typeof raw[name] !== "number" || !Number.isFinite(raw[name])) return { ok: false, problem: { field: field(name), message: name === "quantity" ? "Enter a quantity." : name === "cost" ? "Enter a cost per piece." : "Enter a tax rate, or 0." } };
    }
    if (!productId.value) return { ok: false, problem: { field: "lines", message: `Product line ${index + 1} has no product.` } };
    lines.push({ id: id.value, productId: productId.value, metal: metal.value ?? "", supplierSku: supplierSku.value, quantity: raw.quantity as number, cost: raw.cost as number, taxRate: raw.taxRate as number });
  }
  const adjustments: Array<{ type: string; amount: number }> = [];
  if (value.adjustments !== undefined && !Array.isArray(value.adjustments)) return { ok: false, problem: { field: "adjustments", message: "The cost adjustments must be a list." } };
  for (const [index, raw] of (Array.isArray(value.adjustments) ? value.adjustments : []).entries()) {
    if (!isRecord(raw) || typeof raw.type !== "string") return { ok: false, problem: { field: `adjustments.${index}.type`, message: "Choose what the adjustment is for." } };
    if (typeof raw.amount !== "number" || !Number.isFinite(raw.amount)) return { ok: false, problem: { field: `adjustments.${index}.amount`, message: "Enter an amount." } };
    adjustments.push({ type: raw.type, amount: raw.amount });
  }
  if (value.tags !== undefined && !Array.isArray(value.tags)) return { ok: false, problem: { field: "tags", message: "Tags must be a list." } };
  const tags: string[] = [];
  for (const raw of Array.isArray(value.tags) ? value.tags : []) {
    if (typeof raw !== "string") return { ok: false, problem: { field: "tags", message: "Each tag must be text." } };
    const tag = raw.trim();
    if (tag && !tags.some(kept => kept.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return {
    ok: true,
    input: {
      supplierId: texts.supplierId, currency: texts.currency ?? DEFAULT_PURCHASE_CURRENCY, terms: texts.terms ?? "None",
      estimatedArrival: texts.estimatedArrival, referenceNumber: texts.referenceNumber, noteToSupplier: texts.noteToSupplier,
      carrier: texts.carrier, trackingNumber: texts.trackingNumber, deliverTo: texts.deliverTo,
      lines, adjustments, tags,
    },
  };
}

// ---- The fields ----

function textProblem(field: string, label: string, value: string | undefined, limit: number, lines: "one" | "many"): Problem | null {
  if (value === undefined) return null;
  if ((lines === "one" ? ONE_LINE_FORBIDDEN : MANY_LINES_FORBIDDEN).test(value)) return { field, message: lines === "one" ? `${label} must be one line of plain text.` : `${label} must be plain text.` };
  if (length(value) > limit) return { field, message: `${label} can be up to ${count(limit)} characters.` };
  return null;
}

// Everything wrong with the fields of a purchase order, in the order the screen shows them. The checks that need
// the stored purchase order or the products (marking as ordered, editing an ordered one) are separate.
export function purchaseOrderProblems(input: PurchaseOrderInput, currencies: readonly string[]): Problem[] {
  const problems: Problem[] = [];
  const add = (problem: Problem | null) => { if (problem) problems.push(problem); };
  const limits = PURCHASE_ORDER_LIMITS;

  if (input.supplierId !== undefined && (ONE_LINE_FORBIDDEN.test(input.supplierId) || input.supplierId.length > 200)) add({ field: "supplierId", message: "Choose a supplier from the list." });

  if (input.lines.length > limits.lines) add({ field: "lines", message: `A purchase order can have up to ${count(limits.lines)} product lines.` });
  const seen = new Set<string>();
  input.lines.forEach((line, index) => {
    const field = (name: string) => `lines.${line.id ?? index}.${name}`;
    const key = lineKey(line.productId, line.metal);
    if (seen.has(key)) add({ field: field("metal"), message: `${line.metal || "This metal"} of this product is on the purchase order twice. Change the quantity of the first line instead.` });
    seen.add(key);
    if (!isWhole(line.quantity) || line.quantity < 1 || line.quantity > limits.quantity) add({ field: field("quantity"), message: `Enter a whole number of pieces from 1 to ${count(limits.quantity)}.` });
    if (!isWhole(line.cost) || line.cost < 0 || line.cost > limits.money) add({ field: field("cost"), message: `Enter a cost per piece from 0 to ${count(limits.money / 100)}, with up to two decimals.` });
    if (!isWhole(line.taxRate) || line.taxRate < 0 || line.taxRate > limits.taxRate) add({ field: field("taxRate"), message: "Enter a tax rate from 0 to 100%, with up to two decimals." });
    add(textProblem(field("supplierSku"), "The supplier SKU", line.supplierSku, limits.supplierSku, "one"));
  });

  if (input.adjustments.length > limits.adjustments) add({ field: "adjustments", message: `A purchase order can have up to ${count(limits.adjustments)} cost adjustments.` });
  input.adjustments.forEach((adjustment, index) => {
    if (!(COST_ADJUSTMENT_TYPES as readonly string[]).includes(adjustment.type)) add({ field: `adjustments.${index}.type`, message: `Choose one of: ${COST_ADJUSTMENT_TYPES.join(", ")}.` });
    if (!isWhole(adjustment.amount) || adjustment.amount < 0 || adjustment.amount > limits.money) add({ field: `adjustments.${index}.amount`, message: `Enter an amount from 0 to ${count(limits.money / 100)}, with up to two decimals.` });
  });

  if (!currencies.includes(input.currency)) add({ field: "currency", message: "Choose a currency from the list." });
  if (!(PAYMENT_TERMS as readonly string[]).includes(input.terms)) add({ field: "terms", message: `Choose payment terms from the list: ${PAYMENT_TERMS.join(", ")}.` });
  if (input.estimatedArrival !== undefined && !isRealDate(input.estimatedArrival)) add({ field: "estimatedArrival", message: "Enter the estimated arrival as a real date." });
  add(textProblem("referenceNumber", "The reference number", input.referenceNumber, limits.referenceNumber, "one"));
  add(textProblem("noteToSupplier", "The note to the supplier", input.noteToSupplier, limits.noteToSupplier, "many"));
  add(textProblem("carrier", "The shipping carrier", input.carrier, limits.carrier, "one"));
  add(textProblem("trackingNumber", "The tracking number", input.trackingNumber, limits.trackingNumber, "one"));
  add(textProblem("deliverTo", "Deliver to", input.deliverTo, limits.deliverTo, "many"));

  if (input.tags.length > limits.tags) add({ field: "tags", message: `A purchase order can have up to ${count(limits.tags)} tags.` });
  for (const tag of input.tags) {
    const problem = textProblem("tags", `The tag "${tag.slice(0, 20)}"`, tag, limits.tag, "one");
    if (problem) { add(problem); break; }
  }

  // Only when every number could be counted: a total from a bad number would say nothing useful.
  if (!problems.some(problem => /^(lines|adjustments)\./.test(problem.field))) {
    const { total } = purchaseOrderTotals(input);
    if (total < 0) add({ field: "total", message: "The discounts are more than the rest of the purchase order. The total cannot be below 0." });
    if (total > limits.total) add({ field: "total", message: "The total is too large. Split the purchase order." });
  }
  return problems;
}

// ---- Marking as ordered, and editing an ordered purchase order ----

// Why a draft cannot be marked as ordered, naming the line, or null when it can.
export function markOrderedProblem(order: Pick<PurchaseOrder, "supplierId" | "lines">, supplierExists: boolean, products: ReadonlyMap<string, ProductFacts>): Problem | null {
  if (!order.supplierId || !supplierExists) return { field: "supplierId", message: "Choose a supplier before marking the purchase order as ordered." };
  if (!order.lines.length) return { field: "lines", message: "Add at least one product before marking the purchase order as ordered." };
  for (const line of order.lines) {
    const product = products.get(line.productId);
    if (!product) return { field: `lines.${line.id}.metal`, message: `${line.productName} was deleted. Remove its line before marking the purchase order as ordered.` };
    if (!product.offered.includes(line.metal)) return { field: `lines.${line.id}.metal`, message: `${product.name} is no longer offered in ${line.metal}. Remove that line, or tick the metal on the product first.` };
  }
  return null;
}

export type IncomingChange = { productId: string; metal: Metal; incoming: number };

// The lines an edit leaves, with what was received kept from the stored lines, and the change it makes to Incoming.
// For a draft nothing is Incoming, so only the line rules apply. For an ordered purchase order every stored line
// keeps at least what was accepted or rejected, keeps its product and metal, and a new line must be in a metal its
// product offers.
export function applyLineEdit(stored: Pick<PurchaseOrder, "status" | "lines">, next: readonly PurchaseOrderLineInput[], products: ReadonlyMap<string, ProductFacts>, newId: () => string):
  { ok: true; lines: PurchaseOrderLine[]; incoming: IncomingChange[] } | { ok: false; problem: Problem } {
  const ordered = isOpenPurchaseOrder(stored.status);
  const byId = new Map(stored.lines.map(line => [line.id, line]));
  const kept = new Set<string>();
  const lines: PurchaseOrderLine[] = [];
  for (const [index, input] of next.entries()) {
    const before = input.id ? byId.get(input.id) : undefined;
    const field = (name: string) => `lines.${input.id ?? index}.${name}`;
    if (before) {
      kept.add(before.id);
      if (before.productId !== input.productId || before.metal !== input.metal) return { ok: false, problem: { field: field("metal"), message: `The product and metal of a line cannot be changed. Remove the line for ${before.productName} in ${before.metal} and add another.` } };
      if (input.quantity < lineAccounted(before)) return { ok: false, problem: { field: field("quantity"), message: `${before.productName} in ${before.metal}: ${plural(lineAccounted(before), "piece has", "pieces have")} already been accepted or rejected, so the quantity cannot be lower than ${count(lineAccounted(before))}.` } };
      const product = products.get(before.productId);
      lines.push({ ...before, supplierSku: input.supplierSku, quantity: input.quantity, cost: input.cost, taxRate: input.taxRate, productName: product?.name ?? before.productName, sku: product?.sku ?? before.sku });
      continue;
    }
    const product = products.get(input.productId);
    if (!product) return { ok: false, problem: { field: field("metal"), message: "That product no longer exists. Remove its line and choose another product." } };
    const metal = product.offered.find(name => name === input.metal);
    if (!metal) return { ok: false, problem: { field: field("metal"), message: `${product.name} is not offered in ${input.metal || "that metal"}. Choose one of: ${product.offered.join(", ") || "none"}.` } };
    lines.push({ id: newId(), productId: product.id, metal, productName: product.name, sku: product.sku, supplierSku: input.supplierSku, quantity: input.quantity, cost: input.cost, taxRate: input.taxRate, accepted: 0, rejected: 0 });
  }
  for (const before of stored.lines) {
    if (kept.has(before.id)) continue;
    if (lineAccounted(before) > 0) return { ok: false, problem: { field: "lines", message: `${before.productName} in ${before.metal} cannot be removed: ${plural(lineAccounted(before), "piece has", "pieces have")} already been accepted or rejected. Lower its quantity to ${count(lineAccounted(before))} instead.` } };
  }
  const incoming = ordered ? incomingChanges(stored.lines, lines) : [];
  return { ok: true, lines, incoming };
}

// What still to come changes by, per product and metal, between two sets of lines of an open purchase order.
export function incomingChanges(before: readonly PurchaseOrderLine[], after: readonly PurchaseOrderLine[]): IncomingChange[] {
  const changes = new Map<string, IncomingChange>();
  const add = (line: PurchaseOrderLine, sign: 1 | -1) => {
    const key = lineKey(line.productId, line.metal);
    const change = changes.get(key) ?? { productId: line.productId, metal: line.metal, incoming: 0 };
    change.incoming += sign * lineRemaining(line);
    changes.set(key, change);
  };
  before.forEach(line => add(line, -1));
  after.forEach(line => add(line, 1));
  return [...changes.values()].filter(change => change.incoming !== 0);
}

// ---- Receiving ----

export type ReceiveRequest = { lines: Array<{ lineId: string; accept: number; reject: number }> };
export type ReceivedLine = { line: PurchaseOrderLine; accept: number; reject: number };

// A receive as a list of lines, or what is wrong with it. Each line may get at most what it still has to come.
export function checkReceive(order: Pick<PurchaseOrder, "lines">, value: unknown): { ok: true; received: ReceivedLine[] } | { ok: false; problem: Problem } {
  const refuse = (field: string, message: string) => ({ ok: false as const, problem: { field, message } });
  if (!isRecord(value) || !Array.isArray(value.lines)) return refuse("lines", "Send the pieces accepted and rejected for each line.");
  const byId = new Map(order.lines.map(line => [line.id, line]));
  const seen = new Set<string>();
  const received: ReceivedLine[] = [];
  for (const raw of value.lines) {
    if (!isRecord(raw) || typeof raw.lineId !== "string") return refuse("lines", "Each received line must name a line of this purchase order.");
    const line = byId.get(raw.lineId);
    if (!line) return refuse("lines", "A received line is not on this purchase order. Reload the page and try again.");
    if (seen.has(line.id)) return refuse(`lines.${line.id}.accept`, `${line.productName} in ${line.metal} is in the receive twice.`);
    seen.add(line.id);
    const accept = raw.accept ?? 0;
    const reject = raw.reject ?? 0;
    if (!isWhole(accept) || accept < 0) return refuse(`lines.${line.id}.accept`, `${line.productName} in ${line.metal}: enter the pieces accepted as a whole number, 0 or more.`);
    if (!isWhole(reject) || reject < 0) return refuse(`lines.${line.id}.reject`, `${line.productName} in ${line.metal}: enter the pieces rejected as a whole number, 0 or more.`);
    if (accept + reject > lineRemaining(line)) return refuse(`lines.${line.id}.accept`, `${line.productName} in ${line.metal}: only ${plural(lineRemaining(line), "piece is", "pieces are")} still to come, so no more than that can be accepted and rejected together.`);
    if (accept + reject > 0) received.push({ line, accept, reject });
  }
  if (!received.length) return refuse("lines", "Enter the pieces accepted or rejected for at least one line.");
  return { ok: true, received };
}

// The status after a receive: Received once every piece is accepted or rejected.
export function statusAfterReceive(lines: ReadonlyArray<Pick<PurchaseOrderLine, "quantity" | "accepted" | "rejected">>): PurchaseOrderStatus {
  return lines.every(line => lineRemaining(line) === 0) ? "Received" : "Partially received";
}
// The status of an ordered purchase order after its lines are edited: lowering the last open line to what has
// arrived completes it, and nothing arrived yet keeps it Ordered.
export function statusAfterEdit(lines: ReadonlyArray<Pick<PurchaseOrderLine, "quantity" | "accepted" | "rejected">>): PurchaseOrderStatus {
  if (lines.length && lines.every(line => lineRemaining(line) === 0)) return "Received";
  return lines.some(line => lineAccounted(line) > 0) ? "Partially received" : "Ordered";
}

// "3 accepted, 1 rejected", for the history and the timeline.
export const receiveNote = (accept: number, reject: number) => `${count(accept)} accepted, ${count(reject)} rejected`;

// ---- Incoming ----

export type IncomingHold = { purchaseOrderId: string; number: number; status: PurchaseOrderStatus; supplierId?: string; quantity: number; estimatedArrival?: string };

// What the open purchase orders still have to come, by product id and metal.
export function incomingByProduct(orders: ReadonlyArray<Pick<PurchaseOrder, "status" | "lines">>): Map<string, Partial<Record<Metal, number>>> {
  const incoming = new Map<string, Partial<Record<Metal, number>>>();
  for (const order of orders) {
    if (!isOpenPurchaseOrder(order.status)) continue;
    for (const line of order.lines) {
      const remaining = lineRemaining(line);
      if (!remaining) continue;
      const metals = incoming.get(line.productId) ?? {};
      metals[line.metal] = (metals[line.metal] ?? 0) + remaining;
      incoming.set(line.productId, metals);
    }
  }
  return incoming;
}

// The open purchase orders that hold Incoming, by `${productId}::${metal}`, newest number first.
export function incomingHolds(orders: ReadonlyArray<Pick<PurchaseOrder, "id" | "number" | "status" | "supplierId" | "estimatedArrival" | "lines">>): Map<string, IncomingHold[]> {
  const holds = new Map<string, IncomingHold[]>();
  for (const order of [...orders].sort((a, b) => b.number - a.number)) {
    if (!isOpenPurchaseOrder(order.status)) continue;
    for (const line of order.lines) {
      const remaining = lineRemaining(line);
      if (!remaining) continue;
      const key = lineKey(line.productId, line.metal);
      holds.set(key, [...(holds.get(key) ?? []), { purchaseOrderId: order.id, number: order.number, status: order.status, supplierId: order.supplierId, quantity: remaining, estimatedArrival: order.estimatedArrival }]);
    }
  }
  return holds;
}

// ---- Duplicating ----

// A new draft with the same supplier, lines, costs, terms, currency, deliver to and tags. Nothing received, and no
// dates, reference number, carrier, tracking number or timeline.
export function duplicateInput(order: PurchaseOrder): PurchaseOrderInput {
  return {
    supplierId: order.supplierId, currency: order.currency, terms: order.terms, deliverTo: order.deliverTo, tags: [...order.tags],
    lines: order.lines.map(line => ({ productId: line.productId, metal: line.metal, supplierSku: line.supplierSku, quantity: line.quantity, cost: line.cost, taxRate: line.taxRate })),
    adjustments: order.adjustments.map(adjustment => ({ ...adjustment })),
  };
}

// ---- Suppliers ----

const SUPPLIER_FIELDS = ["company", "contactName", "email", "phone", "address1", "address2", "city", "state", "postalCode", "country"] as const;
const SUPPLIER_LABELS: Record<typeof SUPPLIER_FIELDS[number], string> = {
  company: "Company", contactName: "Contact name", email: "Email", phone: "Phone", address1: "Address", address2: "Apartment, suite, etc.",
  city: "City", state: "State", postalCode: "PIN or postal code", country: "Country",
};
export const sameCompany = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A supplier from a request, or the first field that is wrong with it. `others` are the other saved suppliers, for
// the rule that no two have the same company.
export function checkSupplier(value: unknown, others: ReadonlyArray<Pick<Supplier, "company">>): { ok: true; supplier: SupplierInput } | { ok: false; problem: Problem } {
  if (!isRecord(value)) return { ok: false, problem: { field: "company", message: "Send the supplier's details." } };
  const supplier: Partial<SupplierInput> = {};
  for (const field of SUPPLIER_FIELDS) {
    const read = text(value[field], field);
    if (!read.ok) return read;
    const problem = textProblem(field, SUPPLIER_LABELS[field], read.value, SUPPLIER_LIMITS[field], "one");
    if (problem) return { ok: false, problem };
    if (read.value !== undefined) supplier[field] = read.value;
  }
  if (!supplier.company) return { ok: false, problem: { field: "company", message: "Enter the supplier's company name." } };
  if (supplier.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplier.email)) return { ok: false, problem: { field: "email", message: "Enter an email address such as name@example.com." } };
  if (supplier.phone && !/^\+?[\d\s()-]{6,}$/.test(supplier.phone)) return { ok: false, problem: { field: "phone", message: "Enter a phone number using digits, spaces, brackets, dashes and a leading +." } };
  if (others.some(other => sameCompany(other.company, supplier.company!))) return { ok: false, problem: { field: "company", message: `A supplier called "${supplier.company}" already exists. Choose it from the list instead.` } };
  return { ok: true, supplier: supplier as SupplierInput };
}

// The supplier's address as lines, for the purchase order and its printable page.
export function supplierAddressLines(supplier: Partial<Supplier>): string[] {
  const cityLine = [supplier.city, supplier.state, supplier.postalCode].filter(Boolean).join(", ");
  return [supplier.address1, supplier.address2, cityLine, supplier.country].filter((line): line is string => Boolean(line));
}
