"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CraftTracker } from "@/components/commerce/craft-tracker";
import { bagLine, useBagTotals, useCart } from "@/components/commerce/cart-store";
import { TagIcon, useCodeSentence } from "@/components/commerce/bag-discounts";
import type { DiscountQuote, OrderDiscount } from "@/lib/discounts";
import { useCurrency } from "@/components/commerce/currency-store";
import { markWelcomeCodeUsedIfItIs } from "@/components/marketing/welcome-offer-storage";

type Receipt = { orderCode: string; paymentStatus: "Paid" | "Pending"; invoiceNumber?: string };
type FormValues = { email: string; firstName: string; lastName: string; address: string; city: string; postcode: string };
type CheckoutSettings = {
  paymentEnabled: boolean;
  bankDetails: { accountName: string; bankName: string; accountNumber: string; bic: string };
};

const defaultSettings: CheckoutSettings = {
  paymentEnabled: true,
  bankDetails: { accountName: "", bankName: "", accountNumber: "", bic: "" },
};

export default function CheckoutPage() {
  const { items, codes, quote, quoteState, setQuote, setEmail, clear } = useCart();
  const { total: checkoutSubtotal, applied } = useBagTotals();
  const { formatMoney } = useCurrency();
  const sentence = useCodeSentence();
  const [settings, setSettings] = useState(defaultSettings);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<FormValues>({ email: "", firstName: "", lastName: "", address: "", city: "", postcode: "" });
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const titles = ["Shipping", "Delivery", settings.paymentEnabled ? "Payment" : "Review"];
  const update = (field: keyof FormValues, value: string) => setValues(current => ({ ...current, [field]: value }));

  // Continuing from the first step asks for the bag's discounts again with the email: a code for some customers can
  // apply now, and one already used by this customer drops out. The next step says which, and why.
  const [discountNotice, setDiscountNotice] = useState<string[]>([]);
  const quoteBeforeEmail = useRef<DiscountQuote | null | undefined>(undefined);
  useEffect(() => {
    const before = quoteBeforeEmail.current;
    if (before === undefined || quoteState !== "idle" || !quote || quote === before) return;
    quoteBeforeEmail.current = undefined;
    const wasApplied = new Set(before?.applied.map(item => item.label) ?? []);
    const nowApplied = new Set(quote.applied.map(item => item.label));
    const changes = [
      ...quote.applied.filter(item => !wasApplied.has(item.label)).map(item => `${item.label} applies with your email.`),
      ...quote.codes.filter(item => wasApplied.has(item.code) && !nowApplied.has(item.code)).map(item => `${item.code}: ${sentence(item)}`),
    ];
    setDiscountNotice(changes);
  }, [quote, quoteState, sentence]);

  useEffect(() => {
    let active = true;
    void fetch("/api/storefront/settings").then(response => response.ok ? response.json() : null).then(value => {
      if (!active || typeof value?.paymentEnabled !== "boolean") return;
      setSettings({ paymentEnabled: value.paymentEnabled, bankDetails: { ...defaultSettings.bankDetails, ...value.bankDetails } });
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  // The first step is done: the checkout is kept, so the store can see it in Admin → Orders → Abandoned checkouts
  // if the shopper leaves now. Nothing waits for the answer, and a failure changes nothing for the shopper.
  function saveProgress() {
    void fetch("/api/checkout/progress", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer: { name: `${values.firstName} ${values.lastName}`.trim(), email: values.email, address: [values.address, values.city, values.postcode].filter(Boolean).join(", ") }, items: items.map(bagLine), codes }),
    }).catch(() => undefined);
  }

  async function placeOrder() {
    if (!items.length) { setNotice("Your bag is empty. Choose a piece before checking out."); return; }
    setSubmitting(true); setNotice("");
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: { name: `${values.firstName} ${values.lastName}`.trim(), email: values.email, address: [values.address, values.city, values.postcode].filter(Boolean).join(", ") },
          items: items.map(bagLine),
          codes,
          // The discount total shown here. If the bag would now get less, no order is placed and the new figures come back.
          expectedDiscount: quote?.discountTotal ?? 0,
        }),
      });
      const result = await response.json() as { error?: string; paymentRequired?: boolean; quote?: DiscountQuote; order?: { code: string; paymentStatus: "Paid" | "Pending"; discounts?: OrderDiscount[] }; invoice?: { number: string } };
      if (response.status === 409 && result.quote) { setQuote(result.quote); throw new Error(result.error || "The discounts in your bag changed."); }
      if (!response.ok || !result.order) throw new Error(result.error || "We could not create this mock order.");
      if (result.order.paymentStatus === "Paid" && !result.invoice) throw new Error("The paid order was created without its invoice. Please contact client care.");
      // An order placed with the welcome offer code spends it: this browser stops applying it.
      for (const discount of result.order.discounts ?? []) if (discount.method === "code") markWelcomeCodeUsedIfItIs(discount.label);
      clear();
      setReceipt({ orderCode: result.order.code, paymentStatus: result.order.paymentStatus, invoiceNumber: result.invoice?.number });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "We could not create this mock order.");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    const paid = receipt.paymentStatus === "Paid";
    return (
      <main className="checkout">
        <section className="order-success">
          <p className="eyebrow">{paid ? "Order confirmed" : "Order received"}</p>
          <h1>{paid ? "Thank you for trusting us with the beginning." : "Your piece is reserved."}</h1>
          <p>{paid ? `${receipt.orderCode} is paid and safely in our craft queue. We’ll share every meaningful stage from here.` : `${receipt.orderCode} is awaiting manual payment confirmation. Your invoice will appear after an administrator marks the order paid.`}</p>
          <div className="hero-actions">
            <Link href="/account" className="button button-white">View your order</Link>
            {receipt.invoiceNumber ? <Link href={`/invoice/${encodeURIComponent(receipt.invoiceNumber)}`} className="button button-outline">Download your invoice</Link> : null}
          </div>
        </section>
        <CraftTracker current={0} />
      </main>
    );
  }

  return (
    <main className="checkout">
      <p className="eyebrow">A few final details</p>
      <h1>Checkout</h1>
      <div className="checkout-steps">{titles.map((title, index) => <span className={index === step ? "active" : ""} key={title}>{index + 1}. {title}</span>)}</div>
      <section className="checkout-panel">
        <h3>{titles[step]}</h3>
        {step === 0 ? <div className="form-grid"><input required type="email" inputMode="email" autoComplete="email" value={values.email} onChange={event => update("email", event.target.value)} placeholder="Email address"/><input required autoComplete="name" value={values.firstName} onChange={event => update("firstName", event.target.value)} placeholder="First name"/><input required autoComplete="name" value={values.lastName} onChange={event => update("lastName", event.target.value)} placeholder="Last name"/><input required autoComplete="address-line1" value={values.address} onChange={event => update("address", event.target.value)} placeholder="Address"/><input required autoComplete="address-level2" value={values.city} onChange={event => update("city", event.target.value)} placeholder="City"/><input required autoComplete="postal-code" value={values.postcode} onChange={event => update("postcode", event.target.value)} placeholder="Postcode"/></div> : null}
        {step === 1 && discountNotice.length ? <div className="checkout-discount-notice" role="status">{discountNotice.map(line => <p className="promo-message" key={line}>{line}</p>)}</div> : null}
        {step === 1 ? <><p>Choose how your fully insured order arrives.</p><label className="filter-option"><input type="radio" defaultChecked name="delivery"/> Express delivery · complimentary</label><label className="filter-option"><input type="radio" name="delivery"/> Standard delivery · complimentary</label></> : null}
        {step === 2 ? (
          <div className="form-grid">
            {settings.paymentEnabled ? <><input placeholder="Cardholder name"/><input placeholder="Card number"/><input placeholder="MM / YY"/><input placeholder="CVC"/></> : (
              <div style={{ gridColumn: "1 / -1" }}>
                <p>Online payment is currently paused. Submit your order without card details; an administrator will confirm payment before an invoice is issued.</p>
                {settings.bankDetails.accountNumber ? <p className="promo-message">Manual payment: {settings.bankDetails.accountName} · {settings.bankDetails.bankName} · {settings.bankDetails.accountNumber} · {settings.bankDetails.bic}</p> : null}
              </div>
            )}
            {applied.length ? <ul className="checkout-discounts" aria-label="Discounts">{applied.map(discount => <li key={discount.id}><TagIcon/><span>{discount.label}</span><span>{discount.kind === "shipping" ? "Free shipping" : <>&minus;{formatMoney(discount.amount)}</>}</span></li>)}</ul> : null}
            <p className="checkout-total" aria-busy={quoteState === "busy"}>Order subtotal: {formatMoney(checkoutSubtotal)}</p>
          </div>
        ) : null}
        {notice ? <p className="promo-message" role="alert">{notice}</p> : null}
        <button className="button" type="button" disabled={submitting} style={{ marginTop: 25 }} onClick={() => {
          if (step === 0 && (!values.email || !values.firstName || !values.lastName || !values.address || !values.city || !values.postcode)) { setNotice("Please complete your delivery details before continuing."); return; }
          if (step === 0) { quoteBeforeEmail.current = quote; setDiscountNotice([]); setEmail(values.email); saveProgress(); }
          if (step === 2) void placeOrder(); else { setNotice(""); setStep(current => current + 1); }
        }}>{submitting ? (settings.paymentEnabled ? "Placing mock order…" : "Submitting order…") : step === 2 ? (settings.paymentEnabled ? "Place mock order" : "Submit order for payment") : "Continue"}</button>
      </section>
    </main>
  );
}
