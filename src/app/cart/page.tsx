"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/components/commerce/cart-store";
import { DiscountCodeForm, DiscountSummary, LineDiscounts } from "@/components/commerce/bag-discounts";
import { useCurrency } from "@/components/commerce/currency-store";
import { engravingText } from "@/lib/engraving";
import { ringSizeText } from "@/lib/ring-sizes";

// The bag. Its discounts (codes the shopper adds and automatic ones) are worked out by the server and shown by
// src/components/commerce/bag-discounts.tsx.
export default function CartPage() {
  const { items, updateQuantity, removeItem } = useCart();
  const { formatMoney } = useCurrency();
  const [paymentEnabled, setPaymentEnabled] = useState(true);
  useEffect(() => {
    let active = true;
    void fetch("/api/storefront/settings").then(response => response.ok ? response.json() : null).then(value => {
      if (active && typeof value?.paymentEnabled === "boolean") setPaymentEnabled(value.paymentEnabled);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return <main className="shell cart-page"><section><p className="eyebrow">Your considered edit</p><h1>Your bag</h1>{items.length ? <div className="cart-lines">{items.map(item => <div className="cart-line" key={item.key}><Image src={item.image} alt="Placeholder product thumbnail" width={160} height={160}/><div><h3>{item.name}</h3><p>{item.carat} · {item.metal}{item.ringSize ? ` · ${ringSizeText(item.ringSize)}` : null}{item.engraving ? <span className="cart-engraving">{engravingText(item.engraving)}</span> : null}</p><strong>{formatMoney(item.usdPrice)}</strong><LineDiscounts itemKey={item.key}/><div className="qty-row"><button onClick={() => updateQuantity(item.key, item.quantity - 1)}>−</button><span>{item.quantity}</span><button onClick={() => updateQuantity(item.key, item.quantity + 1)}>+</button><button className="remove-button" onClick={() => removeItem(item.key)}>Remove</button></div></div></div>)}</div> : <div className="empty-state"><p>Your bag is waiting for its first piece.</p><Link className="button" href="/collections/engagement">Explore engagement rings</Link></div>}</section><aside className="cart-summary"><h3>Order summary</h3><DiscountSummary/><DiscountCodeForm/>{!paymentEnabled ? <p className="promo-message">Online payment is currently paused. You can submit the order now and payment will be confirmed manually.</p> : null}<div className="trust-row"><span>◈ Insured delivery</span><span>◈ Lifetime warranty</span><span>◈ {paymentEnabled ? "Secure checkout" : "Manual payment confirmation"}</span></div><Link className="button" style={{ marginTop: 22, width: "100%" }} href="/checkout">{paymentEnabled ? "Continue to checkout" : "Continue to order request"}</Link></aside></main>;
}
