"use client";

import Link from "next/link";
import { useState } from "react";
import type { Metal, Product } from "@/data/products";
import { formatAud, formatUsd } from "@/data/products";
import { productHref, productPrice } from "@/lib/product-options";
import { MetalSwatches } from "@/components/commerce/metal-swatches";
import { CjImage } from "./cj-image";
import { CjIcon, CjStars } from "./cj-icon";

export function CjProductCard({ product }: { product: Product }) {
  const [saved, setSaved] = useState(false);
  const [metal, setMetal] = useState<Metal>(product.metal);
  const price = productPrice(product, metal, product.carat);
  const href = productHref(product.slug, metal);
  const hoverImage = product.hoverImage || product.images?.find(item => !item.isPrimary)?.src;
  const showHover = Boolean(hoverImage && hoverImage !== product.image);
  return <article className={`product-card cj-product-card${showHover ? " has-hover" : ""}`}>
    <div className="product-image">
      <Link href={href} aria-label={`View ${product.name} in ${metal}`}>
        <CjImage className="product-image-primary" src={product.image} alt={product.imageAlt || product.name} sizes="(max-width: 719px) 100vw, (max-width: 1023px) 50vw, 33vw"/>
        {showHover ? <CjImage className="product-image-hover" src={hoverImage!} alt="" aria-hidden="true" sizes="(max-width: 719px) 100vw, (max-width: 1023px) 50vw, 33vw"/> : null}
        <span className="product-view">View</span>
      </Link>
      {product.tag ? <span className="product-tag">{product.tag}</span> : null}
      <button type="button" className={`wish-button${saved ? " saved" : ""}`} aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name}`} aria-pressed={saved} onClick={() => setSaved(current => !current)}><CjIcon name="heart" size={18} fill={saved ? "currentColor" : "none"}/></button>
    </div>
    <div className="product-info"><h3><Link href={href}>{product.name}</Link></h3><p className="product-spec" aria-live="polite">{product.carat} {product.setting}, {metal}</p><div className="price-pair"><span>From {formatAud(price)}</span><span>{formatUsd(Math.round(price * .65))}</span></div><MetalSwatches value={metal} onChange={setMetal} label={`Choose metal for ${product.name}`}/><span className="card-rating"><CjStars rating={product.rating}/><span>{product.rating} ({product.reviewCount})</span></span></div>
  </article>;
}
