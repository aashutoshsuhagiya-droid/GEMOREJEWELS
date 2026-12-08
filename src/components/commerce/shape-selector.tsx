"use client";

import Image from "next/image";
import { useState } from "react";
import { diamondShapes, type DiamondShape } from "@/lib/product-options";
import { imageNeedsUnoptimized } from "@/lib/site-images";

// A picture per shape, set in Admin → Site images ("Shape filter tiles"). A shape that is not in it shows its line icon.
export type ShapeTileImages = Partial<Record<DiamondShape, string>>;

export function ShapeIcon({ shape }: { shape: DiamondShape }) {
  const outlines: Partial<Record<DiamondShape, string>> = {
    Emerald: "M11 3h10l5 5v16l-5 5H11l-5-5V8Z M12 7h8l2 3v12l-2 3h-8l-2-3V10Z M6 8l4 2m16-2-4 2M6 24l4-2m16 2-4-2",
    Pear: "M16 3C13 9 5 15 5 21a11 9 0 0 0 22 0C27 15 19 9 16 3Z M16 8 10 21l6 5 6-5Z",
    Cushion: "M9 4Q4 4 4 9v14q0 5 5 5h14q5 0 5-5V9q0-5-5-5Z M11 9h10l3 7-3 7H11l-3-7Z",
    Marquise: "M16 2C2 12 2 20 16 30 30 20 30 12 16 2Z M16 7l-6 9 6 9 6-9Z",
    Radiant: "M10 3h12l5 5v16l-5 5H10l-5-5V8Z M10 3l6 8 6-8M5 8l11 3 11-3M5 24l11-3 11 3M10 29l6-8 6 8M16 11l-7 5 7 5 7-5Z",
    Princess: "M4 4h24v24H4Z M4 4l12 7L28 4l-7 12 7 12-12-7-12 7 7-12Z M16 11l5 5-5 5-5-5Z",
    Asscher: "M11 3h10l8 8v10l-8 8H11l-8-8V11Z M12 8h8l4 4v8l-4 4h-8l-4-4v-8Z M3 11l5 1m13-9-1 5m9 13-5-1M11 29l1-5",
    Heart: "M16 28.5C9.5 23 3 18 3 11a6.5 6.5 0 0 1 13 0 6.5 6.5 0 0 1 13 0c0 7-6.5 12-13 17.5Z M16 15l-6-2 6 9.5 6-9.5Z M16 11v4m-6-2-6.5 1.5M22 13l6.5 1.5M16 22.5v6",
  };
  return <svg viewBox="0 0 32 32" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {shape === "Round" ? <><circle cx="16" cy="16" r="13"/><path d="m16 3 9 4 4 9-4 9-9 4-9-4-4-9 4-9Z M16 8l8 8-8 8-8-8Z M16 3v5m13 8h-5m-8 13v-5M3 16h5"/></> : shape === "Oval" ? <><ellipse cx="16" cy="16" rx="10" ry="14"/><path d="m16 6 6 10-6 10-6-10Z M16 2v4m10 10h-4m-6 14v-4M6 16h4"/></> : <path d={outlines[shape]}/>}
  </svg>;
}

// The picture is decorative: the button's name is the shape written under it. If the file does not load, the button
// goes back to its line icon, so it is never left with a broken image.
function ShapeTilePicture({ shape, image }: { shape: DiamondShape; image: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <ShapeIcon shape={shape}/>;
  return <Image
    className="shape-card-image" src={image} alt="" width={56} height={56} loading="eager" unoptimized={imageNeedsUnoptimized(image)}
    onError={() => setBroken(true)}
    // A file that failed before the page became interactive fires no error event here, so look at the element too.
    ref={element => { if (element?.complete && element.naturalWidth === 0) setBroken(true); }}
  />;
}

export function ShapeSelector({ selected, onSelect, images = {} }: { selected?: DiamondShape; onSelect: (shape: DiamondShape) => void; images?: ShapeTileImages }) {
  // With a picture on any button, every button keeps the picture's height, so icons and pictures line up in one row.
  const hasPictures = diamondShapes.some(shape => images[shape]);
  return <div className={`shape-grid${hasPictures ? " shape-grid--pictures" : ""}`} role="group" aria-label="Shop by diamond shape">
    {diamondShapes.map(shape => {
      const image = images[shape];
      return <button type="button" className={`shape-card${selected === shape ? " active" : ""}`} aria-pressed={selected === shape} onClick={() => onSelect(shape)} key={shape}>{image ? <ShapeTilePicture shape={shape} image={image} key={image}/> : <ShapeIcon shape={shape}/>}<span>{shape}</span></button>;
    })}
  </div>;
}
