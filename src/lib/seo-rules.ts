// The rules of Admin → SEO that need neither the database nor the browser:
//
//   - the checklist: what is wrong with each page's search listing and photos, and how serious it is;
//   - the alt text a photo gets when the admin asks for the empty ones to be filled;
//   - what robots.txt says, and which edits of it are refused;
//   - how a pasted or uploaded CSV of redirects is read;
//   - which redirects are written when a page's address changes or the page is deleted;
//   - which Google codes are accepted.
//
// Used by src/lib/seo-admin.ts, src/lib/admin-repository.ts, the routes under src/app/api/admin/seo-*, the screens in
// src/components/admin/seo and tests/seo.test.mjs. It has no runtime imports, so the tests load it with Node.

import type { RedirectRule } from "@/shared/admin-types";

// ---- Limits. The counters in the editors show the same numbers.

export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;
export const DESCRIPTION_SHORT = 70;
export const ALT_LIMIT = 125;
// What the server stores at most. Longer text is refused, not cut.
export const TITLE_MAX = 150;
export const DESCRIPTION_MAX = 500;

// ---- Checklist

export type SeoAuditKind = "home" | "product" | "collection" | "blog";
export type SeoAuditInput = {
  kind: SeoAuditKind;
  id: string;
  name: string;          // what the admin calls the page: the product's name, the collection's title, "Home page"
  path: string;          // its address on the storefront
  editHref: string;      // where the admin fixes it
  title: string;         // the page title written for search engines, "" when none
  description: string;   // the meta description written for search engines, "" when none
  alts: string[];        // the alt text of each photo the page owns, in order
  live: boolean;         // false for a draft: listed, but greyed
};
export type SeoIssueCode =
  | "title-missing" | "title-plain" | "title-long" | "title-duplicate"
  | "description-missing" | "description-short" | "description-long" | "description-duplicate"
  | "alt-missing";
export type SeoIssue = { code: SeoIssueCode; level: "red" | "yellow"; text: string };
export type SeoStatus = "red" | "yellow" | "green";
export type SeoAuditRow = SeoAuditInput & { issues: SeoIssue[]; status: SeoStatus };
export type SeoAudit = { rows: SeoAuditRow[]; counts: Record<SeoStatus, number>; score: number };

// A photo has no alt text when the field is empty, or still holds the "Placeholder …" text the sample products came with.
export function altIsMissing(alt: unknown) {
  const text = typeof alt === "string" ? alt.trim() : "";
  return !text || /placeholder/i.test(text);
}

const sameText = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const KIND_ORDER: Record<SeoAuditKind, number> = { home: 0, product: 1, collection: 2, blog: 3 };
const STATUS_ORDER: Record<SeoStatus, number> = { red: 0, yellow: 1, green: 2 };

function othersText(names: string[]) {
  return names.length === 1 ? names[0] : `${names[0]} and ${names.length - 1} more`;
}

// Red: search engines get nothing useful, or cannot tell two pages apart. Yellow: it works, and can be better.
// Rows come back worst first, then home, products, collections, blog posts, each by name.
export function auditSeo(inputs: readonly SeoAuditInput[]): SeoAudit {
  const byTitle = new Map<string, SeoAuditInput[]>();
  const byDescription = new Map<string, SeoAuditInput[]>();
  for (const input of inputs) {
    const title = sameText(input.title);
    const description = sameText(input.description);
    if (title) byTitle.set(title, [...(byTitle.get(title) ?? []), input]);
    if (description) byDescription.set(description, [...(byDescription.get(description) ?? []), input]);
  }

  const rows = inputs.map((input): SeoAuditRow => {
    const issues: SeoIssue[] = [];
    const title = input.title.trim();
    const description = input.description.trim();

    if (!title) issues.push({ code: "title-missing", level: "red", text: "No page title." });
    else {
      const twins = (byTitle.get(sameText(title)) ?? []).filter(other => other !== input).map(other => other.name);
      if (twins.length) issues.push({ code: "title-duplicate", level: "red", text: `Same page title as ${othersText(twins)}.` });
      if (title.length > TITLE_LIMIT) issues.push({ code: "title-long", level: "yellow", text: `Page title is ${title.length} characters. Keep it to ${TITLE_LIMIT}.` });
      if (input.kind === "product" && sameText(title) === sameText(input.name)) issues.push({ code: "title-plain", level: "yellow", text: "Page title is only the product's name. Add the stone, shape and metal." });
    }

    if (!description) issues.push({ code: "description-missing", level: "red", text: "No meta description." });
    else {
      const twins = (byDescription.get(sameText(description)) ?? []).filter(other => other !== input).map(other => other.name);
      if (twins.length) issues.push({ code: "description-duplicate", level: "yellow", text: `Same meta description as ${othersText(twins)}.` });
      if (description.length > DESCRIPTION_LIMIT) issues.push({ code: "description-long", level: "yellow", text: `Meta description is ${description.length} characters. Keep it to ${DESCRIPTION_LIMIT}.` });
      else if (description.length < DESCRIPTION_SHORT) issues.push({ code: "description-short", level: "yellow", text: `Meta description is only ${description.length} characters. Aim for 140 to ${DESCRIPTION_LIMIT}.` });
    }

    const missingAlts = input.alts.filter(altIsMissing).length;
    if (missingAlts) issues.push({ code: "alt-missing", level: "red", text: `${missingAlts} of ${input.alts.length} photo${input.alts.length === 1 ? "" : "s"} ${missingAlts === 1 ? "has" : "have"} no alt text.` });

    const status: SeoStatus = issues.some(issue => issue.level === "red") ? "red" : issues.length ? "yellow" : "green";
    return { ...input, issues, status };
  }).sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));

  const counts: Record<SeoStatus, number> = { red: 0, yellow: 0, green: 0 };
  for (const row of rows) counts[row.status] += 1;
  return { rows, counts, score: rows.length ? Math.round(counts.green / rows.length * 100) : 100 };
}

// ---- Alt text

// The alt text a photo gets from "Fill the empty ones": the product's name, its shape when the name does not say it,
// and the metal it opens on, for example "Aaria Classic Solitaire, Round, in Platinum". Later photos add their number,
// so no two photos of a product read the same.
export function suggestAlt(product: { name: string; shape?: string; metal?: readonly string[] }, index: number) {
  const name = product.name.trim();
  const shape = (product.shape ?? "").trim();
  const metal = (product.metal?.[0] ?? "").trim();
  const withShape = shape && !name.toLowerCase().includes(shape.toLowerCase()) ? `${name}, ${shape},` : name;
  const base = metal && !name.toLowerCase().includes(metal.toLowerCase()) ? `${withShape} in ${metal}` : withShape.replace(/,$/, "");
  const text = index > 0 ? `${base}, view ${index + 1}` : base;
  return text.slice(0, ALT_LIMIT);
}

// One alt text from the admin: trimmed, on one line. Returns the reason when it cannot be saved.
export function readAlt(value: unknown): { alt: string } | { error: string } {
  if (typeof value !== "string") return { error: "Alt text must be text." };
  const alt = value.replace(/\s+/g, " ").trim();
  if (alt.length > ALT_LIMIT) return { error: `Alt text can have ${ALT_LIMIT} characters at most.` };
  return { alt };
}

// ---- Search listing fields that are stored on a record (blog posts)

export function readListingText(value: unknown, label: string, max: number): { text: string } | { error: string } {
  if (value === undefined || value === null) return { text: "" };
  if (typeof value !== "string") return { error: `${label} must be text.` };
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length > max) return { error: `${label} can have ${max} characters at most.` };
  return { text };
}

// ---- robots.txt

// Pages no search engine should list: the admin, the site's own data addresses, and the pages that are different for
// every visitor.
export const ROBOTS_BLOCKED = ["/admin", "/api", "/cart", "/checkout", "/account", "/login", "/search", "/invoice"];
export const ROBOTS_MAX = 5000;
const ROBOTS_FIELDS = new Set(["user-agent", "allow", "disallow", "crawl-delay", "sitemap", "host"]);

export function defaultRobots(sitemapUrl: string) {
  return ["User-agent: *", "Allow: /", ...ROBOTS_BLOCKED.map(path => `Disallow: ${path}`), "", `Sitemap: ${sitemapUrl}`].join("\n");
}

type RobotsLine = { field: string; value: string };
function robotsLines(text: string): RobotsLine[] {
  return text.split("\n").map(line => line.replace(/#.*$/, "").trim()).filter(Boolean).map(line => {
    const colon = line.indexOf(":");
    return colon < 0 ? { field: "", value: line } : { field: line.slice(0, colon).trim().toLowerCase(), value: line.slice(colon + 1).trim() };
  });
}

// True when the text tells every crawler to stay out of the whole site: a "Disallow: /" in a group for "User-agent: *"
// with no "Allow" line in that group.
export function robotsBlocksEverything(text: string) {
  let agents: string[] = [];
  let rules: RobotsLine[] = [];
  let lastWasAgent = false;
  const groups: Array<{ agents: string[]; rules: RobotsLine[] }> = [];
  for (const line of robotsLines(text)) {
    if (line.field === "user-agent") {
      if (!lastWasAgent) { agents = []; rules = []; groups.push({ agents, rules }); }
      agents.push(line.value);
      lastWasAgent = true;
    } else {
      if (line.field === "allow" || line.field === "disallow") rules.push(line);
      lastWasAgent = false;
    }
  }
  return groups.some(group => group.agents.includes("*") && group.rules.some(rule => rule.field === "disallow" && rule.value === "/") && !group.rules.some(rule => rule.field === "allow" && rule.value));
}

// The robots.txt the admin typed. "" means: go back to the site's own. Returns the reason when it cannot be saved.
export function readRobotsInput(value: unknown): { text: string } | { error: string } {
  if (typeof value !== "string") return { error: "robots.txt must be text." };
  const text = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").split("\n").map(line => line.trimEnd()).join("\n").trim();
  if (!text) return { text: "" };
  if (text.length > ROBOTS_MAX) return { error: `robots.txt can have ${ROBOTS_MAX.toLocaleString("en-US")} characters at most.` };
  const lines = robotsLines(text);
  const unknown = lines.find(line => !ROBOTS_FIELDS.has(line.field));
  if (unknown) return { error: `robots.txt cannot have the line "${unknown.field ? `${unknown.field}: ` : ""}${unknown.value}". Each line starts with User-agent, Allow, Disallow, Crawl-delay or Sitemap.` };
  if (!lines.some(line => line.field === "user-agent")) return { error: "robots.txt needs a \"User-agent:\" line before its rules." };
  const first = lines.find(line => line.field !== "sitemap" && line.field !== "host");
  if (first && first.field !== "user-agent") return { error: "robots.txt needs a \"User-agent:\" line before its rules." };
  const badPath = lines.find(line => (line.field === "allow" || line.field === "disallow") && line.value && !/^[/*]/.test(line.value));
  if (badPath) return { error: `"${badPath.value}" is not a path. Paths start with /.` };
  if (robotsBlocksEverything(text)) return { error: "This would hide the whole site from every search engine. Remove \"Disallow: /\" under \"User-agent: *\"." };
  return { text };
}

// What /robots.txt answers: the admin's text when there is one, otherwise the site's own. The sitemap is always named.
export function robotsText(saved: string | undefined, sitemapUrl: string) {
  const text = (saved ?? "").trim();
  if (!text) return `${defaultRobots(sitemapUrl)}\n`;
  return robotsLines(text).some(line => line.field === "sitemap") ? `${text}\n` : `${text}\n\nSitemap: ${sitemapUrl}\n`;
}

// ---- Redirects from a CSV file

export const REDIRECT_IMPORT_MAX = 500;
export type RedirectCsvRow = { line: number; from: string; to: string; type: 301 | 302 };
export type RedirectCsvError = { line: number; error: string };

function csvCells(line: string) {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === "\"" && line[index + 1] === "\"") { cell += "\""; index += 1; }
      else if (char === "\"") quoted = false;
      else cell += char;
    } else if (char === "\"") quoted = true;
    else if (char === "," || char === ";" || char === "\t") { cells.push(cell.trim()); cell = ""; }
    else cell += char;
  }
  cells.push(cell.trim());
  return cells;
}

// A full address of the old page (https://old-shop.example/rings/a) is cut down to its path.
function pathOfSource(value: string) {
  if (!/^https?:\/\//i.test(value)) return value;
  try { return new URL(value).pathname; } catch { return value; }
}

// Reads "old address, new address[, 301 or 302]" lines. A first line that names the columns is skipped. Each line
// that cannot be a redirect comes back with its line number and the reason; the checks against the saved redirects
// (same source twice, loops) happen on the server when the rows are saved.
export function parseRedirectCsv(text: string): { rows: RedirectCsvRow[]; errors: RedirectCsvError[] } {
  const rows: RedirectCsvRow[] = [];
  const errors: RedirectCsvError[] = [];
  const seen = new Map<string, number>();
  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r\n|\n|\r/);
  lines.forEach((raw, index) => {
    const line = index + 1;
    if (!raw.trim()) return;
    const cells = csvCells(raw);
    const first = cells[0] ?? "";
    // The header row: its first cell is a word, not an address.
    if (index === 0 && !first.startsWith("/") && !/^https?:\/\//i.test(first)) return;
    if (rows.length >= REDIRECT_IMPORT_MAX) {
      if (!errors.some(error => error.error.startsWith("Only the first"))) errors.push({ line, error: `Only the first ${REDIRECT_IMPORT_MAX} redirects of a file are read. Import the rest as a second file.` });
      return;
    }
    const from = pathOfSource(first).replace(/\/{2,}/g, "/");
    const to = (cells[1] ?? "").replace(/\/{2,}/g, "/");
    const typeCell = (cells[2] ?? "").trim();
    if (!from.startsWith("/") || from === "/") { errors.push({ line, error: `"${first}" is not an old address. It starts with /, for example /old-ring.` }); return; }
    if (!to) { errors.push({ line, error: "The new address is missing." }); return; }
    if (/^https?:\/\//i.test(cells[1] ?? "")) { errors.push({ line, error: "The new address must be a page of this site, written from the /, for example /products/aaria-classic-solitaire." }); return; }
    if (!to.startsWith("/")) { errors.push({ line, error: `"${to}" is not an address on this site. It starts with /.` }); return; }
    if (typeCell && typeCell !== "301" && typeCell !== "302") { errors.push({ line, error: `"${typeCell}" is not a redirect type. Use 301 (moved for good) or 302 (moved for now), or leave it out.` }); return; }
    if (seen.has(from)) { errors.push({ line, error: `${from} is already on line ${seen.get(from)}.` }); return; }
    seen.set(from, line);
    rows.push({ line, from, to, type: typeCell === "302" ? 302 : 301 });
  });
  return { rows, errors };
}

// ---- Redirects the site writes by itself

// A page appeared at `path` (a new product, or one that moved here). A saved redirect away from that address would
// never be followed again, and would mislead in the list, so it is switched off.
export function claimPathWrites(existing: readonly RedirectRule[], path: string): RedirectRule[] {
  return existing.filter(rule => rule.active && rule.from === path).map(rule => ({ ...rule, active: false }));
}

// A page left `oldPath`. Returns the redirects to write so the old address answers with a 301 to `newPath`:
//
//   - with `claim` (the page itself moved to newPath), a redirect away from newPath is switched off;
//   - a redirect that pointed at oldPath now points at newPath, so nobody is sent through two redirects;
//   - the redirect from oldPath is created, or the saved one is pointed at newPath and switched on.
//
// Returns nothing when following newPath through the other redirects would come back to oldPath or never end: the
// old address then stays a 404, which is better than a loop.
export function movedPathWrites(existing: readonly RedirectRule[], oldPath: string, newPath: string, newId: string, claim = true): RedirectRule[] {
  if (oldPath === newPath || !oldPath.startsWith("/") || oldPath === "/" || !newPath.startsWith("/")) return [];
  const writes = new Map<string, RedirectRule>();
  for (const rule of existing) {
    if (rule.from === oldPath) continue;
    if (claim && rule.active && rule.from === newPath) { writes.set(rule.id, { ...rule, active: false }); continue; }
    if (rule.to === oldPath) writes.set(rule.id, rule.from === newPath ? { ...rule, active: false } : { ...rule, to: newPath });
  }
  const own = existing.find(rule => rule.from === oldPath);
  const after = existing.filter(rule => rule.from !== oldPath).map(rule => writes.get(rule.id) ?? rule);
  const visited = new Set<string>([oldPath]);
  let cursor = newPath;
  while (true) {
    if (visited.has(cursor)) return [];
    visited.add(cursor);
    const next = after.find(rule => rule.active && rule.from === cursor);
    if (!next) break;
    cursor = next.to;
  }
  return [...writes.values(), own ? { ...own, to: newPath, type: 301, active: true } : { id: newId, from: oldPath, to: newPath, type: 301, hits: 0, active: true }];
}

// ---- Google

// The code of Google Search Console's "HTML tag" check. The admin may paste the whole tag; the code is taken out of it.
export function readGoogleVerification(value: unknown): { code: string } | { error: string } {
  if (value === undefined || value === null) return { code: "" };
  if (typeof value !== "string") return { error: "The Google verification code must be text." };
  const pasted = value.trim();
  const inTag = pasted.match(/content\s*=\s*["']([^"']*)["']/i);
  const code = (inTag ? inTag[1] : pasted).trim();
  if (!code) return { code: "" };
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(code)) return { error: "That is not a Google verification code. In Search Console choose \"HTML tag\" and paste the tag, or the code inside content=\"…\"." };
  return { code };
}

// A Google Analytics 4 measurement ID, as shown in Analytics under Admin → Data streams: G- and letters or digits.
export function readAnalyticsId(value: unknown): { id: string } | { error: string } {
  if (value === undefined || value === null) return { id: "" };
  if (typeof value !== "string") return { error: "The Google Analytics ID must be text." };
  const id = value.trim().toUpperCase();
  if (!id) return { id: "" };
  if (!/^G-[A-Z0-9]{6,16}$/.test(id)) return { error: "That is not a Google Analytics measurement ID. It looks like G-AB12CD34EF." };
  return { id };
}

// ---- Site-wide SEO settings

// The three site-wide fields this module owns, read out of a save of Admin → SEO. Only the fields that were sent come
// back, each in the form it is stored in; the first one that cannot be saved comes back as the reason.
export function readSeoSiteExtras(value: Record<string, unknown>): { values: { robotsTxt?: string; googleVerification?: string; gaMeasurementId?: string } } | { error: string } {
  const values: { robotsTxt?: string; googleVerification?: string; gaMeasurementId?: string } = {};
  if ("robotsTxt" in value) {
    const read = readRobotsInput(value.robotsTxt ?? "");
    if ("error" in read) return read;
    values.robotsTxt = read.text;
  }
  if ("googleVerification" in value) {
    const read = readGoogleVerification(value.googleVerification);
    if ("error" in read) return read;
    values.googleVerification = read.code;
  }
  if ("gaMeasurementId" in value) {
    const read = readAnalyticsId(value.gaMeasurementId);
    if ("error" in read) return read;
    values.gaMeasurementId = read.id;
  }
  return { values };
}
