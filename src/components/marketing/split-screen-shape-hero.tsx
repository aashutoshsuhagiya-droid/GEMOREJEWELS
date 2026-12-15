"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ShapeIcon } from "@/components/commerce/shape-selector";
import { ringImages, type DiamondShape } from "@/lib/product-options";
import { imageNeedsUnoptimized } from "@/lib/site-images";

const SHAPES: DiamondShape[] = [
  "Round", "Oval", "Pear", "Marquise", "Heart",
  "Cushion", "Radiant", "Asscher", "Princess", "Emerald",
];

const DEFAULT_SHAPE: DiamondShape = "Pear";

/* Eight of the bundled ring photos are cut-outs on pure white. oval.png is a photo on #F9F9F9,
   letterboxed inside its white canvas, so it gets a class that lifts its white point
   (see .ssh-ring--lift). The lift is for that bundled file only: once the admin uploads
   another oval photo, it is shown as it is. */
const OFF_WHITE_PHOTOS: readonly DiamondShape[] = ["Oval"];

// Heart has no bundled ring photo; it has one only once the admin uploads it.
const bundledPhoto = (shape: DiamondShape) => shape === "Heart" ? "" : ringImages[shape];

const previewLabel = (shape: DiamondShape) =>
  `${shape.toUpperCase()} CUT · ${shape === "Round" ? "THE CLASSIC BRILLIANT" : "ON YOUR RING"}`;

/* Hovering or focusing a shape previews its ring; the link itself goes to the filtered
   collection. The last previewed shape stays selected when the pointer leaves. A shape
   without a photo (Heart until one is uploaded) leaves the current preview as it is.
   images holds each shape's ring photo as set in Admin → Site images. */
export function SplitScreenShapeHero({ images = {} }: { images?: Record<string, string> }) {
  const [active, setActive] = useState<DiamondShape>(DEFAULT_SHAPE);
  const photo = (shape: DiamondShape) => images[shape] || bundledPhoto(shape);
  const preview = (shape: DiamondShape) => { if (photo(shape)) setActive(shape); };

  return (
    <section className="ssh-section" aria-labelledby="ssh-h">
      <div className="ssh-shell">
        <div className="ssh-layout">

          {/* ── LEFT: ring preview ── */}
          <div className="ssh-showcase">
            <p className="ssh-eyebrow">FIND YOUR SILHOUETTE</p>
            <h2 id="ssh-h" className="ssh-heading">Find Your Diamond Shape</h2>
            <p className="ssh-subtitle">Every diamond shape has its own look. Explore our collection and find the one that feels right for you.</p>

            {/* Every shape's photo stays mounted and stacked; CSS shows the active one by opacity,
                so each is fetched before its first hover and nothing mounts on hover. */}
            <div className="ssh-frame">
              {SHAPES.filter((s) => photo(s)).map((s) => (
                <Image
                  key={s}
                  src={photo(s)}
                  unoptimized={imageNeedsUnoptimized(photo(s))}
                  alt=""
                  fill
                  sizes="(max-width: 767px) 220px, 260px"
                  loading={s === DEFAULT_SHAPE ? "eager" : "lazy"}
                  className={`ssh-ring${s === active ? " ssh-ring--active" : ""}${OFF_WHITE_PHOTOS.includes(s) && photo(s) === bundledPhoto(s) ? " ssh-ring--lift" : ""}`}
                />
              ))}
            </div>

            <p className="ssh-shape-label">{previewLabel(active)}</p>
          </div>

          {/* ── RIGHT: shape links ── */}
          <div className="ssh-picker">
            <ul className="ssh-grid">
              {SHAPES.map((s) => (
                <li key={s} className="ssh-grid-item">
                  <Link
                    href={`/collections/engagement?shape=${encodeURIComponent(s)}`}
                    className={`ssh-tile${s === active ? " ssh-tile--active" : ""}`}
                    onMouseEnter={() => preview(s)}
                    onFocus={() => preview(s)}
                  >
                    <span className="ssh-circle"><ShapeIcon shape={s} /></span>
                    <span className="ssh-shape-name">{s}</span>
                  </Link>
                </li>
              ))}
            </ul>

            <Link href="/collections/engagement" className="ssh-cta">
              Explore lab grown diamonds
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.5 7h9M7.5 3.5l3 3-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </Link>
          </div>

        </div>
      </div>
    </section>
  );
}
