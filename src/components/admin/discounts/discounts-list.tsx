"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { DiscountRow } from "@/lib/discount-store";
import {
  DISCOUNT_STATUS_NAMES, DISCOUNT_TYPE_INFO, combinationsColumn, discountLabel, discountListSummary, discountValueText,
  eligibilityText, minimumText, type DiscountStatus,
} from "@/lib/discounts";
import { csvSafeText } from "@/lib/inventory";
import { downloadAdminCsv } from "../data-table";
import { Icon, StatusPill, cardClass, fieldClass, primaryButton, quietButton, touch, useMounted } from "./discount-ui";
import { TypeDialog } from "./type-dialog";

// Admin → Discounts: the list, with Active, Scheduled and Expired tabs, a search over codes, titles and admin tags, a
// sort and an export of the rows shown. Create discount opens "Select discount type".

type Tab = "all" | DiscountStatus;
type Sort = "newest" | "title" | "ending" | "used";
const TABS: ReadonlyArray<{ value: Tab; label: string }> = [{ value: "all", label: "All" }, { value: "active", label: "Active" }, { value: "scheduled", label: "Scheduled" }, { value: "expired", label: "Expired" }];
const SORTS: ReadonlyArray<{ value: Sort; label: string }> = [{ value: "newest", label: "Newest" }, { value: "title", label: "Title A–Z" }, { value: "ending", label: "Ending soonest" }, { value: "used", label: "Most used" }];

const usedText = (row: DiscountRow) => row.usageLimit === null ? String(row.used) : `${row.used} of ${row.usageLimit}`;
const methodText = (row: DiscountRow) => row.method === "code" ? "Code" : "Automatic";
const shownDate = (iso: string | null) => iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

function sorted(rows: DiscountRow[], sort: Sort) {
  const copy = [...rows];
  if (sort === "title") return copy.sort((a, b) => discountLabel(a).localeCompare(discountLabel(b), "en", { sensitivity: "base" }));
  if (sort === "used") return copy.sort((a, b) => b.used - a.used || b.createdAt.localeCompare(a.createdAt));
  if (sort === "ending") return copy.sort((a, b) => (a.endsAt === null ? 1 : 0) - (b.endsAt === null ? 1 : 0) || (a.endsAt ?? "").localeCompare(b.endsAt ?? "") || b.createdAt.localeCompare(a.createdAt));
  return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

export function DiscountsList({ rows }: { rows: DiscountRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [creating, setCreating] = useState(false);
  const mounted = useMounted();

  const counts = useMemo(() => ({ all: rows.length, active: rows.filter(row => row.status === "active").length, scheduled: rows.filter(row => row.status === "scheduled").length, expired: rows.filter(row => row.status === "expired").length }), [rows]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    const matching = rows.filter(row => (tab === "all" || row.status === tab) && (!words || [row.code, row.title, ...row.tags].some(text => text.toLowerCase().includes(words))));
    return sorted(matching, sort);
  }, [rows, tab, query, sort]);

  function exportCsv() {
    const headers = ["Code or title", "Status", "Method", "Type", "Value", "Minimum", "Eligibility", "Starts", "Ends", "Used", "Usage limit", "Combines with", "Tags"];
    downloadAdminCsv(`discounts-${new Date().toISOString().slice(0, 10)}.csv`, headers, shown.map(row => [
      csvSafeText(discountLabel(row)), DISCOUNT_STATUS_NAMES[row.status], methodText(row), DISCOUNT_TYPE_INFO[row.type].name, csvSafeText(discountValueText(row)),
      row.type === "buy-x-get-y" ? "" : minimumText(row.minimum), eligibilityText(row.eligibility), row.startsAt, row.endsAt ?? "", row.used, row.usageLimit ?? "",
      combinationsColumn(row.combinesWith), csvSafeText(row.tags.join(", ")),
    ]));
  }

  return <div className="mx-auto max-w-[1360px] pb-10">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 flex items-center gap-2 font-[family-name:inherit] text-xl font-semibold tracking-normal text-[#1f2b22]"><Icon name="discount" className="h-5 w-5"/>Discounts</h1>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={exportCsv} disabled={!rows.length} title={rows.length ? "Export the discounts shown as a spreadsheet (CSV)" : "There are no discounts to export yet"} className={quietButton}><Icon name="export" className="h-4 w-4"/>Export</button>
        <button type="button" onClick={() => setCreating(true)} className={primaryButton}>Create discount</button>
      </div>
    </div>

    {!rows.length ? <section className={`${cardClass} flex flex-col items-center px-6 py-14 text-center`} aria-labelledby="discounts-empty-title">
      <svg viewBox="0 0 160 160" className="h-36 w-36" aria-hidden="true" focusable="false">
        <circle cx="80" cy="80" r="64" fill="#f3efe8"/>
        <path d="M84 40h28a8 8 0 0 1 8 8v28a8 8 0 0 1-2.34 5.66l-38 38a8 8 0 0 1-11.32 0L40.34 91.32a8 8 0 0 1 0-11.32l38-38A8 8 0 0 1 84 40Z" fill="#fff" stroke="#c9a962" strokeWidth="4"/>
        <circle cx="102" cy="58" r="7" fill="none" stroke="#236339" strokeWidth="4"/>
        <path d="m66 94 20-20M68 76h.01M84 92h.01" stroke="#236339" strokeWidth="5" strokeLinecap="round"/>
      </svg>
      <h2 id="discounts-empty-title" className="m-0 mt-4 font-[family-name:inherit] text-lg font-semibold tracking-normal text-[#1f2b22]">Manage discounts and promotions</h2>
      <p className="mt-2 max-w-md text-sm text-[#4a4a4a]">Add discount codes and automatic discounts that apply at checkout.</p>
      <button type="button" onClick={() => setCreating(true)} className={`${primaryButton} mt-5`}>Create discount</button>
    </section> : <section className={`${cardClass} overflow-hidden p-0 sm:p-0`} aria-label="Discounts">
      <div className="flex flex-col gap-3 border-b border-[#eeeae5] p-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Status" className="flex flex-wrap gap-1">
          {TABS.map(item => <button type="button" key={item.value} aria-pressed={tab === item.value} onClick={() => setTab(item.value)}
            className={`min-h-8 rounded-lg px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339] ${touch} ${tab === item.value ? "bg-[#efedea] text-[#1f2b22]" : "text-[#4a4a4a] hover:bg-[#f7f6f4]"}`}>{item.label} <span className="text-[#6d6a66]">{counts[item.value]}</span></button>)}
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block min-w-0 sm:w-64">
            <span className="sr-only">Search discounts</span>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6d6a66]"><Icon name="search" className="h-4 w-4"/></span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search codes, titles and tags" className={`${fieldClass} mt-0 pl-9`}/>
          </label>
          <label className="flex items-center gap-2 text-sm text-[#4a4a4a]">
            <span className="whitespace-nowrap">Sort</span>
            <select value={sort} onChange={event => setSort(event.target.value as Sort)} className={`${fieldClass} mt-0 w-auto pr-8`}>{SORTS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
          </label>
        </div>
      </div>

      {shown.length ? <>
        <table className="hidden w-full border-collapse text-left text-sm md:table">
          <thead><tr className="border-b border-[#eeeae5] text-xs text-[#6d6a66]">
            <th scope="col" className="px-4 py-2.5 font-medium">Title</th><th scope="col" className="px-3 py-2.5 font-medium">Status</th><th scope="col" className="px-3 py-2.5 font-medium">Method</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Type</th><th scope="col" className="px-3 py-2.5 font-medium">Combinations</th><th scope="col" className="px-4 py-2.5 text-right font-medium">Used</th>
          </tr></thead>
          <tbody>{shown.map(row => <tr key={row.id} className="cursor-pointer border-b border-[#f1eee9] last:border-b-0 hover:bg-[#faf9f7]" onClick={event => { if (!(event.target as Element).closest("a")) router.push(`/admin/discounts/${row.id}`); }}>
            <td className="max-w-[420px] px-4 py-3"><Link href={`/admin/discounts/${row.id}`} className="font-semibold text-[#1f2b22] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">{discountLabel(row)}</Link><span className="mt-0.5 block truncate text-xs text-[#6d6a66]" title={discountListSummary(row)}>{discountListSummary(row)}</span></td>
            <td className="px-3 py-3"><StatusPill status={row.status}/></td>
            <td className="px-3 py-3 text-[#4a4a4a]">{methodText(row)}</td>
            <td className="px-3 py-3 text-[#4a4a4a]">{DISCOUNT_TYPE_INFO[row.type].name}</td>
            <td className="px-3 py-3 text-[#4a4a4a]">{combinationsColumn(row.combinesWith)}</td>
            <td className="px-4 py-3 text-right tabular-nums text-[#4a4a4a]">{usedText(row)}</td>
          </tr>)}</tbody>
        </table>
        <ul className="m-0 list-none p-0 md:hidden" aria-label="Discounts">{shown.map(row => <li key={row.id} className="border-b border-[#f1eee9] last:border-b-0">
          <Link href={`/admin/discounts/${row.id}`} className="block px-4 py-3 hover:bg-[#faf9f7] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#236339]">
            <span className="flex items-start justify-between gap-3"><span className="min-w-0 break-words font-semibold text-[#1f2b22]">{discountLabel(row)}</span><StatusPill status={row.status}/></span>
            <span className="mt-1 block text-xs text-[#6d6a66]">{discountListSummary(row)}</span>
            <span className="mt-1 block text-xs text-[#4a4a4a]">{methodText(row)} · {DISCOUNT_TYPE_INFO[row.type].name} · {combinationsColumn(row.combinesWith)} · Used {usedText(row)}</span>
            {mounted && row.endsAt ? <span className="mt-0.5 block text-xs text-[#6d6a66]">Ends {shownDate(row.endsAt)}</span> : null}
          </Link>
        </li>)}</ul>
      </> : <p className="px-4 py-10 text-center text-sm text-[#6d6a66]">No discounts match. Try another tab or search.</p>}
    </section>}

    {creating ? <TypeDialog onClose={() => setCreating(false)}/> : null}
  </div>;
}
