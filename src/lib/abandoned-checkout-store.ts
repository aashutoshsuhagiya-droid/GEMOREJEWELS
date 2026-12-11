import "server-only";

import type Database from "better-sqlite3";
import { CHECKOUTS_MAX, CHECKOUT_KEEP_DAYS, type AbandonedCheckout, type CheckoutLineSnapshot, type ProgressInput } from "@/lib/abandoned-checkouts";

// Where the checkouts the shopper left are kept: entity_store rows of the kind "checkouts", written only here. The
// rules are in src/lib/abandoned-checkouts.ts.

type Sqlite = Database.Database;
const KIND = "checkouts";
export const CHECKOUT_COOKIE = "gemoire_checkout";

const readAll = (db: Sqlite) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(KIND) as Array<{ json: string }>).map(row => JSON.parse(row.json) as AbandonedCheckout);
const readOne = (db: Sqlite, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(KIND, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as AbandonedCheckout : undefined; };
const write = (db: Sqlite, record: AbandonedCheckout) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(KIND, record.id, JSON.stringify(record), new Date().toISOString());

export const listCheckouts = (db: Sqlite) => readAll(db);
export const getCheckout = (db: Sqlite, id: string) => readOne(db, id);
export const checkoutByToken = (db: Sqlite, token: string) => readAll(db).find(record => record.token === token);

// Checkouts older than 90 days go, and the oldest beyond 5,000.
function prune(db: Sqlite, now: number) {
  const all = readAll(db).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const cutoff = now - CHECKOUT_KEEP_DAYS * 86_400_000;
  for (const [index, record] of all.entries()) if (index >= CHECKOUTS_MAX || Date.parse(record.updatedAt) < cutoff) db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(KIND, record.id);
}

// The shopper finished checkout's first step. Their browser's checkout is updated, or a new one is started when it
// has none or its last one became an order. Answers with the id the browser keeps.
export function saveProgress(db: Sqlite, cookieId: string | undefined, input: ProgressInput, lines: CheckoutLineSnapshot[]): AbandonedCheckout | null {
  if (!lines.length) return null;
  return db.transaction(() => {
    const now = new Date();
    const at = now.toISOString();
    const existing = cookieId ? readOne(db, cookieId) : undefined;
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.unit * line.quantity, 0) * 100) / 100;
    const base = existing && !existing.orderId ? existing : undefined;
    const record: AbandonedCheckout = {
      id: base?.id ?? `checkout-${crypto.randomUUID()}`, token: base?.token ?? crypto.randomUUID().replace(/-/g, ""),
      email: input.email, name: input.name, address: input.address, lines, codes: input.codes, subtotal,
      createdAt: base?.createdAt ?? at, updatedAt: at, ...(base?.recoveryOpenedAt ? { recoveryOpenedAt: base.recoveryOpenedAt } : {}),
    };
    write(db, record);
    prune(db, now.getTime());
    return record;
  }).immediate();
}

// The order was placed: the checkout is completed (recovered, when its recovery link had been opened).
export function completeCheckout(db: Sqlite, id: string | undefined, order: { id: string; code: string }) {
  if (!id) return;
  const record = readOne(db, id);
  if (!record || record.orderId) return;
  write(db, { ...record, orderId: order.id, orderCode: order.code, completedAt: new Date().toISOString() });
}

export function markRecoveryOpened(db: Sqlite, record: AbandonedCheckout) {
  if (record.recoveryOpenedAt || record.orderId) return record;
  const next = { ...record, recoveryOpenedAt: new Date().toISOString() };
  write(db, next);
  return next;
}

export function deleteCheckout(db: Sqlite, id: string) {
  return db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(KIND, id).changes > 0;
}
