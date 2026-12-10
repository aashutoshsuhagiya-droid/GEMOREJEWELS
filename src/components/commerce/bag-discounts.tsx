"use client";

import { useId, useState, type FormEvent } from "react";
import { codeReasonText, type QuoteCode } from "@/lib/discounts";
import { useBagTotals, useCart } from "./cart-store";
import { useCurrency } from "./currency-store";

// The bag's discounts, as the server worked them out (src/components/commerce/cart-store.tsx): the rows under a
// piece, the summary, and the code field with a chip per code. The bag page, the drawer and checkout use them.

const shownDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function TagIcon() {
  return <svg className="bag-discount-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M8.6 1.5H13a1.5 1.5 0 0 1 1.5 1.5v4.4a1.5 1.5 0 0 1-.44 1.06l-5.5 5.5a1.5 1.5 0 0 1-2.12 0L2.04 9.56a1.5 1.5 0 0 1 0-2.12l5.5-5.5A1.5 1.5 0 0 1 8.6 1.5Z" fill="none" stroke="currentColor" strokeWidth="1.3"/><circle cx="11" cy="5" r="1.1" fill="currentColor"/></svg>;
}

// One row under a piece's price for each product discount on it.
export function LineDiscounts({ itemKey }: { itemKey: string }) {
  const { lineDiscounts } = useBagTotals();
  const { formatMoney } = useCurrency();
  const discounts = lineDiscounts(itemKey).filter(discount => discount.amount > 0);
  if (!discounts.length) return null;
  return <ul className="bag-line-discounts">{discounts.map(discount => <li key={discount.id}><TagIcon/><span>{discount.label}</span><span>&minus;{formatMoney(discount.amount)}</span></li>)}</ul>;
}

// Subtotal, each discount with its label, and the total. While a new answer is on its way the figures stay and are
// marked busy; if the discounts could not be checked, the bag says so.
export function DiscountSummary({ totalLabel = "Total" }: { totalLabel?: string }) {
  const { quoteState, items } = useCart();
  const { subtotal, total, applied } = useBagTotals();
  const { formatMoney } = useCurrency();
  if (!items.length) return null;
  return <div className="bag-discount-summary" aria-busy={quoteState === "busy"}>
    <div className="subtotal"><span>Subtotal</span><strong>{formatMoney(subtotal)}</strong></div>
    {applied.map(discount => <div className="subtotal bag-discount-row" key={discount.id}>
      <span><TagIcon/>{discount.label}{discount.method === "automatic" ? <>{" "}<span className="bag-discount-kind">· automatic</span></> : null}</span>
      <strong>{discount.kind === "shipping" ? "Free shipping" : <>&minus;{formatMoney(discount.amount)}</>}</strong>
    </div>)}
    {applied.length ? <div className="subtotal bag-discount-total"><span>{totalLabel}</span><strong>{formatMoney(total)}</strong></div> : null}
    {quoteState === "failed" ? <p className="promo-message">Discounts couldn&apos;t be checked. They&apos;re checked again at checkout.</p> : null}
  </div>;
}

// The sentence for a code that is not applied, amounts in the shopper's currency.
export function useCodeSentence() {
  const { formatMoney } = useCurrency();
  return (result: QuoteCode) => codeReasonText(result, formatMoney, shownDate);
}

// The bag page's code field: Apply (or Enter) adds the code, a chip shows each code, greyed with its reason when it is
// not applied, and the sentences are read out as they change.
export function DiscountCodeForm() {
  const { codes, addCode, removeCode, quote, items } = useCart();
  const sentence = useCodeSentence();
  const [typed, setTyped] = useState("");
  const [notice, setNotice] = useState("");
  const fieldId = useId();
  const statusId = useId();
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!items.length) { setNotice("Add a piece before applying a code."); return; }
    const code = typed.trim().toUpperCase();
    const result = addCode(code);
    if (result === "empty") setNotice("Enter a discount code.");
    else if (result === "duplicate") setNotice(`${code} is already in your bag.`);
    else if (result === "too-many") setNotice("You can use up to 5 codes in one order.");
    else { setNotice(""); setTyped(""); }
  }
  const results = codes.map(code => ({ code, result: quote?.codes.find(item => item.code === code) }));
  const refused = results.filter(({ result }) => result && result.status !== "applied");
  return <div className="bag-codes">
    <form className="promo" onSubmit={apply}>
      <label htmlFor={fieldId} className="sr-only">Discount code</label>
      <input id={fieldId} value={typed} onChange={event => setTyped(event.target.value.toUpperCase())} placeholder="Discount code" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby={statusId}/>
      <button type="submit">Apply</button>
    </form>
    {codes.length ? <ul className="bag-code-chips" aria-label="Discount codes in your bag">{results.map(({ code, result }) => {
      const off = result !== undefined && result.status !== "applied";
      return <li key={code} className={`bag-code-chip${off ? " is-off" : ""}`} title={off ? sentence(result) : undefined}>
        <TagIcon/><span>{code}</span>
        <button type="button" onClick={() => removeCode(code)} aria-label={`Remove ${code}`}>&times;</button>
      </li>;
    })}</ul> : null}
    <div id={statusId} role="status" aria-live="polite" className="bag-code-status">
      {notice ? <p className="promo-message">{notice}</p> : null}
      {refused.map(({ code, result }) => <p className="promo-message bag-code-reason" key={code}><strong>{code}</strong> {sentence(result!)}</p>)}
    </div>
  </div>;
}
