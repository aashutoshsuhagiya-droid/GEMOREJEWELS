"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { BlogRow } from "@/lib/blog-store";
import { postExcerpt, type BlogVisibility } from "@/lib/blog-posts";
import { useMounted } from "../discounts/discount-ui";
import { WhitePage, sp, touch } from "../menus/menu-ui";
import { BlogIcon, VisibilityBadge } from "./blog-ui";

// Admin → Blog posts, like Shopify's list: the title row with "Add blog post", views by visibility with their counts,
// a search and a sort, and a table of posts (a picture, the title, visibility, blog, author and date). A row opens
// the post. With no posts, an empty state that starts one.

type View = "all" | BlogVisibility;
type Sort = "newest" | "oldest" | "title";
const VIEWS: ReadonlyArray<{ value: View; label: string }> = [{ value: "all", label: "All" }, { value: "visible", label: "Visible" }, { value: "scheduled", label: "Scheduled" }, { value: "hidden", label: "Hidden" }];
const SORTS: ReadonlyArray<{ value: Sort; label: string }> = [{ value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }, { value: "title", label: "Title A–Z" }];

export function BlogPostsList({ rows }: { rows: BlogRow[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const [view, setView] = useState<View>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");

  const counts = useMemo(() => ({ all: rows.length, visible: rows.filter(row => row.visibility === "visible").length, scheduled: rows.filter(row => row.visibility === "scheduled").length, hidden: rows.filter(row => row.visibility === "hidden").length }), [rows]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    const matching = rows.filter(row => (view === "all" || row.visibility === view) && (!words || [row.title, row.category, row.author ?? "", ...(row.tags ?? [])].some(text => text.toLowerCase().includes(words))));
    const sorted = [...matching];
    if (sort === "title") sorted.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
    else sorted.sort((a, b) => (Date.parse(b.publishDate) - Date.parse(a.publishDate)) * (sort === "oldest" ? -1 : 1));
    return sorted;
  }, [rows, view, query, sort]);
  const date = (row: BlogRow) => mounted ? new Date(row.publishDate).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

  return <div data-shopify-page className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 flex items-center gap-2 font-[family-name:inherit] text-base font-semibold tracking-normal text-[#303030]"><BlogIcon name="pen" className="h-5 w-5"/>Blog posts</h1>
      <Link href="/admin/blog/new" className={sp.primary}>Add blog post</Link>
    </div>

    {!rows.length ? <section className={`${sp.card} flex flex-col items-center px-6 py-14 text-center`} aria-labelledby="blog-empty-title">
      <svg viewBox="0 0 160 160" className="h-32 w-32" aria-hidden="true" focusable="false">
        <circle cx="80" cy="80" r="64" fill="#f1f1f1"/>
        <rect x="48" y="40" width="64" height="80" rx="8" fill="#fff" stroke="#8a8a8a" strokeWidth="3"/>
        <path d="M60 62h40M60 76h40M60 90h26" stroke="#b5b5b5" strokeWidth="4" strokeLinecap="round"/>
        <path d="m96 104 22-22 8 8-22 22-11 3z" fill="#fff" stroke="#303030" strokeWidth="3" strokeLinejoin="round"/>
      </svg>
      <h2 id="blog-empty-title" className="m-0 mt-4 font-[family-name:inherit] text-lg font-semibold tracking-normal text-[#303030]">Write a blog post</h2>
      <p className="mt-2 max-w-md text-sm text-[#616161]">Blog posts are a great way to build a community around your products and your brand.</p>
      <Link href="/admin/blog/new" className={`${sp.primary} mt-5`}>Create blog post</Link>
    </section> : <>
      <div className="mb-4 flex flex-col gap-2 rounded-xl border border-[#e3e3e3] bg-white p-1.5 shadow-[0_1px_0_rgba(0,0,0,0.05)] md:flex-row md:items-center">
        <div role="group" aria-label="Visibility" className="flex flex-wrap gap-1">
          {VIEWS.map(item => <button type="button" key={item.value} aria-pressed={view === item.value} onClick={() => setView(item.value)}
            className={`min-h-8 rounded-lg px-3 text-sm font-medium ${sp.ring} ${touch} ${view === item.value ? "bg-[#e3e3e3] text-[#303030]" : "text-[#616161] hover:bg-[#f1f1f1]"}`}>{item.label} <span className="text-[#8a8a8a]">{counts[item.value]}</span></button>)}
        </div>
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">Search blog posts</span>
          <span className="pointer-events-none absolute left-3 text-[#616161]"><BlogIcon name="search" className="h-4 w-4"/></span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search blog posts" className={`block min-h-9 w-full min-w-0 rounded-lg border-0 bg-transparent pl-9 pr-2 text-base text-[#303030] outline-none placeholder:text-[#616161] focus:bg-[#f7f7f7] lg:text-sm ${touch}`}/>
        </label>
        <label className="flex items-center gap-2 px-1 text-sm text-[#616161]">
          <BlogIcon name="sort" className="h-4 w-4"/><span className="sr-only">Sort</span>
          <select value={sort} onChange={event => setSort(event.target.value as Sort)} className={`min-h-8 rounded-lg border border-[#e3e3e3] bg-white px-2 text-base text-[#303030] lg:text-sm ${touch}`}>{SORTS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        </label>
      </div>

      {shown.length ? <>
        <table className="hidden w-full table-fixed border-separate border-spacing-0 text-left text-sm md:table" aria-label="Blog posts">
          <thead><tr className="text-[13px] text-[#616161]">
            <th scope="col" className="rounded-l-lg bg-[#f7f7f7] px-4 py-2 font-medium">Title</th>
            <th scope="col" className="w-[120px] bg-[#f7f7f7] px-3 py-2 font-medium">Visibility</th>
            <th scope="col" className="w-[160px] bg-[#f7f7f7] px-3 py-2 font-medium">Blog</th>
            <th scope="col" className="w-[160px] bg-[#f7f7f7] px-3 py-2 font-medium">Author</th>
            <th scope="col" className="w-[130px] rounded-r-lg bg-[#f7f7f7] px-4 py-2 font-medium">Date</th>
          </tr></thead>
          <tbody>{shown.map(row => <tr key={row.id} className="cursor-pointer hover:bg-[#f7f7f7]" onClick={event => { if (!(event.target as Element).closest("a")) router.push(`/admin/blog/${row.id}`); }}>
            <td className="border-b border-[#ebebeb] px-4 py-2.5">
              <span className="flex min-w-0 items-center gap-3">
                {row.cover ? <img src={row.cover} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-[#e3e3e3] object-cover"/> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#e3e3e3] bg-[#f7f7f7] text-[#8a8a8a]"><BlogIcon name="image" className="h-4 w-4"/></span>}
                <span className="min-w-0">
                  <Link href={`/admin/blog/${row.id}`} className={`block truncate font-medium text-[#303030] hover:underline ${sp.ring}`}>{row.title}</Link>
                  <span className="block truncate text-xs text-[#616161]">{postExcerpt(row)}</span>
                </span>
              </span>
            </td>
            <td className="border-b border-[#ebebeb] px-3 py-2.5"><VisibilityBadge visibility={row.visibility}/></td>
            <td className="truncate border-b border-[#ebebeb] px-3 py-2.5">{row.category}</td>
            <td className="truncate border-b border-[#ebebeb] px-3 py-2.5">{row.author || <span className="text-[#8a8a8a]">—</span>}</td>
            <td className="border-b border-[#ebebeb] px-4 py-2.5 text-[#616161]">{date(row)}</td>
          </tr>)}</tbody>
        </table>
        <ul className="m-0 list-none overflow-hidden rounded-xl border border-[#e3e3e3] bg-white p-0 md:hidden" aria-label="Blog posts">{shown.map(row => <li key={row.id} className="border-b border-[#ebebeb] last:border-b-0">
          <Link href={`/admin/blog/${row.id}`} className={`flex gap-3 px-4 py-3 hover:bg-[#f7f7f7] ${sp.ring} focus-visible:-outline-offset-2`}>
            {row.cover ? <img src={row.cover} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-[#e3e3e3] object-cover"/> : null}
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0 break-words font-medium text-[#303030]">{row.title}</span><VisibilityBadge visibility={row.visibility}/></span>
              <span className="mt-0.5 block text-xs text-[#616161]">{row.category}{row.author ? ` · ${row.author}` : ""}{mounted ? ` · ${date(row)}` : ""}</span>
            </span>
          </Link>
        </li>)}</ul>
      </> : <p className="px-4 py-10 text-center text-sm text-[#616161]">No blog posts match. Try another view or search.</p>}
    </>}
  </div>;
}
