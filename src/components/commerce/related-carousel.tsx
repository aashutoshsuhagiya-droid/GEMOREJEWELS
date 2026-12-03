"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Product } from "@/data/products";
import { ProductCard } from "./product-card";

// "You may also like" on the product page: one row of product cards that slides sideways.
// Five cards show at a time on a wide screen, fewer on narrower ones (.related-carousel in
// storefront.css). The arrows move the row by the cards in view; on a phone it is swiped.
export function RelatedCarousel({ products }: { products: Product[] }) {
  const trackId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  // Before the row is measured, assume it is longer than the screen, so the arrows are
  // in the server HTML and do not appear a moment after the page loads.
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(products.length > 1);

  const sync = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setCanPrev(track.scrollLeft > 1);
    setCanNext(track.scrollLeft < track.scrollWidth - track.clientWidth - 1);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(track);
    return () => observer.disconnect();
  }, [sync]);

  const slide = (direction: 1 | -1) => {
    const track = trackRef.current;
    const [first, second] = Array.from(track?.children ?? []) as HTMLElement[];
    if (!track || !first || !second) return;
    const step = second.offsetLeft - first.offsetLeft; // one card and the gap after it
    const inView = Math.max(1, Math.floor((track.clientWidth + step - first.offsetWidth) / step + 0.01));
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * inView * step, behavior: smooth ? "smooth" : "auto" });
  };

  return <div className="related-carousel">
    <div className="related-track" id={trackId} ref={trackRef} onScroll={sync}>
      {products.map(product => <ProductCard product={product} key={product.slug}/>)}
    </div>
    {canPrev || canNext ? <>
      <button type="button" className="related-arrow related-arrow-prev" aria-label="Previous products" aria-controls={trackId} disabled={!canPrev} onClick={() => slide(-1)}><span aria-hidden="true">‹</span></button>
      <button type="button" className="related-arrow related-arrow-next" aria-label="Next products" aria-controls={trackId} disabled={!canNext} onClick={() => slide(1)}><span aria-hidden="true">›</span></button>
    </> : null}
  </div>;
}
