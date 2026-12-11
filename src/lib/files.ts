// Admin → Files: every image uploaded to the site (product photos, blog pictures, site images, and files uploaded
// here), like Shopify's Content → Files. Each file has a name, alt text and a folder, and the list says where the
// site uses it. Pure, with no runtime imports, so tests/domain.test.mjs can load it. The server side is
// src/lib/file-store.ts and the screen src/components/admin/files/.

export type FileReference = { kind: "product" | "collection" | "blog" | "site-image" | "seo" | "settings" | "other"; label: string; href?: string };
export type MediaFile = {
  id: string;            // the hash and type, as in /media/<id>
  src: string;           // /media/<id>
  name: string;          // without the extension; "" for an upload saved before files had names
  ext: string;           // webp, png or jpg
  mime: string;
  size: number;          // bytes
  width: number;
  height: number;
  alt: string;
  folderId: string | null;
  createdAt: string;
  kept: boolean;         // uploaded here: never removed by the clean-up of unused uploads
  references: FileReference[];
};
export type MediaFolder = { id: string; name: string; createdAt: string };

export const FILE_LIMITS = { name: 120, alt: 512, folder: 60, folders: 100, bulk: 250 } as const;
export const FILES_PER_PAGE = 50;
// A file uploaded here is kept at up to this size: a camera photo is reduced in the browser to fit the 4 MB limit.
export const FILE_UPLOAD_SIZE = { width: 2400, height: 2400 } as const;

// ── Names ──

// A file's name as typed or as it came from the computer: no folder path, no extension, no characters that would
// look broken in a list, one line, at most 120 characters.
export function cleanFileName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let name = raw.trim().replace(/\\/g, "/").split("/").pop()?.trim() ?? "";
  name = name.replace(/\.(?:jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i, "");
  name = name.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").replace(/\s+/g, " ").trim();
  return name.slice(0, FILE_LIMITS.name).trim();
}
export const extensionFor = (mime: string) => mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
// What the list shows: the name, or for an upload saved before files had names, "image-" and its first characters.
export const displayFileName = (file: Pick<MediaFile, "name" | "id">) => file.name || `image-${file.id.slice(0, 8)}`;

// Shopify's sizes: 849.58 KB, 1.62 MB (1 KB = 1,000 bytes).
export function formatFileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${trim(bytes / 1000)} KB`;
  return `${trim(bytes / 1_000_000)} MB`;
}
const trim = (value: number) => (Math.round(value * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

// ── Where a file is used ──

const NOUNS: Record<FileReference["kind"], [string, string]> = {
  product: ["product", "products"], collection: ["collection", "collections"], blog: ["blog post", "blog posts"],
  "site-image": ["site image", "site images"], seo: ["search listing", "search listings"], settings: ["store setting", "store settings"], other: ["record", "records"],
};
// The References column: "1 product", "2 blog posts", "1 product, 1 site image", or "" when the site does not use it.
export function referenceSummary(references: readonly FileReference[]): string {
  const counts = new Map<FileReference["kind"], number>();
  for (const reference of references) counts.set(reference.kind, (counts.get(reference.kind) ?? 0) + 1);
  return [...counts].map(([kind, count]) => `${count} ${NOUNS[kind][count === 1 ? 0 : 1]}`).join(", ");
}

// ── Checking a change ──

export type FileErrors = Partial<Record<"name" | "alt" | "folderId", string>>;
export function checkFileChange(input: unknown, folders: readonly MediaFolder[]): { value: { name: string; alt: string; folderId: string | null }; errors?: undefined } | { errors: FileErrors; value?: undefined } {
  const record = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const errors: FileErrors = {};
  const typed = typeof record.name === "string" ? record.name : "";
  const name = cleanFileName(typed);
  if (!name) errors.name = "Enter a file name.";
  else if (typed.trim().length > FILE_LIMITS.name + 5) errors.name = `A file name can be up to ${FILE_LIMITS.name} characters.`;
  const alt = typeof record.alt === "string" ? record.alt.replace(/\s+/g, " ").trim() : "";
  if (alt.length > FILE_LIMITS.alt) errors.alt = `Alt text can be up to ${FILE_LIMITS.alt} characters.`;
  const folderId = typeof record.folderId === "string" && record.folderId ? record.folderId : null;
  if (folderId && !folders.some(folder => folder.id === folderId)) errors.folderId = "That folder no longer exists.";
  return Object.keys(errors).length ? { errors } : { value: { name, alt, folderId } };
}

export function folderNameError(raw: unknown, folders: readonly MediaFolder[], ownId?: string): string | null {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) return "Enter a folder name.";
  if (name.length > FILE_LIMITS.folder) return `A folder name can be up to ${FILE_LIMITS.folder} characters.`;
  if (/[\u0000-\u001f\u007f<>/\\]/.test(name)) return "A folder name can't contain / \\ < or >.";
  if (folders.some(folder => folder.id !== ownId && folder.name.toLowerCase() === name.toLowerCase())) return `There is already a folder named "${name}".`;
  if (!ownId && folders.length >= FILE_LIMITS.folders) return `There can be up to ${FILE_LIMITS.folders} folders.`;
  return null;
}

// ── The list ──

export type FileView = "all" | "used" | "unused";
export type FileSort = "date-desc" | "date-asc" | "name" | "size-desc" | "size-asc";
export const FILE_VIEWS: ReadonlyArray<{ value: FileView; label: string }> = [{ value: "all", label: "All" }, { value: "used", label: "In use" }, { value: "unused", label: "Not in use" }];
export const FILE_SORTS: ReadonlyArray<{ value: FileSort; label: string }> = [
  { value: "date-desc", label: "Date added (newest first)" }, { value: "date-asc", label: "Date added (oldest first)" },
  { value: "name", label: "File name A–Z" }, { value: "size-desc", label: "Size (largest first)" }, { value: "size-asc", label: "Size (smallest first)" },
];

// folderId: undefined for every file, null for the files outside any folder, or a folder's id.
export function filterFiles(files: readonly MediaFile[], options: { view: FileView; query: string; folderId?: string | null }): MediaFile[] {
  const words = options.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return files.filter(file => {
    if (options.view === "used" && !file.references.length) return false;
    if (options.view === "unused" && file.references.length) return false;
    if (options.folderId !== undefined && file.folderId !== options.folderId) return false;
    const haystack = `${displayFileName(file)}.${file.ext} ${file.alt}`.toLowerCase();
    return words.every(word => haystack.includes(word));
  });
}

export function sortFiles(files: readonly MediaFile[], sort: FileSort): MediaFile[] {
  const sorted = [...files];
  const byDate = (a: MediaFile, b: MediaFile) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  if (sort === "date-desc") sorted.sort((a, b) => byDate(b, a));
  if (sort === "date-asc") sorted.sort(byDate);
  if (sort === "name") sorted.sort((a, b) => displayFileName(a).localeCompare(displayFileName(b), "en", { sensitivity: "base", numeric: true }) || byDate(a, b));
  if (sort === "size-desc") sorted.sort((a, b) => b.size - a.size || byDate(b, a));
  if (sort === "size-asc") sorted.sort((a, b) => a.size - b.size || byDate(b, a));
  return sorted;
}

// One page of the list, and the "1-50" Shopify shows beside the arrows.
export function pageOfFiles<T>(files: readonly T[], page: number, perPage = FILES_PER_PAGE): { items: T[]; page: number; pages: number; label: string } {
  const pages = Math.max(1, Math.ceil(files.length / perPage));
  const current = Math.min(pages, Math.max(1, Math.floor(page) || 1));
  const start = (current - 1) * perPage;
  const items = files.slice(start, start + perPage);
  return { items, page: current, pages, label: files.length ? `${start + 1}-${start + items.length}` : "0" };
}
