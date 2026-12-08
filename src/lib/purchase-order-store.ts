import "server-only";

import type Database from "better-sqlite3";
import type { AdminProduct, RecordStatus } from "@/shared/admin-types";
import { currencyOptions } from "@/lib/currency";
import { changeStock, offeredMetals } from "@/lib/inventory-store";
import {
  PURCHASE_ORDER_COUNTER_KEY, PURCHASE_ORDER_KIND, SUPPLIER_KIND,
  applyLineEdit, checkReceive, checkSupplier, duplicateInput, isOpenPurchaseOrder, lineRemaining, markOrderedProblem,
  purchaseCurrencies, purchaseOrderNumberText, purchaseOrderProblems, purchaseOrderTotals, readPurchaseOrderInput, receiveNote,
  receivedCount, statusAfterEdit, statusAfterReceive, statusRefusal,
  type IncomingChange, type PaymentTerms, type ProductFacts, type PurchaseOrder, type PurchaseOrderAction, type PurchaseOrderInput,
  type PurchaseOrderLine, type PurchaseOrderStatus, type PurchaseOrderTotals, type Supplier,
} from "@/lib/purchase-orders";

// The server side of Admin → Purchase orders. Suppliers and purchase orders are entity_store rows of kinds the
// generic admin route does not list (src/app/api/admin/[resource]/route.ts), so they change only through the
// functions here. The number counter is a meta_store key. "Reset demo data" empties both tables, so it clears them.
//
// Every write runs in one immediate transaction and reads the stored records inside it. Every change to Incoming or
// Available goes through changeStock (src/lib/inventory-store.ts), after the purchase order is written, because
// changeStock reads the "Incoming after" back from the purchase orders.

type Sqlite = Database.Database;

export const PURCHASE_CURRENCIES = purchaseCurrencies(currencyOptions.map(option => option.code));

const readAll = <T>(db: Sqlite, kind: string) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(kind) as Array<{ json: string }>).map(row => JSON.parse(row.json) as T);
const readOne = <T>(db: Sqlite, kind: string, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(kind, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as T : undefined; };
const write = <T extends { id: string; updatedAt: string }>(db: Sqlite, kind: string, value: T) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(kind, value.id, JSON.stringify(value), value.updatedAt);
const erase = (db: Sqlite, kind: string, id: string) => db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(kind, id);
// Strictly later than the stored time, so two saves within one millisecond still tell a stale tab apart.
const later = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
const plural = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString("en-US")} ${value === 1 ? one : many}`;

// ---- Products ----

type ProductInfo = ProductFacts & { slug: string; image: string; status: RecordStatus };
function productInfo(db: Sqlite): Map<string, ProductInfo> {
  return new Map(readAll<AdminProduct>(db, "products").map(product => [product.id, {
    id: product.id, name: product.name, sku: product.sku, slug: product.slug, status: product.status,
    image: product.images?.find(image => image.isPrimary)?.src ?? product.images?.[0]?.src ?? "",
    offered: offeredMetals(product),
  }]));
}

// Why a product cannot be deleted, or null. Pieces still to come would be received into a product that no longer
// exists, and changeStock skips a product it cannot find.
export function productDeleteProblem(db: Sqlite, productId: string): string | null {
  const holding = readAll<PurchaseOrder>(db, PURCHASE_ORDER_KIND)
    .filter(order => isOpenPurchaseOrder(order.status) && order.lines.some(line => line.productId === productId && lineRemaining(line) > 0))
    .sort((a, b) => a.number - b.number);
  if (!holding.length) return null;
  const product = readOne<AdminProduct>(db, "products", productId);
  const names = holding.map(order => purchaseOrderNumberText(order.number)).join(", ");
  return `${product?.name ?? "This product"} cannot be deleted while pieces are still to come on ${names}. Receive or close ${holding.length === 1 ? "that purchase order" : "those purchase orders"} first.`;
}

// ---- Suppliers ----

export type SupplierRow = Supplier & { purchaseOrders: number };
export type Refusal = { status: 400 | 404 | 409; error: string; field?: string };

export function listSuppliers(db: Sqlite): SupplierRow[] {
  const orders = readAll<PurchaseOrder>(db, PURCHASE_ORDER_KIND);
  return readAll<Supplier>(db, SUPPLIER_KIND)
    .map(supplier => ({ ...supplier, purchaseOrders: orders.filter(order => order.supplierId === supplier.id).length }))
    .sort((a, b) => a.company.localeCompare(b.company, "en", { sensitivity: "base" }));
}

// Creates a supplier (no id) or changes one. A change shows on every purchase order that names the supplier.
export function saveSupplier(db: Sqlite, id: string | undefined, value: unknown): { status: 200; supplier: SupplierRow } | Refusal {
  return db.transaction((): { status: 200; supplier: SupplierRow } | Refusal => {
    const stored = id ? readOne<Supplier>(db, SUPPLIER_KIND, id) : undefined;
    if (id && !stored) return { status: 404, error: "That supplier no longer exists. Reload the page." };
    const others = readAll<Supplier>(db, SUPPLIER_KIND).filter(supplier => supplier.id !== id);
    const check = checkSupplier(value, others);
    if (!check.ok) return { status: 400, error: check.problem.message, field: check.problem.field };
    const now = later(stored?.updatedAt);
    const supplier: Supplier = { id: stored?.id ?? `supplier-${crypto.randomUUID()}`, ...check.supplier, createdAt: stored?.createdAt ?? now, updatedAt: now };
    write(db, SUPPLIER_KIND, supplier);
    return { status: 200, supplier: listSuppliers(db).find(row => row.id === supplier.id)! };
  }).immediate();
}

// A supplier named by any purchase order is kept, so no purchase order loses its supplier.
export function deleteSupplier(db: Sqlite, id: string): { status: 200 } | Refusal {
  return db.transaction((): { status: 200 } | Refusal => {
    const supplier = readOne<Supplier>(db, SUPPLIER_KIND, id);
    if (!supplier) return { status: 404, error: "That supplier no longer exists. Reload the page." };
    const naming = readAll<PurchaseOrder>(db, PURCHASE_ORDER_KIND).filter(order => order.supplierId === id).sort((a, b) => a.number - b.number);
    if (naming.length) {
      const first = naming.slice(0, 3).map(order => purchaseOrderNumberText(order.number)).join(", ");
      return { status: 400, error: `${supplier.company} cannot be deleted: ${plural(naming.length, "purchase order names", "purchase orders name")} it (${first}${naming.length > 3 ? " and more" : ""}).` };
    }
    erase(db, SUPPLIER_KIND, id);
    return { status: 200 };
  }).immediate();
}

// ---- Reading purchase orders ----

export type PurchaseOrderLineView = PurchaseOrderLine & { exists: boolean; offered: boolean; image: string; slug: string; productStatus: RecordStatus | null; remaining: number };
export type PurchaseOrderView = Omit<PurchaseOrder, "lines"> & {
  numberText: string; supplier: Supplier | null; totals: PurchaseOrderTotals; received: { accounted: number; ordered: number };
  lines: PurchaseOrderLineView[];
};
export type PurchaseOrderListRow = {
  id: string; number: number; numberText: string; status: PurchaseOrderStatus; supplier: string; supplierId: string | null;
  received: { accounted: number; ordered: number }; total: number; currency: string; estimatedArrival: string | null;
  referenceNumber: string; tags: string[]; products: string; createdAt: string;
};

function view(db: Sqlite, order: PurchaseOrder, products = productInfo(db)): PurchaseOrderView {
  const supplier = order.supplierId ? readOne<Supplier>(db, SUPPLIER_KIND, order.supplierId) ?? null : null;
  return {
    ...order, numberText: purchaseOrderNumberText(order.number), supplier, totals: purchaseOrderTotals(order), received: receivedCount(order),
    lines: order.lines.map(line => {
      const product = products.get(line.productId);
      return { ...line, exists: Boolean(product), offered: Boolean(product?.offered.includes(line.metal)), image: product?.image ?? "", slug: product?.slug ?? "", productStatus: product?.status ?? null, remaining: lineRemaining(line) };
    }),
  };
}

export function getPurchaseOrder(db: Sqlite, id: string): PurchaseOrderView | undefined {
  const order = readOne<PurchaseOrder>(db, PURCHASE_ORDER_KIND, id);
  return order ? view(db, order) : undefined;
}

// The list, newest number first, and the Deliver to a new purchase order starts with: the newest one's.
export function listPurchaseOrders(db: Sqlite): { rows: PurchaseOrderListRow[]; deliverTo: string } {
  const suppliers = new Map(readAll<Supplier>(db, SUPPLIER_KIND).map(supplier => [supplier.id, supplier.company]));
  const orders = readAll<PurchaseOrder>(db, PURCHASE_ORDER_KIND).sort((a, b) => b.number - a.number);
  return {
    deliverTo: orders.find(order => order.deliverTo)?.deliverTo ?? "",
    rows: orders.map(order => ({
      id: order.id, number: order.number, numberText: purchaseOrderNumberText(order.number), status: order.status,
      supplier: (order.supplierId && suppliers.get(order.supplierId)) || "", supplierId: order.supplierId ?? null,
      received: receivedCount(order), total: purchaseOrderTotals(order).total, currency: order.currency,
      estimatedArrival: order.estimatedArrival ?? null, referenceNumber: order.referenceNumber ?? "", tags: order.tags,
      products: order.lines.map(line => `${line.productName} ${line.sku} ${line.metal}`).join(" "), createdAt: order.createdAt,
    })),
  };
}

// ---- Writing purchase orders ----

export type PurchaseOrderOutcome = { status: 200; order: PurchaseOrderView } | (Refusal & { order?: PurchaseOrderView });

// A refusal inside a transaction is thrown, so the transaction rolls back: "Mark as ordered" saves the editor's
// changes first, and a refusal after that must leave nothing changed.
class Refused extends Error {
  constructor(readonly refusal: Refusal & { order?: PurchaseOrderView }) { super(refusal.error); }
}
const refuse = (error: string, field?: string, status: 400 | 404 | 409 = 400, order?: PurchaseOrderView): never => { throw new Refused({ status, error, field, order }); };
function run<T>(db: Sqlite, work: () => T): T | (Refusal & { order?: PurchaseOrderView }) {
  try {
    return db.transaction(work).immediate();
  } catch (error) {
    if (error instanceof Refused) return error.refusal;
    throw error;
  }
}

function nextNumber(db: Sqlite): number {
  const row = db.prepare("SELECT json FROM meta_store WHERE key=?").get(PURCHASE_ORDER_COUNTER_KEY) as { json: string } | undefined;
  const last = row ? Number((JSON.parse(row.json) as { last?: unknown }).last) || 0 : 0;
  const next = last + 1;
  db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(PURCHASE_ORDER_COUNTER_KEY, JSON.stringify({ last: next }), new Date().toISOString());
  return next;
}

// The fields of a request, checked. Lines are checked by applyLineEdit, which needs the stored lines.
function readInput(db: Sqlite, value: unknown): PurchaseOrderInput {
  const read = readPurchaseOrderInput(value);
  if (!read.ok) return refuse(read.problem.message, read.problem.field);
  const problem = purchaseOrderProblems(read.input, PURCHASE_CURRENCIES)[0];
  if (problem) return refuse(problem.message, problem.field);
  if (read.input.supplierId && !readOne<Supplier>(db, SUPPLIER_KIND, read.input.supplierId)) return refuse("That supplier no longer exists. Choose another one.", "supplierId");
  return read.input;
}

const details = (input: PurchaseOrderInput) => ({
  supplierId: input.supplierId, adjustments: input.adjustments as PurchaseOrder["adjustments"], currency: input.currency, terms: input.terms as PaymentTerms,
  estimatedArrival: input.estimatedArrival, referenceNumber: input.referenceNumber, noteToSupplier: input.noteToSupplier,
  carrier: input.carrier, trackingNumber: input.trackingNumber, deliverTo: input.deliverTo, tags: input.tags,
});

const newLineId = () => `line-${crypto.randomUUID()}`;

function insertDraft(db: Sqlite, value: unknown, actor: string, timelineText: string): PurchaseOrderView {
  const input = readInput(db, value);
  const products = productInfo(db);
  const edit = applyLineEdit({ status: "Draft", lines: [] }, input.lines, products, newLineId);
  if (!edit.ok) return refuse(edit.problem.message, edit.problem.field);
  const now = later();
  const order: PurchaseOrder = { id: `po-${crypto.randomUUID()}`, number: nextNumber(db), status: "Draft", lines: edit.lines, ...details(input), timeline: [{ at: now, actor, text: timelineText }], createdAt: now, updatedAt: now };
  write(db, PURCHASE_ORDER_KIND, order);
  return view(db, order, products);
}

// A new draft. Its number comes from the counter, in the same transaction, and is never used again.
export function createPurchaseOrder(db: Sqlite, value: unknown, actor: string): PurchaseOrderOutcome {
  return run(db, () => ({ status: 200 as const, order: insertDraft(db, value, actor, "Created as a draft.") }));
}

// What an edit of an ordered purchase order changed, for its timeline.
function describeEdit(before: PurchaseOrder, after: PurchaseOrder, supplierName: (id?: string) => string): string {
  const parts: string[] = [];
  if (before.supplierId !== after.supplierId) parts.push(`supplier changed to ${supplierName(after.supplierId)}`);
  const previous = new Map(before.lines.map(line => [line.id, line]));
  for (const line of after.lines) {
    const old = previous.get(line.id);
    if (!old) parts.push(`added ${line.productName} in ${line.metal} (${line.quantity})`);
    else if (old.quantity !== line.quantity) parts.push(`${line.productName} in ${line.metal} quantity ${old.quantity} → ${line.quantity}`);
  }
  for (const line of before.lines) if (!after.lines.some(next => next.id === line.id)) parts.push(`removed ${line.productName} in ${line.metal}`);
  const costs = (order: PurchaseOrder) => JSON.stringify([order.lines.map(line => [line.id, line.cost, line.taxRate, line.supplierSku ?? ""]), order.adjustments, order.currency]);
  if (costs(before) !== costs(after)) parts.push("costs changed");
  const rest = (order: PurchaseOrder) => JSON.stringify([order.terms, order.estimatedArrival, order.referenceNumber, order.noteToSupplier, order.carrier, order.trackingNumber, order.deliverTo, order.tags]);
  if (rest(before) !== rest(after)) parts.push("details changed");
  return parts.length ? `Changed after ordering: ${parts.join("; ")}.` : "";
}

function recordIncoming(db: Sqlite, event: "Purchase order placed" | "Purchase order changed" | "Purchase order closed", order: PurchaseOrder, changes: readonly IncomingChange[], actor: string) {
  if (!changes.length) return;
  changeStock(db, { event, actor, purchaseOrderId: order.id, purchaseOrderNumber: purchaseOrderNumberText(order.number) },
    changes.map(change => ({ productId: change.productId, metal: change.metal, available: 0, committed: 0, incoming: change.incoming })));
}

// Applies a posted edit to a stored purchase order inside the caller's transaction, writes it, and records what it
// does to Incoming.
function applyEdit(db: Sqlite, stored: PurchaseOrder, value: unknown, actor: string, products: Map<string, ProductInfo>): PurchaseOrder {
  const input = readInput(db, value);
  const ordered = isOpenPurchaseOrder(stored.status);
  if (ordered && !input.supplierId) return refuse("An ordered purchase order needs a supplier.", "supplierId");
  const edit = applyLineEdit(stored, input.lines, products, newLineId);
  if (!edit.ok) return refuse(edit.problem.message, edit.problem.field);
  if (ordered && !edit.lines.length) return refuse("An ordered purchase order needs at least one product line. Close it instead.", "lines");
  const now = later(stored.updatedAt);
  let order: PurchaseOrder = { ...stored, ...details(input), lines: edit.lines, updatedAt: now };
  if (ordered) {
    order = { ...order, status: statusAfterEdit(edit.lines) };
    const suppliers = new Map(readAll<Supplier>(db, SUPPLIER_KIND).map(supplier => [supplier.id, supplier.company]));
    const text = describeEdit(stored, order, id => (id && suppliers.get(id)) || "none");
    if (text) order = { ...order, timeline: [...order.timeline, { at: now, actor, text: order.status === "Received" ? `${text} Every piece is now accounted for.` : text }] };
  }
  write(db, PURCHASE_ORDER_KIND, order);
  recordIncoming(db, "Purchase order changed", order, edit.incoming, actor);
  return order;
}

export type PurchaseOrderRequest = { action?: unknown; seenUpdatedAt?: unknown; value?: unknown; receive?: unknown };
const ACTIONS = ["save", "order", "receive", "close", "delete", "duplicate"] as const;
type ActionName = typeof ACTIONS[number];
const statusAction: Record<Exclude<ActionName, "duplicate">, PurchaseOrderAction> = { save: "edit", order: "order", receive: "receive", close: "close", delete: "delete" };

// Every action on a saved purchase order: save, order (with the edit it carries, if any), receive, close, delete
// and duplicate. All but duplicate change the stored purchase order, so they need the updatedAt it was loaded with.
export function purchaseOrderAction(db: Sqlite, id: string, request: PurchaseOrderRequest, actor: string): PurchaseOrderOutcome | { status: 200; deleted: true } {
  return run(db, (): { status: 200; order: PurchaseOrderView } | { status: 200; deleted: true } => {
    const stored = readOne<PurchaseOrder>(db, PURCHASE_ORDER_KIND, id);
    if (!stored) return refuse("That purchase order no longer exists. Reload the list.", undefined, 404);
    const action = request.action as ActionName;
    if (!ACTIONS.includes(action)) return refuse("Choose what to do with the purchase order.");
    const products = productInfo(db);
    const name = purchaseOrderNumberText(stored.number);

    if (action === "duplicate") return { status: 200, order: insertDraft(db, duplicateInput(stored), actor, `Created as a copy of ${name}.`) };

    if (typeof request.seenUpdatedAt !== "string") return refuse("Send the time the purchase order was loaded (seenUpdatedAt) with the change.");
    if (request.seenUpdatedAt !== stored.updatedAt) return refuse(`${name} was changed in another tab or by someone else. The latest version is shown. Check it and try again.`, undefined, 409, view(db, stored, products));
    const statusProblem = statusRefusal(stored, statusAction[action]);
    if (statusProblem) return refuse(statusProblem, undefined, 400, view(db, stored, products));

    if (action === "save") return { status: 200, order: view(db, applyEdit(db, stored, request.value, actor, products)) };

    if (action === "delete") {
      erase(db, PURCHASE_ORDER_KIND, stored.id);
      return { status: 200, deleted: true };
    }

    if (action === "order") {
      // The editor sends its unsaved changes with the action, so they are saved and ordered together, or neither.
      const draft = request.value !== undefined ? applyEdit(db, stored, request.value, actor, products) : stored;
      const problem = markOrderedProblem(draft, Boolean(draft.supplierId && readOne<Supplier>(db, SUPPLIER_KIND, draft.supplierId)), products);
      if (problem) return refuse(problem.message, problem.field);
      const now = later(draft.updatedAt);
      const pieces = draft.lines.reduce((sum, line) => sum + line.quantity, 0);
      const order: PurchaseOrder = { ...draft, status: "Ordered", orderedAt: now, updatedAt: now, timeline: [...draft.timeline, { at: now, actor, text: `Marked as ordered. ${plural(pieces, "piece")} Incoming.` }] };
      write(db, PURCHASE_ORDER_KIND, order);
      recordIncoming(db, "Purchase order placed", order, order.lines.map(line => ({ productId: line.productId, metal: line.metal, incoming: line.quantity })), actor);
      return { status: 200, order: view(db, order) };
    }

    if (action === "receive") {
      const check = checkReceive(stored, request.receive);
      if (!check.ok) return refuse(check.problem.message, check.problem.field);
      const missing = check.received.find(item => !products.has(item.line.productId));
      if (missing) return refuse(`${missing.line.productName} was deleted, so its pieces cannot be received into stock.`, `lines.${missing.line.id}.accept`);
      const now = later(stored.updatedAt);
      const received = new Map(check.received.map(item => [item.line.id, item]));
      const lines = stored.lines.map(line => { const item = received.get(line.id); return item ? { ...line, accepted: line.accepted + item.accept, rejected: line.rejected + item.reject } : line; });
      const status = statusAfterReceive(lines);
      const summary = check.received.map(item => `${item.line.productName} in ${item.line.metal} ${receiveNote(item.accept, item.reject)}`).join("; ");
      const order: PurchaseOrder = { ...stored, lines, status, updatedAt: now, timeline: [...stored.timeline, { at: now, actor, text: `Received: ${summary}.${status === "Received" ? " Every piece is now accounted for." : ""}` }] };
      write(db, PURCHASE_ORDER_KIND, order);
      // One call per line, so each entry carries its own note. Each call reads the product afresh.
      for (const item of check.received) {
        changeStock(db, { event: "Purchase order received", actor, note: receiveNote(item.accept, item.reject), purchaseOrderId: order.id, purchaseOrderNumber: name },
          [{ productId: item.line.productId, metal: item.line.metal, available: item.accept, committed: 0, incoming: -(item.accept + item.reject) }]);
      }
      return { status: 200, order: view(db, order) };
    }

    // close: what is still to come stops being Incoming. What arrived stays as it is.
    const now = later(stored.updatedAt);
    const toCome = stored.lines.reduce((sum, line) => sum + lineRemaining(line), 0);
    const order: PurchaseOrder = { ...stored, status: "Closed", updatedAt: now, timeline: [...stored.timeline, { at: now, actor, text: `Closed with ${plural(toCome, "piece")} still to come.` }] };
    write(db, PURCHASE_ORDER_KIND, order);
    recordIncoming(db, "Purchase order closed", order, stored.lines.map(line => ({ productId: line.productId, metal: line.metal, incoming: -lineRemaining(line) })).filter(change => change.incoming !== 0), actor);
    return { status: 200, order: view(db, order) };
  });
}
