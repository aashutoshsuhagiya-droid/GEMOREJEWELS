import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { entryUses, getDefinition, getEntry, listDefinitions, listEntries } from "@/lib/metaobject-store";
import { entryLabel, metaobjectStats, type MetaDefinition, type MetaEntry } from "@/lib/metaobjects";

// What the Metaobjects screens are handed by their server pages.

export type EntryUse = { products: Array<{ id: string; name: string; slug: string }>; collections: Array<{ id: string; name: string }> };
export type DefinitionRow = MetaDefinition & { entries: number; active: number; draft: number };
export type MetaobjectsIndexData = {
  definitions: DefinitionRow[];
  stats: ReturnType<typeof metaobjectStats>;
  recent: Array<{ id: string; label: string; definitionId: string; definitionName: string }>;
  totalEntries: number;
};

export function metaobjectsIndexData(): MetaobjectsIndexData {
  return adminRepository.metaobjects(db => {
    const definitions = listDefinitions(db);
    const entries = listEntries(db);
    const byId = new Map(definitions.map(definition => [definition.id, definition]));
    return {
      definitions: definitions.map(definition => {
        const own = entries.filter(entry => entry.definitionId === definition.id);
        return { ...definition, entries: own.length, active: own.filter(entry => entry.status === "active").length, draft: own.filter(entry => entry.status === "draft").length };
      }),
      stats: metaobjectStats(definitions, entries, adminRepository.listProducts()),
      recent: entries.slice(0, 4).flatMap(entry => { const definition = byId.get(entry.definitionId); return definition ? [{ id: entry.id, label: entryLabel(entry, definition), definitionId: definition.id, definitionName: definition.name }] : []; }),
      totalEntries: entries.length,
    };
  });
}

export type DefinitionEditorData = { definition: MetaDefinition | null; entries: number; takenTypes: string[] };
export function definitionEditorData(id: string | null): DefinitionEditorData | undefined {
  return adminRepository.metaobjects(db => {
    const definition = id ? getDefinition(db, id) : null;
    if (id && !definition) return undefined;
    return { definition: definition ?? null, entries: definition ? listEntries(db, definition.id).length : 0, takenTypes: listDefinitions(db).filter(entry => entry.id !== id).map(entry => entry.type) };
  });
}

export type EntriesData = { definition: MetaDefinition; entries: Array<MetaEntry & { label: string; products: number; collections: number }> };
export function entriesData(definitionId: string): EntriesData | undefined {
  return adminRepository.metaobjects(db => {
    const definition = getDefinition(db, definitionId);
    if (!definition) return undefined;
    const uses = entryUses(db);
    return { definition, entries: listEntries(db, definitionId).map(entry => ({ ...entry, label: entryLabel(entry, definition), products: uses.get(entry.id)?.products.length ?? 0, collections: uses.get(entry.id)?.collections.length ?? 0 })) };
  });
}

export type EntryEditorData = { definition: MetaDefinition; entry: MetaEntry | null; takenHandles: string[]; use: EntryUse };
export function entryEditorData(definitionId: string, entryId: string | null): EntryEditorData | undefined {
  return adminRepository.metaobjects(db => {
    const definition = getDefinition(db, definitionId);
    if (!definition) return undefined;
    const entry = entryId ? getEntry(db, entryId) : null;
    if (entryId && (!entry || entry.definitionId !== definitionId)) return undefined;
    return {
      definition, entry: entry ?? null,
      takenHandles: listEntries(db, definitionId).filter(other => other.id !== entryId).map(other => other.handle),
      use: (entryId ? entryUses(db).get(entryId) : undefined) ?? { products: [], collections: [] },
    };
  });
}
