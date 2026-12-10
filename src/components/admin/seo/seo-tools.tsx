"use client";

// The parts of Admin → SEO that check and fix many pages at once: the Checklist tab, the Alt text tab, the robots.txt
// editor, the Google tab and Import CSV on the Redirects tab. The screen itself is ConnectedSeoScreen in
// ../connected-admin-screens.tsx. The rules are in src/lib/seo-rules.ts; the server side is src/lib/seo-admin.ts.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RedirectRule, SeoSite } from "@/shared/admin-types";
import type { AltTextProduct } from "@/lib/seo-admin";
import {
  ALT_LIMIT, REDIRECT_IMPORT_MAX, altIsMissing, defaultRobots, parseRedirectCsv, readAnalyticsId, readGoogleVerification, readRobotsInput,
  type RedirectCsvError, type RedirectCsvRow, type SeoAudit, type SeoAuditKind, type SeoStatus,
} from "@/lib/seo-rules";
import { siteUrl } from "@/shared/site-config";

const panel = "rounded-md border border-[#e3e0dc] bg-white p-4 sm:p-5";
const heading = "font-serif text-2xl text-[#253e2b]";
const hint = "text-xs leading-5 text-[#737373]";
const primary = "inline-flex min-h-10 items-center justify-center rounded-full bg-[#236339] px-4 text-xs font-medium text-white hover:bg-[#1b4f2e] disabled:opacity-40 [@media(pointer:coarse)]:min-h-11";
const quiet = "inline-flex min-h-10 items-center justify-center rounded-full border border-[#d4d0cc] bg-white px-4 text-xs text-[#253e2b] hover:bg-[#faf6ef] disabled:opacity-40 [@media(pointer:coarse)]:min-h-11";
// 16px under 1024px, so an iPhone does not zoom into the field.
const field = "min-h-10 w-full rounded border border-[#d4d0cc] bg-white px-2 py-2 text-base text-[#232323] outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15 lg:text-sm [@media(pointer:coarse)]:min-h-11";

type Message = { text: string; error?: boolean } | null;
function MessageLine({ value }: { value: Message }) {
  return value ? <p role={value.error ? "alert" : "status"} className={`mt-3 text-sm ${value.error ? "text-red-700" : "text-[#236339]"}`}>{value.error ? "" : "✓ "}{value.text}</p> : null;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(answer.error || "That could not be saved. Try again.");
  return answer;
}

// ---- Checklist

const STATUS_LABEL: Record<SeoStatus, string> = { red: "Needs fixing", yellow: "Can be better", green: "Good" };
const STATUS_DOT: Record<SeoStatus, string> = { red: "bg-[#d92d20]", yellow: "bg-[#e0a100]", green: "bg-[#236339]" };
const STATUS_CHIP: Record<SeoStatus, string> = { red: "bg-red-50 text-red-800", yellow: "bg-[#fff6dc] text-[#6b4e00]", green: "bg-[#eef5ef] text-[#236339]" };
const KIND_LABEL: Record<SeoAuditKind, string> = { home: "Home page", product: "Product", collection: "Collection", blog: "Blog story" };

export function SeoChecklistPanel() {
  const [audit, setAudit] = useState<SeoAudit | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<"all" | SeoStatus>("all");
  const [kind, setKind] = useState<"all" | SeoAuditKind>("all");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch("/api/admin/seo-checklist", { credentials: "same-origin" });
      if (!response.ok) throw new Error();
      setAudit(await response.json() as SeoAudit);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (audit?.rows ?? []).filter(row => (status === "all" || row.status === status) && (kind === "all" || row.kind === kind) && (!needle || `${row.name} ${row.path}`.toLowerCase().includes(needle)));
  }, [audit, kind, query, status]);

  if (failed) return <section className={`${panel} mt-5`}><p className="text-sm text-red-700" role="alert">The checklist could not load.</p><button type="button" onClick={() => void load()} className={`${quiet} mt-3`}>Try again</button></section>;
  if (!audit) return <section className="mt-5 grid gap-3" aria-busy="true">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-16 animate-pulse rounded-md bg-[#f4efe9]"/>)}</section>;

  const total = audit.rows.length;
  return <section className="mt-5" data-seo-checklist>
    <div className={`${panel} grid gap-4 lg:grid-cols-[auto_1fr] lg:items-center`}>
      <div><p className="font-serif text-5xl leading-none text-[#253e2b]" data-seo-score>{audit.score}%</p><p className={`${hint} mt-1`}>{audit.counts.green} of {total} pages have a complete search listing</p></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show pages by status">
        <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")} className={`${status === "all" ? "border-[#236339] bg-[#eef5ef]" : "border-[#d4d0cc] bg-white"} inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-xs [@media(pointer:coarse)]:min-h-11`}>All <strong>{total}</strong></button>
        {(["red", "yellow", "green"] as const).map(item => <button type="button" key={item} aria-pressed={status === item} onClick={() => setStatus(item)} className={`${status === item ? "border-[#236339] bg-[#eef5ef]" : "border-[#d4d0cc] bg-white"} inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-xs [@media(pointer:coarse)]:min-h-11`}><span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[item]}`} aria-hidden="true"/>{STATUS_LABEL[item]} <strong>{audit.counts[item]}</strong></button>)}
      </div>
    </div>

    <div className="mt-4 flex flex-col gap-3 sm:flex-row">
      <label className="min-w-0 flex-1"><span className="sr-only">Search pages</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name or address" className={field}/></label>
      <label className="sm:w-52"><span className="sr-only">Kind of page</span><select value={kind} onChange={event => setKind(event.target.value as typeof kind)} className={field}><option value="all">All kinds of page</option><option value="home">Home page</option><option value="product">Products</option><option value="collection">Collections</option><option value="blog">Blog stories</option></select></label>
    </div>

    <ul className="mt-4 overflow-hidden rounded-md border border-[#e3e0dc] bg-white" data-seo-rows>
      {rows.length ? rows.map(row => <li key={`${row.kind}-${row.id}`} data-status={row.status} className="grid gap-3 border-b border-[#eeeae5] p-4 last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.9fr)_auto] md:items-start">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2"><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_CHIP[row.status]}`}><span className={`h-2 w-2 rounded-full ${STATUS_DOT[row.status]}`} aria-hidden="true"/>{STATUS_LABEL[row.status]}</span><span className="text-[11px] text-[#737373]">{KIND_LABEL[row.kind]}{row.live ? "" : " · not live"}</span></p>
          <p className="mt-1.5 break-words text-sm font-medium text-[#253e2b]">{row.name || "Untitled"}</p>
          <p className="mt-0.5 break-all font-mono text-[11px] text-[#737373]">{row.path}</p>
        </div>
        <div className="min-w-0">{row.issues.length ? <ul className="grid gap-1.5">{row.issues.map(issue => <li key={issue.code} className="flex items-start gap-2 text-[13px] leading-5 text-[#303030]"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[issue.level]}`} aria-hidden="true"/><span><span className="sr-only">{issue.level === "red" ? "Needs fixing: " : "Can be better: "}</span>{issue.text}</span></li>)}</ul> : <p className="text-[13px] text-[#737373]">Nothing to fix.</p>}</div>
        <Link href={row.editHref} className={`${row.status === "green" ? quiet : primary} md:justify-self-end`} aria-label={`${row.status === "green" ? "Open" : "Fix"} ${row.name}`}>{row.status === "green" ? "Open" : "Fix"}</Link>
      </li>) : <li className="p-8 text-center text-sm text-[#737373]">No pages match.</li>}
    </ul>
    <p className={`${hint} mt-3`}>Red: a search engine gets nothing useful, or cannot tell two pages apart. Yellow: the listing works and can be better. Alt text of many photos at once is on the Alt text tab.</p>
  </section>;
}

// ---- Alt text

const altKey = (productId: string, src: string) => `${productId}\n${src}`;
// A small copy of a stock photo for the row, so a hundred rows do not download a hundred full-size pictures.
const thumb = (src: string) => src.includes("images.unsplash.com") ? src.replace(/([?&]w=)\d+/, "$1160") : src;
const PAGE = 25;

export function AltTextPanel() {
  const [products, setProducts] = useState<AltTextProduct[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch("/api/admin/image-alt", { credentials: "same-origin" });
      if (!response.ok) throw new Error();
      setProducts((await response.json() as { products: AltTextProduct[] }).products);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const valueOf = useCallback((productId: string, image: { src: string; alt: string }) => drafts[altKey(productId, image.src)] ?? image.alt, [drafts]);
  const changed = useMemo(() => (products ?? []).map(product => ({ productId: product.id, images: product.images.filter(image => { const draft = drafts[altKey(product.id, image.src)]; return draft !== undefined && draft.trim() !== image.alt; }).map(image => ({ src: image.src, alt: drafts[altKey(product.id, image.src)] })) })).filter(item => item.images.length), [drafts, products]);
  const changedPhotos = changed.reduce((sum, item) => sum + item.images.length, 0);
  const missingPhotos = (products ?? []).reduce((sum, product) => sum + product.images.filter(image => altIsMissing(valueOf(product.id, image))).length, 0);
  // A product stays in the "needs alt text" list while it has an unsaved change, so a row does not vanish as it is filled.
  const visible = useMemo(() => (products ?? []).filter(product => !onlyMissing || product.images.some(image => image.missing || drafts[altKey(product.id, image.src)] !== undefined)), [drafts, onlyMissing, products]);

  function fillEmpty() {
    if (!products) return;
    const next = { ...drafts };
    let filled = 0;
    for (const product of products) for (const image of product.images) {
      if (!altIsMissing(valueOf(product.id, image))) continue;
      next[altKey(product.id, image.src)] = image.suggestion;
      filled += 1;
    }
    setDrafts(next);
    setMessage(filled ? { text: `${filled} photo${filled === 1 ? "" : "s"} filled in. Read them through, change what you like, then save.` } : { text: "Every photo already has alt text." });
  }

  async function saveAll() {
    if (!changed.length || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      let latest: AltTextProduct[] | null = null;
      let saved = 0;
      // The server takes 250 products at a time.
      for (let start = 0; start < changed.length; start += 250) {
        const answer = await postJson<{ changed: number; products: AltTextProduct[] }>("/api/admin/image-alt", { items: changed.slice(start, start + 250) });
        saved += answer.changed;
        latest = answer.products;
      }
      if (latest) setProducts(latest);
      setDrafts({});
      setMessage({ text: `Alt text saved on ${saved} product${saved === 1 ? "" : "s"}.` });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "The alt text could not be saved.", error: true });
    } finally {
      setSaving(false);
    }
  }

  if (failed) return <section className={`${panel} mt-5`}><p className="text-sm text-red-700" role="alert">The photos could not load.</p><button type="button" onClick={() => void load()} className={`${quiet} mt-3`}>Try again</button></section>;
  if (!products) return <section className="mt-5 grid gap-3" aria-busy="true">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-20 animate-pulse rounded-md bg-[#f4efe9]"/>)}</section>;

  return <section className="mt-5" data-alt-text>
    <div className={panel}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div><h2 className={heading}>Alt text for product photos</h2><p className={`${hint} mt-1`} data-alt-missing>{missingPhotos ? `${missingPhotos} photo${missingPhotos === 1 ? " has" : "s have"} no alt text yet.` : "Every photo has alt text."} Say what the photo shows: stone, shape and metal first, like “Round moissanite solitaire ring in 925 silver”.</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={fillEmpty} disabled={saving} className={quiet}>Fill the empty ones</button><button type="button" onClick={() => void saveAll()} disabled={!changedPhotos || saving} className={primary}>{saving ? "Saving…" : changedPhotos ? `Save ${changedPhotos} change${changedPhotos === 1 ? "" : "s"}` : "Save changes"}</button></div>
      </div>
      <label className="mt-3 flex w-fit items-center gap-2 text-xs text-[#303030]"><input type="checkbox" checked={onlyMissing} onChange={event => { setOnlyMissing(event.target.checked); setShown(PAGE); }} className="h-4 min-h-0 w-4"/> Only products that still need alt text</label>
      <MessageLine value={message}/>
    </div>

    <ul className="mt-4 grid gap-3" data-alt-products>
      {visible.length ? visible.slice(0, shown).map(product => <li key={product.id} className={panel}>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><Link href={`/admin/products/${product.slug}`} className="inline-flex items-center text-sm font-medium text-[#253e2b] underline decoration-[#d4d0cc] underline-offset-2 [@media(pointer:coarse)]:min-h-11">{product.name}</Link><span className="text-[11px] text-[#737373]">{product.status === "active" ? "Active" : product.status === "draft" ? "Draft" : "Archived"} · {product.images.length} photo{product.images.length === 1 ? "" : "s"}</span></p>
        <div className="mt-3 grid gap-3">{product.images.map((image, index) => {
          const value = valueOf(product.id, image);
          const empty = altIsMissing(value);
          return <div key={`${image.src}-${index}`} className="grid grid-cols-[48px_minmax(0,1fr)] items-start gap-3">
            <img src={thumb(image.src)} alt="" loading="lazy" className="h-12 w-12 rounded bg-[#f4efe9] object-cover"/>
            <label className="min-w-0"><span className="sr-only">Alt text of photo {index + 1} of {product.name}</span><input value={value} maxLength={ALT_LIMIT} onChange={event => setDrafts(current => ({ ...current, [altKey(product.id, image.src)]: event.target.value }))} placeholder={image.suggestion} className={`${field} ${empty ? "border-[#d92d20]" : ""}`}/>{empty ? <span className="mt-1 block text-[11px] text-red-700">No alt text yet</span> : null}</label>
          </div>;
        })}</div>
      </li>) : <li className={`${panel} text-center text-sm text-[#737373]`}>{onlyMissing ? "Every product photo has alt text." : "There are no products yet."}</li>}
    </ul>
    {visible.length > shown ? <button type="button" onClick={() => setShown(count => count + PAGE)} className={`${quiet} mt-4`}>Show {Math.min(PAGE, visible.length - shown)} more of {visible.length}</button> : null}
  </section>;
}

// ---- robots.txt

export function RobotsEditor({ site, onSaved }: { site: SeoSite | null; onSaved: (site: SeoSite) => void }) {
  const own = defaultRobots(siteUrl("/sitemap.xml"));
  const stored = site?.robotsTxt?.trim() ? site.robotsTxt : own;
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const value = text ?? stored;
  const check = readRobotsInput(value);
  const problem = "error" in check ? check.error : "";
  const dirty = value.trim() !== stored.trim();

  async function saveRobots() {
    if (problem || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      // The site's own text is stored as "": it then follows later changes of the site's own rules.
      const saved = await postJson<SeoSite>("/api/admin/seo-site", { value: { robotsTxt: value.trim() === own.trim() ? "" : value } });
      onSaved(saved);
      setText(null);
      setMessage({ text: "robots.txt saved. It is live now." });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "robots.txt could not be saved.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return <div className="min-w-0" data-robots-editor>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold uppercase tracking-[.12em] text-[#737373]">/robots.txt</h3><a href="/robots.txt" target="_blank" rel="noreferrer" className="inline-flex items-center text-xs text-[#236339] underline [@media(pointer:coarse)]:min-h-11">Open the live file ↗</a></div>
    <label className="mt-2 block"><span className="sr-only">robots.txt</span><textarea value={value} onChange={event => { setText(event.target.value); setMessage(null); }} spellCheck={false} rows={14} disabled={!site} aria-invalid={Boolean(problem)} className="w-full rounded border border-[#d4d0cc] bg-[#fbfaf8] p-3 font-mono text-base leading-5 text-[#232323] outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15 lg:text-[12px]"/></label>
    {problem ? <p role="alert" className="mt-2 text-sm text-red-700">{problem}</p> : null}
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void saveRobots()} disabled={!site || !dirty || Boolean(problem) || saving} className={primary}>{saving ? "Saving…" : "Save robots.txt"}</button><button type="button" onClick={() => { setText(own); setMessage(null); }} disabled={!site || value.trim() === own.trim()} className={quiet}>Use the site&apos;s own</button></div>
    <MessageLine value={message}/>
    <p className={`${hint} mt-3`}>The site&apos;s own file keeps search engines out of the admin, the bag, checkout, accounts and search, and names the sitemap. Each line starts with User-agent, Allow, Disallow, Crawl-delay or Sitemap.</p>
  </div>;
}

// ---- Google

export function GooglePanel({ site, onSaved }: { site: SeoSite | null; onSaved: (site: SeoSite) => void }) {
  const [verification, setVerification] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [copied, setCopied] = useState(false);
  const code = verification ?? site?.googleVerification ?? "";
  const id = analytics ?? site?.gaMeasurementId ?? "";
  const codeCheck = readGoogleVerification(code);
  const idCheck = readAnalyticsId(id);
  const problem = "error" in codeCheck ? codeCheck.error : "error" in idCheck ? idCheck.error : "";
  const sitemap = siteUrl("/sitemap.xml");

  async function saveGoogle() {
    if (problem || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await postJson<SeoSite>("/api/admin/seo-site", { value: { googleVerification: code, gaMeasurementId: id } });
      onSaved(saved);
      setVerification(null);
      setAnalytics(null);
      setMessage({ text: "Saved. The codes are on the storefront now." });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "The codes could not be saved.", error: true });
    } finally {
      setSaving(false);
    }
  }

  if (!site) return <section className="mt-5 grid gap-3" aria-busy="true"><div className="h-40 animate-pulse rounded-md bg-[#f4efe9]"/></section>;
  return <section className="mt-5 grid gap-5 lg:grid-cols-2" data-google-panel>
    <div className={panel}>
      <h2 className={heading}>Google Search Console</h2>
      <p className={`${hint} mt-1`}>Shows which searches bring people to the site, and which pages Google has listed.</p>
      <ol className="mt-4 grid list-decimal gap-2 pl-5 text-[13px] leading-5 text-[#303030]">
        <li>In Search Console add this site as a “URL prefix” property and choose the “HTML tag” check.</li>
        <li>Paste the tag, or the code inside it, here and save. Then press Verify in Search Console.</li>
        <li>Under Sitemaps, submit this address:</li>
      </ol>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-5"><code className="break-all rounded bg-[#faf6ef] px-2 py-1 text-xs text-[#253e2b]" data-sitemap-url>{sitemap}</code><button type="button" onClick={() => { void navigator.clipboard?.writeText(sitemap).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }); }} className="min-h-9 rounded-full border border-[#d4d0cc] px-3 text-xs text-[#253e2b] [@media(pointer:coarse)]:min-h-11">{copied ? "Copied" : "Copy"}</button></div>
      <label className="mt-4 block text-xs font-medium text-[#253e2b]">Verification code<input value={code} onChange={event => { setVerification(event.target.value); setMessage(null); }} placeholder={"<meta name=\"google-site-verification\" content=\"…\" />"} autoComplete="off" spellCheck={false} className={`${field} mt-1 font-mono`}/></label>
    </div>
    <div className={panel}>
      <h2 className={heading}>Google Analytics</h2>
      <p className={`${hint} mt-1`}>Counts visits to the storefront: sessions, the pages people land on and where they come from. The admin is never counted.</p>
      <label className="mt-4 block text-xs font-medium text-[#253e2b]">Measurement ID<input value={id} onChange={event => { setAnalytics(event.target.value); setMessage(null); }} placeholder="G-AB12CD34EF" autoComplete="off" spellCheck={false} className={`${field} mt-1 font-mono`}/></label>
      <p className={`${hint} mt-2`}>In Google Analytics: Admin → Data streams → your web stream. Leave it empty to switch Analytics off.</p>
    </div>
    <div className="lg:col-span-2">
      {problem ? <p role="alert" className="mb-3 text-sm text-red-700">{problem}</p> : null}
      <button type="button" onClick={() => void saveGoogle()} disabled={Boolean(problem) || saving || (verification === null && analytics === null)} className={primary}>{saving ? "Saving…" : "Save Google codes"}</button>
      <MessageLine value={message}/>
      <p className={`${hint} mt-3`}>Clicks, keywords and listed pages are read in Search Console and Analytics themselves. The Analytics tab here still shows sample numbers.</p>
    </div>
  </section>;
}

// ---- Redirects from a CSV file

const SAMPLE_CSV = "Redirect from,Redirect to\n/old-ring,/products/aaria-classic-solitaire\n/rings/sale,/collections/sale\n";
type ImportAnswer = { saved: number; refused: Array<{ line: number; from: string; error: string }>; redirects: RedirectRule[] };

export function RedirectImport({ onImported }: { onImported: (redirects: RedirectRule[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [rows, setRows] = useState<RedirectCsvRow[]>([]);
  const [errors, setErrors] = useState<RedirectCsvError[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [refused, setRefused] = useState<ImportAnswer["refused"]>([]);

  async function choose(chosen: File | undefined) {
    setMessage(null);
    setRefused([]);
    if (!chosen) return;
    if (chosen.size > 1_000_000) { setFile(""); setRows([]); setErrors([]); setMessage({ text: "That file is larger than 1 MB. A redirect file has one short line per redirect.", error: true }); return; }
    const read = parseRedirectCsv(await chosen.text());
    setFile(chosen.name);
    setRows(read.rows);
    setErrors(read.errors);
    if (!read.rows.length && !read.errors.length) setMessage({ text: "That file has no redirects in it.", error: true });
  }

  function clear() {
    setFile(""); setRows([]); setErrors([]);
    if (input.current) input.current.value = "";
  }

  async function runImport() {
    if (!rows.length || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const answer = await postJson<ImportAnswer>("/api/admin/redirect-import", { rows });
      onImported(answer.redirects);
      setRefused(answer.refused);
      setMessage({ text: `${answer.saved} redirect${answer.saved === 1 ? "" : "s"} saved${answer.refused.length ? `, ${answer.refused.length} not saved` : ""}.`, error: !answer.saved });
      clear();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "The redirects could not be imported.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return <div className={panel} data-redirect-import>
    <h2 className={heading}>Import from a CSV file</h2>
    <p className={`${hint} mt-1`}>One redirect per line: the old address, a comma, the new address. Up to {REDIRECT_IMPORT_MAX} lines. <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE_CSV)}`} download="redirects-sample.csv" className="text-[#236339] underline">Download a sample file</a></p>
    <label className={`${quiet} mt-3 cursor-pointer focus-within:ring-2 focus-within:ring-[#236339]/30`}>{file ? "Choose another file" : "Choose a CSV file"}<input ref={input} type="file" accept=".csv,text/csv,text/plain" onChange={event => void choose(event.target.files?.[0])} className="sr-only"/></label>
    {file ? <div className="mt-3 rounded-md bg-[#faf6ef] p-3 text-[13px] text-[#303030]" data-import-preview>
      <p><strong className="font-medium">{file}</strong>: {rows.length} redirect{rows.length === 1 ? "" : "s"} ready{errors.length ? `, ${errors.length} line${errors.length === 1 ? "" : "s"} left out` : ""}.</p>
      {errors.length ? <ul className="mt-2 grid max-h-40 gap-1 overflow-y-auto text-xs text-red-700">{errors.map(error => <li key={error.line}>Line {error.line}: {error.error}</li>)}</ul> : null}
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void runImport()} disabled={!rows.length || busy} className={primary}>{busy ? "Importing…" : `Import ${rows.length} redirect${rows.length === 1 ? "" : "s"}`}</button><button type="button" onClick={clear} disabled={busy} className={quiet}>Cancel</button></div>
    </div> : null}
    <MessageLine value={message}/>
    {refused.length ? <ul className="mt-2 grid max-h-40 gap-1 overflow-y-auto text-xs text-red-700" data-import-refused>{refused.map(item => <li key={`${item.line}-${item.from}`}>Line {item.line} ({item.from || "no address"}): {item.error}</li>)}</ul> : null}
  </div>;
}
