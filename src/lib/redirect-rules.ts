import type { RedirectRule } from "@/shared/admin-types";

// The checks every saved redirect passes: Admin → SEO → Redirects (src/app/api/admin/[resource]/route.ts) and the
// redirect a collection leaves behind when its URL handle changes (src/lib/admin-repository.ts).
// `existing` is every stored redirect. Throws with the reason when the rule cannot be saved.
export function normalizeRedirect(value: Record<string, unknown>, existing: readonly RedirectRule[]): RedirectRule {
  const cleanPath = (raw: unknown) => String(raw ?? "").trim().replace(/\/{2,}/g, "/");
  const from = cleanPath(value.from);
  const to = cleanPath(value.to);
  const type = Number(value.type);

  if (!from.startsWith("/") || from === "/" || from.includes("..") || /[\\?#\u0000-\u001f\u007f]/.test(from)) {
    throw new Error("Redirect sources must be internal paths such as /old-page.");
  }
  if (!to.startsWith("/") || to.includes("..") || /[\\?#\u0000-\u001f\u007f]/.test(to)) {
    throw new Error("Redirect destinations must be safe internal paths.");
  }
  if (from === to) throw new Error("A redirect cannot point to itself.");
  if (type !== 301 && type !== 302) throw new Error("Redirect type must be 301 or 302.");

  const id = String(value.id);
  const active = typeof value.active === "boolean" ? value.active : true;
  if (existing.some(rule => rule.id !== id && rule.from === from)) throw new Error("A redirect already uses that source path.");
  if (active) {
    const visited = new Set<string>();
    let cursor = to;
    while (!visited.has(cursor)) {
      if (cursor === from) throw new Error("That redirect would create a loop.");
      visited.add(cursor);
      const next = existing.find(rule => rule.id !== id && rule.active && rule.from === cursor);
      if (!next) break;
      cursor = next.to;
    }
  }

  return {
    id,
    from,
    to,
    type,
    hits: typeof value.hits === "number" && value.hits >= 0 ? Math.floor(value.hits) : 0,
    active,
  };
}
