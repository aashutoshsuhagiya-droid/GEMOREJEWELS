"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import { bundledDemoImages } from "./media";

/** Keep uploaded/data images compatible with the existing admin media contract. */
export function CjImage({ src, alt, priority, sizes = "(max-width: 719px) 100vw, 50vw", className = "", ...props }: ImageProps) {
  const [failedSource, setFailedSource] = useState<ImageProps["src"]>();
  const effectiveSource = !src || failedSource === src ? "/images/jewellery-fallback.svg" : typeof src === "string" ? bundledDemoImages[src] || src : src;
  const unoptimized = typeof effectiveSource === "string" && !effectiveSource.startsWith("/") && !effectiveSource.startsWith("https://images.unsplash.com/");
  return <Image {...props} src={effectiveSource} alt={alt} fill={props.width ? undefined : true} className={`cj-image ${className}`} sizes={sizes} priority={priority} loading={priority ? undefined : "lazy"} unoptimized={unoptimized} onError={() => setFailedSource(src)}/>;
}
