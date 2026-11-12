"use client";

import { useEffect, useState } from "react";
import { useCart } from "@/components/commerce/cart-store";
import { CartLine } from "@/components/commerce/cart-line";
import { ShippingProgress } from "@/components/commerce/shipping-progress";
import { CjButton } from "@/components/cj/cj-button";
import { formatAud } from "@/data/products";

type AppliedPromo = { code: string; type: "percentage" | "fixed" | "shipping"; value: number; amount: number; shippingFree: boolean };

export default function CartPage() {
  const { items, subtotal, promotion: appliedPromo, setPromotion: setAppliedPromo, updateQuantity, removeItem } = useCart();
  const [code, setCode] = useState("");
  const [promoMessage, setPromoMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [paymentEnabled, setPaymentEnabled] = useState(true);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(40);
  useEffect(() => {
    let active = true;
    void fetch("/api/storefront/settings").then(response => response.ok ? response.json() : null).then(value => {
      if (!active) return;
      if (typeof value?.paymentEnabled === "boolean") setPaymentEnabled(value.paymentEnabled);
      if (typeof value?.freeShippingThreshold === "number") setFreeShippingThreshold(value.freeShippingThreshold);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const discountAmount = Math.min(subtotal, Math.max(0, appliedPromo?.amount ?? 0));
  const total = Math.max(0, subtotal - discountAmount);

  async function applyPromo() {
    if (!items.length) { setPromoMessage("Add a piece before applying a code."); return; }
    setSaving(true); setPromoMessage("");
    try {
      const response = await fetch("/api/discounts/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, items: items.map(item => ({ slug: item.slug, quantity: item.quantity, audPrice: item.audPrice, metal: item.metal, carat: item.carat })) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "We could not apply that code.");
      const next: AppliedPromo = { code: result.discount.code, type: result.discount.type, value: result.discount.value, amount: Math.max(0, Number(result.amount) || 0), shippingFree: Boolean(result.shippingFree) };
      setAppliedPromo(next);
      setPromoMessage(next.shippingFree ? `${next.code} applied — free shipping is included.` : `${next.code} applied — ${formatAud(next.amount)} off.`);
    } catch (error) {
      setAppliedPromo(null);
      setPromoMessage(error instanceof Error ? error.message : "We could not apply that code.");
    } finally { setSaving(false); }
  }

  return <main className="shell cart-page">
    <section><p className="brand-headline">Your considered edit</p><h1>Your bag</h1>{items.length ? <div className="cart-lines">{items.map(item => <CartLine key={item.slug} item={item} onQuantity={updateQuantity} onRemove={removeItem}/>)}</div> : <div className="empty-state"><p>Your bag is waiting for its first piece.</p><CjButton href="/collections/engagement">Explore engagement rings</CjButton></div>}</section>
    <aside className="cart-summary"><h2 className="cj-h3">Order summary</h2><div className="subtotal"><span>Subtotal</span><strong>{formatAud(subtotal)}</strong></div>
      {appliedPromo && discountAmount > 0 ? <div className="subtotal"><span>Discount · {appliedPromo.code}</span><strong>−{formatAud(discountAmount)}</strong></div> : null}
      {appliedPromo ? <div className="subtotal"><span>Total</span><strong>{formatAud(total)}</strong></div> : null}
      <form className="promo" onSubmit={event => { event.preventDefault(); void applyPromo(); }}><input value={code} onChange={event => { setCode(event.target.value.toUpperCase()); setAppliedPromo(null); }} placeholder="Promo code" aria-label="Promo code"/><button type="submit" disabled={saving}>{saving ? "Applying…" : "Apply"}</button></form>
      {promoMessage ? <p className="promo-message" role="status">{promoMessage}</p> : null}
      {!paymentEnabled ? <p className="promo-message">Online payment is currently paused. You can submit the order now and payment will be confirmed manually.</p> : null}
      <div className="trust-row"><span>Insured delivery</span><span>Lifetime warranty</span><span>{paymentEnabled ? "Secure checkout" : "Manual payment confirmation"}</span></div>
      <CjButton className="cart-continue" href="/checkout">{paymentEnabled ? "Continue to checkout" : "Continue to order request"}</CjButton>
      <ShippingProgress subtotal={subtotal} threshold={freeShippingThreshold} shippingFree={appliedPromo?.shippingFree}/>
    </aside>
  </main>;
}