"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { MenuRow } from "@/lib/menu-store";
import { menuSummary, placeLabel } from "@/lib/menus";
import { MenuIcon, WhitePage, sp, touch } from "./menu-ui";

// Admin → Menus, like Shopify's Navigation list: the title row with "URL redirects" and "Create menu", a search bar
// with the sort button, and a table of every menu by name with its top-level items. Under a menu's name, the place
// it shows on the storefront (the one thing Shopify keeps in its theme editor instead). A row opens the menu.

export function MenusList({ rows }: { rows: MenuRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [descending, setDescending] = useState(false);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    const matching = rows.filter(row => !words || [row.title, row.handle, menuSummary(row)].some(text => text.toLowerCase().includes(words)));
    const sorted = [...matching].sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
    return descending ? sorted.reverse() : sorted;
  }, [rows, query, descending]);
  const sortLabel = descending ? "Sorted by menu name, Z to A. Sort A to Z" : "Sorted by menu name, A to Z. Sort Z to A";
  const toggle = () => setDescending(value => !value);
  const place = (row: MenuRow) => row.places.length ? <span className="mt-0.5 block text-xs text-[#616161]">{row.places.map(placeLabel).join(" · ")}</span> : null;

  return <div data-shopify-page className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 flex items-center gap-2 font-[family-name:inherit] text-base font-semibold tracking-normal text-[#303030]"><MenuIcon name="menu" className="h-5 w-5"/>Menus</h1>
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/seo?tab=redirects" className={sp.secondary}>URL redirects</Link>
        <Link href="/admin/menus/new" className={sp.primary}>Create menu</Link>
      </div>
    </div>

    <div className="mb-4 flex min-h-11 items-center gap-2 rounded-xl border border-[#e3e3e3] bg-white pl-3 pr-1.5 shadow-[0_1px_0_rgba(0,0,0,0.05)] focus-within:border-[#303030]">
      <MenuIcon name="search" className="h-4 w-4 text-[#616161]"/>
      <label className="min-w-0 flex-1">
        <span className="sr-only">Search menus</span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search menus"
          className={`block min-h-10 w-full min-w-0 border-0 bg-transparent px-1 text-base text-[#303030] outline-none placeholder:text-[#616161] lg:text-sm ${touch}`}/>
      </label>
      <button type="button" onClick={toggle} aria-label={sortLabel} title={descending ? "Menu name Z–A" : "Menu name A–Z"} className={sp.icon}><MenuIcon name="sort" className="h-4 w-4"/></button>
    </div>

    {shown.length ? <>
      <table className="hidden w-full table-fixed border-separate border-spacing-0 text-left text-sm md:table" aria-label="Menus">
        <thead><tr className="text-[13px] text-[#616161]">
          <th scope="col" className="w-1/2 rounded-l-lg bg-[#f7f7f7] px-4 py-2 font-medium" aria-sort={descending ? "descending" : "ascending"}>
            <button type="button" onClick={toggle} aria-label={sortLabel} className={`inline-flex min-h-6 items-center gap-1 rounded font-medium text-[#616161] hover:text-[#303030] ${sp.ring}`}>Menu <span aria-hidden="true">{descending ? "↑" : "↓"}</span></button>
          </th>
          <th scope="col" className="rounded-r-lg bg-[#f7f7f7] px-3 py-2 font-medium">Menu items</th>
        </tr></thead>
        <tbody>{shown.map(row => <tr key={row.id} className="cursor-pointer hover:bg-[#f7f7f7]" onClick={event => { if (!(event.target as Element).closest("a")) router.push(`/admin/menus/${row.id}`); }}>
          <td className="border-b border-[#ebebeb] px-4 py-2.5 align-top"><Link href={`/admin/menus/${row.id}`} className={`break-words font-medium text-[#303030] hover:underline ${sp.ring}`}>{row.title}</Link>{place(row)}</td>
          <td className="border-b border-[#ebebeb] px-3 py-2.5 align-top text-[#303030]"><span className="line-clamp-2 break-words" title={menuSummary(row)}>{menuSummary(row) || <span className="text-[#616161]">No menu items</span>}</span></td>
        </tr>)}</tbody>
      </table>
      <ul className="m-0 list-none overflow-hidden rounded-xl border border-[#e3e3e3] bg-white p-0 md:hidden" aria-label="Menus">{shown.map(row => <li key={row.id} className="border-b border-[#ebebeb] last:border-b-0">
        <Link href={`/admin/menus/${row.id}`} className={`block px-4 py-3 hover:bg-[#f7f7f7] ${sp.ring} focus-visible:-outline-offset-2`}>
          <span className="block break-words font-medium text-[#303030]">{row.title}</span>
          {place(row)}
          <span className="mt-1 block break-words text-sm text-[#616161]">{menuSummary(row) || "No menu items"}</span>
        </Link>
      </li>)}</ul>
    </> : <p className="px-4 py-10 text-center text-sm text-[#616161]">{rows.length ? "No menus match your search." : "No menus yet."}</p>}
  </div>;
}
