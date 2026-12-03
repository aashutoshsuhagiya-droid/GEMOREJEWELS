"use client";

import { createContext, useContext, useMemo, useState } from "react";
import type { Product } from "@/data/products";
import { cartLineKey } from "@/lib/product-options";

// key is cartLineKey(): one line per product, metal, diamond size, ring size and engraving. ringSize is set for
// rings only, and engraving for rings the shopper asked to have engraved.
export type CartItem = Pick<Product, "slug" | "name" | "image" | "usdPrice" | "metal" | "carat"> & { ringSize?: string; engraving?: string; key: string; quantity: number };
export type CartPromotion = { code: string; type: "percentage" | "fixed" | "shipping"; value: number; amount: number; shippingFree: boolean };
type CartContextValue = { items: CartItem[]; promotion: CartPromotion | null; isOpen: boolean; addItem: (product: Product & Pick<CartItem, "ringSize" | "engraving">) => void; updateQuantity: (key: string, quantity: number) => void; removeItem: (key: string) => void; clear: () => void; setPromotion: (promotion: CartPromotion | null) => void; setOpen: (open: boolean) => void; count: number; subtotal: number };
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [promotion, setPromotion] = useState<CartPromotion | null>(null);
  const [isOpen, setOpen] = useState(false);
  const value = useMemo<CartContextValue>(() => ({
    items, promotion, isOpen, setOpen, setPromotion,
    count: items.reduce((total, item) => total + item.quantity, 0),
    subtotal: items.reduce((total, item) => total + item.usdPrice * item.quantity, 0),
    addItem: (product) => { const key = cartLineKey(product); setItems(current => { const found = current.find(item => item.key === key); return found ? current.map(item => item.key === key ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { key, slug: product.slug, name: product.name, image: product.image, usdPrice: product.usdPrice, metal: product.metal, carat: product.carat, ringSize: product.ringSize, engraving: product.engraving, quantity: 1 }]; }); setPromotion(null); setOpen(true); },
    updateQuantity: (key, quantity) => { setItems(current => quantity <= 0 ? current.filter(item => item.key !== key) : current.map(item => item.key === key ? { ...item, quantity } : item)); setPromotion(null); },
    removeItem: key => { setItems(current => current.filter(item => item.key !== key)); setPromotion(null); },
    clear: () => { setItems([]); setPromotion(null); setOpen(false); }
  }), [items, promotion, isOpen]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() { const context = useContext(CartContext); if (!context) throw new Error("useCart must be within CartProvider"); return context; }
