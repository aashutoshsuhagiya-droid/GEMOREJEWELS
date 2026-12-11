"use client";

import type { ReactNode } from "react";

// Icons for Admin → Blog posts, drawn like Shopify's (20px grid, 1.5px strokes). Buttons, fields and the save pill
// come from ../menus/menu-ui (the Shopify look the client asked for, "same to same").

export type BlogIconName =
  | "pen" | "format" | "chevron-down" | "underline" | "color" | "align-left" | "align-center" | "align-right" | "align-justify"
  | "link" | "image" | "video" | "table" | "more" | "edit" | "eye" | "code" | "check" | "close" | "list-bullet" | "list-number"
  | "quote" | "clear" | "calendar" | "back" | "search" | "plus" | "minus" | "trash" | "upload" | "sort";
const paths: Record<BlogIconName, ReactNode> = {
  pen: <><path d="m4 16 3-.7 8.3-8.3-2.3-2.3L4.7 13z"/><path d="m11.8 5.9 2.3 2.3"/><path d="M4 18.5h12"/></>,
  format: <><path d="M4 5h12M4 9.5h7M4 14h12"/><path d="m14 8 1.2 1.2L17 7.4"/></>,
  "chevron-down": <path d="m6 8 4 4 4-4"/>,
  underline: <><path d="M6.5 4v5.5a3.5 3.5 0 0 0 7 0V4"/><path d="M5 16.5h10"/></>,
  color: <><path d="m6 14 4-10 4 10M7.4 10.5h5.2"/><path d="M4.5 17h11" strokeWidth={2.5}/></>,
  "align-left": <path d="M4 5.5h12M4 9h8M4 12.5h12M4 16h8"/>,
  "align-center": <path d="M4 5.5h12M6 9h8M4 12.5h12M6 16h8"/>,
  "align-right": <path d="M4 5.5h12M8 9h8M4 12.5h12M8 16h8"/>,
  "align-justify": <path d="M4 5.5h12M4 9h12M4 12.5h12M4 16h12"/>,
  link: <><path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1"/></>,
  image: <><rect x="3" y="4" width="14" height="12" rx="2.5"/><circle cx="7.5" cy="8.5" r="1.3"/><path d="m3.5 14 4-3.5 3 2.5 2.5-2 3.5 3"/></>,
  video: <><circle cx="10" cy="10" r="7"/><path d="m8.5 7.3 4 2.7-4 2.7z"/></>,
  table: <><rect x="3" y="4" width="14" height="12" rx="2"/><path d="M3 8h14M3 12h14M8 4v12M12.5 4v12"/></>,
  more: <><circle cx="5" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="15" cy="10" r="1"/></>,
  edit: <><path d="m4 16 3-.7 8.3-8.3-2.3-2.3L4.7 13z"/><path d="m11.8 5.9 2.3 2.3"/></>,
  eye: <><path d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5Z"/><circle cx="10" cy="10" r="2.2"/></>,
  code: <path d="m7 6-4 4 4 4m6-8 4 4-4 4M11 4.5 9 15.5"/>,
  check: <path d="m4.5 10.5 3.5 3.5 7.5-8"/>,
  close: <path d="m5.5 5.5 9 9m0-9-9 9"/>,
  "list-bullet": <><circle cx="4.5" cy="6" r=".9"/><circle cx="4.5" cy="10" r=".9"/><circle cx="4.5" cy="14" r=".9"/><path d="M8 6h8M8 10h8M8 14h8"/></>,
  "list-number": <><path d="M3.5 4.5h1.2v3.5M3.5 8h2.4M3.5 12.3c.3-.6 2.2-.8 2.1.4-.1.9-2.1 1.3-2.1 2.4h2.3"/><path d="M8.5 6h8M8.5 10h8M8.5 14h8"/></>,
  quote: <><path d="M5 13.5c0-3.5 1-5.5 3.5-6.5M11.5 13.5c0-3.5 1-5.5 3.5-6.5"/><circle cx="6" cy="13" r="1.5"/><circle cx="12.5" cy="13" r="1.5"/></>,
  clear: <><path d="M6 4.5h9M10.5 4.5 8 15.5"/><path d="m4 13 5 5m0-5-5 5"/></>,
  calendar: <><rect x="3.5" y="4.5" width="13" height="12" rx="2"/><path d="M3.5 8.5h13M7 3v3M13 3v3"/><path d="m12.5 12.5 1.4 1.4" /><circle cx="12.5" cy="12.5" r="2.2"/></>,
  back: <path d="M12 5 7 10l5 5"/>,
  search: <><circle cx="8.8" cy="8.8" r="5.3"/><path d="m12.8 12.8 4 4"/></>,
  plus: <path d="M10 4.5v11M4.5 10h11"/>,
  minus: <path d="M4.5 10h11"/>,
  trash: <><path d="M4.5 6h11M8 6V4.5h4V6"/><path d="M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6"/></>,
  upload: <><path d="M10 13V4m0 0L6.8 7.2M10 4l3.2 3.2"/><path d="M4 12.5v2A1.5 1.5 0 0 0 5.5 16h9a1.5 1.5 0 0 0 1.5-1.5v-2"/></>,
  sort: <path d="M6.5 15.5v-11m0 0L4 7m2.5-2.5L9 7m4.5-2.5v11m0 0L11 13m2.5 2.5L16 13"/>,
};
export function BlogIcon({ name, className = "h-5 w-5" }: { name: BlogIconName; className?: string }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

// The visibility badge in the list and beside the title: Shopify's green for visible, its grey for hidden.
export function VisibilityBadge({ visibility }: { visibility: "visible" | "scheduled" | "hidden" }) {
  const styles = { visible: "bg-[#cdfee1] text-[#0c5132]", scheduled: "bg-[#ffef9d] text-[#4f4700]", hidden: "bg-[#e3e3e3] text-[#303030]" };
  const names = { visible: "Visible", scheduled: "Scheduled", hidden: "Hidden" };
  return <span className={`inline-flex whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-medium ${styles[visibility]}`}>{names[visibility]}</span>;
}
