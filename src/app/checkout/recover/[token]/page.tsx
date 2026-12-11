"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCart, type CartItem } from "@/components/commerce/cart-store";

// The link in a recovery email: the pieces the shopper left are put back in the bag, priced as they are today, and
// checkout opens. A piece that is no longer offered is left out.
export default function RecoverCheckoutPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { restore } = useCart();
  const [problem, setProblem] = useState("");
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void fetch(`/api/checkout/recover?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async response => {
        const answer = await response.json().catch(() => null) as { lines?: Array<Omit<CartItem, "key">>; codes?: string[]; error?: string } | null;
        if (!response.ok || !answer?.lines) { setProblem(answer?.error ?? "This link could not be opened."); return; }
        if (!answer.lines.length) { setProblem("The pieces you chose are no longer offered. Our collections have others you may love."); return; }
        restore(answer.lines, answer.codes ?? []);
        router.replace("/checkout");
      })
      .catch(() => setProblem("This link could not be opened. Check your connection and try again."));
  }, [token, restore, router]);
  return <main className="checkout">
    <p className="eyebrow">Your bag</p>
    <h1>{problem ? "We couldn’t restore your bag" : "Restoring your bag…"}</h1>
    {problem ? <><p role="alert">{problem}</p><div className="hero-actions"><Link href="/collections/fine-jewelry" className="button">Browse the collections</Link></div></> : <p role="status">One moment while we put your pieces back.</p>}
  </main>;
}
