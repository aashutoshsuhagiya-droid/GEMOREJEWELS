import "server-only";

import type Database from "better-sqlite3";
import { siteImageSlots } from "@/lib/site-images";
import { checkFileChange, cleanFileName, extensionFor, folderNameError, type FileErrors, type FileReference, type MediaFile, type MediaFolder } from "@/lib/files";

// The server side of Admin → Files. The files are the rows of media_store (made in src/lib/admin-repository.ts, where
// uploads are stored and served from /media/<id>); this module reads them with their names, alt text and folders,
// works out where the site uses each one, and changes them. The rules are in src/lib/files.ts.

type Sqlite = Database.Database;
type Row = { id: string; mime: string; size: number; width: number; height: number; created_at: string; name: string | null; alt: string | null; folder_id: string | null; kept: number };

const KIND_REFERENCES: Record<string, FileReference["kind"]> = { products: "product", collections: "collection", blog: "blog", seoPages: "seo" };

// Where the site uses each file: every record and setting whose saved text holds its address. Read once for all files.
function referencesOf(db: Sqlite, ids: readonly string[]): Map<string, FileReference[]> {
  const found = new Map<string, FileReference[]>(ids.map(id => [id, []]));
  if (!ids.length) return found;
  const needles = ids.map(id => [id, `/media/${id}`] as const);
  const add = (text: string, reference: () => FileReference) => { for (const [id, needle] of needles) if (text.includes(needle)) found.get(id)!.push(reference()); };
  for (const row of db.prepare("SELECT kind, id, json FROM entity_store").all() as Array<{ kind: string; id: string; json: string }>) {
    if (!row.json.includes("/media/")) continue;
    add(row.json, () => {
      const record = JSON.parse(row.json) as { name?: string; title?: string; slug?: string };
      const kind = KIND_REFERENCES[row.kind] ?? "other";
      if (kind === "product") return { kind, label: record.name ?? row.id, href: `/admin/products/${record.slug ?? row.id}` };
      if (kind === "collection") return { kind, label: record.name ?? row.id, href: `/admin/collections/${row.id}` };
      if (kind === "blog") return { kind, label: record.title ?? row.id, href: `/admin/blog/${row.id}` };
      if (kind === "seo") return { kind, label: `Search listing ${record.slug ?? row.id}`, href: "/admin/seo" };
      return { kind, label: `${row.kind} ${row.id}` };
    });
  }
  for (const row of db.prepare("SELECT key, json FROM meta_store").all() as Array<{ key: string; json: string }>) {
    if (!row.json.includes("/media/")) continue;
    if (row.key === "site-images") {
      const overrides = JSON.parse(row.json) as Record<string, { src?: string }>;
      for (const [key, override] of Object.entries(overrides)) {
        if (!override?.src) continue;
        const slot = siteImageSlots.find(candidate => candidate.key === key);
        add(override.src, () => ({ kind: "site-image", label: slot ? `${slot.group} · ${slot.label}` : `Site image ${key}`, href: "/admin/site-images" }));
      }
      continue;
    }
    add(row.json, () => ({ kind: "settings", label: row.key === "settings" ? "Store preferences" : row.key, href: "/admin/settings" }));
  }
  return found;
}

const toFile = (row: Row, references: FileReference[]): MediaFile => ({
  id: row.id, src: `/media/${row.id}`, name: row.name ?? "", ext: extensionFor(row.mime), mime: row.mime, size: row.size, width: row.width, height: row.height,
  alt: row.alt ?? "", folderId: row.folder_id, createdAt: row.created_at, kept: row.kept === 1, references,
});
const COLUMNS = "id, mime, size, width, height, created_at, name, alt, folder_id, kept";

export function listFolders(db: Sqlite): MediaFolder[] {
  return (db.prepare("SELECT id, name, created_at FROM media_folders").all() as Array<{ id: string; name: string; created_at: string }>)
    .map(row => ({ id: row.id, name: row.name, createdAt: row.created_at }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
}

// Newest first, as Shopify's list. A folder that has gone (it can't, but a hand-edited database could) reads as none.
export function listFiles(db: Sqlite): MediaFile[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM media_store ORDER BY created_at DESC, id`).all() as Row[];
  const folders = new Set(listFolders(db).map(folder => folder.id));
  const references = referencesOf(db, rows.map(row => row.id));
  return rows.map(row => toFile({ ...row, folder_id: row.folder_id && folders.has(row.folder_id) ? row.folder_id : null }, references.get(row.id) ?? []));
}

export function getFile(db: Sqlite, id: string): MediaFile | undefined {
  const row = db.prepare(`SELECT ${COLUMNS} FROM media_store WHERE id=?`).get(id) as Row | undefined;
  return row ? toFile(row, referencesOf(db, [row.id]).get(row.id) ?? []) : undefined;
}

export type FileRefusal = { status: 400 | 404; error: string; errors?: FileErrors };

// A file uploaded through Admin → Files: stored by the media route's rules (the caller checked the bytes), named, put
// in its folder and kept. The same picture uploaded again is the same file: it is kept and named if it was not.
export function addFile(db: Sqlite, file: { id: string; mime: string; bytes: Uint8Array; width: number; height: number; name: unknown; folderId: unknown }): MediaFile | FileRefusal {
  const folderId = typeof file.folderId === "string" && file.folderId ? file.folderId : null;
  if (folderId && !listFolders(db).some(folder => folder.id === folderId)) return { status: 400, error: "That folder no longer exists. Reload the page." };
  const name = cleanFileName(file.name) || `image-${file.id.slice(0, 8)}`;
  db.transaction(() => {
    db.prepare("INSERT OR IGNORE INTO media_store (id,mime,bytes,size,width,height,created_at,name,alt,folder_id,kept) VALUES (?,?,?,?,?,?,?,?,?,?,1)").run(file.id, file.mime, Buffer.from(file.bytes), file.bytes.byteLength, file.width, file.height, new Date().toISOString(), name, "", folderId);
    db.prepare("UPDATE media_store SET kept=1, name=COALESCE(NULLIF(name,''), ?), folder_id=COALESCE(?, folder_id) WHERE id=?").run(name, folderId, file.id);
  })();
  return getFile(db, file.id)!;
}

export function updateFile(db: Sqlite, id: string, input: unknown): { status: 200; file: MediaFile } | FileRefusal {
  if (!getFile(db, id)) return { status: 404, error: "That file does not exist." };
  const check = checkFileChange(input, listFolders(db));
  if (check.errors) return { status: 400, error: Object.values(check.errors)[0] ?? "Check the file's details.", errors: check.errors };
  // A file someone named or described is one they mean to keep.
  db.prepare("UPDATE media_store SET name=?, alt=?, folder_id=?, kept=1 WHERE id=?").run(check.value.name, check.value.alt, check.value.folderId, id);
  return { status: 200, file: getFile(db, id)! };
}

// Files the site uses are not deleted: a product, post or page would lose its picture. They are listed with why.
export function deleteFiles(db: Sqlite, ids: readonly string[]): { deleted: string[]; refused: Array<{ id: string; name: string; reason: string }> } {
  const files = new Map(listFiles(db).map(file => [file.id, file]));
  const deleted: string[] = [];
  const refused: Array<{ id: string; name: string; reason: string }> = [];
  db.transaction(() => {
    for (const id of new Set(ids)) {
      const file = files.get(id);
      if (!file) continue;
      if (file.references.length) {
        refused.push({ id, name: file.name || `image-${id.slice(0, 8)}`, reason: `It is used by ${file.references.map(reference => reference.label).slice(0, 3).join(", ")}${file.references.length > 3 ? ` and ${file.references.length - 3} more` : ""}. Remove it there first.` });
        continue;
      }
      db.prepare("DELETE FROM media_store WHERE id=?").run(id);
      deleted.push(id);
    }
  })();
  return { deleted, refused };
}

export function moveFiles(db: Sqlite, ids: readonly string[], folderId: unknown): { status: 200; moved: number } | FileRefusal {
  const target = typeof folderId === "string" && folderId ? folderId : null;
  if (target && !listFolders(db).some(folder => folder.id === target)) return { status: 400, error: "That folder no longer exists. Reload the page." };
  const move = db.prepare("UPDATE media_store SET folder_id=?, kept=1 WHERE id=?");
  let moved = 0;
  db.transaction(() => { for (const id of new Set(ids)) moved += move.run(target, id).changes; })();
  return { status: 200, moved };
}

export function createFolder(db: Sqlite, name: unknown): { status: 200; folder: MediaFolder } | FileRefusal {
  const error = folderNameError(name, listFolders(db));
  if (error) return { status: 400, error };
  const folder = { id: `folder-${crypto.randomUUID()}`, name: String(name).replace(/\s+/g, " ").trim(), createdAt: new Date().toISOString() };
  db.prepare("INSERT INTO media_folders (id,name,created_at) VALUES (?,?,?)").run(folder.id, folder.name, folder.createdAt);
  return { status: 200, folder };
}

export function renameFolder(db: Sqlite, id: unknown, name: unknown): { status: 200; folder: MediaFolder } | FileRefusal {
  const folders = listFolders(db);
  const folder = folders.find(entry => entry.id === id);
  if (!folder) return { status: 404, error: "That folder does not exist." };
  const error = folderNameError(name, folders, folder.id);
  if (error) return { status: 400, error };
  const renamed = { ...folder, name: String(name).replace(/\s+/g, " ").trim() };
  db.prepare("UPDATE media_folders SET name=? WHERE id=?").run(renamed.name, folder.id);
  return { status: 200, folder: renamed };
}

// Deleting a folder keeps its files: they move back to Files, outside any folder.
export function deleteFolder(db: Sqlite, id: unknown): { status: 200; moved: number } | FileRefusal {
  if (!listFolders(db).some(folder => folder.id === id)) return { status: 404, error: "That folder does not exist." };
  let moved = 0;
  db.transaction(() => {
    moved = db.prepare("UPDATE media_store SET folder_id=NULL WHERE folder_id=?").run(id).changes;
    db.prepare("DELETE FROM media_folders WHERE id=?").run(id);
  })();
  return { status: 200, moved };
}
