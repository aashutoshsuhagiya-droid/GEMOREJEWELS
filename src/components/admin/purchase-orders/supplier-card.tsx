"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SUPPLIER_LIMITS, checkSupplier, supplierAddressLines, type Supplier } from "@/lib/purchase-orders";
import type { SupplierRow } from "@/lib/purchase-order-store";
import { useAdminToast } from "../toast";
import { FieldError, PurchaseDialog, cardClass, cardTitle, dangerButton, fieldClass, labelClass, postJson, primaryButton, smallButton } from "./purchase-ui";

// The Supplier card of a purchase order, as on Shopify: pick a saved supplier, or create one from here. A chosen
// supplier shows its details with Edit and Change. Editing a supplier changes it on every purchase order.

type SupplierField = keyof typeof SUPPLIER_LIMITS;
const fields: ReadonlyArray<[SupplierField, string, string?]> = [
  ["company", "Company"], ["contactName", "Contact name"], ["email", "Email", "email"], ["phone", "Phone", "tel"],
  ["address1", "Address"], ["address2", "Apartment, suite, etc."], ["city", "City"], ["state", "State"],
  ["postalCode", "PIN or postal code"], ["country", "Country"],
];

export function SupplierCard({ suppliers, supplierId, onChoose, onSuppliersChange, disabled, error, errorId }: {
  suppliers: SupplierRow[] | null; supplierId: string; onChoose: (id: string) => void; onSuppliersChange: (next: SupplierRow[]) => void;
  disabled: boolean; error?: string; errorId: string;
}) {
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);
  const [focusChosen, setFocusChosen] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const searchId = useId();
  // After a supplier is chosen or created, the picker it came from is gone: focus moves to the chosen supplier.
  useEffect(() => {
    if (!focusChosen) return;
    const timer = window.setTimeout(() => { editButton.current?.focus(); setFocusChosen(false); }, 60);
    return () => window.clearTimeout(timer);
  }, [focusChosen]);
  const chosen = suppliers?.find(supplier => supplier.id === supplierId);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (suppliers ?? []).filter(supplier => !needle || [supplier.company, supplier.contactName, supplier.city].filter(Boolean).join(" ").toLowerCase().includes(needle)).slice(0, 8);
  }, [query, suppliers]);

  const saved = (supplier: SupplierRow, created: boolean) => {
    const rest = (suppliers ?? []).filter(item => item.id !== supplier.id);
    onSuppliersChange([...rest, supplier].sort((a, b) => a.company.localeCompare(b.company, "en", { sensitivity: "base" })));
    if (created) { onChoose(supplier.id); setFocusChosen(true); }
    setPicking(false);
    setEditing(null);
  };
  const removed = (id: string) => {
    onSuppliersChange((suppliers ?? []).filter(item => item.id !== id));
    if (supplierId === id) onChoose("");
    setEditing(null);
  };

  return <section className={cardClass} aria-labelledby={`${searchId}-title`}>
    <h2 id={`${searchId}-title`} className={cardTitle}>Supplier</h2>
    {supplierId && !chosen && suppliers ? <p className="mb-3 text-xs text-[#b42318]">The chosen supplier no longer exists. Choose another one.</p> : null}
    {chosen && !picking ? <div className="text-sm text-[#232323]">
      <p className="m-0 font-semibold text-[#253e2b]">{chosen.company}</p>
      {chosen.contactName ? <p className="m-0 text-xs text-[#5f5a55]">{chosen.contactName}</p> : null}
      {supplierAddressLines(chosen).map(line => <p key={line} className="m-0 text-xs text-[#5f5a55]">{line}</p>)}
      {chosen.email ? <p className="m-0 break-all text-xs text-[#5f5a55]">{chosen.email}</p> : null}
      {chosen.phone ? <p className="m-0 text-xs text-[#5f5a55]">{chosen.phone}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={editButton} type="button" onClick={() => setEditing(chosen)} className={smallButton} aria-label={`Edit supplier ${chosen.company}`}>Edit</button>
        {!disabled ? <button type="button" onClick={() => { setPicking(true); setQuery(""); }} className={smallButton} aria-label="Change the supplier">Change</button> : null}
      </div>
    </div> : disabled ? <p className="text-xs text-[#737373]">No supplier.</p> : <div>
      <label htmlFor={searchId} className={labelClass}>Find a supplier</label>
      <input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by company, contact or city" aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className={fieldClass}/>
      <FieldError id={errorId} message={error}/>
      <ul className="mt-2 divide-y divide-[#eeeae5] rounded-md border border-[#e3e0dc]" aria-label="Suppliers">
        {suppliers === null ? <li className="px-3 py-2.5 text-xs text-[#737373]">Loading suppliers…</li> : matches.map(supplier => <li key={supplier.id}><button type="button" onClick={() => { onChoose(supplier.id); setPicking(false); setFocusChosen(true); }} className="flex min-h-10 w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#236339]"><span className="min-w-0"><strong className="block truncate font-medium text-[#253e2b]">{supplier.company}</strong><span className="block truncate text-[#737373]">{[supplier.contactName, supplier.city].filter(Boolean).join(" · ") || "No contact details"}</span></span><span className="shrink-0 text-[#236339]">Choose</span></button></li>)}
        {suppliers !== null && !matches.length ? <li className="px-3 py-2.5 text-xs text-[#737373]">{suppliers.length ? "No supplier matches that search." : "No suppliers yet."}</li> : null}
        <li><button type="button" onClick={() => setEditing("new")} className="flex min-h-10 w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-[#236339] hover:bg-[#edf7ef] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#236339]"><span aria-hidden="true" className="text-base leading-none">+</span>Create new supplier</button></li>
      </ul>
      {picking && chosen ? <button type="button" onClick={() => setPicking(false)} className={`${smallButton} mt-3`}>Keep {chosen.company}</button> : null}
    </div>}
    {editing ? <SupplierDialog supplier={editing === "new" ? null : editing} others={(suppliers ?? []).filter(item => editing === "new" || item.id !== editing.id)} initialCompany={editing === "new" ? query.trim() : ""} onClose={() => setEditing(null)} onSaved={saved} onDeleted={removed}/> : null}
  </section>;
}

function SupplierDialog({ supplier, others, initialCompany, onClose, onSaved, onDeleted }: {
  supplier: SupplierRow | null; others: Supplier[]; initialCompany: string; onClose: () => void;
  onSaved: (supplier: SupplierRow, created: boolean) => void; onDeleted: (id: string) => void;
}) {
  const { notify } = useAdminToast();
  const [values, setValues] = useState<Record<SupplierField, string>>(() => Object.fromEntries(fields.map(([field]) => [field, supplier?.[field] ?? (field === "company" ? initialCompany : "")])) as Record<SupplierField, string>);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const idBase = useId();

  async function save() {
    const check = checkSupplier(values, others);
    if (!check.ok) { setError({ field: check.problem.field, message: check.problem.message }); return; }
    setBusy(true);
    const result = await postJson<{ supplier?: SupplierRow }>("/api/admin/suppliers", supplier ? { action: "update", id: supplier.id, value: values } : { action: "create", value: values });
    setBusy(false);
    if (result.ok && result.data.supplier) { notify(supplier ? `${result.data.supplier.company} updated on every purchase order that names it.` : `${result.data.supplier.company} added.`); onSaved(result.data.supplier, !supplier); return; }
    setError({ field: result.data.field, message: result.data.error || "The supplier could not be saved. Try again." });
  }
  async function remove() {
    if (!supplier) return;
    setBusy(true);
    const result = await postJson<{ status?: number }>("/api/admin/suppliers", { action: "delete", id: supplier.id });
    setBusy(false);
    setConfirmDelete(false);
    if (result.ok) { notify(`${supplier.company} deleted.`); onDeleted(supplier.id); return; }
    setError({ message: result.data.error || "The supplier could not be deleted. Try again." });
  }

  return <PurchaseDialog title={supplier ? `Edit ${supplier.company}` : "Create new supplier"} onClose={onClose} wide>
    <form className="p-5" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
      {supplier ? <p className="mb-3 text-xs text-[#5f5a55]">Changes show on every purchase order that names this supplier{supplier.purchaseOrders ? ` (${supplier.purchaseOrders})` : ""}.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">{fields.map(([field, label, type], index) => {
        const id = `${idBase}-${field}`;
        const invalid = error?.field === field;
        return <label key={field} htmlFor={id} className={`${labelClass} ${field === "company" || field === "address1" || field === "address2" ? "sm:col-span-2" : ""}`}>{label}{field === "company" ? <span className="text-[#b42318]"> *</span> : null}
          <input id={id} {...(index === 0 ? { "data-autofocus": true } : {})} type={type ?? "text"} value={values[field]} maxLength={SUPPLIER_LIMITS[field]} autoComplete="off" onChange={(event) => { setValues(current => ({ ...current, [field]: event.target.value })); setError(null); }} aria-invalid={invalid} aria-describedby={invalid ? `${idBase}-error` : undefined} className={fieldClass}/>
        </label>;
      })}</div>
      {error ? <p id={`${idBase}-error`} role="alert" className="mt-3 text-xs leading-5 text-[#b42318]">{error.message}</p> : null}
      {confirmDelete ? <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-[#7a1b12]">
        <p className="m-0">Delete {supplier?.company}? This cannot be undone.</p>
        <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => setConfirmDelete(false)} className={smallButton}>Keep supplier</button><button type="button" disabled={busy} onClick={() => void remove()} className={dangerButton}>Delete supplier</button></div>
      </div> : null}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        {supplier && !confirmDelete ? <button type="button" onClick={() => setConfirmDelete(true)} className={dangerButton}>Delete supplier</button> : <span/>}
        <div className="flex flex-wrap gap-2"><button type="button" onClick={onClose} className={smallButton}>Cancel</button><button type="submit" disabled={busy} className={primaryButton}>{busy ? "Saving…" : supplier ? "Save supplier" : "Add supplier"}</button></div>
      </div>
    </form>
  </PurchaseDialog>;
}
