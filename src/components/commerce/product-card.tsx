"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Metal, Product } from "@/data/products";
import { useCurrency } from "./currency-store";
import { cardMetalOptions, productHref, productPrice } from "@/lib/product-options";
import { MetalSwatches } from "./metal-swatches";

// Next resizes Unsplash placeholders and photos uploaded in the admin (/media/<id>). Any other address is served as it is.
const needsUnoptimizedImage = (src: string) => !src.startsWith("https://images.unsplash.com/") && !src.startsWith("/media/");

export function ProductCard({ product }: { product: Product }) {
  const { formatMoney } = useCurrency();
  const [saved, setSaved] = useState(false);
  const [metal, setMetal] = useState<Metal>(product.metal);
  const price = productPrice(product, metal, product.carat);
  const href = productHref(product.slug, metal);
  const hoverImage = product.hoverImage || product.images?.find((item) => !item.isPrimary)?.src;
  const showHover = Boolean(hoverImage && hoverImage !== product.image);
  // Sold out only when no metal of the piece can be bought. It takes the place of the New or Bestseller tag.
  const soldOut = product.metals.length > 0 && product.metals.every(choice => product.soldOutMetals?.includes(choice.name));

  return <article className={`product-card ${showHover ? "has-hover" : ""}`}>
    <div className="product-image">
      <Link href={href} aria-label={`View ${product.name} in ${metal}`}>
        <Image className="product-image-primary" src={product.image} alt={product.imageAlt} width={650} height={650} unoptimized={needsUnoptimizedImage(product.image)}/>
        {showHover ? <Image className="product-image-hover" src={hoverImage!} alt="" aria-hidden="true" width={650} height={650} unoptimized={needsUnoptimizedImage(hoverImage!)}/> : null}
      </Link>
      {soldOut ? <span className="product-tag product-tag-sold-out">Sold out</span> : product.tag && <span className="product-tag">{product.tag}</span>}
      <button type="button" className={`wish-button ${saved ? "saved" : ""}`} aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name}`} aria-pressed={saved} onClick={() => setSaved((value) => !value)}>{saved ? "♥" : "♡"}</button>
    </div>
    <div className="product-info">
      <h3><Link href={href}>{product.name}</Link></h3>
      <span className="card-rating"><span className="stars" aria-hidden="true">★<span className="stars-extra">★★★★</span></span> <span className="text-cullen-muted">{product.rating} ({product.reviewCount})</span></span>
      <div className="price-pair"><span>{formatMoney(price)}</span></div>
      <MetalSwatches options={cardMetalOptions(product.metals)} value={metal} onChange={setMetal} label={`Choose metal for ${product.name}`}/>
    </div>
  </article>;
}
