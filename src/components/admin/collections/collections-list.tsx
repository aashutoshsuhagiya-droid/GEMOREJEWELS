"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Collection } from "@/shared/admin-types";
import type { CollectionListRow } from "@/lib/collection-admin";
import { AdminButton, AdminCard, StatusPill } from "../catalog/admin-ui";
import { previewSrc } from "../image-upload";
import { PageHeading } from "../orders";
import { useAdminToast } from "../toast";

// Admin → Collections: every collection page of the site in one list. The site's own (built-in) pages are listed
// beside the collections made here. A row opens the editor (collection-editor.tsx).

const kindLabel = { manual: "Manual", automatic: "Automatic", "built-in": "Built-in" } as const;
const kindTone = { manual: "neutral", automatic: "blue", "built-in": "gold" } as const;
// Colours are written out: the shared AdminButton's "forest" utilities are not in the Tailwind theme.
const createLink = "inline-flex min-h-9 items-center justify-center rounded-full bg-[#236339] px-4 text-xs font-medium text-white transition hover:bg-[#1b5730] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339]";

export function CollectionsListScreen({ rows: initialRows }: { rows: CollectionListRow[] }) {
  const { notify } = useAdminToast();
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState("");
  const [moving, setMoving] = useState(false);

  const visible = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return wanted ? rows.filter(row => row.title.toLowerCase().includes(wanted)) : rows;
  }, [query, rows]);
  const menu = useMemo(() => rows.filter(row => row.inMenu).sort((a, b) => a.menuOrder - b.menuOrder), [rows]);

  // Swaps a collection with its neighbour in the header menu and saves the whole order in one request.
  async function move(index: number, step: -1 | 1) {
    const target = index + step;
    if (moving || target < 0 || target >= menu.length) return;
    const ordered = [...menu];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const before = rows;
    const position = new Map(ordered.map((row, order) => [row.key, order]));
    setRows(rows.map(row => position.has(row.key) ? { ...row, menuOrder: position.get(row.key)! } : row));
    setMoving(true);
    try {
      const response = await fetch("/api/admin/collections", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "menu-order", ids: ordered.flatMap(row => row.recordId ? [row.recordId] : []) }) });
      const result = await response.json().catch(() => null) as Collection[] | { error?: string } | null;
      if (!response.ok || !Array.isArray(result)) throw new Error((result && !Array.isArray(result) && result.error) || "The menu order could not be saved.");
      const saved = new Map(result.map(collection => [collection.id, collection.homepageOrder]));
      setRows(current => current.map(row => row.recordId && saved.has(row.recordId) ? { ...row, menuOrder: saved.get(row.recordId)! } : row));
      notify("Header menu order saved.");
    } catch (error) {
      setRows(before);
      notify(error instanceof Error ? error.message : "The menu order could not be saved.", "error");
    } finally {
      setMoving(false);
    }
  }

  return <section className="mx-auto max-w-[1180px]">
    <PageHeading eyebrow="Catalog" title="Collections" description="Every collection page on the site. Open one to change its title, texts, image, products and search listing." action={<Link href="/admin/collections/new" className={createLink}>Create collection</Link>}/>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <AdminCard className="min-w-0 overflow-hidden">
        <div className="border-b border-[#e3e0dc] p-4">
          <label className="block text-xs font-medium text-[#253e2b]"><span className="block">Search collections</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by title" className="mt-1 w-full rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm outline-none placeholder:text-[#a09c97] focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20 sm:max-w-sm"/>
          </label>
          <p className="mt-2 text-xs text-[#737373]" role="status">{visible.length === rows.length ? `${rows.length} collections` : `${visible.length} of ${rows.length} collections`}</p>
        </div>
        <ul className="divide-y divide-[#eeeae5]" aria-label="Collections">
          {visible.map(row => <li key={row.key}>
            <Link href={`/admin/collections/${row.key}`} className="flex items-center gap-3 px-4 py-3 hover:bg-[#fcfbf9] focus-visible:bg-[#fcfbf9] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#236339]">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#f4efe9] text-[9px] text-[#a09c97]" aria-hidden="true">{row.image ? <img src={previewSrc(row.image, 96)} alt="" loading="lazy" className="h-full w-full object-cover"/> : "No image"}</span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-sm font-medium text-[#253e2b]">{row.title}</strong>
                <span className="block truncate text-[11px] text-[#737373]">/collections/{row.slug}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="flex gap-1">{row.hidden ? <StatusPill tone="red">Hidden</StatusPill> : null}<StatusPill tone={kindTone[row.kind]}>{kindLabel[row.kind]}</StatusPill></span>
                <span className="w-[5.5rem] text-right text-xs text-[#5e5a56]">{row.count} {row.count === 1 ? "product" : "products"}</span>
              </span>
            </Link>
          </li>)}
        </ul>
        {!visible.length ? <p className="px-6 py-12 text-center text-sm text-[#737373]">No collection has &ldquo;{query.trim()}&rdquo; in its title.</p> : null}
      </AdminCard>

      <AdminCard className="h-fit p-4 sm:p-5">
        <h2 className="font-serif text-2xl text-[#253e2b]">Header menu order</h2>
        <p className="mt-1 text-xs leading-5 text-[#737373]">The collections listed under &ldquo;Collections&rdquo; in the site header, in this order. A collection joins the list when &ldquo;Show in the header menu&rdquo; is switched on in its editor.</p>
        {menu.length ? <ol className="mt-3 divide-y divide-[#eeeae5] rounded-md border border-[#e3e0dc]">
          {menu.map((row, index) => <li key={row.key} className="flex items-center gap-2 py-1 pl-3 pr-1">
            <span className="w-5 shrink-0 text-xs text-[#737373]">{index + 1}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-[#253e2b]">{row.title}</span>
            <AdminButton tone="quiet" disabled={moving || index === 0} onClick={() => void move(index, -1)} className="!min-h-9 !px-3"><span aria-hidden="true">↑</span><span className="sr-only">Move {row.title} up</span></AdminButton>
            <AdminButton tone="quiet" disabled={moving || index === menu.length - 1} onClick={() => void move(index, 1)} className="!min-h-9 !px-3"><span aria-hidden="true">↓</span><span className="sr-only">Move {row.title} down</span></AdminButton>
          </li>)}
        </ol> : <p className="mt-3 rounded-md bg-[#faf6ef] p-3 text-xs text-[#5f5a55]">No collection is in the header menu.</p>}
      </AdminCard>
    </div>
  </section>;
}
