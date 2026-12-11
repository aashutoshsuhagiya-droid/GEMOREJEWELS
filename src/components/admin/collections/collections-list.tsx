"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Collection } from "@/shared/admin-types";
import type { CollectionListRow } from "@/lib/collection-admin";
import { COLLECTION_COLUMNS, COLLECTION_SORTS, COLLECTION_VIEWS, canSelectCollection, collectionQueryString, collectionViewCounts, filterCollections, pageOf, readColumns, type CollectionQuery } from "@/lib/catalog-index";
import { StatusPill } from "../catalog/admin-ui";
import { previewSrc } from "../image-upload";
import { useAdminToast } from "../toast";
import { ui } from "./editor-ui";
import {
  BulkBar, CheckboxCell, CheckboxInput, ColumnsMenu, IndexDialog, IndexIcon, IndexTitle, Pager, SearchField, SortMenu, Thumb, ViewMenu,
  dangerButton, rowClick, tableCell, tableHead, useSavedColumns,
} from "../index-table/index-ui";

// Admin → Collections, laid out like Shopify's collection list: every collection page of the site in one table,
// the site's own (built-in) pages beside the collections made here. A row opens the editor (collection-editor.tsx).
// The order of the header menu is set in the Header menu dialog. The list's rules are in src/lib/catalog-index.ts.

const kindLabel = { manual: "Manual", automatic: "Automatic", "built-in": "Built-in" } as const;
const kindTone = { manual: "neutral", automatic: "blue", "built-in": "gold" } as const;
const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
const COLUMNS_KEY = "gemoire-admin-collections-columns";
const DEFAULT_COLUMNS = COLLECTION_COLUMNS.filter(column => column.shown).map(column => column.id);

export function CollectionsListScreen({ rows: initialRows, initialQuery }: { rows: CollectionListRow[]; initialQuery: CollectionQuery }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [shown, setShown] = useSavedColumns(COLUMNS_KEY, saved => readColumns(saved, COLLECTION_COLUMNS), DEFAULT_COLUMNS);
  const tableTop = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => collectionViewCounts(rows, query.q), [rows, query.q]);
  const filtered = useMemo(() => filterCollections(rows, query), [rows, query]);
  const paged = pageOf(filtered, query.page);
  const chosen = rows.filter(row => selected.has(row.key));
  const pageKeys = paged.rows.filter(canSelectCollection).map(row => row.key);
  const pageAll = pageKeys.length > 0 && pageKeys.every(key => selected.has(key));
  const pageSome = pageKeys.some(key => selected.has(key));
  const menu = useMemo(() => rows.filter(row => row.inMenu).sort((a, b) => a.menuOrder - b.menuOrder), [rows]);
  const menuPosition = new Map(menu.map((row, index) => [row.key, index + 1]));

  useEffect(() => {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${collectionQueryString(query)}`);
  }, [query]);

  const change = (patch: Partial<CollectionQuery>, keepChosen = false) => {
    setQuery(current => ({ ...current, page: 1, ...patch }));
    if (!keepChosen) setSelected(new Set());
  };
  const goToPage = (page: number) => {
    setQuery(current => ({ ...current, page }));
    tableTop.current?.scrollIntoView({ behavior: "instant", block: "start" });
  };
  const toggle = (key: string) => setSelected(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const togglePage = () => setSelected(current => { const next = new Set(current); pageKeys.forEach(key => { if (pageAll) next.delete(key); else next.add(key); }); return next; });
  const editHref = (row: CollectionListRow) => `/admin/collections/${encodeURIComponent(row.key)}`;

  // Built-in pages cannot be chosen, so every chosen row has a record. The server can still refuse one (a discount
  // code is tied to it); what it refuses stays in the list and chosen, with the reason above the table.
  async function deleteChosen() {
    const targets = chosen.filter(row => row.recordId);
    if (!targets.length || busy) return;
    setBusy(true);
    setProblems([]);
    const deleted = new Set<string>();
    const refused: string[] = [];
    for (const row of targets) {
      try {
        const response = await fetch("/api/admin/collections", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.recordId }) });
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (response.ok) deleted.add(row.key); else refused.push(body.error || `${row.title} could not be deleted.`);
      } catch {
        refused.push(`${row.title} could not be deleted. Check your connection and try again.`);
      }
    }
    setRows(current => current.filter(row => !deleted.has(row.key)));
    setSelected(new Set(targets.filter(row => !deleted.has(row.key)).map(row => row.key)));
    setConfirmDelete(false);
    setBusy(false);
    if (deleted.size) notify(`${plural(deleted.size, "collection")} deleted.`);
    setProblems(refused);
  }

  const cells: Record<string, { label: string; className?: string; render: (row: CollectionListRow) => ReactNode }> = {
    products: { label: "Products", className: "text-right", render: row => <span className="tabular-nums">{row.count.toLocaleString("en-US")}</span> },
    conditions: { label: "Conditions", render: row => row.conditions ? <span className="line-clamp-2 max-w-[420px] text-[#5f5a55]">{row.conditions}</span> : <span className="sr-only">None</span> },
    type: { label: "Type", render: row => <StatusPill tone={kindTone[row.kind]}>{kindLabel[row.kind]}</StatusPill> },
    menu: { label: "Header menu", render: row => menuPosition.has(row.key) ? <span className="whitespace-nowrap">#{menuPosition.get(row.key)}</span> : <span className="text-[#a09c97]">—</span> },
    url: { label: "URL", render: row => <span className="whitespace-nowrap text-xs text-[#5f5a55]">/collections/{row.slug}</span> },
  };
  const columns = COLLECTION_COLUMNS.filter(column => shown.includes(column.id));
  const anyFilter = Boolean(query.q.trim() || query.view !== "all");

  const empty = !filtered.length ? <div className="border-t border-[#efebe5] px-6 py-14 text-center">
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f3efe9] text-[#4a4744]"><IndexIcon name="collection" className="h-5 w-5"/></span>
    <p className="mt-3 text-[15px] font-semibold text-[#232323]">No collections found</p>
    <p className="mx-auto mt-1 max-w-sm text-[13px] leading-5 text-[#737373]">Try another search or view.</p>
    {anyFilter ? <div className="mt-4 flex justify-center"><button type="button" onClick={() => change({ q: "", view: "all" })} className={`${ui.pill} ${ui.outlined}`}>Clear search and view</button></div> : null}
  </div> : null;

  const titleCell = (row: CollectionListRow) => <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
    <Link href={editHref(row)} className={`line-clamp-2 rounded font-medium text-[#232323] hover:underline ${ui.focusRing}`}>{row.title}</Link>
    {row.hidden ? <StatusPill tone="red">Hidden</StatusPill> : null}
  </span>;

  return <section className="mx-auto w-full max-w-[1600px] pb-16 font-sans" aria-label="Collections">
    <IndexTitle icon="collection" title="Collections">
      <button type="button" onClick={() => setMenuOpen(true)} className={`${ui.pill} ${ui.quiet}`}><IndexIcon name="menu" className="h-4 w-4"/>Header menu</button>
      <Link href="/admin/collections/new" className={`${ui.pill} ${ui.primary}`}>Add collection</Link>
    </IndexTitle>

    <div ref={tableTop} className={`${ui.card} mt-4 scroll-mt-20`}>
      {chosen.length ? <BulkBar count={chosen.length} total={filtered.filter(canSelectCollection).length} pageAllChosen={pageAll} onChooseAll={() => setSelected(new Set(filtered.filter(canSelectCollection).map(row => row.key)))} onClear={() => setSelected(new Set())}>
        <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={dangerButton}>Delete</button>
      </BulkBar> : <div className="flex flex-wrap items-center gap-2 px-2 py-2 sm:px-3">
        <ViewMenu label="Collection view" views={COLLECTION_VIEWS} value={query.view} counts={counts} onChange={view => change({ view })}/>
        <div className="order-last basis-full sm:order-none sm:basis-0 sm:flex-1"><SearchField value={query.q} onChange={q => change({ q })} placeholder="Search collections" label="Search collections by title, URL or conditions"/></div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <SortMenu sorts={COLLECTION_SORTS} value={query.sort} onChange={sort => change({ sort }, true)}/>
          <ColumnsMenu columns={COLLECTION_COLUMNS} shown={shown} onChange={setShown}/>
        </div>
      </div>}

      {problems.length ? <div role="alert" className="border-t border-red-100 bg-red-50 px-4 py-3 text-[13px] leading-5 text-red-800">
        <p className="font-medium">{problems.length === 1 ? "One collection could not be deleted:" : `${problems.length} collections could not be deleted:`}</p>
        <ul className="mt-1 list-disc pl-5">{problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
      </div> : null}

      <p className="sr-only" role="status">{plural(filtered.length, "collection")}</p>

      {empty ?? <>
        <div className="hidden overflow-x-auto border-t border-[#efebe5] md:block">
          <table className="w-full min-w-[640px] border-collapse">
            <caption className="sr-only">Collections</caption>
            <thead className="bg-[#f7f5f1]"><tr>
              <th scope="col" className="w-11 pl-1.5"><CheckboxCell><CheckboxInput checked={pageAll} indeterminate={!pageAll && pageSome} onChange={togglePage} disabled={!pageKeys.length} label="Select every collection on this page that can be deleted"/></CheckboxCell></th>
              <th scope="col" colSpan={2} className={tableHead}>Title</th>
              {columns.map(column => <th key={column.id} scope="col" className={`${tableHead} ${cells[column.id].className ?? ""}`}>{cells[column.id].label}</th>)}
            </tr></thead>
            <tbody>{paged.rows.map(row => <tr key={row.key} onClick={rowClick(() => router.push(editHref(row)))} className={`cursor-pointer border-t border-[#efebe5] transition-colors hover:bg-[#faf8f5] ${selected.has(row.key) ? "bg-[#f5f9f5]" : ""}`}>
              <td className="w-11 pl-1.5"><CheckboxCell><SelectBox row={row} checked={selected.has(row.key)} onToggle={() => toggle(row.key)}/></CheckboxCell></td>
              <td className="w-[52px] py-2 pl-1 pr-0"><Thumb src={row.image ? previewSrc(row.image, 96) : ""}/></td>
              <td className={`${tableCell} min-w-[200px] max-w-[420px]`}>{titleCell(row)}</td>
              {columns.map(column => <td key={column.id} className={`${tableCell} ${cells[column.id].className ?? ""}`}>{cells[column.id].render(row)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>

        <div className="border-t border-[#efebe5] md:hidden">
          <div className="flex items-center gap-1 bg-[#f7f5f1] pl-1.5 pr-3 text-xs text-[#5f5a55]">
            <CheckboxCell><CheckboxInput checked={pageAll} indeterminate={!pageAll && pageSome} onChange={togglePage} disabled={!pageKeys.length} label="Select every collection on this page that can be deleted"/></CheckboxCell>
            <span>{pageAll ? "All on this page selected" : "Select all"}</span>
          </div>
          <ul className="divide-y divide-[#efebe5]" aria-label="Collections">{paged.rows.map(row => <li key={row.key} className={`flex items-start gap-2 py-2.5 pl-1.5 pr-3 ${selected.has(row.key) ? "bg-[#f5f9f5]" : ""}`}>
            <CheckboxCell><SelectBox row={row} checked={selected.has(row.key)} onToggle={() => toggle(row.key)}/></CheckboxCell>
            <div className="relative flex min-w-0 flex-1 items-start gap-2">
            <Thumb src={row.image ? previewSrc(row.image, 96) : ""} size={44}/>
            <div className="min-w-0 flex-1">
              {/* The link covers the row beside the check box, so a tap anywhere else opens the collection. It stops
                  at the check box: Chrome on a phone moves a tap to the bigger target when the two overlap. */}
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link href={editHref(row)} className={`line-clamp-2 text-sm font-medium leading-5 text-[#232323] after:absolute after:inset-0 after:content-[''] ${ui.focusRing}`}>{row.title}</Link>
                {row.hidden ? <StatusPill tone="red">Hidden</StatusPill> : null}
              </span>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5f5a55]"><StatusPill tone={kindTone[row.kind]}>{kindLabel[row.kind]}</StatusPill><span>{plural(row.count, "product")}</span></p>
              {row.conditions ? <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#737373]">{row.conditions}</p> : null}
            </div>
            </div>
          </li>)}</ul>
        </div>
      </>}
    </div>

    {!empty ? <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={goToPage} noun={paged.total === 1 ? "collection" : "collections"}/> : null}

    {confirmDelete ? <IndexDialog title={`Delete ${plural(chosen.length, "collection")}?`} onClose={() => { if (!busy) setConfirmDelete(false); }} closable={!busy}
      footer={<>
        <button type="button" data-autofocus onClick={() => setConfirmDelete(false)} disabled={busy} className={`${ui.pill} ${ui.outlined}`}>Cancel</button>
        <button type="button" onClick={() => void deleteChosen()} disabled={busy} className={`${ui.pill} bg-[#b42318] text-white hover:bg-[#912018]`}>{busy ? "Deleting…" : `Delete ${plural(chosen.length, "collection")}`}</button>
      </>}>
      <p className="text-sm leading-6 text-[#4a4744]">This can&rsquo;t be undone. Their pages stop showing on the site and their search listings are deleted. The products in them stay in the catalog.</p>
      <ul className="mt-3 max-h-48 list-disc overflow-y-auto pl-5 text-[13px] leading-6 text-[#232323]">{chosen.slice(0, 8).map(row => <li key={row.key}>{row.title}</li>)}{chosen.length > 8 ? <li className="list-none text-[#737373]">and {plural(chosen.length - 8, "more collection")}</li> : null}</ul>
    </IndexDialog> : null}

    {menuOpen ? <HeaderMenuDialog menu={menu} rows={rows} onRows={setRows} onClose={() => setMenuOpen(false)}/> : null}
  </section>;
}

// A built-in page is one of the site's own pages and can never be deleted, so its box cannot be ticked.
function SelectBox({ row, checked, onToggle }: { row: CollectionListRow; checked: boolean; onToggle: () => void }) {
  return canSelectCollection(row)
    ? <CheckboxInput checked={checked} onChange={onToggle} label={`Select ${row.title}`}/>
    : <CheckboxInput checked={false} onChange={() => undefined} disabled label={`${row.title} is one of the site's own pages and cannot be deleted`}/>;
}

// The collections listed under "Collections" in the site header, in their order. A collection joins the list when
// "Show in the header menu" is switched on in its editor. Each move is saved at once, with the whole order.
function HeaderMenuDialog({ menu, rows, onRows, onClose }: { menu: CollectionListRow[]; rows: CollectionListRow[]; onRows: (rows: CollectionListRow[] | ((rows: CollectionListRow[]) => CollectionListRow[])) => void; onClose: () => void }) {
  const { notify } = useAdminToast();
  const [moving, setMoving] = useState(false);

  async function move(index: number, step: -1 | 1) {
    const target = index + step;
    if (moving || target < 0 || target >= menu.length) return;
    const ordered = [...menu];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const before = rows;
    const position = new Map(ordered.map((row, order) => [row.key, order]));
    onRows(rows.map(row => position.has(row.key) ? { ...row, menuOrder: position.get(row.key)! } : row));
    setMoving(true);
    try {
      const response = await fetch("/api/admin/collections", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "menu-order", ids: ordered.flatMap(row => row.recordId ? [row.recordId] : []) }) });
      const result = await response.json().catch(() => null) as Collection[] | { error?: string } | null;
      if (!response.ok || !Array.isArray(result)) throw new Error((result && !Array.isArray(result) && result.error) || "The menu order could not be saved.");
      const saved = new Map(result.map(collection => [collection.id, collection.homepageOrder]));
      onRows(current => current.map(row => row.recordId && saved.has(row.recordId) ? { ...row, menuOrder: saved.get(row.recordId)! } : row));
      notify("Header menu order saved.");
    } catch (error) {
      onRows(before);
      notify(error instanceof Error ? error.message : "The menu order could not be saved.", "error");
    } finally {
      setMoving(false);
    }
  }

  return <IndexDialog title="Header menu" onClose={onClose} footer={<button type="button" data-autofocus onClick={onClose} className={`${ui.pill} ${ui.primary}`}>Done</button>}>
    <p className="text-[13px] leading-5 text-[#5f5a55]">The collections listed under &ldquo;Collections&rdquo; in the site header, in this order. A collection joins the list when &ldquo;Show in the header menu&rdquo; is switched on in its editor.</p>
    {menu.length ? <ol className="mt-3 divide-y divide-[#efebe5] rounded-xl border border-[#e3e0dc]">
      {menu.map((row, index) => <li key={row.key} className="flex items-center gap-2 py-1 pl-3 pr-1">
        <span className="w-5 shrink-0 text-xs tabular-nums text-[#737373]">{index + 1}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-[#253e2b]">{row.title}</span>
        <button type="button" disabled={moving || index === 0} onClick={() => void move(index, -1)} aria-label={`Move ${row.title} up`} className={ui.icon}><IndexIcon name="up" className="h-4 w-4"/></button>
        <button type="button" disabled={moving || index === menu.length - 1} onClick={() => void move(index, 1)} aria-label={`Move ${row.title} down`} className={ui.icon}><IndexIcon name="down" className="h-4 w-4"/></button>
      </li>)}
    </ol> : <p className="mt-3 rounded-xl bg-[#faf6ef] p-3 text-[13px] text-[#5f5a55]">No collection is in the header menu.</p>}
  </IndexDialog>;
}
