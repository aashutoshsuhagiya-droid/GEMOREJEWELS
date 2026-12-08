import "server-only";

import type Database from "better-sqlite3";
import type { Metal } from "@/data/products";
import type { AdminProduct, Order, OrderItem } from "@/shared/admin-types";
import { metalChoices, metalOptions, parseMetal } from "@/lib/product-options";
import {
  SYSTEM_ACTOR, applyStockChanges, checkAdjustment, committedByProduct, committedHolds, inventoryKey, inventoryRows, keepStoredStock,
  mergeStockChanges, openingStockError, orderLineMetal, orderQuantities, stockSettingsError, storedAvailable,
  type AdjustmentRequest, type CommittedHold, type IncomingHoldRow, type InventoryEvent, type InventoryListRow, type InventoryLogEntry, type OrderQuantity, type StockChange,
} from "@/lib/inventory";
import { PURCHASE_ORDER_KIND, SUPPLIER_KIND, incomingByProduct, incomingHolds, purchaseOrderNumberText, type PurchaseOrder, type Supplier } from "@/lib/purchase-orders";

// The server side of stock per metal: the history table, the one function that changes a quantity (changeStock),
// and what Admin → Inventory reads. The rules themselves are in src/lib/inventory.ts. Every function takes the
// database handle, and admin-repository.ts calls them inside its own transactions.
//
// The rule that makes the history checkable: for every row of the inventory list, the newest inventory_log entry's
// three "after" quantities equal the three quantities the list shows. A row with no entry shows 0, 0, 0.

type Sqlite = Database.Database;

const TRACKING_KEY = "inventory-tracking-v1";

// The history has a table of its own. Entries are only ever inserted: nothing here updates or deletes one, and the
// generic admin route does not know the table.
export function createInventoryLog(db: Sqlite) {
  db.exec(`CREATE TABLE IF NOT EXISTS inventory_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL,
    product_id TEXT NOT NULL, product_name TEXT NOT NULL, sku TEXT NOT NULL, metal TEXT NOT NULL,
    event TEXT NOT NULL, reason TEXT, note TEXT, order_id TEXT, order_code TEXT, actor TEXT NOT NULL,
    available_change INTEGER NOT NULL, available_after INTEGER NOT NULL,
    committed_change INTEGER NOT NULL, committed_after INTEGER NOT NULL,
    on_hand_change INTEGER NOT NULL, on_hand_after INTEGER NOT NULL,
    incoming_change INTEGER NOT NULL DEFAULT 0, incoming_after INTEGER NOT NULL DEFAULT 0,
    purchase_order_id TEXT, purchase_order_number TEXT
  );
  CREATE INDEX IF NOT EXISTS inventory_log_row ON inventory_log (product_id, metal, id);`);
  // A table made before purchase orders existed lacks the Incoming and purchase order columns, and CREATE TABLE IF
  // NOT EXISTS leaves it as it is. Its entries read Incoming 0, which is what it was then.
  const columns = new Set((db.prepare("PRAGMA table_info(inventory_log)").all() as Array<{ name: string }>).map(column => column.name));
  if (!columns.has("incoming_change")) db.exec("ALTER TABLE inventory_log ADD COLUMN incoming_change INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("incoming_after")) db.exec("ALTER TABLE inventory_log ADD COLUMN incoming_after INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("purchase_order_id")) db.exec("ALTER TABLE inventory_log ADD COLUMN purchase_order_id TEXT");
  if (!columns.has("purchase_order_number")) db.exec("ALTER TABLE inventory_log ADD COLUMN purchase_order_number TEXT");
}

const readAll = <T>(db: Sqlite, kind: string) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(kind) as Array<{ json: string }>).map(row => JSON.parse(row.json) as T);
const readOne = <T>(db: Sqlite, kind: string, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(kind, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as T : undefined; };
// A stock change is not an edit of the product, so it keeps the record's updated_at: products are listed newest
// edit first, and a sale or a stock count must not move a piece to the top of its collection.
const keepInPlace = (db: Sqlite, product: AdminProduct) => db.prepare("UPDATE entity_store SET json=? WHERE kind='products' AND id=?").run(JSON.stringify(product), product.id);

// Quantities are keyed by the names metalChoices returns, never by the older names a record may still list.
export const offeredMetals = (product: Pick<AdminProduct, "metal" | "metalPrices">): Metal[] => metalChoices({ metal: Array.isArray(product.metal) ? product.metal : [], metalPrices: product.metalPrices }).map(choice => choice.name);
const metalPosition = (metal: string) => { const index = metalOptions.findIndex(option => option.name === metal); return index < 0 ? metalOptions.length : index; };

function snapshot(db: Sqlite) {
  const products = readAll<AdminProduct>(db, "products");
  const byId = new Map(products.map(product => [product.id, product]));
  const orders = readAll<Order>(db, "orders");
  const metalOf = (item: OrderItem) => { const product = byId.get(item.productId); return orderLineMetal(item, parseMetal, product ? offeredMetals(product)[0] : undefined); };
  // Incoming is computed from the purchase orders, the way Committed is computed from the orders.
  const purchaseOrders = readAll<PurchaseOrder>(db, PURCHASE_ORDER_KIND);
  return { products, byId, orders, metalOf, committed: committedByProduct(orders, metalOf), purchaseOrders, incoming: incomingByProduct(purchaseOrders) };
}

// What an order holds of each product and metal.
export function orderStock(db: Sqlite, order: Pick<Order, "items">): OrderQuantity[] {
  return orderQuantities(order.items ?? [], snapshot(db).metalOf);
}

type LogInput = {
  at: string; product: Pick<AdminProduct, "id" | "name" | "sku">; metal: string; event: InventoryEvent; actor: string;
  reason?: string; note?: string; orderId?: string; orderCode?: string; purchaseOrderId?: string; purchaseOrderNumber?: string;
  availableChange: number; availableAfter: number; committedChange: number; committedAfter: number;
  incomingChange: number; incomingAfter: number;
};
function log(db: Sqlite, entry: LogInput) {
  db.prepare(`INSERT INTO inventory_log (at, product_id, product_name, sku, metal, event, reason, note, order_id, order_code, actor,
    available_change, available_after, committed_change, committed_after, on_hand_change, on_hand_after,
    incoming_change, incoming_after, purchase_order_id, purchase_order_number)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    entry.at, entry.product.id, String(entry.product.name ?? ""), String(entry.product.sku ?? ""), entry.metal, entry.event,
    entry.reason ?? null, entry.note || null, entry.orderId ?? null, entry.orderCode ?? null, entry.actor,
    entry.availableChange, entry.availableAfter, entry.committedChange, entry.committedAfter,
    entry.availableChange + entry.committedChange, entry.availableAfter + entry.committedAfter,
    entry.incomingChange, entry.incomingAfter, entry.purchaseOrderId ?? null, entry.purchaseOrderNumber ?? null,
  );
}

// Runs once for a database: every metal a product offers starts with the product's old single stock number, and
// every row gets a "Starting balance" entry that carries its first three quantities. It must run after the seed,
// because Committed comes from the open orders.
export function startInventoryTracking(db: Sqlite) {
  const started = () => Boolean(db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(TRACKING_KEY));
  if (started()) return;
  db.transaction(() => {
    if (started()) return;
    const { products, committed, incoming } = snapshot(db);
    const at = new Date().toISOString();
    for (const product of products) {
      const offered = offeredMetals(product);
      const record = applyStockChanges(product, offered, []);
      keepInPlace(db, record);
      for (const row of inventoryRows(record, offered, committed.get(product.id), incoming.get(product.id))) {
        log(db, { at, product, metal: row.metal, event: "Starting balance", actor: SYSTEM_ACTOR, availableChange: 0, availableAfter: row.available, committedChange: 0, committedAfter: row.committed, incomingChange: 0, incomingAfter: row.incoming });
      }
    }
    db.prepare("INSERT INTO meta_store (key, json, updated_at) VALUES (?, ?, ?)").run(TRACKING_KEY, JSON.stringify({ startedAt: at }), at);
  }).immediate();
}

// "Reset demo data" empties the history. The caller seeds again and then calls startInventoryTracking.
export function clearInventoryLog(db: Sqlite) {
  db.exec("DELETE FROM inventory_log");
}

export type StockEvent = { event: InventoryEvent; actor: string; reason?: string; note?: string; orderId?: string; orderCode?: string; purchaseOrderId?: string; purchaseOrderNumber?: string };

// THE function that changes stock. Checkout, shipping, cancelling, adjusting and a new product's opening stock all
// call it, and nothing else writes stockByMetal or stock. For each product it writes the new record once, with every
// metal's change in it, and one history entry per metal, in the caller's transaction. `available` and `committed`
// are changes, not totals. Committed itself is never stored: the caller writes the order first, and the "after"
// quantity is read back from the open orders. Incoming works the same way with the purchase orders, and a change to
// Incoming alone (a purchase order placed, changed or closed) is still a change that gets its entry.
export function changeStock(db: Sqlite, event: StockEvent, changes: readonly StockChange[]) {
  const merged = mergeStockChanges(changes).filter(change => change.available !== 0 || change.committed !== 0 || (change.incoming ?? 0) !== 0);
  if (!merged.length) return;
  db.transaction(() => {
    const { byId, committed, incoming } = snapshot(db);
    const at = new Date().toISOString();
    for (const productId of new Set(merged.map(change => change.productId))) {
      const product = byId.get(productId);
      if (!product) continue; // A deleted product has no rows, so there is nothing to change or record.
      const own = merged.filter(change => change.productId === productId);
      const offered = offeredMetals(product);
      const record = applyStockChanges(product, offered, own);
      keepInPlace(db, record);
      const available = storedAvailable(record, offered);
      for (const change of own) {
        log(db, { ...event, at, product, metal: change.metal, availableChange: change.available, availableAfter: available[change.metal] ?? 0, committedChange: change.committed, committedAfter: committed.get(productId)?.[change.metal] ?? 0, incomingChange: change.incoming ?? 0, incomingAfter: incoming.get(productId)?.[change.metal] ?? 0 });
      }
    }
  })();
}

// A product write from the admin. A saved product keeps its stored quantities whatever the request sends, and no
// entry is written. A new product's stockByMetal is its opening stock: each quantity above 0 is recorded.
export function saveProduct(db: Sqlite, posted: AdminProduct, actor: string, put: (product: AdminProduct) => void): AdminProduct {
  const settingsProblem = stockSettingsError(posted);
  if (settingsProblem) throw new Error(settingsProblem);
  const offered = offeredMetals(posted);
  const stored = readOne<AdminProduct>(db, "products", posted.id);
  if (stored) {
    const record = keepStoredStock(posted, stored, offeredMetals(stored), offered);
    put(record);
    return record;
  }
  const openingProblem = openingStockError(posted.stockByMetal, offered);
  if (openingProblem) throw new Error(openingProblem);
  const opening = posted.stockByMetal ?? {};
  put({ ...posted, stock: 0, stockByMetal: Object.fromEntries(offered.map(metal => [metal, 0])) });
  changeStock(db, { event: "Opening stock", actor }, offered.map(metal => ({ productId: posted.id, metal, available: opening[metal] ?? 0, committed: 0 })));
  return readOne<AdminProduct>(db, "products", posted.id)!;
}

// Before a product is deleted: one closing entry for each metal that still had pieces Available. Its earlier
// entries stay in the history.
export function recordProductDeleted(db: Sqlite, productId: string, actor: string) {
  const { byId, committed, incoming } = snapshot(db);
  const product = byId.get(productId);
  if (!product) return;
  const at = new Date().toISOString();
  for (const row of inventoryRows(product, offeredMetals(product), committed.get(productId), incoming.get(productId))) {
    if (row.available !== 0) log(db, { at, product, metal: row.metal, event: "Product deleted", actor, availableChange: -row.available, availableAfter: 0, committedChange: 0, committedAfter: row.committed, incomingChange: 0, incomingAfter: row.incoming });
  }
}

type Holds = { committed: Map<string, CommittedHold[]>; incoming: Map<string, IncomingHoldRow[]> };
function listRows(product: AdminProduct, committed: Partial<Record<Metal, number>> | undefined, incoming: Partial<Record<Metal, number>> | undefined, holds: Holds): InventoryListRow[] {
  const image = product.images?.find(item => item.isPrimary)?.src ?? product.images?.[0]?.src ?? "";
  return inventoryRows(product, offeredMetals(product), committed, incoming)
    .sort((a, b) => metalPosition(a.metal) - metalPosition(b.metal))
    .map(row => { const key = inventoryKey(product.id, row.metal); return { ...row, id: key, productId: product.id, productName: product.name, slug: product.slug, sku: product.sku, image, productStatus: product.status, holds: holds.committed.get(key) ?? [], incomingHolds: holds.incoming.get(key) ?? [] }; });
}

// The open purchase orders behind each row's Incoming, with the supplier's name.
function incomingHoldRows(db: Sqlite, purchaseOrders: PurchaseOrder[]): Map<string, IncomingHoldRow[]> {
  const suppliers = new Map(readAll<Supplier>(db, SUPPLIER_KIND).map(supplier => [supplier.id, supplier.company]));
  const rows = new Map<string, IncomingHoldRow[]>();
  for (const [key, holds] of incomingHolds(purchaseOrders)) {
    rows.set(key, holds.map(hold => ({ purchaseOrderId: hold.purchaseOrderId, number: purchaseOrderNumberText(hold.number), supplier: (hold.supplierId && suppliers.get(hold.supplierId)) || "No supplier", quantity: hold.quantity, estimatedArrival: hold.estimatedArrival ?? null })));
  }
  return rows;
}

// Admin → Inventory: one row per product and metal, by product name and then in the order of metalOptions.
export function inventoryList(db: Sqlite, productId?: string): InventoryListRow[] {
  const { products, orders, metalOf, committed, purchaseOrders, incoming } = snapshot(db);
  const holds = { committed: committedHolds(orders, metalOf), incoming: incomingHoldRows(db, purchaseOrders) };
  return products
    .filter(product => !productId || product.id === productId)
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id))
    .flatMap(product => listRows(product, committed.get(product.id), incoming.get(product.id), holds));
}

export type AdjustmentOutcome =
  | { status: 200; row: InventoryListRow }
  | { status: 400 | 404; error: string }
  | { status: 409; error: string; row: InventoryListRow };

// An adjustment from Admin → Inventory. Everything is checked here again, against the stored numbers.
export function adjustStock(db: Sqlite, request: AdjustmentRequest & { productId?: unknown; metal?: unknown }, actor: string): AdjustmentOutcome {
  return db.transaction((): AdjustmentOutcome => {
    const productId = typeof request.productId === "string" ? request.productId : "";
    const row = (metal: unknown) => inventoryList(db, productId).find(item => item.metal === metal);
    if (!productId || !readOne<AdminProduct>(db, "products", productId)) return { status: 404, error: "That product no longer exists. Reload the inventory list." };
    if (!metalOptions.some(option => option.name === request.metal)) return { status: 400, error: "Choose one of the metals this piece is offered in." };
    const current = row(request.metal);
    // A metal can be adjusted while it is a row of the list: one the product offers, or one that still has pieces.
    if (!current) return { status: 400, error: `This piece is not offered in ${String(request.metal)} and has no stock in it.` };
    const check = checkAdjustment(request, current);
    if (!check.ok) return check.stale ? { status: 409, error: check.error, row: current } : { status: 400, error: check.error };
    changeStock(db, { event: "Adjustment", actor, reason: check.reason, note: check.note }, [{ productId, metal: current.metal, available: check.change, committed: 0 }]);
    return { status: 200, row: row(request.metal)! };
  }).immediate();
}

export type HistoryFilter = { productId?: string; metal?: string; event?: InventoryEvent; from?: string; to?: string };
type LogRow = {
  id: number; at: string; product_id: string; product_name: string; sku: string; metal: string; event: InventoryEvent;
  reason: string | null; note: string | null; order_id: string | null; order_code: string | null; actor: string;
  available_change: number; available_after: number; committed_change: number; committed_after: number; on_hand_change: number; on_hand_after: number;
  incoming_change: number; incoming_after: number; purchase_order_id: string | null; purchase_order_number: string | null;
};

// The history, newest first. `page` is left out for the CSV export, which takes every entry the filters leave.
export function inventoryHistory(db: Sqlite, filter: HistoryFilter, page?: { limit: number; offset: number }): { entries: InventoryLogEntry[]; total: number } {
  const where: string[] = [];
  const values: string[] = [];
  const add = (clause: string, value: string | undefined) => { if (value) { where.push(clause); values.push(value); } };
  add("product_id = ?", filter.productId);
  add("metal = ?", filter.metal);
  add("event = ?", filter.event);
  add("at >= ?", filter.from);
  add("at <= ?", filter.to);
  const condition = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT COUNT(*) AS total FROM inventory_log ${condition}`).get(...values) as { total: number }).total;
  const rows = (page
    ? db.prepare(`SELECT * FROM inventory_log ${condition} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...values, page.limit, page.offset)
    : db.prepare(`SELECT * FROM inventory_log ${condition} ORDER BY id DESC`).all(...values)) as LogRow[];
  return {
    total,
    entries: rows.map(row => ({
      id: row.id, at: row.at, productId: row.product_id, productName: row.product_name, sku: row.sku, metal: row.metal, event: row.event,
      reason: row.reason, note: row.note, orderId: row.order_id, orderCode: row.order_code, actor: row.actor,
      available: { change: row.available_change, after: row.available_after },
      committed: { change: row.committed_change, after: row.committed_after },
      onHand: { change: row.on_hand_change, after: row.on_hand_after },
      incoming: { change: row.incoming_change ?? 0, after: row.incoming_after ?? 0 },
      purchaseOrderId: row.purchase_order_id ?? null, purchaseOrderNumber: row.purchase_order_number ?? null,
    })),
  };
}

// Every product the history knows, under the name of its newest entry. A deleted product is still listed.
export function inventoryHistoryProducts(db: Sqlite): Array<{ id: string; name: string }> {
  return db.prepare("SELECT product_id AS id, product_name AS name FROM inventory_log WHERE id IN (SELECT MAX(id) FROM inventory_log GROUP BY product_id) ORDER BY product_name COLLATE NOCASE").all() as Array<{ id: string; name: string }>;
}
