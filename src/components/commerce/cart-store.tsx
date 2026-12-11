"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Product } from "@/data/products";
import { cartLineKey } from "@/lib/product-options";
import { DISCOUNT_LIMITS, normalizeCode, type DiscountQuote } from "@/lib/discounts";
import { WELCOME_EVENT } from "@/lib/welcome-offer";
import { claimedWelcomeCode, markWelcomeCodeUsed } from "@/components/marketing/welcome-offer-storage";

// key is cartLineKey(): one line per product, metal, diamond size, ring size and engraving. ringSize is set for
// rings only, and engraving for rings the shopper asked to have engraved.
export type CartItem = Pick<Product, "slug" | "name" | "image" | "usdPrice" | "metal" | "carat"> & { ringSize?: string; engraving?: string; key: string; quantity: number };

// The bag's discounts are worked out by the server (/api/discounts/quote, src/lib/discounts.ts), never here. The bag
// keeps the codes the shopper added, in order, and the server's latest figures for the bag as it is. A change to the
// pieces, the codes or the email asks again; an answer to an older question is ignored.
//   quoteState  idle: the figures are the server's for this bag. busy: a new answer is on its way, the figures shown
//               are the last ones. failed: the discounts could not be checked (checkout checks them again).
export type AddCodeResult = "added" | "duplicate" | "empty" | "too-many";
type CartContextValue = {
  items: CartItem[]; isOpen: boolean;
  addItem: (product: Product & Pick<CartItem, "ringSize" | "engraving">) => void; updateQuantity: (key: string, quantity: number) => void; removeItem: (key: string) => void; clear: () => void;
  setOpen: (open: boolean) => void; count: number; subtotal: number;
  codes: string[]; addCode: (code: string) => AddCodeResult; removeCode: (code: string) => void;
  quote: DiscountQuote | null; quoteState: "idle" | "busy" | "failed"; setQuote: (quote: DiscountQuote) => void;
  // Checkout sets the email once its first step is done: discounts for some customers are checked against it.
  email: string; setEmail: (email: string) => void;
  // A recovery link (/checkout/recover/<token>) puts a checkout's pieces and codes back in place of the bag.
  restore: (items: Array<Omit<CartItem, "key">>, codes: string[]) => void;
};
const CartContext = createContext<CartContextValue | null>(null);

// What the server needs of a line to price it. The key comes back with the line's discount.
export const bagLine = (item: CartItem) => ({ key: item.key, slug: item.slug, quantity: item.quantity, usdPrice: item.usdPrice, metal: item.metal, carat: item.carat, ringSize: item.ringSize, engraving: item.engraving });

// A code the server says is over: the welcome code stops applying itself.
const CODE_OVER = new Set(["unknown", "expired", "used-up"]);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [email, setEmailState] = useState("");
  const [quote, setQuoteState] = useState<DiscountQuote | null>(null);
  const [quoteState, setQuoteStatus] = useState<"idle" | "busy" | "failed">("idle");
  const [isOpen, setOpen] = useState(false);
  const codesRef = useRef(codes);
  codesRef.current = codes;

  // Ask the server whenever the pieces, the codes or the email change. Only the newest question's answer counts.
  const bag = items.map(item => `${item.key}*${item.quantity}`).join("|");
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const question = useRef(0);
  const codesKey = codes.join("|");
  useEffect(() => {
    const asked = ++question.current;
    if (!bag) { setQuoteState(null); setQuoteStatus("idle"); return; }
    setQuoteStatus("busy");
    const timer = window.setTimeout(() => {
      void fetch("/api/discounts/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: itemsRef.current.map(bagLine), codes: codesKey ? codesKey.split("|") : [], email: email || undefined }) })
        .then(async response => {
          const answer = await response.json().catch(() => null) as DiscountQuote | null;
          if (asked !== question.current) return;
          if (!response.ok || !answer || !Array.isArray(answer.lines)) { setQuoteState(null); setQuoteStatus("failed"); return; }
          setQuoteState(answer);
          setQuoteStatus("idle");
        })
        .catch(() => { if (asked === question.current) { setQuoteState(null); setQuoteStatus("failed"); } });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [bag, codesKey, email]);

  // The welcome offer code this browser claimed (src/components/marketing/welcome-offer.tsx) is added once, when the
  // bag has pieces. Removed by the shopper, it stays out until the page is loaded again.
  const [welcomeChanges, setWelcomeChanges] = useState(0);
  const welcomeAdded = useRef("");
  const welcomeRemoved = useRef(false);
  useEffect(() => {
    const changed = () => setWelcomeChanges(count => count + 1);
    window.addEventListener(WELCOME_EVENT, changed);
    window.addEventListener("storage", changed);
    return () => { window.removeEventListener(WELCOME_EVENT, changed); window.removeEventListener("storage", changed); };
  }, []);
  const hasItems = items.length > 0;
  useEffect(() => {
    if (!hasItems || welcomeRemoved.current) return;
    const claimed = claimedWelcomeCode();
    const code = claimed ? normalizeCode(claimed) : "";
    if (!code || welcomeAdded.current === code) return;
    welcomeAdded.current = code;
    setCodes(current => current.includes(code) || current.length >= DISCOUNT_LIMITS.codesPerOrder ? current : [...current, code]);
  }, [hasItems, welcomeChanges]);
  // The server says the welcome code is over (no such code, expired or used up): stop applying it.
  useEffect(() => {
    const claimed = claimedWelcomeCode();
    if (!quote || !claimed) return;
    const code = normalizeCode(claimed);
    const result = quote.codes.find(item => item.code === code);
    if (!result || !CODE_OVER.has(result.status)) return;
    markWelcomeCodeUsed();
    setCodes(current => current.filter(item => item !== code));
  }, [quote]);

  const addCode = useCallback((raw: string): AddCodeResult => {
    const code = normalizeCode(raw);
    if (!code) return "empty";
    const current = codesRef.current;
    if (current.includes(code)) return "duplicate";
    if (current.length >= DISCOUNT_LIMITS.codesPerOrder) return "too-many";
    codesRef.current = [...current, code];
    setCodes(codesRef.current);
    return "added";
  }, []);
  const removeCode = useCallback((code: string) => {
    const claimed = claimedWelcomeCode();
    if (claimed && normalizeCode(claimed) === code) welcomeRemoved.current = true;
    codesRef.current = codesRef.current.filter(item => item !== code);
    setCodes(codesRef.current);
  }, []);
  const setEmail = useCallback((next: string) => setEmailState(next.trim().toLowerCase()), []);
  const setQuote = useCallback((next: DiscountQuote) => { setQuoteState(next); setQuoteStatus("idle"); }, []);

  const value = useMemo<CartContextValue>(() => ({
    items, isOpen, setOpen, codes, addCode, removeCode, quote, quoteState, setQuote, email, setEmail,
    count: items.reduce((total, item) => total + item.quantity, 0),
    subtotal: items.reduce((total, item) => total + item.usdPrice * item.quantity, 0),
    addItem: (product) => { const key = cartLineKey(product); setItems(current => { const found = current.find(item => item.key === key); return found ? current.map(item => item.key === key ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { key, slug: product.slug, name: product.name, image: product.image, usdPrice: product.usdPrice, metal: product.metal, carat: product.carat, ringSize: product.ringSize, engraving: product.engraving, quantity: 1 }]; }); setOpen(true); },
    updateQuantity: (key, quantity) => { setItems(current => quantity <= 0 ? current.filter(item => item.key !== key) : current.map(item => item.key === key ? { ...item, quantity } : item)); },
    removeItem: key => { setItems(current => current.filter(item => item.key !== key)); },
    clear: () => { setItems([]); codesRef.current = []; setCodes([]); setQuoteState(null); setOpen(false); },
    restore: (lines, restoredCodes) => {
      const merged = new Map<string, CartItem>();
      for (const line of lines) { const key = cartLineKey(line); const found = merged.get(key); merged.set(key, found ? { ...found, quantity: found.quantity + line.quantity } : { ...line, key }); }
      setItems([...merged.values()]);
      const next = [...new Set(restoredCodes.map(normalizeCode).filter(Boolean))].slice(0, DISCOUNT_LIMITS.codesPerOrder);
      codesRef.current = next;
      setCodes(next);
      setOpen(false);
    }
  }), [items, isOpen, codes, addCode, removeCode, quote, quoteState, setQuote, email, setEmail]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() { const context = useContext(CartContext); if (!context) throw new Error("useCart must be within CartProvider"); return context; }

// The figures the bag shows: the server's once it has answered, the bag's own subtotal with no discount otherwise.
export function useBagTotals() {
  const { subtotal, quote } = useCart();
  return {
    subtotal: quote?.subtotal ?? subtotal,
    discountTotal: quote?.discountTotal ?? 0,
    total: quote?.total ?? subtotal,
    applied: quote?.applied ?? [],
    lineDiscounts: (key: string) => quote?.lines.find(line => line.key === key)?.discounts ?? [],
  };
}
