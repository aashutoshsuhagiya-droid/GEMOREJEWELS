"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from "react";
import type { BlogEditorData } from "@/lib/blog-admin";
import type { BlogRow } from "@/lib/blog-store";
import { textExcerpt } from "@/lib/blog-content";
import { BLOG_LIMITS, DEFAULT_BLOG, blogVisibility, checkBlogPost, postHandle, readTags, type BlogErrors } from "@/lib/blog-posts";
import { BLOG_COVER_SIZE } from "@/lib/site-images";
import { tidyHandle, typedHandle } from "@/lib/url-handle";
import { useAdminToast } from "../toast";
import { useLeaveGuard } from "../purchase-orders/purchase-ui";
import { FieldError, Sheet, useMounted } from "../discounts/discount-ui";
import { IMAGE_ACCEPT, uploadImage } from "../image-upload";
import { SaveBar, WhitePage, sp, touch } from "../menus/menu-ui";
import { BlogContentEditor } from "./blog-content-editor";
import { BlogIcon, VisibilityBadge } from "./blog-ui";

// Admin → Blog posts → Add blog post / a saved post, laid out like Shopify's: the title and content in one card, the
// excerpt and the search engine listing as sections with an edit button, and at the right, without cards, the
// visibility (with a date to show it from), the image, and the organisation (author, blog, tags). Shopify's "Theme
// template" is left out: the site has one post page.

type Draft = {
  title: string; body: string; excerpt: string; cover: string; coverAlt: string; category: string; author: string; tags: string[];
  status: "published" | "draft"; dateSet: boolean; date: string; // date: "YYYY-MM-DDTHH:mm" in the browser's time zone
  slug: string; slugEdited: boolean; seoTitle: string; seoDescription: string;
};
type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "error"; message: string };

const pad = (value: number) => String(value).padStart(2, "0");
const toLocalInput = (iso: string) => { const date = new Date(iso); return Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}` : ""; };
const fromLocalInput = (value: string) => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toISOString() : ""; };

function draftFrom(post: BlogRow | null, defaultAuthor: string, blogs: string[]): Draft {
  if (!post) return { title: "", body: "", excerpt: "", cover: "", coverAlt: "", category: blogs.includes(DEFAULT_BLOG) ? DEFAULT_BLOG : blogs[0] ?? DEFAULT_BLOG, author: defaultAuthor, tags: [], status: "draft", dateSet: false, date: "", slug: "", slugEdited: false, seoTitle: "", seoDescription: "" };
  // A date set in the future is shown as such; a past one is the date the post went live.
  const future = Date.parse(post.publishDate) > Date.now();
  return { title: post.title, body: post.body, excerpt: post.excerpt, cover: post.cover, coverAlt: post.coverAlt ?? "", category: post.category, author: post.author ?? "", tags: post.tags ?? [], status: post.status, dateSet: future, date: toLocalInput(post.publishDate), slug: post.slug, slugEdited: true, seoTitle: post.seoTitle ?? "", seoDescription: post.seoDescription ?? "" };
}

export function BlogPostEditor({ data }: { data: BlogEditorData }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const ids = useId();
  const mounted = useMounted();
  const [stored, setStored] = useState<BlogRow | null>(data.post);
  const [saved, setSaved] = useState<Draft>(() => draftFrom(data.post, data.defaultAuthor, data.blogs));
  const [draft, setDraft] = useState<Draft>(saved);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<BlogErrors>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [confirming, setConfirming] = useState<null | "discard" | "delete">(null);
  const [editingExcerpt, setEditingExcerpt] = useState(false);
  const [editingSeo, setEditingSeo] = useState(false);
  const [leaveRedirect, setLeaveRedirect] = useState(true);
  const [newBlog, setNewBlog] = useState(false);
  const [tagText, setTagText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const leaving = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const isNew = stored === null;
  // What the field holds may end in a hyphen being typed; the tidy handle is the one checked, shown and saved.
  const typedSlug = draft.slugEdited ? draft.slug : postHandle(draft.title);
  const slug = draft.slugEdited ? tidyHandle(draft.slug, BLOG_LIMITS.handle) : typedSlug;
  // What a save sends. A visible post without a date of its own keeps the time it went live, or goes live now.
  const input = useMemo(() => {
    const publishDate = draft.dateSet ? fromLocalInput(draft.date) : stored && stored.status === "published" && draft.status === "published" && Date.parse(stored.publishDate) <= Date.now() ? stored.publishDate : draft.status === "draft" && stored ? stored.publishDate : "";
    return { title: draft.title, body: draft.body, excerpt: draft.excerpt, cover: draft.cover, coverAlt: draft.coverAlt, category: draft.category, author: draft.author, tags: draft.tags, status: draft.status, publishDate, slug, seoTitle: draft.seoTitle, seoDescription: draft.seoDescription };
  }, [draft, slug, stored]);
  const check = useMemo(() => checkBlogPost(input, { id: stored?.id ?? "new", stored: stored ?? undefined, now: new Date().toISOString(), takenHandles: new Set(data.takenHandles), defaultAuthor: data.defaultAuthor }), [input, stored, data.takenHandles, data.defaultAuthor]);
  const errors: BlogErrors = attempted ? { ...(check.errors ?? {}), ...serverErrors } : serverErrors;
  const errorId = (field: keyof BlogErrors) => `${ids}-${field}-error`;
  const invalid = (field: keyof BlogErrors) => errors[field] ? { "aria-invalid": true as const, "aria-describedby": errorId(field) } : {};

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useLeaveGuard(dirty && !leaving.current, "Leave this blog post? Your changes have not been saved.");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setDraft(current => ({ ...current, [key]: value })); setServerErrors(current => Object.keys(current).length ? {} : current); };

  // The save pill sits under the admin's fixed top bar, whatever its height.
  const [barTop, setBarTop] = useState(56);
  useEffect(() => {
    const measure = () => setBarTop(document.querySelector<HTMLElement>(".admin-root header")?.getBoundingClientRect().height ?? 56);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  function scrollToFirst(found: BlogErrors) {
    const first = Object.keys(found)[0];
    if (first === "excerpt") setEditingExcerpt(true);
    if (first === "slug" || first === "seoTitle" || first === "seoDescription") setEditingSeo(true);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-field="${first}"]`);
      target?.scrollIntoView({ behavior: "instant", block: "center" });
      target?.querySelector<HTMLElement>("input, textarea, select, [contenteditable=true]")?.focus({ preventScroll: true });
    }));
  }

  const save = useCallback(async () => {
    if (saveState.kind === "saving") return;
    setAttempted(true);
    setServerErrors({});
    if (check.errors) {
      const count = Object.keys(check.errors).length;
      setSaveState({ kind: "error", message: `${count === 1 ? "1 field needs" : `${count} fields need`} attention.` });
      scrollToFirst(check.errors);
      return;
    }
    setSaveState({ kind: "saving" });
    const response = await fetch(stored ? `/api/admin/blog-posts/${encodeURIComponent(stored.id)}` : "/api/admin/blog-posts", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stored ? { action: "save", value: input, seenEditedAt: stored.editedAt ?? null, redirect: leaveRedirect } : { value: input }),
    }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { post?: BlogRow; error?: string; errors?: BlogErrors } | null;
    if (!response || !response.ok || !answer?.post) {
      const message = answer?.error ?? "The post could not be saved. Check your connection and try again.";
      if (answer?.errors) { setServerErrors(answer.errors); scrollToFirst(answer.errors); }
      setSaveState({ kind: "error", message });
      notify(message, "error");
      return;
    }
    const next = answer.post;
    notify(`${next.title} saved.`);
    setSaveState({ kind: "idle" });
    setAttempted(false);
    if (!stored) { leaving.current = true; setSaved(draft); router.replace(`/admin/blog/${encodeURIComponent(next.id)}`); router.refresh(); return; }
    const nextDraft = draftFrom(next, data.defaultAuthor, data.blogs);
    setStored(next); setSaved(nextDraft); setDraft(nextDraft); setEditingSeo(false); setLeaveRedirect(true);
    router.refresh();
    // scrollToFirst only reads its argument.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState.kind, check.errors, stored, input, draft, leaveRedirect, notify, router, data.defaultAuthor, data.blogs]);

  // Ctrl/⌘+S saves.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void saveRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function discard() {
    setConfirming(null);
    if (isNew) { leaving.current = true; setSaved(draft); router.push("/admin/blog"); return; }
    setDraft(saved); setAttempted(false); setServerErrors({}); setSaveState({ kind: "idle" }); setEditingExcerpt(false); setEditingSeo(false);
  }

  async function deletePost() {
    if (!stored) return;
    setConfirming(null);
    const response = await fetch(`/api/admin/blog-posts/${encodeURIComponent(stored.id)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", seenEditedAt: stored.editedAt ?? null }) }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { deleted?: boolean; error?: string } | null;
    if (!response?.ok || !answer?.deleted) { notify(answer?.error ?? "The post could not be deleted. Check your connection and try again.", "error"); return; }
    leaving.current = true;
    setSaved(draft);
    notify(`${stored.title} deleted.`);
    router.push("/admin/blog");
    router.refresh();
  }

  // ── The image ──
  async function uploadCover(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try { set("cover", (await uploadImage(file, BLOG_COVER_SIZE)).src); }
    catch (error) { notify(error instanceof Error ? error.message : "That image could not be uploaded.", "error"); }
    finally { setUploading(false); }
  }
  function onDropCover(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    void uploadCover([...event.dataTransfer.files].find(file => IMAGE_ACCEPT.split(",").includes(file.type)));
  }

  // ── Tags ──
  function addTags(text: string) {
    const next = readTags([...draft.tags, ...text.split(",")]);
    set("tags", next);
    setTagText("");
  }

  const visibility = blogVisibility({ status: draft.status, publishDate: input.publishDate || new Date().toISOString() }, Date.now());
  const showBar = dirty || saveState.kind !== "idle";
  const barText = saveState.kind === "saving" ? "Saving…" : saveState.kind === "error" ? saveState.message : "Unsaved changes";
  const listingTitle = draft.seoTitle.trim() || draft.title.trim();
  const listingDescription = draft.seoDescription.trim() || draft.excerpt.trim() || textExcerpt(draft.body, 160);
  const blogs = draft.category && !data.blogs.includes(draft.category) ? [...data.blogs, draft.category] : data.blogs;
  const handleChanged = Boolean(stored && slug !== stored.slug);
  const sideTitle = "m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]";
  const sectionTitle = "m-0 font-[family-name:inherit] text-[15px] font-semibold tracking-normal text-[#303030]";

  return <div data-shopify-page className="pb-16 text-[#303030]">
    <WhitePage/>
    {showBar ? <SaveBar top={barTop} text={barText} saving={saveState.kind === "saving"} onSave={() => void save()} onDiscard={() => setConfirming("discard")}/> : null}

    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-[#616161]">
      <Link href="/admin/blog" aria-label="Back to Blog posts" className={`${sp.icon} rounded-full border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.05)]`}><BlogIcon name="back" className="h-4 w-4 text-[#303030]"/></Link>
      <BlogIcon name="pen" className="h-4 w-4"/>
      <Link href="/admin/blog" className={`inline-flex min-h-8 items-center rounded px-0.5 hover:text-[#303030] hover:underline ${sp.ring} ${touch}`}>Blog posts</Link>
    </nav>

    <div className="mx-auto mt-4 max-w-[1360px]">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="m-0 min-w-0 break-words font-[family-name:inherit] text-[26px] font-semibold leading-tight tracking-normal text-[#303030] sm:text-[30px]">{isNew ? "Add blog post" : stored.title}</h1>
        {stored && mounted ? <VisibilityBadge visibility={blogVisibility(stored, Date.now())}/> : null}
        {stored ? <a href={`/blog/${stored.slug}${stored.visibility === "visible" ? "" : "?preview=1"}`} target="_blank" rel="noreferrer" className={`${sp.secondary} ml-auto`}><BlogIcon name="eye" className="h-4 w-4"/>Preview</a> : null}
      </div>

      <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,350px)] lg:gap-x-[60px]">
        {/* ── The main column ── */}
        <div className="grid min-w-0 content-start gap-6">
          <div className={`${sp.card} p-4 sm:p-5`}>
            <div data-field="title">
              <label htmlFor={`${ids}-title`} className={sp.label}>Title</label>
              <input id={`${ids}-title`} value={draft.title} onChange={event => set("title", event.target.value)} placeholder="e.g., Blog about your latest products or deals" autoComplete="off" className={sp.field} {...invalid("title")}/>
              <FieldError id={errorId("title")} message={errors.title}/>
            </div>
            <div className="mt-4" data-field="body">
              <span className={sp.label} id={`${ids}-content-label`}>Content</span>
              <div className="mt-1"><BlogContentEditor value={draft.body} onChange={html => set("body", html)} invalid={Boolean(errors.body)} describedBy={errors.body ? errorId("body") : undefined} onUploadError={message => notify(message, "error")}/></div>
              <FieldError id={errorId("body")} message={errors.body}/>
            </div>
          </div>

          <section aria-labelledby={`${ids}-excerpt-title`} className="min-w-0" data-field="excerpt">
            <div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-1">
              <h2 id={`${ids}-excerpt-title`} className={sectionTitle}>Excerpt</h2>
              <button type="button" onClick={() => setEditingExcerpt(open => !open)} aria-expanded={editingExcerpt} aria-label={editingExcerpt ? "Done editing the excerpt" : "Edit the excerpt"} className={sp.icon}><BlogIcon name={editingExcerpt ? "check" : "edit"} className="h-4 w-4"/></button>
            </div>
            <div className={`${sp.card} p-4 sm:p-5`}>
              {editingExcerpt ? <>
                <label htmlFor={`${ids}-excerpt`} className="sr-only">Excerpt</label>
                <textarea id={`${ids}-excerpt`} value={draft.excerpt} onChange={event => set("excerpt", event.target.value)} rows={4} autoFocus placeholder="Add a summary of the post to appear on your home page or blog." className={`${sp.field} mt-0 resize-y`} {...invalid("excerpt")}/>
                <span className={sp.hint}>{draft.excerpt.trim().length} of {BLOG_LIMITS.excerpt} characters used. Without one, the journal shows the post's first lines.</span>
              </> : <p className={`m-0 whitespace-pre-line text-sm ${draft.excerpt.trim() ? "text-[#303030]" : "text-[#616161]"}`}>{draft.excerpt.trim() || "Add a summary of the post to appear on your home page or blog."}</p>}
              <FieldError id={errorId("excerpt")} message={errors.excerpt}/>
            </div>
          </section>

          <section aria-labelledby={`${ids}-seo-title`} className="min-w-0">
            <div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-1">
              <h2 id={`${ids}-seo-title`} className={sectionTitle}>Search engine listing</h2>
              <button type="button" onClick={() => setEditingSeo(open => !open)} aria-expanded={editingSeo} aria-label={editingSeo ? "Done editing the search engine listing" : "Edit the search engine listing"} className={sp.icon}><BlogIcon name={editingSeo ? "check" : "edit"} className="h-4 w-4"/></button>
            </div>
            <div className={`${sp.card} p-4 sm:p-5`}>
              {listingTitle ? <div className="min-w-0">
                <p className="m-0 text-xs text-[#303030]">GEMOIRE JEWELS</p>
                <p className="m-0 truncate text-xs text-[#616161]">{data.siteHost} › blog › {slug || "…"}</p>
                <p className="m-0 mt-1 break-words text-lg leading-6 text-[#1a0dab]">{listingTitle}</p>
                {listingDescription ? <p className="m-0 mt-1 break-words text-sm text-[#4d5156]">{listingDescription}</p> : null}
              </div> : <p className="m-0 text-sm text-[#616161]">Add a title and description to see how this blog post might appear in a search engine listing</p>}
              {editingSeo ? <div className="mt-4 grid gap-4 border-t border-[#ebebeb] pt-4">
                <div data-field="seoTitle">
                  <label htmlFor={`${ids}-seo-title-field`} className={sp.label}>Page title</label>
                  <input id={`${ids}-seo-title-field`} value={draft.seoTitle} onChange={event => set("seoTitle", event.target.value)} placeholder={draft.title || "Post title"} className={sp.field} {...invalid("seoTitle")}/>
                  <span className={sp.hint}>{draft.seoTitle.trim().length} of {BLOG_LIMITS.seoTitle} characters used</span>
                  <FieldError id={errorId("seoTitle")} message={errors.seoTitle}/>
                </div>
                <div data-field="seoDescription">
                  <label htmlFor={`${ids}-seo-description`} className={sp.label}>Meta description</label>
                  <textarea id={`${ids}-seo-description`} value={draft.seoDescription} onChange={event => set("seoDescription", event.target.value)} rows={3} placeholder="Add a description for search results" className={`${sp.field} resize-y`} {...invalid("seoDescription")}/>
                  <span className={sp.hint}>{draft.seoDescription.trim().length} of {BLOG_LIMITS.seoDescription} characters used</span>
                  <FieldError id={errorId("seoDescription")} message={errors.seoDescription}/>
                </div>
                <div data-field="slug">
                  <label htmlFor={`${ids}-handle`} className={sp.label}>URL handle</label>
                  <div className={`mt-1 flex min-h-9 min-w-0 items-center rounded-lg border bg-white pl-3 focus-within:border-[#303030] focus-within:ring-2 focus-within:ring-[#005bd3]/25 ${errors.slug ? "border-[#e51c00]" : "border-[#d4d4d4]"} ${touch}`}>
                    <span className="shrink-0 text-sm text-[#616161]">{data.siteHost}/blog/</span>
                    <input id={`${ids}-handle`} value={typedSlug} onChange={event => { const typed = typedHandle(event.currentTarget); setDraft(current => ({ ...current, slug: typed, slugEdited: true })); }} onBlur={() => setDraft(current => current.slugEdited ? { ...current, slug: tidyHandle(current.slug, BLOG_LIMITS.handle) } : current)} maxLength={BLOG_LIMITS.handle} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                      className="min-h-9 w-full min-w-0 flex-1 bg-transparent px-1 text-base text-[#303030] outline-none lg:text-sm" {...invalid("slug")}/>
                  </div>
                  <FieldError id={errorId("slug")} message={errors.slug}/>
                  {handleChanged ? <label className={`mt-2 flex items-start gap-2 text-sm text-[#303030] ${touch}`}>
                    <input type="checkbox" checked={leaveRedirect} onChange={event => setLeaveRedirect(event.target.checked)} className="mt-0.5 h-4 min-h-0 w-4 accent-[#303030]"/>
                    <span>Create a URL redirect from /blog/{stored?.slug} → /blog/{slug}</span>
                  </label> : null}
                </div>
              </div> : null}
            </div>
          </section>

          {stored ? <div className="flex flex-wrap items-center gap-3 border-t border-[#e3e3e3] pt-5">
            <button type="button" className={sp.danger} onClick={() => setConfirming("delete")}>Delete blog post</button>
          </div> : null}
        </div>

        {/* ── The right column: no cards, hairlines between its parts ── */}
        <aside className="grid min-w-0 content-start" aria-label="Post settings">
          <section className="border-b border-[#ebebeb] pb-5" aria-labelledby={`${ids}-visibility`} data-field="publishDate">
            <div className="flex items-center justify-between gap-2">
              <h2 id={`${ids}-visibility`} className={sideTitle}>Visibility</h2>
              <button type="button" onClick={() => setDraft(current => ({ ...current, dateSet: !current.dateSet, date: current.date || toLocalInput(new Date().toISOString()) }))} aria-pressed={draft.dateSet} aria-label={draft.dateSet ? "Remove the visibility date" : "Set a visibility date"} title={draft.dateSet ? "Remove the visibility date" : "Set a visibility date"} className={sp.icon}><BlogIcon name="calendar" className="h-[18px] w-[18px]"/></button>
            </div>
            <div className="mt-3 grid gap-2" role="radiogroup" aria-labelledby={`${ids}-visibility`}>
              {(["published", "draft"] as const).map(status => <label key={status} className={`flex min-h-7 cursor-pointer items-center gap-2.5 text-sm text-[#303030] ${touch}`}>
                <input type="radio" name={`${ids}-visibility`} checked={draft.status === status} onChange={() => set("status", status)} className="h-4 min-h-0 w-4 accent-[#303030]"/>
                <span>{status === "published" ? (visibility === "scheduled" && mounted ? `Visible (from ${new Date(input.publishDate).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })})` : "Visible") : "Hidden"}</span>
              </label>)}
            </div>
            {draft.dateSet && mounted ? <div className="mt-3">
              <label htmlFor={`${ids}-date`} className={sp.label}>Visibility date</label>
              <input id={`${ids}-date`} type="datetime-local" value={draft.date} onChange={event => set("date", event.target.value)} className={sp.field} {...invalid("publishDate")}/>
              <span className={sp.hint}>{draft.status === "published" ? "The post shows on the journal from this time." : "Choose Visible for the post to show from this time."}</span>
            </div> : null}
            <FieldError id={errorId("publishDate")} message={errors.publishDate}/>
          </section>

          <section className="border-b border-[#ebebeb] py-5" aria-labelledby={`${ids}-image`} data-field="cover">
            <h2 id={`${ids}-image`} className={sideTitle}>Image</h2>
            {draft.cover ? <div className="mt-3">
              <img src={draft.cover} alt="" className="aspect-video w-full rounded-lg border border-[#e3e3e3] object-cover"/>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className={sp.secondary}>{uploading ? "Uploading…" : "Change"}</button>
                <button type="button" onClick={() => setDraft(current => ({ ...current, cover: "", coverAlt: "" }))} className={sp.secondary}>Remove</button>
              </div>
              <label htmlFor={`${ids}-alt`} className={`${sp.label} mt-3`}>Image description (alt text)</label>
              <input id={`${ids}-alt`} value={draft.coverAlt} onChange={event => set("coverAlt", event.target.value)} placeholder="Describe the image for people who can't see it" className={sp.field} {...invalid("coverAlt")}/>
              <FieldError id={errorId("coverAlt")} message={errors.coverAlt}/>
            </div> : <div onDragOver={event => { event.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDropCover}
              className={`mt-3 flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center ${dragOver ? "border-[#005bd3] bg-[#f1f6fe]" : "border-[#b5b5b5]"}`}>
              <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className={`inline-flex min-h-8 items-center rounded-lg bg-[#f1f1f1] px-3 text-sm font-semibold text-[#303030] hover:bg-[#e3e3e3] disabled:opacity-50 ${sp.ring} ${touch}`}>{uploading ? "Uploading…" : "Add image"}</button>
              <span className="text-[13px] text-[#616161]">or drop an image to upload</span>
            </div>}
            <input ref={fileInput} type="file" accept={IMAGE_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => { void uploadCover(event.target.files?.[0]); event.target.value = ""; }}/>
            <FieldError id={errorId("cover")} message={errors.cover}/>
          </section>

          <section className="py-5" aria-labelledby={`${ids}-organization`}>
            <h2 id={`${ids}-organization`} className={sideTitle}>Organization</h2>
            <div className="mt-3" data-field="author">
              <label htmlFor={`${ids}-author`} className={sp.label}>Author</label>
              <input id={`${ids}-author`} value={draft.author} onChange={event => set("author", event.target.value)} placeholder={data.defaultAuthor} autoComplete="off" className={sp.field} {...invalid("author")}/>
              <FieldError id={errorId("author")} message={errors.author}/>
            </div>
            <div className="mt-3" data-field="category">
              <label htmlFor={`${ids}-blog`} className={sp.label}>Blog</label>
              {newBlog ? <div className="flex gap-2">
                <input id={`${ids}-blog`} value={draft.category} onChange={event => set("category", event.target.value)} placeholder="e.g., Diamond guides" autoFocus className={sp.field} {...invalid("category")}/>
                <button type="button" onClick={() => { setNewBlog(false); if (!draft.category.trim()) set("category", blogs[0] ?? DEFAULT_BLOG); }} className={`${sp.secondary} mt-1`}>Done</button>
              </div> : <select id={`${ids}-blog`} value={draft.category} onChange={event => { if (event.target.value === "__new") { setNewBlog(true); set("category", ""); } else set("category", event.target.value); }} className={sp.field}>
                {blogs.map(name => <option key={name} value={name}>{name}</option>)}
                <option value="__new">Create a new blog…</option>
              </select>}
              <FieldError id={errorId("category")} message={errors.category}/>
            </div>
            <div className="mt-3" data-field="tags">
              <label htmlFor={`${ids}-tags`} className={sp.label}>Tags</label>
              <input id={`${ids}-tags`} list={`${ids}-tag-list`} value={tagText} onChange={event => { const text = event.target.value; if (text.includes(",")) addTags(text); else setTagText(text); }}
                onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (tagText.trim()) addTags(tagText); } else if (event.key === "Backspace" && !tagText && draft.tags.length) set("tags", draft.tags.slice(0, -1)); }}
                onBlur={() => { if (tagText.trim()) addTags(tagText); }} placeholder="Find or create tags" autoComplete="off" className={sp.field} {...invalid("tags")}/>
              <datalist id={`${ids}-tag-list`}>{data.tags.filter(tag => !draft.tags.some(chosen => chosen.toLowerCase() === tag.toLowerCase())).map(tag => <option key={tag} value={tag}/>)}</datalist>
              {draft.tags.length ? <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0" aria-label="Chosen tags">{draft.tags.map(tag => <li key={tag} className="inline-flex items-center gap-1 rounded-lg bg-[#e3e3e3] py-0.5 pl-2 pr-0.5 text-[13px] text-[#303030]">
                {tag}<button type="button" onClick={() => set("tags", draft.tags.filter(entry => entry !== tag))} aria-label={`Remove ${tag}`} className={`inline-flex h-6 min-h-6 w-6 items-center justify-center rounded-md hover:bg-[#d4d4d4] ${sp.ring} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11`}><BlogIcon name="close" className="h-3.5 w-3.5"/></button>
              </li>)}</ul> : null}
              <FieldError id={errorId("tags")} message={errors.tags}/>
            </div>
          </section>
        </aside>
      </div>
    </div>

    {confirming === "discard" ? <Sheet title="Discard all unsaved changes?" onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Keep editing</button>
      <button type="button" className={sp.danger} onClick={discard}>Discard changes</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">{isNew ? "This post will not be created." : "The post goes back to how it was last saved."}</p></Sheet> : null}
    {confirming === "delete" && stored ? <Sheet title={`Delete ${stored.title}?`} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={() => void deletePost()}>Delete blog post</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">The post is removed from the journal and can't be brought back.</p></Sheet> : null}
  </div>;
}

