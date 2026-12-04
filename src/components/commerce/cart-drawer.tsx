"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { useCart } from "./cart-store";
import { useCurrency } from "./currency-store";
import { engravingText } from "@/lib/engraving";
import { ringSizeText } from "@/lib/ring-sizes";

export function CartDrawer() {
  const { items, isOpen, setOpen, updateQuantity, removeItem, subtotal, promotion } = useCart();
  const { formatMoney } = useCurrency();
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(40);
  const drawerRef = useRef<HTMLElement>(null);

  // Escape is handled at document level (focus may still be on the page behind the
  // drawer), focus moves into the drawer and returns to the trigger on close.
  useDialogFocus(drawerRef, () => setOpen(false), isOpen);

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/storefront/settings")
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (typeof data?.freeShippingThreshold === "number") setFreeShippingThreshold(data.freeShippingThreshold);
      })
      .catch(() => undefined);
  }, [isOpen]);

  const remaining = Math.max(0, freeShippingThreshold - subtotal);
  const progress = Math.min(100, Math.round((subtotal / Math.max(1, freeShippingThreshold)) * 100));

  return (
    <aside
      ref={drawerRef}
      className={`cart-drawer ${isOpen ? "open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag"
      aria-hidden={!isOpen}
    >
      <div className="cart-drag-handle" aria-hidden="true" />
      <div className="drawer-head">
        <h2>Your bag</h2>
        <button className="close-drawer" onClick={() => setOpen(false)} aria-label="Close bag">&times;</button>
      </div>
      <div className="cart-lines">
        {items.length === 0 ? (
          <p className="empty-state">Your bag is ready for a lifetime moment.</p>
        ) : items.map(item => (
          <div className="cart-line" key={item.key}>
            <Image src={item.image} alt={item.name} width={170} height={170} />
            <div>
              <h3>{item.name}</h3>
              <p>{item.carat} · {item.metal}{item.ringSize ? ` · ${ringSizeText(item.ringSize)}` : null}{item.engraving ? <span className="cart-engraving">{engravingText(item.engraving)}</span> : null}</p>
              <strong>{formatMoney(item.usdPrice)}</strong>
              <div className="qty-row">
                <button onClick={() => updateQuantity(item.key, item.quantity - 1)} aria-label="Decrease quantity">&minus;</button>
                <span>{item.quantity}</span>
                <button onClick={() => updateQuantity(item.key, item.quantity + 1)} aria-label="Increase quantity">+</button>
                <button className="remove-button" onClick={() => removeItem(item.key)}>Remove</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="drawer-bottom">
        <div className="subtotal">
          <span>Subtotal</span>
          <strong>{formatMoney(subtotal)}</strong>
        </div>
        {promotion ? (
          <div className="subtotal">
            {promotion.type === "shipping"
              ? <span>{promotion.code} · free shipping</span>
              : <><span>Discount · {promotion.code}</span><strong>&minus;{formatMoney(Math.min(subtotal, Math.max(0, promotion.amount)))}</strong></>}
          </div>
        ) : null}
        <div className="shipping-progress">
          {remaining > 0
            ? `You're ${formatMoney(remaining)} from free express delivery`
            : "Your order includes free express delivery"}
          <div className="progress-bar"><span style={{ width: `${progress}%` }} /></div>
        </div>
        <div className="drawer-actions">
          <Link href="/cart" onClick={() => setOpen(false)} className="button button-outline button-small">View cart</Link>
          <Link href="/checkout" onClick={() => setOpen(false)} className="button button-small">Checkout</Link>
        </div>
      </div>
    </aside>
  );
}
