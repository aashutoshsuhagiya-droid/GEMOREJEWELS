import "server-only";

import type Database from "better-sqlite3";
import { nextDraftCode, readDraft, type DraftOrder } from "@/lib/draft-orders";

// Where Admin → Orders → Drafts keeps its drafts: entity_store rows of the kind "draftOrders", written only here
// (the generic admin route does not know the kind). The checks are in src/lib/draft-orders.ts. Turning a draft into
// an order is in src/lib/draft-order-admin.ts, which calls completeDraft inside the order's own transaction.

type Sqlite = Database.Database;
const KIND = "draftOrders";
export type DraftAnswer = { status: 200; draft: DraftOrder } | { status: 400 | 404 | 409; error: string; draft?: DraftOrder };
export const MISSING_DRAFT = "That draft no longer exists.";
export const STALE_DRAFT = "This draft was changed in another tab. Reload to see the changes.";
export const COMPLETED_DRAFT = "This draft already became an order, so it can no longer change.";

const readAll = (db: Sqlite) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(KIND) as Array<{ json: string }>).map(row => JSON.parse(row.json) as DraftOrder);
const readOne = (db: Sqlite, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(KIND, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as DraftOrder : undefined; };
const write = (db: Sqlite, draft: DraftOrder) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(KIND, draft.id, JSON.stringify(draft), new Date().toISOString());
// A time after the one the draft already carries, so two saves in the same millisecond still differ.
const later = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();

export const listDrafts = (db: Sqlite) => readAll(db).sort((a, b) => Date.parse(b.editedAt) - Date.parse(a.editedAt));
export const getDraft = (db: Sqlite, id: string) => readOne(db, id);

export function createDraft(db: Sqlite, value: unknown, actor: string): DraftAnswer {
  const read = readDraft(value);
  if ("error" in read) return { status: 400, error: read.error };
  return db.transaction((): DraftAnswer => {
    const now = new Date().toISOString();
    const draft: DraftOrder = { ...read.values, id: `draft-${crypto.randomUUID()}`, code: nextDraftCode(readAll(db).map(item => item.code)), createdAt: now, editedAt: now, createdBy: actor, status: "open" };
    write(db, draft);
    return { status: 200, draft };
  }).immediate();
}

// seenEditedAt is the editedAt the page was opened with. Out of date, nothing changes and the answer is 409 with the
// stored draft.
export function updateDraft(db: Sqlite, id: unknown, value: unknown, seenEditedAt: unknown): DraftAnswer {
  if (typeof id !== "string" || !id) return { status: 400, error: "Choose a draft." };
  const read = readDraft(value);
  if ("error" in read) return { status: 400, error: read.error };
  return db.transaction((): DraftAnswer => {
    const stored = readOne(db, id);
    if (!stored) return { status: 404, error: MISSING_DRAFT };
    if (stored.status !== "open") return { status: 409, error: COMPLETED_DRAFT, draft: stored };
    if (seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_DRAFT, draft: stored };
    const draft: DraftOrder = { ...stored, ...read.values, editedAt: later(stored.editedAt) };
    write(db, draft);
    return { status: 200, draft };
  }).immediate();
}

// Only an open draft can be deleted: a completed one is the record of where an order came from.
export function deleteDraft(db: Sqlite, id: unknown): { status: 200; deleted: true } | { status: 400 | 404 | 409; error: string } {
  if (typeof id !== "string" || !id) return { status: 400, error: "Choose a draft." };
  return db.transaction((): { status: 200; deleted: true } | { status: 400 | 404 | 409; error: string } => {
    const stored = readOne(db, id);
    if (!stored) return { status: 404, error: MISSING_DRAFT };
    if (stored.status !== "open") return { status: 409, error: "This draft became an order and is kept as its record." };
    db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(KIND, id);
    return { status: 200, deleted: true };
  }).immediate();
}

// Marks the draft as the source of the order just written. Called inside the transaction that wrote the order.
export function completeDraft(db: Sqlite, draft: DraftOrder, order: { id: string; code: string }): DraftOrder {
  const now = later(draft.editedAt);
  const completed: DraftOrder = { ...draft, status: "completed", orderId: order.id, orderCode: order.code, completedAt: now, editedAt: now };
  write(db, completed);
  return completed;
}
