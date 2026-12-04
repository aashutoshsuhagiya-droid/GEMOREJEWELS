"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { BLOG_COVER_SIZE, PRODUCT_IMAGE_SIZE, siteImageGroups, sizeLabel, sizeVerdict, type SiteImageGroup } from "@/lib/site-images";
import { IMAGE_ACCEPT, previewSrc, uploadImage } from "./image-upload";
import { TemporaryStorageNotice } from "./storage-notice";
import { useAdminToast } from "./toast";

// One slot as /api/admin/site-images describes it.
type Slot = {
  key: string; group: SiteImageGroup; label: string; where: string; width: number; height: number; fit: "cover" | "contain"; tip?: string;
  defaultSrc: string; src: string; custom: boolean; altEditable: boolean; alt: string; defaultAlt: string; currentWidth?: number; currentHeight?: number;
};
type Filter = "All" | "Needs an image" | "Changed" | SiteImageGroup;

async function save(body: Record<string, unknown>): Promise<Slot> {
  const response = await fetch("/api/admin/site-images", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({})) as { slot?: Slot; error?: string };
  if (!response.ok || !result.slot) throw new Error(result.error || "The change could not be saved.");
  return result.slot;
}

const field = "w-full rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15";
const primaryButton = "inline-flex items-center justify-center rounded-full bg-[#236339] px-4 text-xs font-medium text-white transition hover:bg-[#1b5730] disabled:opacity-45";
const secondaryButton = "inline-flex items-center justify-center rounded-full border border-[#d4d0cc] bg-white px-4 text-xs font-medium text-[#253e2b] transition hover:bg-[#faf6ef] disabled:opacity-45";

export function SiteImagesScreen() {
  const { notify } = useAdminToast();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      const response = await fetch("/api/admin/site-images", { credentials: "same-origin" });
      if (!response.ok) throw new Error("Site images could not load.");
      setSlots(((await response.json()) as { slots: Slot[] }).slots);
    } catch (error) {
      setFailed(true);
      notify(error instanceof Error ? error.message : "Site images could not load.", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);
  useEffect(() => { void load(); }, [load]);

  const replace = useCallback((next: Slot) => setSlots(current => current.map(slot => slot.key === next.key ? next : slot)), []);
  const changed = (slot: Slot) => slot.custom || slot.alt !== slot.defaultAlt;

  const counts = useMemo(() => {
    const result: Record<string, number> = { All: slots.length, "Needs an image": slots.filter(slot => !slot.src).length, Changed: slots.filter(changed).length };
    for (const group of siteImageGroups) result[group] = slots.filter(slot => slot.group === group).length;
    return result;
  }, [slots]);

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return slots.filter(slot => {
      if (filter === "Needs an image" ? slot.src : filter === "Changed" ? !changed(slot) : filter !== "All" && slot.group !== filter) return false;
      const text = `${slot.label} ${slot.where} ${slot.group}`.toLowerCase();
      return words.every(word => text.includes(word));
    });
  }, [slots, filter, query]);

  const filters: Filter[] = ["All", ...siteImageGroups, "Needs an image", "Changed"];

  return <main className="mx-auto max-w-[1280px] p-5 md:p-7">
    <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">Content</p>
    <h1 className="mt-1 font-serif text-3xl text-[#253e2b]">Site images</h1>
    <p className="mt-1 max-w-3xl text-sm leading-6 text-[#737373]">Every picture on the storefront that is not a product photo. Each one shows the size to upload. A new image is live on the site as soon as it is uploaded, and a larger photo is resized and compressed for you.</p>
    <TemporaryStorageNotice className="mt-4 max-w-3xl"/>

    <section className="mt-5 rounded-md border border-[#e3e0dc] bg-[#faf6ef] p-4 text-sm leading-6 text-[#5f5a55]">
      <h2 className="text-xs font-semibold uppercase tracking-[.12em] text-[#253e2b]">Before you upload</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Use a <strong>JPG, PNG or WebP</strong> at the size shown on the card, or larger with the same shape. A larger photo is reduced to that size.</li>
        <li>A photo with a different shape still works: the frame keeps the middle and crops the edges, so keep the piece in the middle.</li>
        <li>A smaller photo is never enlarged. It is used as it is and can look soft on large screens.</li>
        <li><strong>Product photos</strong> are set on each product (<Link href="/admin/products" className="underline">Products</Link>): {sizeLabel(PRODUCT_IMAGE_SIZE.width, PRODUCT_IMAGE_SIZE.height)}. <strong>Blog covers</strong> are set on each story (<Link href="/admin/blog" className="underline">Blog</Link>): {sizeLabel(BLOG_COVER_SIZE.width, BLOG_COVER_SIZE.height)}.</li>
      </ul>
    </section>

    <div className="mt-5 flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Filter images" className="flex flex-wrap gap-2">
        {filters.map(value => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-full px-3 text-xs ${filter === value ? "bg-[#236339] text-white" : "border border-[#d4d0cc] bg-white text-[#5f5a55]"}`}>{value} {counts[value] ?? 0}</button>)}
      </div>
      <label className="ml-auto w-full sm:w-64"><span className="sr-only">Search images</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search, e.g. hero or wedding" className={field}/></label>
    </div>

    {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-96 animate-pulse rounded-md border border-[#e3e0dc] bg-[#f4efe9]"/>)}</div> : null}
    {!loading && failed ? <div className="mt-5 rounded-md border border-[#e3e0dc] bg-white p-8 text-center text-sm text-[#737373]"><p>Site images could not load.</p><button type="button" onClick={() => void load()} className={`${secondaryButton} mt-3`}>Try again</button></div> : null}
    {!loading && !failed && !visible.length ? <p className="mt-5 rounded-md border border-[#e3e0dc] bg-white p-8 text-center text-sm text-[#737373]">No image matches that filter.</p> : null}

    {!loading && !failed ? siteImageGroups.map(group => {
      const items = visible.filter(slot => slot.group === group);
      if (!items.length) return null;
      return <section key={group} className="mt-8" aria-label={group}>
        <h2 className="font-serif text-2xl text-[#253e2b]">{group} <span className="font-sans text-sm text-[#737373]">{items.length}</span></h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(slot => <SlotCard key={slot.key} slot={slot} onChange={replace}/>)}</div>
      </section>;
    }) : null}
  </main>;
}

function SlotCard({ slot, onChange }: { slot: Slot; onChange: (slot: Slot) => void }) {
  const { notify } = useAdminToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const altId = useId();
  const urlId = useId();
  const [busy, setBusy] = useState<"" | "upload" | "reset" | "alt" | "url">("");
  const [dragging, setDragging] = useState(false);
  const [alt, setAlt] = useState(slot.alt);
  const [url, setUrl] = useState("");
  // 0: the small preview copy. 1: the image itself. 2: neither loaded, so the image is missing on the site too.
  const [previewStep, setPreviewStep] = useState(0);
  useEffect(() => { setAlt(slot.alt); }, [slot.alt]);
  useEffect(() => { setPreviewStep(0); }, [slot.src]);

  const changed = slot.custom || slot.alt !== slot.defaultAlt;
  const verdict = slot.custom && slot.currentWidth && slot.currentHeight ? sizeVerdict(slot.currentWidth, slot.currentHeight, slot) : null;
  const status = !slot.src ? { text: "No image yet", classes: "bg-amber-50 text-amber-800" } : slot.custom ? { text: "Your image", classes: "bg-[#edf7ef] text-[#1b5730]" } : { text: "Default", classes: "bg-[#f1eee9] text-[#5f5a55]" };

  async function run(kind: typeof busy, work: () => Promise<Slot>, done: string) {
    try {
      setBusy(kind);
      onChange(await work());
      notify(done);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The change could not be saved.", "error");
    } finally {
      setBusy("");
    }
  }

  const upload = (file: File | undefined) => {
    if (!file || busy) return;
    void run("upload", async () => save({ key: slot.key, src: (await uploadImage(file, slot)).src }), `${slot.label}: the new image is live on the site.`);
  };
  const onFile = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ""; upload(file); };
  const onDrop = (event: DragEvent<HTMLElement>) => { event.preventDefault(); setDragging(false); upload(event.dataTransfer.files?.[0]); };
  const reset = () => void run("reset", () => save({ key: slot.key, reset: true }), `${slot.label}: back to the default image.`);
  const saveAlt = () => void run("alt", () => save({ key: slot.key, alt }), `${slot.label}: description saved.`);
  const applyUrl = () => void run("url", async () => { const next = await save({ key: slot.key, src: url.trim() }); setUrl(""); return next; }, `${slot.label}: the new image is live on the site.`);

  return <article data-slot={slot.key} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`flex flex-col overflow-hidden rounded-md border bg-white ${dragging ? "border-[#236339] ring-2 ring-[#236339]/20" : "border-[#e3e0dc]"}`}>
    <div className="flex h-44 items-center justify-center bg-[#f1eee9] p-3">
      {/* The inner box has the shape of the frame on the site, so the preview is cropped the way the site crops it. */}
      <div className={`relative h-full max-w-full overflow-hidden rounded-sm ${slot.fit === "contain" ? "bg-white" : "bg-[#e7e2db]"}`} style={{ aspectRatio: `${slot.width} / ${slot.height}` }}>
        {slot.src && previewStep < 2
          ? <img key={`${slot.src}-${previewStep}`} src={previewStep === 0 ? previewSrc(slot.src) : slot.src} alt="" loading="lazy" decoding="async" onError={() => setPreviewStep(step => step + 1)} className={`h-full w-full ${slot.fit === "contain" ? "object-contain" : "object-cover"}`}/>
          : <span className="flex h-full min-w-24 items-center justify-center px-3 text-center text-[11px] leading-4 text-[#737373]">{slot.src ? "This image is missing on the site" : "No image yet"}</span>}
      </div>
    </div>
    <div className="flex flex-1 flex-col gap-3 p-4">
      <div>
        <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold leading-5 text-[#253e2b]">{slot.label}</h3><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.classes}`}>{status.text}</span></div>
        <p className="mt-1 text-xs leading-5 text-[#737373]">{slot.where}</p>
      </div>
      <dl className="rounded-md bg-[#faf6ef] px-3 py-2 text-xs leading-5 text-[#5f5a55]">
        <dt className="font-semibold text-[#253e2b]">Upload size</dt>
        <dd data-size>{sizeLabel(slot.width, slot.height)}</dd>
        {slot.tip ? <dd className="mt-1 text-[#737373]">{slot.tip}</dd> : null}
      </dl>
      {verdict ? <p role="status" className={`text-xs leading-5 ${verdict.tone === "warn" ? "text-amber-800" : "text-[#1b5730]"}`}>{verdict.tone === "warn" ? "⚠ " : "✓ "}Your image is {verdict.message}</p> : null}

      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true"/>
        <button type="button" disabled={Boolean(busy)} onClick={() => fileRef.current?.click()} className={primaryButton}>{busy === "upload" ? "Uploading…" : slot.src ? "Replace image" : "Upload image"}</button>
        {changed ? <button type="button" disabled={Boolean(busy)} onClick={reset} className={secondaryButton}>{busy === "reset" ? "Resetting…" : "Reset to default"}</button> : null}
      </div>
      <p className="text-[11px] leading-4 text-[#a09c97]">Or drop a file on this card.</p>

      {slot.altEditable ? <div>
        <label htmlFor={altId} className="text-xs font-medium text-[#253e2b]">Description for search engines and screen readers</label>
        <div className="mt-1 flex gap-2"><input id={altId} value={alt} maxLength={200} onChange={event => setAlt(event.target.value)} className={field}/><button type="button" disabled={Boolean(busy) || alt.trim() === slot.alt} onClick={saveAlt} className={secondaryButton}>{busy === "alt" ? "Saving…" : "Save"}</button></div>
      </div> : null}

      <details className="group mt-auto text-xs text-[#5f5a55]">
        {/* globals.css styles every <summary> as a storefront accordion row: size, padding and weight are set back here. */}
        <summary className="cursor-pointer select-none py-1 text-xs font-medium text-[#253e2b]">Use an image address instead<span aria-hidden="true" className="text-base leading-none text-[#737373] transition-transform group-open:rotate-45">+</span></summary>
        <label htmlFor={urlId} className="mt-2 block leading-5 text-[#737373]">An address that starts with https://. It is shown as it is, without resizing, so upload the file where you can.</label>
        <div className="mt-1 flex gap-2"><input id={urlId} type="url" inputMode="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://" className={field}/><button type="button" disabled={Boolean(busy) || !url.trim()} onClick={applyUrl} className={secondaryButton}>{busy === "url" ? "Saving…" : "Use"}</button></div>
      </details>
    </div>
  </article>;
}
