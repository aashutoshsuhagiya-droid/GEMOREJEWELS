import "server-only";

import type Database from "better-sqlite3";
import type { BlogPost, RedirectRule } from "@/shared/admin-types";
import { normalizeRedirect } from "@/lib/redirect-rules";
import { blogVisibility, checkBlogPost, isPostLive, type BlogErrors, type BlogVisibility } from "@/lib/blog-posts";

// The server side of Admin → Blog posts. The rules are in src/lib/blog-posts.ts and the body's format in
// src/lib/blog-content.ts. Posts stay entity_store rows of the kind "blog" (the storefront, the SEO screen and the data
// export read them as before), and they change only through the functions here: the generic admin route refuses to
// write them, because the body must pass sanitizeBlogHtml.

type Sqlite = Database.Database;
const KIND = "blog";

export type BlogRow = BlogPost & { visibility: BlogVisibility };
export type BlogRefusal = { status: 400 | 404 | 409; error: string; errors?: BlogErrors; post?: BlogRow };
export const STALE_POST = "This blog post was changed in another tab. Reload to see the changes.";
export const MISSING_POST = "That blog post does not exist.";

const readAll = <T>(db: Sqlite, kind: string) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(kind) as Array<{ json: string }>).map(row => JSON.parse(row.json) as T);
const readOne = (db: Sqlite, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(KIND, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as BlogPost : undefined; };
const write = <T extends { id: string }>(db: Sqlite, kind: string, value: T) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(kind, value.id, JSON.stringify(value), new Date().toISOString());
const later = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
const withVisibility = (post: BlogPost, now: number): BlogRow => ({ ...post, visibility: blogVisibility(post, now) });

// Newest first by the date each shows from, as the journal lists them.
const byDate = (a: BlogPost, b: BlogPost) => Date.parse(b.publishDate) - Date.parse(a.publishDate) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.id.localeCompare(b.id);

export function listPosts(db: Sqlite, now: number = Date.now()): BlogRow[] {
  return readAll<BlogPost>(db, KIND).sort(byDate).map(post => withVisibility(post, now));
}
export function getPost(db: Sqlite, id: string, now: number = Date.now()): BlogRow | undefined {
  const post = readOne(db, id);
  return post ? withVisibility(post, now) : undefined;
}
// What the storefront lists: published posts whose time has come.
export const livePosts = (db: Sqlite, now: number = Date.now()) => readAll<BlogPost>(db, KIND).filter(post => isPostLive(post, now)).sort(byDate);

const takenHandles = (db: Sqlite, id: string) => new Set(readAll<BlogPost>(db, KIND).filter(post => post.id !== id).map(post => post.slug));
const refused = (errors: BlogErrors): BlogRefusal => ({ status: 400, error: Object.values(errors)[0] ?? "Check the post's fields.", errors });

// A changed handle leaves the old address pointing at the new one (Shopify's "Create a URL redirect"), and a redirect
// from the new address, left by an earlier change, is switched off so it does not hide the post.
function redirectHandle(db: Sqlite, previous: BlogPost, next: BlogPost, leaveRedirect: boolean) {
  if (previous.slug === next.slug) return;
  const path = `/blog/${next.slug}`;
  const rules = readAll<RedirectRule>(db, "redirects");
  for (const rule of rules) if (rule.active && rule.from === path) write(db, "redirects", { ...rule, active: false });
  if (!leaveRedirect) return;
  const oldPath = `/blog/${previous.slug}`;
  const existing = rules.find(rule => rule.from === oldPath);
  write(db, "redirects", normalizeRedirect({ id: existing?.id ?? `redirect-${crypto.randomUUID()}`, from: oldPath, to: path, type: 301, hits: existing?.hits ?? 0, active: true }, readAll<RedirectRule>(db, "redirects")));
}

export function createPost(db: Sqlite, value: unknown, defaultAuthor: string): { status: 200; post: BlogRow } | BlogRefusal {
  return db.transaction((): { status: 200; post: BlogRow } | BlogRefusal => {
    const id = `blog-${crypto.randomUUID()}`;
    const check = checkBlogPost(value, { id, now: new Date().toISOString(), takenHandles: takenHandles(db, id), defaultAuthor });
    if (check.errors) return refused(check.errors);
    write(db, KIND, check.post);
    return { status: 200, post: withVisibility(check.post, Date.now()) };
  }).immediate();
}

// seenEditedAt is the editedAt the page was opened with (null for a post saved before posts had one). Out of date,
// nothing changes and the answer is 409 with the stored post.
export function updatePost(db: Sqlite, id: string, value: unknown, seenEditedAt: unknown, leaveRedirect: boolean, defaultAuthor: string): { status: 200; post: BlogRow } | BlogRefusal {
  return db.transaction((): { status: 200; post: BlogRow } | BlogRefusal => {
    const stored = readOne(db, id);
    if (!stored) return { status: 404, error: MISSING_POST };
    if (seenEditedAt !== (stored.editedAt ?? null)) return { status: 409, error: STALE_POST, post: withVisibility(stored, Date.now()) };
    const check = checkBlogPost(value, { id, stored, now: later(stored.editedAt), takenHandles: takenHandles(db, id), defaultAuthor });
    if (check.errors) return refused(check.errors);
    redirectHandle(db, stored, check.post, leaveRedirect);
    write(db, KIND, check.post);
    return { status: 200, post: withVisibility(check.post, Date.now()) };
  }).immediate();
}

export function deletePost(db: Sqlite, id: string, seenEditedAt?: unknown): { status: 200; deleted: true } | BlogRefusal {
  return db.transaction((): { status: 200; deleted: true } | BlogRefusal => {
    const stored = readOne(db, id);
    if (!stored) return { status: 404, error: MISSING_POST };
    if (seenEditedAt !== undefined && seenEditedAt !== (stored.editedAt ?? null)) return { status: 409, error: STALE_POST, post: withVisibility(stored, Date.now()) };
    db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(KIND, id);
    return { status: 200, deleted: true };
  }).immediate();
}
