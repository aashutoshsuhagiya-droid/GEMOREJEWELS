"use client";

import { Children, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { CjIcon } from "./cj-icon";
import { carouselPosition } from "./carousel-state";

export function CjCarousel({ children, label, perView = 4, className = "", counter = true }: { children: ReactNode; label: string; perView?: 1 | 3 | 4; className?: string; counter?: boolean }) {
  const slides = Children.toArray(children);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number; active: boolean; pointer: number } | null>(null);
  const cancelClick = useRef(false);
  const id = useId();
  const reducedMotion = useReducedMotion();
  const [position, setPosition] = useState({ index: 0, atStart: true, atEnd: slides.length <= perView });
  const measure = useCallback(() => {
    const node = track.current;
    if (!node) return;
    const child = node.firstElementChild as HTMLElement | null;
    const gap = Number.parseFloat(getComputedStyle(node).columnGap) || 0;
    const step = (child?.getBoundingClientRect().width ?? node.clientWidth) + gap;
    const next = carouselPosition(node.scrollLeft, node.clientWidth, node.scrollWidth, step, slides.length);
    setPosition(current => current.index === next.index && current.atStart === next.atStart && current.atEnd === next.atEnd ? current : next);
  }, [slides.length]);

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [measure]);

  function move(direction: -1 | 1) {
    const node = track.current;
    if (!node) return;
    const first = node.firstElementChild as HTMLElement | null;
    const step = (first?.getBoundingClientRect().width ?? node.clientWidth) + (Number.parseFloat(getComputedStyle(node).columnGap) || 0);
    node.scrollBy({ left: step * direction, behavior: reducedMotion ? "auto" : "smooth" });
  }

  return <div className={`cj-carousel cj-carousel--${perView} ${className}`} role="region" aria-roledescription="carousel" aria-label={label}>
    <div className="cj-carousel-viewport">
      <div className="cj-carousel-track" ref={track} id={id} tabIndex={0} onScroll={measure}
        onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); move(event.key === "ArrowRight" ? 1 : -1); } }}
        onDragStart={event => event.preventDefault()}
        onPointerDown={event => { if (event.pointerType !== "mouse" || event.button !== 0) return; cancelClick.current = false; drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft, active: false, pointer: event.pointerId }; }}
        onPointerMove={event => {
          const state = drag.current;
          if (!state || event.buttons !== 1) return;
          const distance = event.clientX - state.x;
          if (!state.active && Math.abs(distance) > 6) { state.active = true; cancelClick.current = true; event.currentTarget.setPointerCapture(event.pointerId); event.currentTarget.classList.add("is-dragging"); }
          if (state.active) { event.preventDefault(); event.currentTarget.scrollLeft = state.left - distance; }
        }}
        onPointerUp={event => { if (drag.current?.active) { event.currentTarget.releasePointerCapture(drag.current.pointer); event.currentTarget.classList.remove("is-dragging"); } drag.current = null; }}
        onPointerCancel={event => { drag.current = null; cancelClick.current = false; event.currentTarget.classList.remove("is-dragging"); }}
        onClickCapture={event => { if (cancelClick.current) { event.preventDefault(); event.stopPropagation(); cancelClick.current = false; } }}>
        {slides.map((slide, index) => <div className="cj-carousel-slide" role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${slides.length}`} key={index}>{slide}</div>)}
      </div>
      {slides.length > 1 ? <>
        <button type="button" className="cj-carousel-arrow cj-carousel-arrow--previous" onClick={() => move(-1)} disabled={position.atStart} aria-label={`Previous ${label.toLowerCase()}`} aria-controls={id}><CjIcon name="chevron"/></button>
        <button type="button" className="cj-carousel-arrow cj-carousel-arrow--next" onClick={() => move(1)} disabled={position.atEnd} aria-label={`Next ${label.toLowerCase()}`} aria-controls={id}><CjIcon name="chevron"/></button>
      </> : null}
    </div>
    {counter && slides.length > 0 ? <p className="cj-carousel-counter" aria-live="polite" aria-atomic="true">{position.index + 1} / {slides.length}</p> : null}
  </div>;
}
