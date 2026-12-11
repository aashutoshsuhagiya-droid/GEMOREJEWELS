"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { MetaobjectsIndexData } from "@/lib/metaobject-admin";
import { Popover } from "../collections/editor-ui";
import { WhitePage, sp, touch } from "../menus/menu-ui";
import { MetaIcon } from "./meta-ui";

// Admin → Metaobjects, like Shopify's: the title row with Manage and Add definition, four counts and the recent
// entries, then the definitions with a view, a search, and a row each (its entries open from it). Shopify's "Web
// pages" count is "Used on products" here: the site has no metaobject pages, and this count says what a list is for.

type View = "all" | "storefront" | "admin";
const VIEWS: ReadonlyArray<{ value: View; label: string }> = [{ value: "all", label: "All" }, { value: "storefront", label: "On product pages" }, { value: "admin", label: "Admin only" }];

export function MetaobjectsIndex({ data }: { data: MetaobjectsIndexData }) {
  const router = useRouter();
  const [view, setView] = useState<View>("all");
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<null | "manage" | "view">(null);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return data.definitions.filter(definition => (view === "all" || (view === "storefront") === definition.storefront) && (!words || `${definition.name} ${definition.type} ${definition.description}`.toLowerCase().includes(words)));
  }, [data.definitions, view, query]);
  const stat = (label: string, count: number) => <div className={`${sp.card} flex min-h-[118px] flex-col px-4 py-4 sm:px-5`}>
    <span className="text-[15px] font-semibold">{label}</span>
    <span className="mt-1 text-[15px] text-[#4a4a4a]">{count} {count === 1 ? "entry" : "entries"}</span>
  </div>;
  const row = `flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm hover:bg-[#f1f1f1] ${sp.ring} ${touch}`;

  return <div data-shopify-page className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 flex items-center gap-2 font-[family-name:inherit] text-base font-semibold tracking-normal"><MetaIcon name="metaobjects"/>Metaobjects</h1>
      <div className="flex flex-wrap gap-2">
        <div className="relative">
          <button type="button" onClick={() => setMenu(open => open === "manage" ? null : "manage")} aria-expanded={menu === "manage"} aria-haspopup="dialog" className={sp.secondary}>Manage</button>
          <Popover open={menu === "manage"} onClose={() => setMenu(null)} label="Edit a definition" align="end" widthClass="sm:w-[260px]">
            <p className="m-0 px-2.5 pb-1 text-xs text-[#616161]">Edit a definition&apos;s fields</p>
            {data.definitions.map(definition => <Link key={definition.id} href={`/admin/metaobjects/definitions/${definition.id}`} className={row}>{definition.name}</Link>)}
            {!data.definitions.length ? <p className="m-0 px-2.5 py-2 text-sm text-[#616161]">No definitions yet.</p> : null}
          </Popover>
        </div>
        <Link href="/admin/metaobjects/definitions/new" className={sp.primary}>Add definition</Link>
      </div>
    </div>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
        {stat("Available on storefront", data.stats.storefront)}
        {stat("Used on products", data.stats.onProducts)}
        {stat("Active", data.stats.active)}
        {stat("Draft", data.stats.draft)}
      </div>
      <section className={`${sp.card} min-w-0 px-4 py-4 sm:px-5`} aria-labelledby="recent-entries">
        <h2 id="recent-entries" className="m-0 font-[family-name:inherit] text-[15px] font-semibold tracking-normal">Recent entries</h2>
        {data.recent.length ? <ul className="m-0 mt-2 list-none p-0">{data.recent.map(entry => <li key={entry.id}>
          <Link href={`/admin/metaobjects/${entry.definitionId}/${entry.id}`} className={`flex min-h-10 items-center justify-between gap-3 rounded-lg text-[15px] hover:underline ${sp.ring} ${touch}`}>
            <span className="min-w-0 truncate">{entry.label}</span><span className="shrink-0 text-[#616161]">{entry.definitionName}</span>
          </Link>
        </li>)}</ul> : <p className="m-0 mt-2 text-sm text-[#616161]">No entries yet.</p>}
        {data.totalEntries ? <p className="m-0 mt-2 text-sm font-semibold">{data.definitions.length === 1 ? <Link href={`/admin/metaobjects/${data.definitions[0].id}`} className={`hover:underline ${sp.ring}`}>View all {data.totalEntries} entries</Link> : `${data.totalEntries} entries in ${data.definitions.length} definitions`}</p> : null}
      </section>
    </div>

    <div className="mt-4 flex min-h-11 items-center gap-1.5 rounded-xl border border-[#e3e3e3] bg-white p-1 shadow-[0_1px_0_rgba(0,0,0,0.05)]">
      <div className="relative shrink-0">
        <button type="button" onClick={() => setMenu(open => open === "view" ? null : "view")} aria-expanded={menu === "view"} aria-haspopup="dialog" className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-medium hover:bg-[#f1f1f1] ${sp.ring} ${touch}`}>
          {VIEWS.find(item => item.value === view)?.label}<MetaIcon name="updown" className="h-3.5 w-3.5"/>
        </button>
        <Popover open={menu === "view"} onClose={() => setMenu(null)} label="Show" widthClass="sm:w-[220px]">
          {VIEWS.map(item => <button key={item.value} type="button" aria-pressed={view === item.value} onClick={() => { setView(item.value); setMenu(null); }} className={row}><span className="w-4">{view === item.value ? <MetaIcon name="check" className="h-4 w-4"/> : null}</span>{item.label}</button>)}
        </Popover>
      </div>
      <label className="relative flex min-w-0 flex-1 items-center">
        <span className="sr-only">Search metaobject definitions</span>
        <span className="pointer-events-none absolute left-2 text-[#616161]"><MetaIcon name="search" className="h-4 w-4"/></span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Searching in metaobject definitions…" className={`block min-h-9 w-full min-w-0 rounded-lg border-0 bg-transparent pl-8 pr-2 text-base outline-none placeholder:text-[#616161] focus:bg-[#f7f7f7] lg:text-sm ${touch}`}/>
      </label>
    </div>

    {shown.length ? <>
      <table className="mt-4 hidden w-full table-fixed border-separate border-spacing-0 text-left text-sm md:table" aria-label="Definitions">
        <thead><tr className="text-[13px] text-[#616161]">
          <th scope="col" className="rounded-l-lg bg-[#f7f7f7] px-4 py-2 font-medium">Definition</th>
          <th scope="col" className="w-[130px] bg-[#f7f7f7] px-3 py-2 font-medium">Entries</th>
          <th scope="col" className="w-[110px] bg-[#f7f7f7] px-3 py-2 font-medium">Fields</th>
          <th scope="col" className="w-[200px] bg-[#f7f7f7] px-3 py-2 font-medium">Access</th>
          <th scope="col" className="w-[150px] rounded-r-lg bg-[#f7f7f7] px-4 py-2 font-medium"><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{shown.map(definition => <tr key={definition.id} className="cursor-pointer hover:bg-[#f7f7f7]" onClick={event => { if (!(event.target as Element).closest("a")) router.push(`/admin/metaobjects/${definition.id}`); }}>
          <td className="border-b border-[#ebebeb] px-4 py-2.5"><Link href={`/admin/metaobjects/${definition.id}`} className={`font-medium hover:underline ${sp.ring}`}>{definition.name}</Link><span className="block truncate text-xs text-[#616161]">{definition.type}{definition.description ? ` · ${definition.description}` : ""}</span></td>
          <td className="border-b border-[#ebebeb] px-3 py-2.5">{definition.entries}{definition.draft ? <span className="text-[#616161]"> ({definition.draft} draft)</span> : null}</td>
          <td className="border-b border-[#ebebeb] px-3 py-2.5">{definition.fields.length}</td>
          <td className="border-b border-[#ebebeb] px-3 py-2.5 text-[#616161]">{definition.storefront ? "Product pages" : "Admin only"}</td>
          <td className="border-b border-[#ebebeb] px-4 py-2.5 text-right"><Link href={`/admin/metaobjects/definitions/${definition.id}`} className={sp.link}>Edit definition</Link></td>
        </tr>)}</tbody>
      </table>
      <ul className="m-0 mt-4 list-none overflow-hidden rounded-xl border border-[#e3e3e3] bg-white p-0 md:hidden" aria-label="Definitions">{shown.map(definition => <li key={definition.id} className="border-b border-[#ebebeb] last:border-b-0">
        <Link href={`/admin/metaobjects/${definition.id}`} className={`block px-4 py-3 hover:bg-[#f7f7f7] ${sp.ring} focus-visible:-outline-offset-2`}>
          <span className="block font-medium">{definition.name}</span>
          <span className="mt-0.5 block text-xs text-[#616161]">{definition.entries} {definition.entries === 1 ? "entry" : "entries"} · {definition.fields.length} {definition.fields.length === 1 ? "field" : "fields"} · {definition.storefront ? "Product pages" : "Admin only"}</span>
        </Link>
      </li>)}</ul>
    </> : <div className="py-16 text-center">
      <p className="m-0 text-2xl font-semibold">No definitions found</p>
      <p className="m-0 mt-3 text-[15px] text-[#616161]">{data.definitions.length ? "Try changing the filters or search term" : "Add a definition to start a list of product details."}</p>
    </div>}
  </div>;
}
