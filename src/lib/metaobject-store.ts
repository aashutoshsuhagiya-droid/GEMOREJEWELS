import "server-only";

import type Database from "better-sqlite3";
import type { AdminProduct, Collection } from "@/shared/admin-types";
import {
  checkDefinition, checkEntry, defaultMetaobjects, entryLabel, parseDetailCondition,
  type DefinitionErrors, type EntryErrors, type MetaDefinition, type MetaEntry,
} from "@/lib/metaobjects";

// The server side of Admin → Metaobjects. Definitions and entries are entity_store rows of the kinds
// "metaDefinitions" and "metaEntries" (the data export keeps them), changed only through the functions here. The
// rules are in src/lib/metaobjects.ts. An entry a product or a collection's condition uses can't be deleted, nor can
// its definition: a page or a collection would silently change.

type Sqlite = Database.Database;
const DEFINITIONS = "metaDefinitions";
const ENTRIES = "metaEntries";
const SEEDED = "metaobjects-seeded";

const readAll = <T>(db: Sqlite, kind: string) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(kind) as Array<{ json: string }>).map(row => JSON.parse(row.json) as T);
const readOne = <T>(db: Sqlite, kind: string, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(kind, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as T : undefined; };
const write = <T extends { id: string }>(db: Sqlite, kind: string, value: T) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(kind, value.id, JSON.stringify(value), new Date().toISOString());
const later = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();

export const STALE_METAOBJECT = "This was changed in another tab. Reload to see the changes.";
export type MetaRefusal = { status: 400 | 404 | 409; error: string; errors?: DefinitionErrors | EntryErrors };

// A database without the lists gets the starting ones once (and again after "Reset demo data").
export function ensureMetaobjects(db: Sqlite, now: string = new Date().toISOString()): boolean {
  if (db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(SEEDED)) return false;
  const seed = defaultMetaobjects(now);
  db.transaction(() => {
    for (const definition of seed.definitions) if (!readOne(db, DEFINITIONS, definition.id)) write(db, DEFINITIONS, definition);
    for (const entry of seed.entries) if (!readOne(db, ENTRIES, entry.id)) write(db, ENTRIES, entry);
    db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO NOTHING").run(SEEDED, JSON.stringify({ at: now }), now);
  })();
  return true;
}

const byName = (a: MetaDefinition, b: MetaDefinition) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);
export const listDefinitions = (db: Sqlite) => readAll<MetaDefinition>(db, DEFINITIONS).sort(byName);
export const getDefinition = (db: Sqlite, id: string) => readOne<MetaDefinition>(db, DEFINITIONS, id);
export const listEntries = (db: Sqlite, definitionId?: string) => readAll<MetaEntry>(db, ENTRIES).filter(entry => !definitionId || entry.definitionId === definitionId).sort((a, b) => b.editedAt.localeCompare(a.editedAt) || a.id.localeCompare(b.id));
export const getEntry = (db: Sqlite, id: string) => readOne<MetaEntry>(db, ENTRIES, id);

// Where entries are used: the products that have them and the automatic collections whose conditions name them.
export function entryUses(db: Sqlite): Map<string, { products: Array<{ id: string; name: string; slug: string }>; collections: Array<{ id: string; name: string }> }> {
  const uses = new Map<string, { products: Array<{ id: string; name: string; slug: string }>; collections: Array<{ id: string; name: string }> }>();
  const of = (id: string) => { let use = uses.get(id); if (!use) { use = { products: [], collections: [] }; uses.set(id, use); } return use; };
  for (const product of readAll<AdminProduct>(db, "products")) for (const ids of Object.values(product.metaobjects ?? {})) for (const id of ids) of(id).products.push({ id: product.id, name: product.name, slug: product.slug });
  for (const collection of readAll<Collection>(db, "collections")) for (const condition of collection.rule?.conditions ?? []) {
    if (condition.field !== "metaobject") continue;
    const parsed = parseDetailCondition(condition.value);
    if (parsed) of(parsed.entryId).collections.push({ id: collection.id, name: collection.name });
  }
  return uses;
}

function useSentence(what: string, use: { products: Array<{ name: string }>; collections: Array<{ name: string }> }) {
  const parts = [
    use.products.length ? `${use.products.length === 1 ? "1 product" : `${use.products.length} products`} (${use.products.slice(0, 2).map(product => product.name).join(", ")}${use.products.length > 2 ? "…" : ""})` : "",
    use.collections.length ? `the collection${use.collections.length === 1 ? "" : "s"} ${use.collections.map(collection => collection.name).join(", ")}` : "",
  ].filter(Boolean);
  return `${what} is used by ${parts.join(" and ")}, so it can't be deleted. Remove it there first, or set it to Draft to hide it from the storefront.`;
}

// ── Definitions ──

export function saveDefinition(db: Sqlite, id: string | null, value: unknown, seenEditedAt?: unknown): { status: 200; definition: MetaDefinition } | MetaRefusal {
  return db.transaction((): { status: 200; definition: MetaDefinition } | MetaRefusal => {
    const stored = id ? getDefinition(db, id) : undefined;
    if (id && !stored) return { status: 404, error: "That definition does not exist." };
    if (stored && seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_METAOBJECT };
    const newId = stored?.id ?? `meta-${crypto.randomUUID()}`;
    const takenTypes = new Set(listDefinitions(db).filter(definition => definition.id !== newId).map(definition => definition.type));
    const check = checkDefinition(value, { id: newId, stored, now: later(stored?.editedAt), takenTypes, hasEntries: listEntries(db, newId).length > 0 });
    if (check.errors) return { status: 400, error: Object.values(check.errors)[0] ?? "Check the definition.", errors: check.errors };
    write(db, DEFINITIONS, check.definition);
    // A field taken out of the definition takes its values with it.
    const keys = new Set(check.definition.fields.map(field => field.key));
    for (const entry of listEntries(db, newId)) {
      if (Object.keys(entry.values).every(key => keys.has(key))) continue;
      write(db, ENTRIES, { ...entry, values: Object.fromEntries(Object.entries(entry.values).filter(([key]) => keys.has(key))) });
    }
    return { status: 200, definition: check.definition };
  }).immediate();
}

export function deleteDefinition(db: Sqlite, id: string): { status: 200; deleted: number } | MetaRefusal {
  return db.transaction((): { status: 200; deleted: number } | MetaRefusal => {
    const definition = getDefinition(db, id);
    if (!definition) return { status: 404, error: "That definition does not exist." };
    const uses = entryUses(db);
    const entries = listEntries(db, id);
    const used = entries.find(entry => uses.has(entry.id));
    if (used) return { status: 400, error: useSentence(`${definition.name}'s entry ${entryLabel(used, definition)}`, uses.get(used.id)!) };
    for (const entry of entries) db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(ENTRIES, entry.id);
    db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(DEFINITIONS, id);
    return { status: 200, deleted: entries.length };
  }).immediate();
}

// ── Entries ──

export function saveEntry(db: Sqlite, definitionId: string, id: string | null, value: unknown, seenEditedAt?: unknown): { status: 200; entry: MetaEntry } | MetaRefusal {
  return db.transaction((): { status: 200; entry: MetaEntry } | MetaRefusal => {
    const definition = getDefinition(db, definitionId);
    if (!definition) return { status: 404, error: "That definition does not exist." };
    const stored = id ? getEntry(db, id) : undefined;
    if (id && (!stored || stored.definitionId !== definitionId)) return { status: 404, error: "That entry does not exist." };
    if (stored && seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_METAOBJECT };
    const entries = listEntries(db, definitionId);
    if (!stored && entries.length >= 500) return { status: 400, error: `${definition.name} has 500 entries, the most a definition can hold.` };
    const newId = stored?.id ?? `${definitionId}-${crypto.randomUUID().slice(0, 8)}`;
    const check = checkEntry(value, definition, { id: newId, stored, now: later(stored?.editedAt), takenHandles: new Set(entries.filter(entry => entry.id !== newId).map(entry => entry.handle)) });
    if (check.errors) return { status: 400, error: Object.values(check.errors)[0] ?? "Check the entry.", errors: check.errors };
    write(db, ENTRIES, check.entry);
    return { status: 200, entry: check.entry };
  }).immediate();
}

export function deleteEntry(db: Sqlite, id: string): { status: 200; deleted: true } | MetaRefusal {
  return db.transaction((): { status: 200; deleted: true } | MetaRefusal => {
    const entry = getEntry(db, id);
    if (!entry) return { status: 404, error: "That entry does not exist." };
    const definition = getDefinition(db, entry.definitionId);
    const use = entryUses(db).get(id);
    if (use) return { status: 400, error: useSentence(definition ? entryLabel(entry, definition) : entry.handle, use) };
    db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(ENTRIES, id);
    return { status: 200, deleted: true };
  }).immediate();
}

export const metaobjectLists = (db: Sqlite) => ({ definitions: listDefinitions(db), entries: listEntries(db) });
