"use client";

import { useEffect, useRef, useState } from "react";
import { formatAud } from "@/data/products";
import { useCart } from "./cart-store";
import { CartLine } from "./cart-line";
import { ShippingProgress } from "./shipping-progress";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { CjButton } from "@/components/cj/cj-button";
import { CjIcon } from "@/components/cj/cj-icon";

export function CartDrawer() {
  const { items, isOpen, setOpen, updateQuantity, removeItem, subtotal, promotion } = useCart();
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(40);
  const panel = useRef<HTMLElement>(null);
  useDialogFocus(panel, () => setOpen(false), isOpen);
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fetch("/api/storefront/settings").then(response => response.ok ? response.json() : null).then(data => { if (active && typeof data?.freeShippingThreshold === "number") setFreeShippingThreshold(data.freeShippingThreshold); }).catch(() => undefined);
    return () => { active = false; document.body.style.overflow = previous; };
  }, [isOpen]);
  return <>{isOpen ? <div className="cart-backdrop" onClick={() => setOpen(false)} aria-hidden="true"/> : null}
    <aside ref={panel} id="shopping-cart" className={`cart-drawer${isOpen ? " open" : ""}`} role="dialog" aria-modal={isOpen ? true : undefined} aria-labelledby="cart-drawer-title" aria-hidden={!isOpen} inert={!isOpen}>
      <div className="drawer-head"><h2 id="cart-drawer-title">Your bag</h2><button type="button" className="close-drawer" data-autofocus onClick={() => setOpen(false)} aria-label="Close cart"><CjIcon name="close"/></button></div>
      <div className="cart-lines">{items.length ? items.map(item => <CartLine key={item.slug} item={item} onQuantity={updateQuantity} onRemove={removeItem} onNavigate={() => setOpen(false)}/>) : <div className="empty-state"><p>Your bag is ready for a lifetime moment.</p><CjButton href="/collections/engagement" onClick={() => setOpen(false)}>Find your ring</CjButton></div>}</div>
      <div className="drawer-bottom"><div className="subtotal"><span>Subtotal</span><strong>{formatAud(subtotal)}</strong></div><div className="drawer-actions"><CjButton href="/cart" onClick={() => setOpen(false)} variant="secondary" small>View cart</CjButton><CjButton href="/checkout" onClick={() => setOpen(false)} small>Checkout</CjButton></div><ShippingProgress subtotal={subtotal} threshold={freeShippingThreshold} shippingFree={promotion?.shippingFree}/></div>
    </aside>
  </>;
}
