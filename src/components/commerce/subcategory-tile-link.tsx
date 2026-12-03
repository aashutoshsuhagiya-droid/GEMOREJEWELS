"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { collectionSearch, parseSort, readFilters } from "@/lib/collection-url";
import { parseShape } from "@/lib/product-options";

const base = "http://localhost";
// `?shape=oval` and `?shape=Oval` are the same filter, so shapes are compared after parseShape.
const comparable = (key: string, value: string | null) => key === "shape" ? parseShape(value ?? undefined) ?? value : value;

// One tile of the subcategory strip. A tile that links to another page is an ordinary link. A tile that links to the
// page it is on (the engagement shape tiles, ?shape=Oval) changes only that page's URL: it keeps the visitor's
// filters and sort, goes back to page 1, and is one history entry written with history.pushState, like every other
// change on the collection page. No server request, so it cannot cancel or be cancelled by one.
export function SubcategoryTileLink({ href, linked, children }: { href: string; linked: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const target = new URL(href, base);
  const samePage = target.pathname === pathname;
  let resolved = href;
  let current = false;
  if (samePage) {
    // The visitor's filters and sort stay, the tile's shape replaces theirs, and the list starts again at page 1.
    const params = new URLSearchParams(query);
    resolved = `${pathname}${collectionSearch(query, { filters: readFilters(params), shape: target.searchParams.get("shape") ?? undefined, sort: parseSort(params.get("sort")) })}`;
    // Current: the tile has its own link and every parameter in it matches the URL. Tiles without a link never are.
    const now = new URLSearchParams(query);
    current = linked && [...target.searchParams.keys()].every(key => comparable(key, target.searchParams.get(key)) === comparable(key, now.get(key)));
  }
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!samePage || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (resolved !== `${pathname}${query ? `?${query}` : ""}`) window.history.pushState(null, "", resolved);
  };
  return <Link className="subcat-tile" href={resolved} scroll={!samePage} prefetch={false} aria-current={current ? "true" : undefined} onClick={onClick}>{children}</Link>;
}
