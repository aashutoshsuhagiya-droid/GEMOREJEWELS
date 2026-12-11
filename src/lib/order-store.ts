import "server-only";

import type Database from "better-sqlite3";
import type { CraftStage, Order } from "@/shared/admin-types";
import { isOpenOrder } from "@/lib/inventory";
import { changeStock, orderStock } from "@/lib/inventory-store";
import { mergeTags, readComment, readNote, readOrderIds, readTags, readTracking } from "@/lib/order-index";

// The changes Admin → Orders makes to an order after it was placed: fulfilling it with the carrier and tracking number
// the admin typed, correcting those, marking it delivered, and the admin's own filing (note, tags, comments, archive).
// The checks on what was typed are in src/lib/order-index.ts. Paying and cancelling stay in adminRepository, with the
// invoice and the customer's totals they touch. Every function takes the database, as the other stores do, and
// answers with the saved order or with why nothing changed.

type Sqlite = Database.Database;
export type OrderAnswer = { status: 200; order: Order } | { status: 400 | 404 | 409; error: string };
export type OrdersAnswer = { status: 200; orders: Order[]; missing: string[] } | { status: 400; error: string };
export const MISSING_ORDER = "That order no longer exists.";

const read = (db: Sqlite, id: string) => {
  const row = db.prepare("SELECT json FROM entity_store WHERE kind='orders' AND id=?").get(id) as { json: string } | undefined;
  return row ? JSON.parse(row.json) as Order : undefined;
};
const write = <T extends { id: string }>(db: Sqlite, kind: string, value: T) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(kind, value.id, JSON.stringify(value), new Date().toISOString());
const refuse = (status: 400 | 404 | 409, error: string): OrderAnswer => ({ status, error });

// One change to one stored order, in a transaction that reads the order first.
function change(db: Sqlite, id: unknown, work: (order: Order) => Order | OrderAnswer): OrderAnswer {
  if (typeof id !== "string" || !id) return refuse(400, "Choose an order.");
  return db.transaction((): OrderAnswer => {
    const order = read(db, id);
    if (!order) return refuse(404, MISSING_ORDER);
    const next = work(order);
    if ("status" in next && "error" in next) return next;
    const saved = next as Order;
    write(db, "orders", saved);
    return { status: 200, order: saved };
  }).immediate();
}

// Mark as fulfilled. The pieces leave Committed and On hand, and the order keeps the carrier, the tracking number and
// the tracking link that were typed: none is made up. Only an order whose pieces have not left can be fulfilled, so a
// second call cannot take them out of stock twice.
export function fulfilOrder(db: Sqlite, id: unknown, tracking: unknown, actor: string): OrderAnswer {
  const typed = readTracking(tracking);
  if ("error" in typed) return refuse(400, typed.error);
  return change(db, id, order => {
    if (!isOpenOrder(order.status)) return refuse(409, `${order.code} is ${order.status.toLowerCase()} and cannot be marked as fulfilled.`);
    const at = new Date().toISOString();
    const { carrier, trackingCode, trackingUrl } = typed.values;
    const shipped: Order = { ...order, status: "Shipped", craftStage: 3, carrier: carrier || undefined, trackingCode: trackingCode || undefined, trackingUrl: trackingUrl || undefined, timeline: [...order.timeline, { stage: "Shipped", at, by: actor }] };
    const held = orderStock(db, order);
    // The order is written before the stock: Committed is read back from the open orders.
    write(db, "orders", shipped);
    const craftRow = db.prepare("SELECT json FROM entity_store WHERE kind='craft' AND id=?").get(order.id) as { json: string } | undefined;
    const craft = craftRow ? JSON.parse(craftRow.json) as CraftStage : undefined;
    write(db, "craft", craft ? { ...craft, stage: 3, dates: [...craft.dates, at] } : { id: order.id, orderId: order.id, stage: 3, dates: [at], expectedDates: [], blocked: false } satisfies CraftStage);
    changeStock(db, { event: "Order shipped", actor, orderId: order.id, orderCode: order.code }, held.map(line => ({ productId: line.productId, metal: line.metal, available: 0, committed: -line.quantity })));
    return shipped;
  });
}

// Correct the carrier, number or link of an order that has shipped. Nothing else about the order changes.
export function updateTracking(db: Sqlite, id: unknown, tracking: unknown, actor: string): OrderAnswer {
  const typed = readTracking(tracking);
  if ("error" in typed) return refuse(400, typed.error);
  return change(db, id, order => {
    if (order.status !== "Shipped" && order.status !== "Delivered") return refuse(409, `${order.code} has not shipped, so it has no tracking to change. Use Mark as fulfilled.`);
    const { carrier, trackingCode, trackingUrl } = typed.values;
    if ((order.carrier ?? "") === carrier && (order.trackingCode ?? "") === trackingCode && (order.trackingUrl ?? "") === trackingUrl) return order;
    return { ...order, carrier: carrier || undefined, trackingCode: trackingCode || undefined, trackingUrl: trackingUrl || undefined, timeline: [...order.timeline, { stage: "Tracking updated", at: new Date().toISOString(), by: actor }] };
  });
}

// Mark as delivered: only an order that has shipped. Stock already moved when it shipped.
export function markDelivered(db: Sqlite, id: unknown, actor: string): OrderAnswer {
  return change(db, id, order => {
    if (order.status === "Delivered") return refuse(409, `${order.code} is already marked as delivered.`);
    if (order.status !== "Shipped") return refuse(409, `${order.code} has not shipped yet, so it cannot be marked as delivered.`);
    return { ...order, status: "Delivered", timeline: [...order.timeline, { stage: "Delivered", at: new Date().toISOString(), by: actor }] };
  });
}

export function saveOrderNote(db: Sqlite, id: unknown, value: unknown): OrderAnswer {
  const note = readNote(value);
  if ("error" in note) return refuse(400, note.error);
  return change(db, id, order => ({ ...order, notes: note.values }));
}

export function saveOrderTags(db: Sqlite, id: unknown, value: unknown): OrderAnswer {
  const tags = readTags(value);
  if ("error" in tags) return refuse(400, tags.error);
  return change(db, id, order => ({ ...order, tags: tags.values }));
}

// A comment on the timeline, with who wrote it. It is kept as text and shown as text.
export function addOrderComment(db: Sqlite, id: unknown, value: unknown, actor: string): OrderAnswer {
  const comment = readComment(value);
  if ("error" in comment) return refuse(400, comment.error);
  return change(db, id, order => ({ ...order, timeline: [...order.timeline, { stage: comment.values, at: new Date().toISOString(), by: actor, comment: true }] }));
}

// Archive or unarchive the chosen orders. An order already in that state is left as it is; one that no longer exists
// is named in `missing`.
export function setOrdersArchived(db: Sqlite, ids: unknown, archived: unknown, actor: string): OrdersAnswer {
  const chosen = readOrderIds(ids);
  if ("error" in chosen) return { status: 400, error: chosen.error };
  if (typeof archived !== "boolean") return { status: 400, error: "Choose Archive or Unarchive." };
  return db.transaction((): OrdersAnswer => {
    const orders: Order[] = [];
    const missing: string[] = [];
    const at = new Date().toISOString();
    for (const id of chosen.values) {
      const order = read(db, id);
      if (!order) { missing.push(id); continue; }
      if ((order.archived === true) === archived) { orders.push(order); continue; }
      const next: Order = { ...order, archived, timeline: [...order.timeline, { stage: archived ? "Archived" : "Unarchived", at, by: actor }] };
      write(db, "orders", next);
      orders.push(next);
    }
    return { status: 200, orders, missing };
  }).immediate();
}

// Add tags to the chosen orders. When one of them would end up with too many, nothing is saved.
export function addOrdersTags(db: Sqlite, ids: unknown, tags: unknown): OrdersAnswer {
  const chosen = readOrderIds(ids);
  if ("error" in chosen) return { status: 400, error: chosen.error };
  const added = readTags(tags);
  if ("error" in added) return { status: 400, error: added.error };
  if (!added.values.length) return { status: 400, error: "Type at least one tag." };
  return db.transaction((): OrdersAnswer => {
    const next: Order[] = [];
    const missing: string[] = [];
    for (const id of chosen.values) {
      const order = read(db, id);
      if (!order) { missing.push(id); continue; }
      const merged = mergeTags(order.tags ?? [], added.values);
      if ("error" in merged) return { status: 400, error: `${order.code}: ${merged.error}` };
      next.push({ ...order, tags: merged.values });
    }
    next.forEach(order => write(db, "orders", order));
    return { status: 200, orders: next, missing };
  }).immediate();
}
