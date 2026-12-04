"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Product } from "@/data/products";
import { cartLineKey } from "@/lib/product-options";
import { WELCOME_EVENT } from "@/lib/welcome-offer";
import { claimedWelcomeCode, markWelcomeCodeUsed } from "@/components/marketing/welcome-offer-storage";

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

  // The welcome offer code this browser claimed (src/components/marketing/welcome-offer.tsx) applies itself, and
  // applies itself again after every change to the bag. The server prices it, exactly as it prices a typed code.
  const [welcomeChanges, setWelcomeChanges] = useState(0);
  const bag = items.map(item => `${item.key}*${item.quantity}`).join("|");
  const bagRef = useRef(bag);
  const promotionRef = useRef(promotion);
  const lastAttempt = useRef("");
  bagRef.current = bag;
  promotionRef.current = promotion;
  useEffect(() => {
    const changed = () => setWelcomeChanges(count => count + 1);
    window.addEventListener(WELCOME_EVENT, changed);
    window.addEventListener("storage", changed);
    return () => { window.removeEventListener(WELCOME_EVENT, changed); window.removeEventListener("storage", changed); };
  }, []);
  useEffect(() => {
    // A code that is already applied stays, whether the shopper typed it or it is the welcome code.
    if (!items.length || promotion) return;
    const code = claimedWelcomeCode();
    if (!code) return;
    // Once per bag: no loop, and the welcome code does not jump back in right after a typed code failed.
    const attempt = `${code}|${bag}`;
    if (lastAttempt.current === attempt) return;
    lastAttempt.current = attempt;
    void fetch("/api/discounts/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, items: items.map(item => ({ slug: item.slug, quantity: item.quantity, usdPrice: item.usdPrice, metal: item.metal, carat: item.carat, ringSize: item.ringSize, engraving: item.engraving })) }) })
      .then(async response => {
        // The server says the code is over (not active, expired or used up): stop applying it.
        if (response.status === 404 || response.status === 410 || response.status === 409) { markWelcomeCodeUsed(); return; }
        // Anything else (not valid for these pieces, a ring with no size) is tried again at the next change to the bag.
        if (!response.ok) return;
        const result = await response.json() as { discount?: { code: string; type: CartPromotion["type"]; value: number }; amount?: number; shippingFree?: boolean };
        // A late answer: the bag changed, or the shopper applied a code, while the request was out.
        if (!result.discount || bagRef.current !== bag || promotionRef.current) return;
        setPromotion({ code: result.discount.code, type: result.discount.type, value: result.discount.value, amount: Math.max(0, Number(result.amount) || 0), shippingFree: Boolean(result.shippingFree) });
      })
      .catch(() => undefined);
  }, [items, bag, promotion, welcomeChanges]);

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
