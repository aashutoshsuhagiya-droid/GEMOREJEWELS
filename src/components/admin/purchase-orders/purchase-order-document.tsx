import Link from "next/link";
import { DISCOUNT_ADJUSTMENT, formatPurchaseMoney, lineTotal, percentText, supplierAddressLines } from "@/lib/purchase-orders";
import type { PurchaseOrderView } from "@/lib/purchase-order-store";
import { PrintButton } from "./print-button";

// The printable purchase order: what the supplier receives, as paper or as a PDF the browser saves. The admin's
// print rule (storefront.css) hides everything in the admin but invoices and drawers, so this page brings its own:
// it hides the menus and the toolbar and shows the document alone, on A4, with the table header on every page.

// The storefront's mobile menu and bag drawer are hidden aside[role=dialog] elements on every page, and the admin print
// rule shows every such aside, so they are taken out here. Backgrounds are white: the admin's beige would otherwise
// fill the page when "Background graphics" is ticked.
const printRules = `@media print {
  body:has(.admin-po-document) .admin-root > *:not(main), body:has(.admin-po-document) aside[role="dialog"] { display: none !important; }
  body:has(.admin-po-document), body:has(.admin-po-document) .admin-root { background: white !important; }
  body:has(.admin-po-document) .admin-root main { margin: 0 !important; padding: 0 !important; min-height: 0 !important; }
  body:has(.admin-po-document) .po-print-toolbar { display: none !important; }
  body:has(.admin-root) .admin-po-document, body:has(.admin-root) .admin-po-document * { visibility: visible; }
  .admin-po-document { border: 0 !important; box-shadow: none !important; max-width: none !important; padding: 0 !important; margin: 0 !important; }
  .admin-po-document .po-table-wrap { overflow: visible !important; }
  .admin-po-document thead { display: table-header-group; }
  .admin-po-document tr, .admin-po-document .po-keep { break-inside: avoid; }
  @page { size: A4 portrait; margin: 14mm; }
}`;

const shownDay = (value?: string) => {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
};

export function PurchaseOrderDocument({ order, store }: { order: PurchaseOrderView; store: { name: string; gstin: string; cin: string } }) {
  const money = (hundredths: number) => formatPurchaseMoney(hundredths, order.currency);
  const supplier = order.supplier;
  const draft = order.status === "Draft";
  return <section className="mx-auto max-w-[900px] pb-10">
    <style>{printRules}</style>
    <div className="po-print-toolbar mb-4 flex flex-wrap items-center justify-between gap-3">
      <Link href={`/admin/purchase-orders/${order.id}`} className="text-xs text-[#236339] underline underline-offset-2">Back to {order.numberText}</Link>
      <PrintButton/>
    </div>
    <article className="admin-po-document relative rounded-md border border-[#e3e0dc] bg-white p-5 text-[#232323] sm:p-8" aria-label={`Purchase order ${order.numberText}`}>
      {draft ? <p className="mb-4 inline-block rounded border-2 border-[#b42318] px-3 py-1 text-sm font-bold uppercase tracking-[0.2em] text-[#b42318]">Draft · not yet ordered</p> : null}
      <header className="flex flex-col gap-4 border-b border-[#232323] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="m-0 font-[family-name:var(--font-cormorant)] text-3xl leading-none text-[#253e2b]">{store.name}</p>
          {store.gstin ? <p className="m-0 mt-2 text-xs">GSTIN {store.gstin}</p> : null}
          {store.cin ? <p className="m-0 text-xs">CIN {store.cin}</p> : null}
        </div>
        <div className="sm:text-right">
          <h1 className="m-0 text-xl font-semibold uppercase tracking-[0.12em]">Purchase order</h1>
          <p className="m-0 mt-1 text-lg font-semibold">{order.numberText}</p>
        </div>
      </header>
      <dl className="po-keep mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
        <div><dt className="text-[#737373]">Ordered on</dt><dd className="m-0 font-medium">{order.orderedAt ? shownDay(order.orderedAt) : "Not yet ordered"}</dd></div>
        <div><dt className="text-[#737373]">Estimated arrival</dt><dd className="m-0 font-medium">{shownDay(order.estimatedArrival)}</dd></div>
        <div><dt className="text-[#737373]">Payment terms</dt><dd className="m-0 font-medium">{order.terms}</dd></div>
        <div><dt className="text-[#737373]">Currency</dt><dd className="m-0 font-medium">{order.currency}</dd></div>
        <div className="col-span-2 min-w-0 sm:col-span-2"><dt className="text-[#737373]">Reference number</dt><dd className="m-0 break-words font-medium">{order.referenceNumber || "—"}</dd></div>
      </dl>
      <div className="po-keep mt-5 grid gap-5 text-xs sm:grid-cols-2">
        <section><h2 className="m-0 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#737373]">Supplier</h2>{supplier ? <>
          <p className="m-0 text-sm font-semibold">{supplier.company}</p>
          {supplier.contactName ? <p className="m-0">{supplier.contactName}</p> : null}
          {supplierAddressLines(supplier).map(line => <p key={line} className="m-0">{line}</p>)}
          {supplier.email ? <p className="m-0 break-all">{supplier.email}</p> : null}
          {supplier.phone ? <p className="m-0">{supplier.phone}</p> : null}
        </> : <p className="m-0 text-[#737373]">No supplier chosen.</p>}</section>
        <section><h2 className="m-0 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#737373]">Deliver to</h2><p className="m-0 whitespace-pre-line break-words">{order.deliverTo || store.name}</p></section>
      </div>
      <div className="po-table-wrap mt-5 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-[11px]">
          <thead><tr className="border-y border-[#232323] text-[10px] uppercase tracking-[0.06em]">
            <th className="py-2 pr-2 font-semibold">Product</th><th className="px-2 py-2 font-semibold">Metal</th><th className="px-2 py-2 font-semibold">SKU</th><th className="px-2 py-2 font-semibold">Supplier SKU</th>
            <th className="px-2 py-2 text-right font-semibold">Qty</th><th className="px-2 py-2 text-right font-semibold">Cost</th><th className="px-2 py-2 text-right font-semibold">Tax</th><th className="py-2 pl-2 text-right font-semibold">Total</th>
          </tr></thead>
          <tbody>{order.lines.map(line => <tr key={line.id} className="border-b border-[#e3e0dc] align-top">
            <td className="py-2 pr-2 font-medium">{line.productName}</td><td className="px-2 py-2">{line.metal}</td><td className="px-2 py-2 font-mono">{line.sku}</td><td className="px-2 py-2 font-mono">{line.supplierSku || "—"}</td>
            <td className="px-2 py-2 text-right tabular-nums">{line.quantity}</td><td className="px-2 py-2 text-right tabular-nums">{money(line.cost)}</td><td className="px-2 py-2 text-right tabular-nums">{percentText(line.taxRate)}%</td><td className="py-2 pl-2 text-right tabular-nums">{money(lineTotal(line))}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <dl className="po-keep ml-auto mt-4 grid max-w-xs gap-1 text-xs">
        <div className="flex justify-between gap-4"><dt>Subtotal ({order.totals.items} {order.totals.items === 1 ? "item" : "items"})</dt><dd className="m-0 tabular-nums">{money(order.totals.subtotal)}</dd></div>
        <div className="flex justify-between gap-4"><dt>Taxes</dt><dd className="m-0 tabular-nums">{money(order.totals.taxes)}</dd></div>
        {order.adjustments.map((adjustment, index) => <div key={index} className="flex justify-between gap-4"><dt>{adjustment.type}</dt><dd className="m-0 tabular-nums">{adjustment.type === DISCOUNT_ADJUSTMENT ? "−" : ""}{money(adjustment.amount)}</dd></div>)}
        <div className="mt-1 flex justify-between gap-4 border-t border-[#232323] pt-2 text-sm font-semibold"><dt>Total</dt><dd className="m-0 tabular-nums">{money(order.totals.total)}</dd></div>
      </dl>
      {order.noteToSupplier ? <section className="po-keep mt-6 border-t border-[#e3e0dc] pt-3 text-xs"><h2 className="m-0 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#737373]">Note to supplier</h2><p className="m-0 whitespace-pre-line break-words">{order.noteToSupplier}</p></section> : null}    </article>
  </section>;
}
