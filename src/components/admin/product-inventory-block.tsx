"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Metal } from "@/data/products";
import { LOW_STOCK_LIMIT, STOCK_LIMIT, type InventoryListRow } from "@/lib/inventory";
import { Card, Switch, chipClass, hintText, inputClass, labelText } from "./product-editor-ui";

// The Inventory card of the product page, laid out like Shopify's: a quantity for each metal (stock is counted per
// metal, where Shopify counts per location), then SKU, "Sell when out of stock" and the low stock level. A new product
// gets an opening stock for each ticked metal. A saved product shows its quantities read-only: they change on
// Admin → Inventory, where every change has a reason and goes into the history.

const stepButton = "inline-flex h-8 min-h-0 w-8 items-center justify-center rounded-md text-base text-[#4a4a4a] hover:bg-[#f1f0ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339] disabled:opacity-30";
const count = (value: number) => value.toLocaleString("en-US");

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
  const step = (metal: Metal, by: number) => onOpeningStock(metal, String(Math.min(STOCK_LIMIT, Math.max(0, (Number(openingStock[metal]) || 0) + by))));

  return <Card id="inventory" title="Inventory" action={<span className="text-xs text-[#6d6a66]">Tracked for each metal</span>}>
    <div data-inventory-block>
      {saved ? <>
        {failed ? <p className="text-xs text-red-700">The quantities could not be loaded. Reload the page to try again.</p> : rows ? <div className="overflow-hidden rounded-lg border border-[#e3e0dc]">
          {/* A table from 640px. Narrower, each metal is a small block, because five columns do not fit a 320px phone. */}
          <table className="hidden w-full text-left text-[13px] sm:table">
            <thead className="bg-[#f7f6f4] text-xs text-[#6d6a66]"><tr><th className="px-3 py-2 font-medium">Metal</th><th className="px-2 py-2 text-right font-medium">Available</th><th className="px-2 py-2 text-right font-medium">Committed</th><th className="px-2 py-2 text-right font-medium">On hand</th><th className="px-3 py-2 text-right font-medium">Incoming</th></tr></thead>
            <tbody className="divide-y divide-[#eeeae5]">{rows.map(row => <tr key={row.id}><th scope="row" className="px-3 py-2.5 font-medium text-[#303030]">{row.metal}{row.status !== "In stock" ? <span className="ml-2 text-xs font-normal text-[#6d6a66]">{row.status}</span> : null}</th><td className="px-2 py-2.5 text-right tabular-nums">{count(row.available)}</td><td className="px-2 py-2.5 text-right tabular-nums">{count(row.committed)}</td><td className="px-2 py-2.5 text-right tabular-nums">{count(row.onHand)}</td><td className="px-3 py-2.5 text-right tabular-nums">{count(row.incoming)}</td></tr>)}</tbody>
          </table>
          <ul className="divide-y divide-[#eeeae5] sm:hidden">{rows.map(row => <li key={row.id} className="p-3"><p className="m-0 mb-1.5 text-[13px] font-medium text-[#303030]">{row.metal}{row.status !== "In stock" ? <span className="ml-2 text-xs font-normal text-[#6d6a66]">{row.status}</span> : null}</p><dl className="grid grid-cols-2 gap-1 text-center min-[400px]:grid-cols-4">{([["Available", row.available], ["Committed", row.committed], ["On hand", row.onHand], ["Incoming", row.incoming]] as const).map(([label, value]) => <div key={label} className="rounded bg-[#f7f6f4] py-1"><dt className="text-[10px] uppercase text-[#6d6a66]">{label}</dt><dd className="m-0 text-sm tabular-nums text-[#303030]">{count(value)}</dd></div>)}</dl></li>)}</ul>
        </div> : <div className="h-20 animate-pulse rounded-lg bg-[#f1eee9]"/>}
        {unsaved.length ? <p className={hintText}>{unsaved.join(", ")} will start at 0 once the product is saved.</p> : null}
        <p className="mb-0 mt-2 text-xs"><Link href={`/admin/inventory?${new URLSearchParams({ q: sku || "" })}`} className="font-medium text-[#236339] underline">Adjust quantities in Inventory</Link><span className="text-[#6d6a66]">, so every change has a reason.</span></p>
      </> : metals.length ? <div className="overflow-hidden rounded-lg border border-[#e3e0dc]">
        <div className="flex items-center justify-between bg-[#f7f6f4] px-3 py-2 text-xs font-medium text-[#6d6a66]"><span>Metal</span><span>Opening quantity</span></div>
        <ul className="divide-y divide-[#eeeae5]">{metals.map(metal => <li key={metal} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <label htmlFor={`opening-${metal}`} className="text-[13px] text-[#303030]">{metal}</label>
          <span className="inline-flex items-center rounded-lg border border-[#cfcac4] bg-white pl-1 focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20">
            <input id={`opening-${metal}`} data-opening-stock={metal} type="number" min="0" max={STOCK_LIMIT} step="1" inputMode="numeric" placeholder="0" value={openingStock[metal] ?? ""} onChange={(event) => onOpeningStock(metal, event.target.value)} className="h-8 min-h-0 w-20 border-0 bg-transparent px-2 text-sm tabular-nums outline-none"/>
            <button type="button" aria-label={`One fewer ${metal}`} onClick={() => step(metal, -1)} disabled={!(Number(openingStock[metal]) > 0)} className={stepButton}>−</button>
            <button type="button" aria-label={`One more ${metal}`} onClick={() => step(metal, 1)} className={stepButton}>+</button>
          </span>
        </li>)}</ul>
      </div> : <p className="text-xs text-[#6d6a66]">Tick a metal under Variants to enter its opening quantity.</p>}
      {!saved ? <p className={hintText}>Leave a box empty for 0. After the product is saved, quantities are changed on the Inventory page.</p> : null}

      <div className="mt-4 grid gap-4 border-t border-[#eeeae5] pt-4">
        <div className="flex flex-wrap gap-2"><span className={chipClass}>SKU <strong className="font-mono text-xs font-medium text-[#303030]">{sku || "Assigned when saved"}</strong></span></div>
        <Switch checked={continueSelling} onChange={onContinueSelling} label="Sell when out of stock" hint={<>For made-to-order pieces. A metal with nothing Available stays on sale. Without this, it shows &ldquo;Sold out&rdquo; and cannot be bought.</>}/>
        <label className={`${labelText} max-w-xs`}>Low stock alert at<input type="number" min="0" max={LOW_STOCK_LIMIT} step="1" inputMode="numeric" value={lowStockAt} onChange={(event) => onLowStockAt(event.target.value)} className={inputClass}/><span className={hintText}>A metal shows as Low on Inventory with fewer than this many Available. Use 0 for never.</span></label>
      </div>
      {error ? <p role="alert" className="mt-3 text-xs text-red-700">{error}</p> : null}
    </div>
  </Card>;
}
