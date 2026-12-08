"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Metal } from "@/data/products";
import { LOW_STOCK_LIMIT, STOCK_LIMIT, type InventoryListRow } from "@/lib/inventory";

// The Inventory block of the product editor. A new product gets an opening stock for each ticked metal. A saved
// product shows its quantities read-only: they change on Admin → Inventory, where every change has a reason and
// goes into the history. The two settings are saved with the product.

const fieldClass = "mt-1 w-full rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20";

export function ProductInventoryBlock({ productId, sku, saved, metals, openingStock, onOpeningStock, continueSelling, onContinueSelling, lowStockAt, onLowStockAt, error }: {
  productId: string; sku?: string; saved: boolean; metals: readonly Metal[];
  openingStock: Partial<Record<Metal, string>>; onOpeningStock: (metal: Metal, value: string) => void;
  continueSelling: boolean; onContinueSelling: (value: boolean) => void;
  lowStockAt: string; onLowStockAt: (value: string) => void;
  error: string | null;
}) {
  const [rows, setRows] = useState<InventoryListRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!saved) return;
    let active = true;
    fetch(`/api/admin/inventory?${new URLSearchParams({ productId })}`, { credentials: "same-origin" })
      .then(response => response.ok ? response.json() as Promise<{ rows: InventoryListRow[] }> : Promise.reject(new Error()))
      .then(body => { if (active) setRows(body.rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [productId, saved]);
  const unsaved = saved && rows ? metals.filter(metal => !rows.some(row => row.metal === metal)) : [];

  // min-w-0: a fieldset is as wide as its widest child unless told otherwise, which pushed the editor past a phone screen.
  return <fieldset className="mt-5 min-w-0 rounded-md border border-[#e3e0dc] p-4" data-inventory-block>
    <legend className="px-1 text-xs font-medium">Inventory</legend>
    {saved ? <>
      <p className="text-[11px] text-[#737373]">Stock is counted for each metal. Available can still be sold, Committed is on orders that have not shipped, and On hand is the two together. Incoming is on purchase orders and not received yet.</p>
      {failed ? <p className="mt-3 text-xs text-red-700">The quantities could not be loaded. Reload the page to try again.</p> : rows ? <>
      {/* A table from 640px. Narrower, each metal is a small card, because four columns do not fit a 320px phone. */}
      <div className="mt-3 hidden sm:block"><table className="w-full text-left text-xs">
        <thead className="text-[10px] uppercase tracking-[0.08em] text-[#737373]"><tr><th className="py-1.5 pr-3 font-medium">Metal</th><th className="px-2 py-1.5 text-right font-medium">Available</th><th className="px-2 py-1.5 text-right font-medium">Committed</th><th className="px-2 py-1.5 text-right font-medium">On hand</th><th className="py-1.5 pl-2 text-right font-medium">Incoming</th></tr></thead>
        <tbody className="divide-y divide-[#eeeae5] border-y border-[#eeeae5]">{rows.map(row => <tr key={row.id}><th scope="row" className="py-2 pr-3 font-medium text-[#253e2b]">{row.metal}{row.status !== "In stock" ? <span className="ml-2 font-normal text-[#737373]">{row.status}</span> : null}</th><td className="px-2 py-2 text-right tabular-nums">{row.available.toLocaleString("en-US")}</td><td className="px-2 py-2 text-right tabular-nums">{row.committed.toLocaleString("en-US")}</td><td className="px-2 py-2 text-right tabular-nums">{row.onHand.toLocaleString("en-US")}</td><td className="py-2 pl-2 text-right tabular-nums">{row.incoming.toLocaleString("en-US")}</td></tr>)}</tbody>
      </table></div>
      <ul className="mt-3 grid gap-2 sm:hidden">{rows.map(row => <li key={row.id} className="rounded-md bg-[#faf6ef] p-2.5"><p className="mb-1.5 text-xs font-medium text-[#253e2b]">{row.metal}{row.status !== "In stock" ? <span className="ml-2 font-normal text-[#737373]">{row.status}</span> : null}</p><dl className="grid grid-cols-2 gap-1 text-center min-[400px]:grid-cols-4">{([["Available", row.available], ["Committed", row.committed], ["On hand", row.onHand], ["Incoming", row.incoming]] as const).map(([label, value]) => <div key={label}><dt className="text-[10px] uppercase text-[#737373]">{label}</dt><dd className="text-sm tabular-nums text-[#253e2b]">{value.toLocaleString("en-US")}</dd></div>)}</dl></li>)}</ul>
      </> : <div className="mt-3 h-20 animate-pulse rounded-md bg-[#f1eee9]"/>}
      {unsaved.length ? <p className="mt-2 text-[11px] text-[#737373]">{unsaved.join(", ")} will start at 0 once the product is saved.</p> : null}
      <p className="mt-3 text-xs"><Link href={`/admin/inventory?${new URLSearchParams({ q: sku || "" })}`} className="font-medium text-[#236339] underline">Change quantities in Inventory</Link><span className="text-[#737373]">, so every change has a reason.</span></p>
    </> : <>
      <p className="text-[11px] text-[#737373]">Enter how many pieces you have in each ticked metal. Leave a box empty for 0. After the product is saved, quantities are changed on the Inventory page.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{metals.map(metal => <label key={metal} className="text-xs font-medium">Opening stock: {metal}<input type="number" min="0" max={STOCK_LIMIT} step="1" inputMode="numeric" placeholder="0" value={openingStock[metal] ?? ""} onChange={(event) => onOpeningStock(metal, event.target.value)} className={fieldClass}/></label>)}</div>
      {!metals.length ? <p className="mt-3 text-xs text-[#737373]">Tick a metal above to enter its opening stock.</p> : null}
    </>}
    <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={continueSelling} onChange={(event) => onContinueSelling(event.target.checked)} className="mt-1 h-4 min-h-0 w-4 shrink-0"/><span>Continue selling when out of stock<span className="block text-[11px] text-[#737373]">For made-to-order pieces. A metal with nothing Available stays on sale. Without this, it shows &ldquo;Sold out&rdquo; and cannot be bought.</span></span></label>
    <label className="mt-4 block max-w-xs text-xs font-medium">Low stock alert at<input type="number" min="0" max={LOW_STOCK_LIMIT} step="1" inputMode="numeric" value={lowStockAt} onChange={(event) => onLowStockAt(event.target.value)} className={fieldClass}/><span className="mt-1 block text-[11px] font-normal text-[#737373]">A metal shows as Low in Inventory with fewer than this many Available. Use 0 for never.</span></label>
    {error ? <p className="mt-3 text-xs text-red-700">{error}</p> : null}
  </fieldset>;
}
