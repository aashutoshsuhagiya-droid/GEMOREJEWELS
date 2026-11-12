"use client";

import Link from "next/link";
import { formatAud } from "@/data/products";
import type { CartItem } from "./cart-store";
import { CjImage } from "@/components/cj/cj-image";

export function CartLine({ item, onQuantity, onRemove, onNavigate }: { item: CartItem; onQuantity: (slug: string, quantity: number) => void; onRemove: (slug: string) => void; onNavigate?: () => void }) {
  return <div className="cart-line">
    <Link className="cart-line-thumb" href={`/products/${item.slug}`} onClick={onNavigate}><CjImage src={item.image} alt={item.name} sizes="80px"/></Link>
    <div><h3><Link href={`/products/${item.slug}`} onClick={onNavigate}>{item.name}</Link></h3><p>{item.carat} · {item.metal}</p><div className="qty-row"><button type="button" onClick={() => onQuantity(item.slug, item.quantity - 1)} aria-label={`Decrease quantity of ${item.name}`}>−</button><span aria-live="polite" aria-label="Quantity">{item.quantity}</span><button type="button" onClick={() => onQuantity(item.slug, item.quantity + 1)} aria-label={`Increase quantity of ${item.name}`}>+</button><button type="button" className="remove-button" onClick={() => onRemove(item.slug)}>Remove</button></div></div>
    <strong className="cart-line-total">{formatAud(item.audPrice * item.quantity)}</strong>
  </div>;
}
