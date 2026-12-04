"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import type { Metal, Product, StorefrontProductImage } from "@/data/products";
import { ENGRAVING_MAX_LENGTH, engravingError, normalizeEngraving } from "@/lib/engraving";
import { RING_SIZES, type RingSize } from "@/lib/ring-sizes";
import { sanitizeLimitedRichText } from "@/lib/safe-rich-text";
import { useCart } from "./cart-store";
import { CraftTracker } from "./craft-tracker";
import { MetalSwatches } from "./metal-swatches";
import { ShareProduct } from "./share-product";
import { ShopPayButton, type ShopPayButtonProps } from "./shop-pay-button";
import { caratChoices, metalOption, metalOptions, productPrice, purityLabels, type MetalPurity } from "@/lib/product-options";
import { useCurrency } from "./currency-store";

const needsUnoptimizedImage = (src: string) => src.startsWith("data:") || src.startsWith("blob:") || !src.startsWith("https://images.unsplash.com/");

function RichProductCopy({ value }: { value: string }) {
  if (!value.trim()) return null;
  return <div className="product-rich-copy" dangerouslySetInnerHTML={{ __html: sanitizeLimitedRichText(value) }}/>
}

// shopPay is set by the page only when Shop Pay is fully set up (src/lib/shop-pay-server.ts).
export function ProductDetail({ product, initialMetal, shopPay }: { product: Product; initialMetal?: Metal; shopPay?: Pick<ShopPayButtonProps, "settings" | "openingRequest"> }) {
  const { addItem } = useCart();
  const { formatMoney } = useCurrency();
  const [metal, setMetal] = useState<Metal>(initialMetal && product.metals.some(choice => choice.name === initialMetal) ? initialMetal : product.metal);
  // The gold tone last chosen, kept while silver or platinum is selected.
  const [tone, setTone] = useState(() => metalOption(metal).tone ?? "Yellow");
  const [carat, setCarat] = useState(product.carat);
  const sizeSelectId = useId();
  // Rings have no ring size until the shopper picks one, so nobody orders a size they never chose.
  const isRing = product.jewelryType === "ring";
  const [ringSize, setRingSize] = useState<RingSize>();
  const [ringSizeMissing, setRingSizeMissing] = useState(false);
  const ringSizeLabelId = useId();
  const ringSizeGroup = useRef<HTMLDivElement>(null);
  // Free engraving, for rings only. The text goes to the bag only while the box is ticked.
  const [engrave, setEngrave] = useState(false);
  const [engraving, setEngraving] = useState("");
  const [engravingTried, setEngravingTried] = useState(false);
  const engravingId = useId();
  const engravingInput = useRef<HTMLInputElement>(null);
  const engravingProblem = isRing && engrave ? engravingError(engraving) : null;
  // A character that cannot be engraved shows at once, an empty box once the shopper tries to add the ring.
  const engravingMessage = engravingProblem && (engravingTried || normalizeEngraving(engraving)) ? engravingProblem : null;
  const [image, setImage] = useState(0);
  const [saved, setSaved] = useState(false);
  const [postcode, setPostcode] = useState("");

  const gallery = useMemo(() => {
    const source = (product.images ?? []).filter((item) => item.src.trim());
    const fallback: StorefrontProductImage = { src: product.image, alt: product.imageAlt, isPrimary: true };
    const primary = source.find((item) => item.isPrimary) ?? source[0] ?? fallback;
    const ordered = [primary, ...source.filter((item) => item !== primary)];
    if (product.hoverImage && !ordered.some((item) => item.src === product.hoverImage)) ordered.push({ src: product.hoverImage, alt: `Alternate view of ${product.name}` });
    return ordered.slice(0, 8);
  }, [product.hoverImage, product.image, product.imageAlt, product.images, product.name]);

  const activeImage = gallery[image] ?? gallery[0];
  const adjusted = productPrice(product, metal, carat);
  // Purity buttons, and tone swatches for gold, from the metals this product is offered in.
  const offered = metalOptions.filter(option => product.metals.some(choice => choice.name === option.name));
  const current = metalOption(metal);
  const purities = [...new Set(offered.map(option => option.purity))];
  const tones = offered.filter(option => option.tone && option.purity === current.purity);
  const chooseMetal = (name: Metal) => { setMetal(name); const chosen = metalOption(name).tone; if (chosen) setTone(chosen); };
  const choosePurity = (purity: MetalPurity) => { const same = offered.filter(option => option.purity === purity); chooseMetal((same.find(option => option.tone === tone) ?? same[0]).name); };

  function addToBag() {
    if (isRing && !ringSize) {
      setRingSizeMissing(true);
      ringSizeGroup.current?.querySelector("button")?.focus();
      return;
    }
    if (engravingProblem) {
      setEngravingTried(true);
      engravingInput.current?.focus();
      return;
    }
    addItem({ ...product, usdPrice: adjusted, metal, carat, ringSize, engraving: isRing && engrave ? normalizeEngraving(engraving) : undefined });
  }

  // Buy with Shop buys this piece as chosen, quantity one, and is off for the same two reasons addToBag stops.
  const shopPaySelection = useMemo(() => ({ slug: product.slug, metal, carat, ringSize, engraving: isRing && engrave ? normalizeEngraving(engraving) : undefined }), [product.slug, metal, carat, ringSize, isRing, engrave, engraving]);
  const shopPayBlocked = isRing && !ringSize ? "Choose a ring size to buy with Shop Pay." : engravingProblem ? `The engraving cannot be made yet: ${engravingProblem}` : null;

  return <>
    <main className="shell pdp-grid">
      <section className="pdp-gallery" aria-label={`${product.name} image gallery`}>
        <div className="pdp-primary">
          <Image src={activeImage.src} alt={activeImage.alt || product.imageAlt} width={900} height={900} priority unoptimized={needsUnoptimizedImage(activeImage.src)}/>
          {activeImage.src.includes("images.unsplash.com") ? <span className="placeholder-note">Placeholder asset</span> : null}
        </div>
        {gallery.length > 1 ? <div className="thumbs" aria-label="Choose product image">{gallery.map((item, index) => <button type="button" className={image === index ? "active" : ""} onClick={() => setImage(index)} key={`${item.src}-${index}`} aria-label={`View product image ${index + 1}`} aria-pressed={image === index}><Image src={item.src} alt="" width={130} height={130} unoptimized={needsUnoptimizedImage(item.src)}/></button>)}</div> : null}
      </section>
      <section className="pdp-info">
        <p className="eyebrow">The {product.collection} Collection</p>
        <h1>{product.name}</h1>
        <div className="pdp-price shimmer">from {formatMoney(adjusted)}</div>
        <p className="pdp-rating"><span className="stars">★★★★★</span> {product.rating} out of 5 · <a href="#reviews">{product.reviewCount} reviews</a></p>
        <div className="spec-quick"><span>Metal<strong>{current.tone ? `${current.purity} ${current.tone}` : current.purity}</strong></span><span>Carat<strong>{carat}</strong></span><span>Clarity<strong>{product.clarity}</strong></span><span>Colour<strong>{product.color || "E"}</strong></span><span>Shape<strong>{product.shape}</strong></span></div>
        <div className="variant-block"><span>Metal — <span aria-live="polite">{purityLabels[current.purity]}</span></span><div className="variant-choices" role="group" aria-label="Choose metal">{purities.map(purity => <button type="button" className={`variant-choice ${current.purity === purity ? "active" : ""}`} aria-pressed={current.purity === purity} onClick={() => choosePurity(purity)} key={purity}>{purityLabels[purity]}</button>)}</div></div>
        {tones.length ? <div className="variant-block"><span>Metal tone — <span aria-live="polite">{current.tone} Gold</span></span><MetalSwatches options={tones} value={metal} onChange={chooseMetal} label="Choose metal tone"/></div> : null}
        {product.diamondSizes ? <div className="variant-block"><label htmlFor={sizeSelectId}>Diamond size</label><select id={sizeSelectId} className="diamond-size-select" value={carat} onChange={event => setCarat(event.target.value)}>{product.diamondSizes.map(size => <option value={size.carat} key={size.carat}>{size.carat}</option>)}</select></div> : <div className="variant-block"><span>Diamond</span><div className="variant-choices">{caratChoices(product).map(option => <button type="button" className={`variant-choice ${carat === option ? "active" : ""}`} onClick={() => setCarat(option)} key={option}>{option} · {option === "2.00ct" ? "VVS1" : product.clarity}</button>)}</div></div>}
        {isRing ? <div className="variant-block" role="group" aria-labelledby={ringSizeLabelId} ref={ringSizeGroup}><div className="variant-heading"><span id={ringSizeLabelId}>Ring size (India){ringSize ? ` — ${ringSize}` : null}</span><Link href="/ring-sizing">Size guide</Link></div><div className="variant-choices ring-size-choices">{RING_SIZES.map(size => <button type="button" className={`variant-choice ${ringSize === size ? "active" : ""}`} aria-pressed={ringSize === size} onClick={() => { setRingSize(size); setRingSizeMissing(false); }} key={size}>{size}</button>)}</div>{ringSizeMissing ? <p className="ring-size-message" role="alert">Choose a ring size to add this ring to your bag.</p> : null}</div> : null}
        {isRing ? <div className="engraving-option"><label className="engraving-toggle"><input type="checkbox" checked={engrave} onChange={event => { setEngrave(event.target.checked); setEngravingTried(false); }}/>Add engraving (free)</label>{engrave ? <div className="engraving-field"><label className="sr-only" htmlFor={engravingId}>Engraving message</label><input id={engravingId} ref={engravingInput} type="text" value={engraving} maxLength={ENGRAVING_MAX_LENGTH} onChange={event => setEngraving(event.target.value)} placeholder="Enter your engraving message" autoComplete="off" spellCheck={false} aria-invalid={Boolean(engravingMessage)} aria-describedby={engravingMessage ? `${engravingId}-count ${engravingId}-message` : `${engravingId}-count`}/><div className="engraving-meta">{engravingMessage ? <p className="engraving-message" id={`${engravingId}-message`} role="alert">{engravingMessage}</p> : null}<span className="engraving-count" id={`${engravingId}-count`}>{engraving.length} / {ENGRAVING_MAX_LENGTH}</span></div></div> : null}</div> : null}
        <div className="pdp-buttons"><button type="button" className="button" onClick={addToBag}>Add to cart</button><button type="button" className={`heart-large ${saved ? "saved" : ""}`} aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name} for later`} aria-pressed={saved} onClick={() => setSaved((value) => !value)}>{saved ? "♥" : "♡"}</button></div>{shopPay ? <ShopPayButton settings={shopPay.settings} openingRequest={shopPay.openingRequest} selection={shopPaySelection} blockedReason={shopPayBlocked}/> : null}<ShareProduct slug={product.slug} name={product.name} image={gallery[0]?.src}/>        <div className="delivery-estimator"><strong>Delivery estimator</strong><input className="postcode" value={postcode} onChange={event => setPostcode(event.target.value)} placeholder="Enter postcode"/><p>{postcode ? "Express: arrives Jan 12 · Standard: Jan 25" : "Enter a postcode for estimated delivery"}</p></div>
        <div className="detail-accordions">
          <details open><summary>Product Description</summary><RichProductCopy value={product.description}/></details>
          <details><summary>Product Specifications</summary><div className="details-table"><span>Setting</span><b>{product.setting}</b><span>Diamond</span><b>{carat} {product.shape}</b><span>Clarity / colour</span><b>{product.clarity} / {product.color || "E"}</b><span>Metal</span><b>{metal}</b></div></details>
          {product.details?.trim() ? <details><summary>Care & provenance</summary><RichProductCopy value={product.details}/></details> : null}
          <details><summary>Certification</summary><p>IGI certificate no. {product.igeCertNo || "pending"} is included with your order. Download becomes available after purchase.</p></details>
          <details><summary>Shipping & Returns</summary><p>Insured delivery is complimentary. You have ten days from arrival to begin a return on unworn ready-to-ship pieces.</p></details>
          <details><summary>Our promise</summary><p>Your ring includes our lifetime manufacturing warranty and ongoing care from our client team.</p></details>
        </div>
        <CraftTracker current={1}/>
      </section>
    </main>
  </>;
}
