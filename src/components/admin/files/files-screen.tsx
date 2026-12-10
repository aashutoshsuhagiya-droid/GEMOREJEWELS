"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  FILE_LIMITS, FILE_SORTS, FILE_UPLOAD_SIZE, FILE_VIEWS, displayFileName, filterFiles, formatFileSize, pageOfFiles, referenceSummary, sortFiles,
  type FileErrors, type FileSort, type FileView, type MediaFile, type MediaFolder,
} from "@/lib/files";
import { csvSafeText } from "@/lib/inventory";
import { downloadAdminCsv } from "../data-table";
import { useAdminToast } from "../toast";
import { Popover } from "../collections/editor-ui";
import { FieldError, Sheet, useMounted } from "../discounts/discount-ui";
import { IMAGE_ACCEPT, previewSrc, uploadImage } from "../image-upload";
import { WhitePage, sp, touch } from "../menus/menu-ui";

// Admin → Files, laid out like Shopify's Content → Files: the folders at the left, the title row with "New folder"
// and "+ Files", a bar with the view, the search and the columns, and the table of files (file name, alt text, date
// added, size, references), 50 to a page. A file opens its details: name, alt text, folder, its link, where the site
// uses it, download and delete. Files the site uses can't be deleted. Dropping pictures on the page uploads them.

type Column = "alt" | "date" | "size" | "references";
const COLUMNS: ReadonlyArray<{ id: Column; label: string }> = [{ id: "alt", label: "Alt text" }, { id: "date", label: "Date added" }, { id: "size", label: "Size" }, { id: "references", label: "References" }];
const COLUMNS_KEY = "gemoire.files.columns";
type Dialog = null | { kind: "folder"; folder?: MediaFolder } | { kind: "delete-folder"; folder: MediaFolder } | { kind: "move" } | { kind: "delete" } | { kind: "details"; id: string };

const icon = (name: "file" | "folder" | "folder-plus" | "plus" | "search" | "columns" | "more" | "back" | "left" | "right" | "updown" | "check" | "close" | "upload" | "copy" | "link", className = "h-4 w-4") => {
  const paths: Record<typeof name, ReactNode> = {
    file: <><path d="M6 3h6l4 4v10H6z"/><path d="M12 3v4h4"/></>,
    folder: <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h3.2l1.6 1.8h6.2A1.5 1.5 0 0 1 17 8.3v6.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z"/>,
    "folder-plus": <><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h3.2l1.6 1.8h6.2A1.5 1.5 0 0 1 17 8.3v6.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z"/><path d="M10 9v4.5M7.8 11.2h4.4"/></>,
    plus: <path d="M10 4.5v11M4.5 10h11"/>,
    search: <><circle cx="8.8" cy="8.8" r="5.3"/><path d="m12.8 12.8 4 4"/></>,
    columns: <><rect x="3.5" y="4" width="13" height="12" rx="2"/><path d="M10 4v12"/></>,
    more: <><circle cx="5" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="15" cy="10" r="1"/></>,
    back: <path d="M12 5 7 10l5 5"/>,
    left: <path d="M12 5 7 10l5 5"/>,
    right: <path d="m8 5 5 5-5 5"/>,
    updown: <path d="m7 8 3-3 3 3M7 12l3 3 3-3"/>,
    check: <path d="m4.5 10.5 3.5 3.5 7.5-8"/>,
    close: <path d="m5.5 5.5 9 9m0-9-9 9"/>,
    upload: <><path d="M10 13V4m0 0L6.8 7.2M10 4l3.2 3.2"/><path d="M4 12.5v2A1.5 1.5 0 0 0 5.5 16h9a1.5 1.5 0 0 0 1.5-1.5v-2"/></>,
    copy: <><rect x="7" y="7" width="9" height="9" rx="1.5"/><path d="M4 13V5.5A1.5 1.5 0 0 1 5.5 4H13"/></>,
    link: <><path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1"/></>,
  };
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">{paths[name]}</svg>;
};

export function FilesScreen({ initialFiles, initialFolders }: { initialFiles: MediaFile[]; initialFolders: MediaFolder[] }) {
  const { notify } = useAdminToast();
  const mounted = useMounted();
  const ids = useId();
  const [files, setFiles] = useState(initialFiles);
  const [folders, setFolders] = useState(initialFolders);
  const [folderId, setFolderId] = useState<string | null>(null); // null: Files, the top level
  const [view, setView] = useState<FileView>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<FileSort>("date-desc");
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [dialog, setDialog] = useState<Dialog>(null);
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<null | "view" | "columns" | "more">(null);
  const [shown, setShown] = useState<Column[]>(["alt", "date", "size", "references"]);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { const saved = JSON.parse(window.localStorage.getItem(COLUMNS_KEY) ?? "null"); if (Array.isArray(saved)) setShown(COLUMNS.map(column => column.id).filter(id => saved.includes(id))); } catch { /* keep all */ }
  }, []);
  const setColumns = (next: Column[]) => { setShown(next); try { window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(next)); } catch { /* private mode */ } };

  const refresh = useCallback(async () => {
    const response = await fetch("/api/admin/files", { credentials: "same-origin", cache: "no-store" }).catch(() => null);
    const data = await response?.json().catch(() => null) as { files?: MediaFile[]; folders?: MediaFolder[] } | null;
    if (data?.files && data.folders) { setFiles(data.files); setFolders(data.folders); setChosen(current => new Set([...current].filter(id => data.files!.some(file => file.id === id)))); }
  }, []);

  // A search looks through every folder; otherwise the list is the open folder's (Files: those outside any folder).
  const searching = Boolean(query.trim());
  const listed = useMemo(() => sortFiles(filterFiles(files, { view, query, folderId: searching ? undefined : folderId }), sort), [files, view, query, folderId, searching, sort]);
  const folderRows = !searching && folderId === null && view === "all" ? folders : [];
  const paged = pageOfFiles(listed, page);
  useEffect(() => { setPage(1); }, [view, query, folderId, sort]);
  const openFolder = folders.find(folder => folder.id === folderId);
  const countIn = (id: string | null) => files.filter(file => file.folderId === id).length;

  // ── Uploading ──
  async function uploadFiles(list: FileList | File[]) {
    const pictures = [...list].filter(file => IMAGE_ACCEPT.split(",").includes(file.type));
    const others = [...list].length - pictures.length;
    if (others) notify(`${others === 1 ? "1 file was" : `${others} files were`} left out: Files takes JPG, PNG and WebP images.`, "error");
    if (!pictures.length) return;
    setUpload({ done: 0, total: pictures.length });
    let failed = 0;
    for (const [index, file] of pictures.entries()) {
      try { await uploadImage(file, FILE_UPLOAD_SIZE, { folderId }); }
      catch (error) { failed += 1; notify(`${file.name}: ${error instanceof Error ? error.message : "it could not be uploaded."}`, "error"); }
      setUpload({ done: index + 1, total: pictures.length });
    }
    setUpload(null);
    await refresh();
    const uploaded = pictures.length - failed;
    if (uploaded) notify(`${uploaded === 1 ? "1 file" : `${uploaded} files`} uploaded${openFolder ? ` to ${openFolder.name}` : ""}.`);
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) void uploadFiles(event.dataTransfer.files);
  }

  // ── Changing ──
  async function post<T>(url: string, body: unknown): Promise<(T & { error?: string }) | null> {
    const response = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = await response?.json().catch(() => null) as (T & { error?: string }) | null;
    if (!response?.ok) { notify(data?.error ?? "That did not work. Check your connection and try again.", "error"); return null; }
    return data;
  }
  async function deleteChosen() {
    const result = await post<{ deleted: string[]; refused: Array<{ name: string; reason: string }> }>("/api/admin/files/bulk", { action: "delete", ids: [...chosen] });
    setDialog(null);
    if (!result) return;
    if (result.deleted.length) notify(`${result.deleted.length === 1 ? "1 file" : `${result.deleted.length} files`} deleted.`);
    if (result.refused.length) notify(`${result.refused.length === 1 ? `${result.refused[0].name} was` : `${result.refused.length} files were`} kept: the site uses ${result.refused.length === 1 ? "it" : "them"}.`, "error");
    setChosen(new Set());
    await refresh();
  }
  async function moveChosen(target: string | null) {
    const result = await post<{ moved: number }>("/api/admin/files/bulk", { action: "move", ids: [...chosen], folderId: target });
    setDialog(null);
    if (!result) return;
    notify(`${result.moved === 1 ? "1 file" : `${result.moved} files`} moved to ${target ? folders.find(folder => folder.id === target)?.name : "Files"}.`);
    setChosen(new Set());
    await refresh();
  }
  function exportList() {
    setMenu(null);
    downloadAdminCsv(`files-${new Date().toISOString().slice(0, 10)}.csv`, ["File name", "Alt text", "Folder", "Date added", "Size (bytes)", "Width", "Height", "URL", "References"], listed.map(file => [
      csvSafeText(`${displayFileName(file)}.${file.ext}`), csvSafeText(file.alt), csvSafeText(folders.find(folder => folder.id === file.folderId)?.name ?? ""), file.createdAt, file.size, file.width, file.height, `${window.location.origin}${file.src}`, csvSafeText(file.references.map(reference => reference.label).join("; ")),
    ]));
  }

  const pageIds = paged.items.map(file => file.id);
  const allOnPage = pageIds.length > 0 && pageIds.every(id => chosen.has(id));
  const someOnPage = pageIds.some(id => chosen.has(id));
  const toggle = (id: string) => setChosen(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const date = (iso: string) => mounted ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(",", " at") : "";
  const details = dialog?.kind === "details" ? files.find(file => file.id === dialog.id) : undefined;
  const rowButton = `flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm ${sp.ring} ${touch}`;

  return <div data-shopify-page className="pb-10 text-[#303030]" onDragOver={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }} onDragLeave={event => { if (event.currentTarget === event.target) setDragging(false); }} onDrop={onDrop}>
    <WhitePage/>
    <input ref={fileInput} type="file" multiple accept={IMAGE_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => { if (event.target.files) void uploadFiles(event.target.files); event.target.value = ""; }}/>
    {dragging ? <div className="pointer-events-none fixed inset-0 z-[80] flex items-center justify-center bg-[#005bd3]/10 ring-4 ring-inset ring-[#005bd3]" aria-hidden="true"><p className="rounded-xl bg-white px-5 py-3 text-sm font-semibold shadow-lg">Drop files to upload{openFolder ? ` to ${openFolder.name}` : ""}</p></div> : null}

    <div className="mx-auto grid max-w-[1600px] min-w-0 gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
      {/* ── The folders, as Shopify's second column ── */}
      <nav aria-label="Folders" className="hidden min-w-0 lg:block">
        <Link href="/admin" className={`${rowButton} font-medium text-[#303030] hover:bg-[#f1f1f1]`}>{icon("back")}Back</Link>
        <button type="button" onClick={() => setFolderId(null)} aria-current={folderId === null ? "page" : undefined} className={`${rowButton} mt-1 font-semibold ${folderId === null ? "bg-[#ebebeb]" : "hover:bg-[#f1f1f1]"}`}>{icon("file")}Files</button>
        <ul className="m-0 mt-0.5 list-none p-0 pl-4">{folders.map(folder => <li key={folder.id}>
          <button type="button" onClick={() => setFolderId(folder.id)} aria-current={folderId === folder.id ? "page" : undefined} className={`${rowButton} ${folderId === folder.id ? "bg-[#ebebeb] font-semibold" : "hover:bg-[#f1f1f1]"}`}>{icon("folder")}<span className="min-w-0 flex-1 truncate">{folder.name}</span><span className="text-xs text-[#616161]">{countIn(folder.id)}</span></button>
        </li>)}</ul>
        <button type="button" onClick={() => setDialog({ kind: "folder" })} className={`${rowButton} pl-6 text-[#616161] hover:bg-[#f1f1f1]`}>{icon("folder-plus")}New folder</button>
      </nav>

      <div className="min-w-0">
        <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
          <h1 className="m-0 flex min-w-0 items-center gap-2 font-[family-name:inherit] text-base font-semibold tracking-normal text-[#303030]">
            {icon("file", "h-5 w-5")}
            {openFolder ? <><button type="button" onClick={() => setFolderId(null)} className={`rounded hover:underline ${sp.ring}`}>Files</button><span className="text-[#8a8a8a]">/</span><span className="truncate">{openFolder.name}</span></> : "Files"}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button type="button" onClick={() => setMenu(open => open === "more" ? null : "more")} aria-expanded={menu === "more"} aria-haspopup="dialog" aria-label="More actions" className={`${sp.secondary} w-9 px-0 [@media(pointer:coarse)]:w-11`}>{icon("more")}</button>
              <Popover open={menu === "more"} onClose={() => setMenu(null)} label="More actions" align="end" widthClass="sm:w-[240px]">
                <button type="button" onClick={exportList} disabled={!listed.length} className={`${rowButton} hover:bg-[#f1f1f1] disabled:opacity-40`}>Export the list shown (CSV)</button>
                {openFolder ? <>
                  <button type="button" onClick={() => { setMenu(null); setDialog({ kind: "folder", folder: openFolder }); }} className={`${rowButton} hover:bg-[#f1f1f1]`}>Rename folder</button>
                  <button type="button" onClick={() => { setMenu(null); setDialog({ kind: "delete-folder", folder: openFolder }); }} className={`${rowButton} text-[#8e1f0b] hover:bg-[#fee9e8]`}>Delete folder</button>
                </> : null}
              </Popover>
            </div>
            <button type="button" onClick={() => setDialog({ kind: "folder" })} className={sp.secondary}>{icon("folder-plus")}New folder</button>
            <button type="button" onClick={() => fileInput.current?.click()} disabled={Boolean(upload)} className={sp.primary}>{icon("plus")}{upload ? `Uploading ${upload.done} of ${upload.total}…` : "Files"}</button>
          </div>
        </div>

        {/* Under 1024px the folders are a choice above the list. */}
        <label className="mb-3 flex items-center gap-2 lg:hidden">
          <span className="sr-only">Folder</span>
          <select value={folderId ?? ""} onChange={event => setFolderId(event.target.value || null)} className={`${sp.field} mt-0`}>
            <option value="">Files</option>
            {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name} ({countIn(folder.id)})</option>)}
          </select>
        </label>

        <div className="mb-3 flex min-h-11 items-center gap-1.5 rounded-xl border border-[#e3e3e3] bg-white p-1 shadow-[0_1px_0_rgba(0,0,0,0.05)]">
          <div className="relative shrink-0">
            <button type="button" onClick={() => setMenu(open => open === "view" ? null : "view")} aria-expanded={menu === "view"} aria-haspopup="dialog" className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-medium hover:bg-[#f1f1f1] ${sp.ring} ${touch}`}>
              {FILE_VIEWS.find(item => item.value === view)?.label}{icon("updown", "h-3.5 w-3.5")}
            </button>
            <Popover open={menu === "view"} onClose={() => setMenu(null)} label="Show" widthClass="sm:w-[220px]">
              {FILE_VIEWS.map(item => <button key={item.value} type="button" aria-pressed={view === item.value} onClick={() => { setView(item.value); setMenu(null); }} className={`${rowButton} hover:bg-[#f1f1f1]`}>
                <span className="w-4">{view === item.value ? icon("check") : null}</span>{item.label}
              </button>)}
            </Popover>
          </div>
          <label className="relative flex min-w-0 flex-1 items-center">
            <span className="sr-only">Search files</span>
            <span className="pointer-events-none absolute left-2 text-[#616161]">{icon("search")}</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search and filter" className={`block min-h-9 w-full min-w-0 rounded-lg border-0 bg-transparent pl-8 pr-2 text-base outline-none placeholder:text-[#616161] focus:bg-[#f7f7f7] lg:text-sm ${touch}`}/>
          </label>
          <label className="hidden shrink-0 items-center sm:flex">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={event => setSort(event.target.value as FileSort)} className={`min-h-9 max-w-[200px] rounded-lg border border-[#e3e3e3] bg-white px-2 text-base lg:text-sm ${touch}`}>{FILE_SORTS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
          </label>
          <div className="relative shrink-0">
            <button type="button" onClick={() => setMenu(open => open === "columns" ? null : "columns")} aria-expanded={menu === "columns"} aria-haspopup="dialog" aria-label="Columns" title="Columns" className={sp.icon}>{icon("columns")}</button>
            <Popover open={menu === "columns"} onClose={() => setMenu(null)} label="Columns" align="end" widthClass="sm:w-[220px]">
              {COLUMNS.map(column => <label key={column.id} className={`${rowButton} cursor-pointer hover:bg-[#f1f1f1]`}>
                <input type="checkbox" checked={shown.includes(column.id)} onChange={() => setColumns(shown.includes(column.id) ? shown.filter(id => id !== column.id) : COLUMNS.map(entry => entry.id).filter(id => id === column.id || shown.includes(id)))} className="h-4 min-h-0 w-4 accent-[#303030]"/>{column.label}
              </label>)}
            </Popover>
          </div>
        </div>

        {chosen.size ? <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#e3e3e3] bg-[#f7f7f7] px-3 py-2" role="region" aria-label="Chosen files">
          {/* The actions sit right after the count, as in Shopify's bulk bar, clear of the toasts at the top right. */}
          <span className="text-sm font-semibold">{chosen.size} selected</span>
          <button type="button" onClick={() => setDialog({ kind: "move" })} className={sp.secondary}>{icon("folder")}Move to folder</button>
          <button type="button" onClick={() => setDialog({ kind: "delete" })} className={sp.danger}>Delete</button>
          <button type="button" onClick={() => setChosen(new Set())} className={sp.link}>Clear</button>
        </div> : null}

        {!files.length && !folders.length ? <section className={`${sp.card} flex flex-col items-center px-6 py-14 text-center`} aria-labelledby={`${ids}-empty`}>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#f1f1f1] text-[#616161]">{icon("upload", "h-8 w-8")}</span>
          <h2 id={`${ids}-empty`} className="m-0 mt-4 font-[family-name:inherit] text-lg font-semibold tracking-normal">Upload and manage your files</h2>
          <p className="mt-2 max-w-md text-sm text-[#616161]">Product photos, blog pictures and site images uploaded in the admin show here, with where each one is used.</p>
          <button type="button" onClick={() => fileInput.current?.click()} className={`${sp.primary} mt-5`}>Upload files</button>
          <p className="mt-2 text-[13px] text-[#616161]">or drop files to upload</p>
        </section> : <>
          <table className="hidden w-full table-fixed border-separate border-spacing-0 text-left text-sm md:table" aria-label="Files">
            <thead><tr className="text-[13px] text-[#616161]">
              <th scope="col" className="w-12 rounded-l-lg bg-[#f7f7f7] px-3 py-2"><input type="checkbox" aria-label="Choose every file on this page" checked={allOnPage} ref={element => { if (element) element.indeterminate = someOnPage && !allOnPage; }} onChange={() => setChosen(current => { const next = new Set(current); for (const id of pageIds) if (allOnPage) next.delete(id); else next.add(id); return next; })} className="h-4 min-h-0 w-4 accent-[#303030]"/></th>
              <th scope="col" className="w-14 bg-[#f7f7f7] py-2"><span className="sr-only">Preview</span></th>
              <th scope="col" className={`bg-[#f7f7f7] px-3 py-2 font-medium ${shown.length ? "" : "rounded-r-lg"}`}>File name</th>
              {shown.includes("alt") ? <th scope="col" className="w-[18%] bg-[#f7f7f7] px-3 py-2 font-medium">Alt text</th> : null}
              {shown.includes("date") ? <th scope="col" className="w-[170px] bg-[#f7f7f7] px-3 py-2 font-medium" aria-sort={sort === "date-desc" ? "descending" : sort === "date-asc" ? "ascending" : undefined}>
                <button type="button" onClick={() => setSort(sort === "date-desc" ? "date-asc" : "date-desc")} className={`inline-flex items-center gap-1 rounded font-medium hover:text-[#303030] ${sp.ring}`}>Date added {sort === "date-asc" ? "↑" : "↓"}</button>
              </th> : null}
              {shown.includes("size") ? <th scope="col" className="w-[110px] bg-[#f7f7f7] px-3 py-2 text-right font-medium">Size</th> : null}
              {shown.includes("references") ? <th scope="col" className="w-[17%] rounded-r-lg bg-[#f7f7f7] px-3 py-2 font-medium">References</th> : null}
            </tr></thead>
            <tbody>
              {folderRows.map(folder => <tr key={folder.id} className="cursor-pointer hover:bg-[#f7f7f7]" onClick={() => setFolderId(folder.id)}>
                <td className="border-b border-[#ebebeb] px-3 py-2"/>
                <td className="border-b border-[#ebebeb] py-2"><span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e3e3e3] text-[#616161]">{icon("folder")}</span></td>
                <td className="border-b border-[#ebebeb] px-3 py-2" colSpan={1 + shown.length}><button type="button" onClick={event => { event.stopPropagation(); setFolderId(folder.id); }} className={`rounded font-medium hover:underline ${sp.ring}`}>{folder.name}</button><span className="ml-2 text-xs text-[#616161]">{countIn(folder.id)} {countIn(folder.id) === 1 ? "file" : "files"}</span></td>
              </tr>)}
              {paged.items.map(file => <tr key={file.id} className={`cursor-pointer hover:bg-[#f7f7f7] ${chosen.has(file.id) ? "bg-[#f1f1f1]" : ""}`} onClick={event => { if (!(event.target as Element).closest("input, button, a")) setDialog({ kind: "details", id: file.id }); }}>
                <td className="border-b border-[#ebebeb] px-3 py-2"><input type="checkbox" aria-label={`Choose ${displayFileName(file)}`} checked={chosen.has(file.id)} onChange={() => toggle(file.id)} className="h-4 min-h-0 w-4 accent-[#303030]"/></td>
                <td className="border-b border-[#ebebeb] py-2"><img src={previewSrc(file.src, 96)} alt="" loading="lazy" className="h-9 w-9 rounded-lg border border-[#e3e3e3] object-cover"/></td>
                <td className="border-b border-[#ebebeb] px-3 py-2"><button type="button" onClick={() => setDialog({ kind: "details", id: file.id })} className={`block max-w-full truncate rounded text-left hover:underline ${sp.ring}`}><span className="font-medium">{displayFileName(file)}</span><span className="text-[#8a8a8a]">.{file.ext}</span></button></td>
                {shown.includes("alt") ? <td className="truncate border-b border-[#ebebeb] px-3 py-2 text-[#616161]">{file.alt}</td> : null}
                {shown.includes("date") ? <td className="border-b border-[#ebebeb] px-3 py-2 text-[#616161]">{date(file.createdAt)}</td> : null}
                {shown.includes("size") ? <td className="border-b border-[#ebebeb] px-3 py-2 text-right tabular-nums">{formatFileSize(file.size)}</td> : null}
                {shown.includes("references") ? <td className="truncate border-b border-[#ebebeb] px-3 py-2">{referenceSummary(file.references)}</td> : null}
              </tr>)}
            </tbody>
          </table>
          <ul className="m-0 list-none overflow-hidden rounded-xl border border-[#e3e3e3] bg-white p-0 md:hidden" aria-label="Files">
            {folderRows.map(folder => <li key={folder.id} className="border-b border-[#ebebeb] last:border-b-0"><button type="button" onClick={() => setFolderId(folder.id)} className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#f7f7f7] ${sp.ring}`}><span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#e3e3e3] text-[#616161]">{icon("folder")}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{folder.name}</span><span className="text-xs text-[#616161]">{countIn(folder.id)} {countIn(folder.id) === 1 ? "file" : "files"}</span></span></button></li>)}
            {paged.items.map(file => <li key={file.id} className="flex items-center gap-1 border-b border-[#ebebeb] pl-1 last:border-b-0">
              <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center"><input type="checkbox" aria-label={`Choose ${displayFileName(file)}`} checked={chosen.has(file.id)} onChange={() => toggle(file.id)} className="h-4 min-h-0 w-4 accent-[#303030]"/></label>
              <button type="button" onClick={() => setDialog({ kind: "details", id: file.id })} className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pr-3 text-left ${sp.ring}`}>
                <img src={previewSrc(file.src, 96)} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg border border-[#e3e3e3] object-cover"/>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{displayFileName(file)}<span className="font-normal text-[#8a8a8a]">.{file.ext}</span></span><span className="block truncate text-xs text-[#616161]">{formatFileSize(file.size)}{file.references.length ? ` · ${referenceSummary(file.references)}` : ""}</span></span>
              </button>
            </li>)}
          </ul>
          {!paged.items.length && !folderRows.length ? <p className="px-4 py-10 text-center text-sm text-[#616161]">{openFolder && !searching && view === "all" ? "This folder is empty. Upload files, drop them here, or move files into it." : "No files match. Try another view, folder or search."}</p> : null}
          <div className="mt-3 flex items-center gap-1">
            <button type="button" onClick={() => setPage(paged.page - 1)} disabled={paged.page <= 1} aria-label="Previous page" className={`${sp.secondary} w-9 px-0 [@media(pointer:coarse)]:w-11`}>{icon("left")}</button>
            <span className="min-w-[64px] text-center text-sm tabular-nums" aria-live="polite">{paged.label}</span>
            <button type="button" onClick={() => setPage(paged.page + 1)} disabled={paged.page >= paged.pages} aria-label="Next page" className={`${sp.secondary} w-9 px-0 [@media(pointer:coarse)]:w-11`}>{icon("right")}</button>
            <span className="ml-2 text-xs text-[#616161]">{listed.length} {listed.length === 1 ? "file" : "files"}</span>
          </div>
        </>}
      </div>
    </div>

    {dialog?.kind === "folder" ? <FolderDialog folder={dialog.folder} onClose={() => setDialog(null)} onSaved={async (folder, created) => { setDialog(null); await refresh(); if (created) setFolderId(folder.id); notify(created ? `${folder.name} created.` : `Renamed to ${folder.name}.`); }}/> : null}
    {dialog?.kind === "delete-folder" ? <Sheet title={`Delete ${dialog.folder.name}?`} onClose={() => setDialog(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setDialog(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={async () => { const folder = dialog.folder; const result = await post<{ moved: number }>("/api/admin/files/folders", { action: "delete", id: folder.id }); setDialog(null); if (!result) return; setFolderId(null); await refresh(); notify(`${folder.name} deleted. ${result.moved === 1 ? "Its file is" : `Its ${result.moved} files are`} in Files now.`); }}>Delete folder</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">The folder is deleted. Its {countIn(dialog.folder.id)} {countIn(dialog.folder.id) === 1 ? "file stays" : "files stay"}, in Files.</p></Sheet> : null}
    {dialog?.kind === "move" ? <MoveDialog folders={folders} count={chosen.size} onClose={() => setDialog(null)} onMove={target => void moveChosen(target)}/> : null}
    {dialog?.kind === "delete" ? <Sheet title={`Delete ${chosen.size === 1 ? "1 file" : `${chosen.size} files`}?`} onClose={() => setDialog(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setDialog(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={() => void deleteChosen()}>Delete</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">Deleted files can't be brought back. A file the site uses (a product photo, a post's picture, a site image) is kept.</p></Sheet> : null}
    {details ? <FileDetails key={details.id} file={details} folders={folders} onClose={() => setDialog(null)} onChanged={async message => { await refresh(); notify(message); }} onDeleted={async message => { setDialog(null); await refresh(); notify(message); }}/> : null}
  </div>;
}

function FolderDialog({ folder, onClose, onSaved }: { folder?: MediaFolder; onClose: () => void; onSaved: (folder: MediaFolder, created: boolean) => void }) {
  const id = useId();
  const [name, setName] = useState(folder?.name ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const response = await fetch("/api/admin/files/folders", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(folder ? { action: "rename", id: folder.id, name } : { action: "create", name }) }).catch(() => null);
    const data = await response?.json().catch(() => null) as { folder?: MediaFolder; error?: string } | null;
    setBusy(false);
    if (!response?.ok || !data?.folder) { setError(data?.error ?? "The folder could not be saved."); return; }
    onSaved(data.folder, !folder);
  }
  return <Sheet title={folder ? "Rename folder" : "New folder"} onClose={onClose} footer={<>
    <button type="button" className={sp.secondary} onClick={onClose}>Cancel</button>
    <button type="button" className={sp.primary} disabled={busy} onClick={() => void save()}>{folder ? "Save" : "Create folder"}</button>
  </>}>
    <div className="px-5 pb-4">
      <label htmlFor={id} className={sp.label}>Folder name</label>
      <input id={id} data-autofocus value={name} onChange={event => { setName(event.target.value); setError(""); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} maxLength={FILE_LIMITS.folder + 10} placeholder="e.g., Lookbook 2027" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className={sp.field}/>
      <FieldError id={`${id}-error`} message={error}/>
    </div>
  </Sheet>;
}

function MoveDialog({ folders, count, onClose, onMove }: { folders: MediaFolder[]; count: number; onClose: () => void; onMove: (folderId: string | null) => void }) {
  const [target, setTarget] = useState<string>("");
  return <Sheet title={`Move ${count === 1 ? "1 file" : `${count} files`}`} onClose={onClose} footer={<>
    <button type="button" className={sp.secondary} onClick={onClose}>Cancel</button>
    <button type="button" className={sp.primary} onClick={() => onMove(target || null)}>Move</button>
  </>}>
    <div className="grid gap-1 px-5 pb-4" role="radiogroup" aria-label="Folder">
      {[{ id: "", name: "Files (no folder)" }, ...folders].map(folder => <label key={folder.id || "root"} className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-[#f7f7f7] ${touch}`}>
        <input type="radio" name="move-folder" checked={target === folder.id} onChange={() => setTarget(folder.id)} className="h-4 min-h-0 w-4 accent-[#303030]"/>{folder.name}
      </label>)}
    </div>
  </Sheet>;
}

function FileDetails({ file, folders, onClose, onChanged, onDeleted }: { file: MediaFile; folders: MediaFolder[]; onClose: () => void; onChanged: (message: string) => Promise<void>; onDeleted: (message: string) => Promise<void> }) {
  const ids = useId();
  const mounted = useMounted();
  const [name, setName] = useState(displayFileName(file));
  const [alt, setAlt] = useState(file.alt);
  const [folderId, setFolderId] = useState(file.folderId ?? "");
  const [errors, setErrors] = useState<FileErrors & { general?: string }>({});
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = mounted ? `${window.location.origin}${file.src}` : file.src;
  const dirty = name !== displayFileName(file) || alt !== file.alt || folderId !== (file.folderId ?? "");

  async function save() {
    setBusy(true);
    const response = await fetch(`/api/admin/files/${encodeURIComponent(file.id)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", name, alt, folderId: folderId || null }) }).catch(() => null);
    const data = await response?.json().catch(() => null) as { file?: MediaFile; error?: string; errors?: FileErrors } | null;
    setBusy(false);
    if (!response?.ok || !data?.file) { setErrors({ ...(data?.errors ?? {}), general: data?.error ?? "The file could not be saved." }); return; }
    setErrors({});
    await onChanged(`${data.file.name}.${data.file.ext} saved.`);
  }
  async function remove() {
    setBusy(true);
    const response = await fetch(`/api/admin/files/${encodeURIComponent(file.id)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete" }) }).catch(() => null);
    const data = await response?.json().catch(() => null) as { deleted?: boolean; error?: string } | null;
    setBusy(false);
    if (!response?.ok || !data?.deleted) { setConfirmDelete(false); setErrors({ general: data?.error ?? "The file could not be deleted." }); return; }
    await onDeleted(`${displayFileName(file)}.${file.ext} deleted.`);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setErrors({ general: "The link could not be copied. Select it and copy it instead." }); }
  }

  return <Sheet wide title="File details" onClose={onClose} footer={confirmDelete ? <>
    <span className="mr-auto self-center text-sm text-[#8e1f0b]">Delete this file for good?</span>
    <button type="button" className={sp.secondary} onClick={() => setConfirmDelete(false)}>Cancel</button>
    <button type="button" className={sp.danger} disabled={busy} onClick={() => void remove()}>Delete file</button>
  </> : <>
    <button type="button" className={`${sp.danger} mr-auto`} disabled={busy || file.references.length > 0} title={file.references.length ? "The site uses this file. Remove it there first." : undefined} onClick={() => setConfirmDelete(true)}>Delete</button>
    <button type="button" className={sp.secondary} onClick={onClose}>Close</button>
    <button type="button" className={sp.primary} disabled={busy || !dirty} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
  </>}>
    <div className="grid gap-5 px-5 pb-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-[#e3e3e3] bg-[#f7f7f7]"><img src={previewSrc(file.src, 640)} alt={file.alt} className="max-h-full max-w-full object-contain"/></div>
        <dl className="m-0 mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          <dt className="text-[#616161]">Type</dt><dd className="m-0">{file.ext.toUpperCase()} image</dd>
          <dt className="text-[#616161]">Dimensions</dt><dd className="m-0">{file.width} × {file.height} px</dd>
          <dt className="text-[#616161]">Size</dt><dd className="m-0">{formatFileSize(file.size)}</dd>
          <dt className="text-[#616161]">Added</dt><dd className="m-0">{mounted ? new Date(file.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</dd>
        </dl>
      </div>
      <div className="grid min-w-0 content-start gap-3">
        <div>
          <label htmlFor={`${ids}-name`} className={sp.label}>File name</label>
          <div className={`mt-1 flex min-h-9 items-center rounded-lg border bg-white pr-3 focus-within:border-[#303030] ${errors.name ? "border-[#e51c00]" : "border-[#d4d4d4]"} ${touch}`}>
            <input id={`${ids}-name`} value={name} onChange={event => setName(event.target.value)} className="min-h-9 w-full min-w-0 flex-1 rounded-lg bg-transparent px-3 text-base outline-none lg:text-sm" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${ids}-name-error` : undefined}/>
            <span className="text-sm text-[#8a8a8a]">.{file.ext}</span>
          </div>
          <FieldError id={`${ids}-name-error`} message={errors.name}/>
        </div>
        <div>
          <label htmlFor={`${ids}-alt`} className={sp.label}>Alt text</label>
          <textarea id={`${ids}-alt`} value={alt} onChange={event => setAlt(event.target.value)} rows={3} placeholder="Describe the image for people who can't see it" className={`${sp.field} resize-y`} aria-invalid={Boolean(errors.alt)}/>
          <span className={sp.hint}>{alt.trim().length} of {FILE_LIMITS.alt} characters used</span>
          <FieldError id={`${ids}-alt-error`} message={errors.alt}/>
        </div>
        <div>
          <label htmlFor={`${ids}-folder`} className={sp.label}>Folder</label>
          <select id={`${ids}-folder`} value={folderId} onChange={event => setFolderId(event.target.value)} className={sp.field}>
            <option value="">Files (no folder)</option>
            {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
        </div>
        <div>
          <span className={sp.label}>Link</span>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <input readOnly value={url} aria-label="Link to the file" onFocus={event => event.target.select()} className={`${sp.field} mt-0 bg-[#f7f7f7]`}/>
            <button type="button" onClick={() => void copy()} className={sp.secondary}>{icon(copied ? "check" : "copy")}{copied ? "Copied" : "Copy link"}</button>
          </div>
          <a href={file.src} download={`${displayFileName(file)}.${file.ext}`} className={`${sp.link} mt-1`}>Download</a>
        </div>
        <div>
          <span className={sp.label}>References</span>
          {file.references.length ? <ul className="m-0 mt-1 grid list-none gap-1 p-0 text-sm">{file.references.map((reference, index) => <li key={`${reference.label}-${index}`}>
            {reference.href ? <Link href={reference.href} className={`text-[#005bd3] hover:underline ${sp.ring}`}>{reference.label}</Link> : reference.label}
          </li>)}</ul> : <p className="m-0 mt-1 text-sm text-[#616161]">The site doesn&apos;t use this file.</p>}
          {file.references.length ? <p className={sp.hint}>A file the site uses can&apos;t be deleted.</p> : null}
        </div>
        {errors.general ? <p role="alert" className={sp.error}>{errors.general}</p> : null}
      </div>
    </div>
  </Sheet>;
}
