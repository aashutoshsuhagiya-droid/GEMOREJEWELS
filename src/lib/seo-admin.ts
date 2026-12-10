import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { collectionListRows } from "@/lib/collection-admin";
import { normalizeRedirect } from "@/lib/redirect-rules";
import { REDIRECT_IMPORT_MAX, altIsMissing, auditSeo, readAlt, suggestAlt, type SeoAudit, type SeoAuditInput } from "@/lib/seo-rules";
import type { AdminProduct, RedirectRule } from "@/shared/admin-types";

// What the Checklist and Alt text tabs of Admin → SEO are given, and the two changes they make: the alt text of
// product photos, and redirects read from a CSV file. The rules themselves are in src/lib/seo-rules.ts.

// One row per page a search engine can list: the home page, every product that is not archived, every collection
// page and every blog story. Each row says what its search listing still needs.
export function seoChecklist(): SeoAudit {
  const settings = adminRepository.getSettings();
  const home = adminRepository.findSeoPage("/");
  const inputs: SeoAuditInput[] = [{
    kind: "home", id: "home", name: "Home page", path: "/", editHref: "/admin/settings",
    title: settings.preferences.homePageTitle.trim() || home?.title || "",
    description: settings.preferences.metaDescription.trim() || home?.description || "",
    alts: [], live: true,
  }];

  for (const product of adminRepository.listProducts()) {
    if (product.status === "archived") continue;
    inputs.push({
      kind: "product", id: product.id, name: product.name, path: `/products/${product.slug}`, editHref: `/admin/products/${product.slug}#seo-title`,
      // An empty page title is not a gap: the page then uses the product's name, which the checklist marks as plain.
      title: product.seoTitle?.trim() || product.name,
      description: product.seoDescription?.trim() ?? "",
      alts: product.images.map(image => image.alt ?? ""),
      live: product.status === "active",
    });
  }

  for (const row of collectionListRows()) {
    const listing = adminRepository.findSeoPage(`/collections/${row.slug}`);
    inputs.push({
      kind: "collection", id: row.key, name: row.title, path: `/collections/${row.slug}`, editHref: `/admin/collections/${row.key}`,
      title: listing?.title.trim() || row.title,
      description: listing?.description.trim() ?? "",
      alts: [], live: !row.hidden,
    });
  }

  for (const post of adminRepository.list("blog")) {
    inputs.push({
      kind: "blog", id: post.id, name: post.title, path: `/blog/${post.slug}`, editHref: `/admin/blog?edit=${encodeURIComponent(post.id)}`,
      title: post.seoTitle?.trim() || post.title,
      // Without its own meta description a story shows its excerpt, which is written for exactly this.
      description: post.seoDescription?.trim() || post.excerpt.trim(),
      alts: [post.coverAlt ?? ""],
      live: post.status === "published",
    });
  }
  return auditSeo(inputs);
}

export type AltTextProduct = {
  id: string; slug: string; name: string; status: AdminProduct["status"];
  // suggestion: what "Fill the empty ones" would write for this photo.
  images: Array<{ src: string; alt: string; missing: boolean; suggestion: string }>;
};

// Every product with its photos, the ones that still need alt text first, then by name.
export function altTextProducts(): AltTextProduct[] {
  return adminRepository.listProducts().map(product => ({
    id: product.id, slug: product.slug, name: product.name, status: product.status,
    images: product.images.map((image, index) => ({ src: image.src, alt: image.alt ?? "", missing: altIsMissing(image.alt), suggestion: suggestAlt(product, index) })),
  })).sort((a, b) => Number(b.images.some(image => image.missing)) - Number(a.images.some(image => image.missing)) || a.name.localeCompare(b.name));
}

type AltOutcome = { status: 200; changed: number; missing: string[] } | { status: 400; error: string };

// Saves alt text for the photos of many products at once: items = [{ productId, images: [{ src, alt }] }].
// Everything is checked before anything is written. Only the alt text of the named photos changes: the stored
// product is written back with nothing else touched (updateProductFields), so its stock, its collections and its
// other fields stay as they are.
export function saveAltTexts(items: unknown, actor: string): AltOutcome {
  if (!Array.isArray(items) || !items.length || items.length > 250) return { status: 400, error: "Send the alt text of 1 to 250 products." };
  const wanted: Array<{ productId: string; alts: Map<string, string> }> = [];
  for (const item of items) {
    const record = item as { productId?: unknown; images?: unknown } | null;
    if (!record || typeof record.productId !== "string" || !Array.isArray(record.images) || record.images.length > 50) return { status: 400, error: "Each product needs its id and a list of photos." };
    const alts = new Map<string, string>();
    for (const image of record.images) {
      const photo = image as { src?: unknown; alt?: unknown } | null;
      if (!photo || typeof photo.src !== "string") return { status: 400, error: "Each photo needs its address." };
      const read = readAlt(photo.alt);
      if ("error" in read) return { status: 400, error: read.error };
      alts.set(photo.src, read.alt);
    }
    wanted.push({ productId: record.productId, alts });
  }

  let changed = 0;
  const missing: string[] = [];
  for (const { productId, alts } of wanted) {
    const stored = adminRepository.get("products", productId) as AdminProduct | undefined;
    if (!stored) { missing.push(productId); continue; }
    const images = stored.images.map(image => alts.has(image.src) ? { ...image, alt: alts.get(image.src) as string } : image);
    if (images.every((image, index) => image.alt === stored.images[index].alt)) continue;
    adminRepository.updateProductFields(productId, { images }, actor);
    changed += 1;
  }
  return { status: 200, changed, missing };
}

type ImportOutcome = { status: 200; saved: number; refused: Array<{ line: number; from: string; error: string }>; redirects: RedirectRule[] } | { status: 400; error: string };

// Saves the redirects of an imported CSV file: rows = [{ line, from, to, type }], as parseRedirectCsv reads them.
// Each row passes the same checks as a redirect typed into the form (src/lib/redirect-rules.ts), against the saved
// redirects and the rows before it. A row that fails is left out and comes back with its reason; the others are saved.
export function importRedirects(rows: unknown): ImportOutcome {
  if (!Array.isArray(rows) || !rows.length || rows.length > REDIRECT_IMPORT_MAX) return { status: 400, error: `Send 1 to ${REDIRECT_IMPORT_MAX} redirects.` };
  const refused: Array<{ line: number; from: string; error: string }> = [];
  let saved = 0;
  rows.forEach((row, index) => {
    const record = (row ?? {}) as { line?: unknown; from?: unknown; to?: unknown; type?: unknown };
    const line = typeof record.line === "number" && Number.isFinite(record.line) ? record.line : index + 1;
    const from = typeof record.from === "string" ? record.from : "";
    try {
      if (typeof record.from !== "string" || typeof record.to !== "string") throw new Error("The old and the new address are both needed.");
      const rule = normalizeRedirect({ id: `redirect-${crypto.randomUUID()}`, from: record.from, to: record.to, type: record.type ?? 301, hits: 0, active: true }, adminRepository.list("redirects"));
      adminRepository.upsert("redirects", rule);
      saved += 1;
    } catch (error) {
      refused.push({ line, from, error: error instanceof Error ? error.message : "This redirect could not be saved." });
    }
  });
  return { status: 200, saved, refused, redirects: adminRepository.list("redirects") };
}
