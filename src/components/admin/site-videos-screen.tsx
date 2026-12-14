"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { PRODUCT_VIDEO_SIZE, videoTargetFacts, videoVerdict, type VideoFit } from "@/lib/site-videos";
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from "@/lib/video-info";
import { TemporaryStorageNotice } from "./storage-notice";
import { useAdminToast } from "./toast";
import { VIDEO_ACCEPT, uploadVideo } from "./video-upload";

// One spot as /api/admin/site-videos describes it.
type Slot = {
  key: string; label: string; coverLabel: string; where: string; width: number; height: number; fit: VideoFit; seconds: number; megabytes: number; tip: string;
  cover: string; src: string; uploaded: boolean; currentWidth?: number; currentHeight?: number; currentDuration?: number | null; currentSize?: number;
};

async function save(body: Record<string, unknown>): Promise<Slot> {
  const response = await fetch("/api/admin/site-videos", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({})) as { slot?: Slot; error?: string };
  if (!response.ok || !result.slot) throw new Error(result.error || "The change could not be saved.");
  return result.slot;
}

const field = "w-full rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15";
const primaryButton = "inline-flex items-center justify-center rounded-full bg-[#236339] px-4 text-xs font-medium text-white transition hover:bg-[#1b5730] disabled:opacity-45";
const secondaryButton = "inline-flex items-center justify-center rounded-full border border-[#d4d0cc] bg-white px-4 text-xs font-medium text-[#253e2b] transition hover:bg-[#faf6ef] disabled:opacity-45";

export function SiteVideosScreen() {
  const { notify } = useAdminToast();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [temporary, setTemporary] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      const response = await fetch("/api/admin/site-videos", { credentials: "same-origin" });
      if (!response.ok) throw new Error("Site videos could not load.");
      const result = await response.json() as { slots: Slot[]; temporaryStorage: boolean };
      setSlots(result.slots);
      setTemporary(result.temporaryStorage);
    } catch (error) {
      setFailed(true);
      notify(error instanceof Error ? error.message : "Site videos could not load.", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);
  useEffect(() => { void load(); }, [load]);

  const replace = useCallback((next: Slot) => setSlots(current => current.map(slot => slot.key === next.key ? next : slot)), []);
  const product = videoTargetFacts(PRODUCT_VIDEO_SIZE);

  return <main className="mx-auto max-w-[1280px] p-5 md:p-7">
    <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">Content</p>
    <h1 className="mt-1 font-serif text-3xl text-[#253e2b]">Site videos</h1>
    <p className="mt-1 max-w-3xl text-sm leading-6 text-[#737373]">The videos on the homepage. Each card shows the size to upload. A new video is live on the site as soon as it is uploaded or its address is saved.</p>
    <TemporaryStorageNotice temporary={temporary} className="mt-4 max-w-3xl"/>

    <section className="mt-5 rounded-md border border-[#e3e0dc] bg-[#faf6ef] p-4 text-sm leading-6 text-[#5f5a55]">
      <h2 className="text-xs font-semibold uppercase tracking-[.12em] text-[#253e2b]">Before you upload</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Use an <strong>MP4 video with H.264</strong>, the format every browser plays. Other formats are refused with a message.</li>
        <li>A file may be up to <strong>{MAX_VIDEO_BYTES / 1_000_000} MB</strong> and <strong>{MAX_VIDEO_SECONDS / 60} minutes</strong>. A shorter, lighter video starts faster for the visitor: aim for the length and weight on each card.</li>
        <li>A video straight from an <strong>iPhone</strong> is usually HEVC or a .mov file. Export it as <strong>Most Compatible</strong> (Settings → Camera → Formats), or convert it to MP4 first.</li>
        <li>Each video&apos;s <strong>cover photo</strong> is shown before it plays. Change it under <Link href="/admin/site-images" className="underline">Site images</Link>, on the card with the same name.</li>
        <li><strong>Product videos</strong> are set on each product (<Link href="/admin/products" className="underline">Products</Link>): {product.size}, {product.length}, {product.weight}.</li>
      </ul>
    </section>

    {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-96 animate-pulse rounded-md border border-[#e3e0dc] bg-[#f4efe9]"/>)}</div> : null}
    {!loading && failed ? <div className="mt-5 rounded-md border border-[#e3e0dc] bg-white p-8 text-center text-sm text-[#737373]"><p>Site videos could not load.</p><button type="button" onClick={() => void load()} className={`${secondaryButton} mt-3`}>Try again</button></div> : null}

    {!loading && !failed ? <section className="mt-8" aria-label="Homepage">
      <h2 className="font-serif text-2xl text-[#253e2b]">Homepage <span className="font-sans text-sm text-[#737373]">{slots.length}</span></h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{slots.map(slot => <VideoCard key={slot.key} slot={slot} temporary={temporary} onChange={replace}/>)}</div>
    </section> : null}
  </main>;
}

function VideoCard({ slot, temporary, onChange }: { slot: Slot; temporary: boolean; onChange: (slot: Slot) => void }) {
  const { notify } = useAdminToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const [busy, setBusy] = useState<"" | "upload" | "remove" | "url">("");
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [url, setUrl] = useState("");
  const [playable, setPlayable] = useState(true);
  useEffect(() => { setPlayable(true); }, [slot.src]);

  const facts = videoTargetFacts(slot);
  const verdict = slot.uploaded && slot.currentWidth && slot.currentHeight && slot.currentSize ? videoVerdict({ width: slot.currentWidth, height: slot.currentHeight, duration: slot.currentDuration ?? null, size: slot.currentSize }, slot) : null;
  const status = !slot.src ? { text: "No video yet", classes: "bg-amber-50 text-amber-800" } : { text: slot.uploaded ? "Your video" : "Video address", classes: "bg-[#edf7ef] text-[#1b5730]" };

  async function run(kind: typeof busy, work: () => Promise<Slot>, done: string) {
    try {
      setBusy(kind);
      onChange(await work());
      notify(done);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The change could not be saved.", "error");
    } finally {
      setBusy("");
      setProgress(0);
    }
  }

  const upload = (file: File | undefined) => {
    if (!file || busy) return;
    if (temporary) { notify("This server cannot keep video files. Use a video address instead.", "error"); return; }
    void run("upload", async () => save({ key: slot.key, src: (await uploadVideo(file, setProgress)).src }), `${slot.label}: the new video is live on the site.`);
  };
  const onFile = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ""; upload(file); };
  const onDrop = (event: DragEvent<HTMLElement>) => { event.preventDefault(); setDragging(false); upload(event.dataTransfer.files?.[0]); };
  const remove = () => void run("remove", () => save({ key: slot.key, remove: true }), `${slot.label}: the video is off the site.`);
  const applyUrl = () => void run("url", async () => { const next = await save({ key: slot.key, src: url.trim() }); setUrl(""); return next; }, `${slot.label}: the new video is live on the site.`);

  return <article data-video-slot={slot.key} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`flex flex-col overflow-hidden rounded-md border bg-white ${dragging ? "border-[#236339] ring-2 ring-[#236339]/20" : "border-[#e3e0dc]"}`}>
    <div className="flex h-56 items-center justify-center bg-[#f1eee9] p-3">
      {/* The box has the shape of the frame on the site. The whole video is shown here, so nothing is hidden from the admin. */}
      <div className="relative h-full max-w-full overflow-hidden rounded-sm bg-[#1c1a17]" style={{ aspectRatio: `${slot.width} / ${slot.height}` }}>
        {slot.src && playable
          ? <video key={slot.src} src={slot.src} poster={slot.cover || undefined} controls playsInline preload="metadata" onError={() => setPlayable(false)} className="h-full w-full object-contain" aria-label={`${slot.label} video`}/>
          : <span className="flex h-full min-w-24 items-center justify-center px-3 text-center text-[11px] leading-4 text-[#d4d0cc]">{slot.src ? "This video cannot be played" : "No video yet"}</span>}
      </div>
    </div>
    <div className="flex flex-1 flex-col gap-3 p-4">
      <div>
        <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold leading-5 text-[#253e2b]">{slot.label}</h3><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.classes}`}>{status.text}</span></div>
        <p className="mt-1 text-xs leading-5 text-[#737373]">{slot.where}</p>
      </div>
      <dl className="rounded-md bg-[#faf6ef] px-3 py-2 text-xs leading-5 text-[#5f5a55]">
        <dt className="font-semibold text-[#253e2b]">Upload size</dt>
        <dd data-size>{facts.size}</dd>
        <dd>{facts.format} · {facts.length} · {facts.weight}</dd>
        <dd className="mt-1 text-[#737373]">{slot.tip}</dd>
      </dl>
      {verdict ? <div role="status" data-verdict={verdict.tone} className={`text-xs leading-5 ${verdict.tone === "warn" ? "text-amber-800" : "text-[#1b5730]"}`}>
        <p>{verdict.tone === "warn" ? "⚠ " : "✓ "}Your video: {verdict.facts}{verdict.tone === "ok" ? ". Good for this spot." : "."}</p>
        {verdict.warnings.map(warning => <p key={warning} data-warning>⚠ {warning}</p>)}
      </div> : null}

      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept={VIDEO_ACCEPT} onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true"/>
        <button type="button" disabled={Boolean(busy) || temporary} onClick={() => fileRef.current?.click()} className={primaryButton}>{busy === "upload" ? `Uploading… ${Math.round(progress * 100)}%` : slot.src ? "Replace video" : "Upload video"}</button>
        {slot.src ? <button type="button" disabled={Boolean(busy)} onClick={remove} className={secondaryButton}>{busy === "remove" ? "Removing…" : "Remove video"}</button> : null}
      </div>
      {busy === "upload" ? <div role="progressbar" aria-label={`Uploading ${slot.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="h-1.5 overflow-hidden rounded-full bg-[#ece7e1]"><div className="h-full bg-[#236339] transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }}/></div> : null}
      <p className="text-[11px] leading-4 text-[#a09c97]">{temporary ? "Video files cannot be uploaded on this server. Use a video address below." : "Or drop a file on this card."}</p>

      <details className="group text-xs text-[#5f5a55]" open={temporary || undefined}>
        {/* globals.css styles every <summary> as a storefront accordion row: size, padding and weight are set back here. */}
        <summary className="cursor-pointer select-none py-1 text-xs font-medium text-[#253e2b]">Use a video address instead<span aria-hidden="true" className="text-base leading-none text-[#737373] transition-transform group-open:rotate-45">+</span></summary>
        <label htmlFor={urlId} className="mt-2 block leading-5 text-[#737373]">The address of an MP4 file that starts with https://. A YouTube, Vimeo, Instagram, Facebook or TikTok page cannot be played here.</label>
        <div className="mt-1 flex gap-2"><input id={urlId} type="url" inputMode="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://" className={field}/><button type="button" disabled={Boolean(busy) || !url.trim()} onClick={applyUrl} className={secondaryButton}>{busy === "url" ? "Saving…" : "Use"}</button></div>
      </details>
      <p className="mt-auto text-[11px] leading-4 text-[#737373]">Cover photo: <Link href="/admin/site-images" className="underline">Site images → {slot.coverLabel || slot.label}</Link></p>
    </div>
  </article>;
}
