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
import { OptionSelect } from "./option-select";
import { ShareProduct } from "./share-product";
import { caratChoices, metalOption, metalOptions, productPrice, purityLabels, type MetalPurity } from "@/lib/product-options";
import { useCurrency } from "./currency-store";

// Next resizes Unsplash placeholders and photos uploaded in the admin (/media/<id>). Any other address is served as it is.
const needsUnoptimizedImage = (src: string) => !src.startsWith("https://images.unsplash.com/") && !src.startsWith("/media/");

function RichProductCopy({ value }: { value: string }) {
  if (!value.trim()) return null;
  return <div className="product-rich-copy" dangerouslySetInnerHTML={{ __html: sanitizeLimitedRichText(value) }}/>
}

export function ProductDetail({ product, initialMetal }: { product: Product; initialMetal?: Metal }) {
  const { addItem } = useCart();
  const { formatMoney } = useCurrency();
  const [metal, setMetal] = useState<Metal>(initialMetal && product.metals.some(choice => choice.name === initialMetal) ? initialMetal : product.metal);
  // The gold tone last chosen, kept while silver or platinum is selected.
  const [tone, setTone] = useState(() => metalOption(metal).tone ?? "Yellow");
  const [carat, setCarat] = useState(product.carat);
  const caratLabelId = useId();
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
  // The product video is the last thumbnail. Its <video> is in the page only while that thumbnail is chosen, so
  // nothing of it is downloaded before. A video that cannot be played takes its thumbnail away for this page view.
  const [videoChosen, setVideoChosen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const video = product.video && !videoFailed ? product.video : undefined;
  const chooseImage = (index: number) => { setImage(index); setVideoChosen(false); };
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

  return <>
    <main className="shell pdp-grid">
      <section className="pdp-gallery" aria-label={`${product.name} image gallery`}>
        <div className="pdp-primary">
          {videoChosen && video ? <video key={video.src} src={video.src} poster={gallery[0]?.src} controls playsInline muted loop autoPlay preload="metadata" aria-label={`Video of ${product.name}`} onError={() => { setVideoFailed(true); setVideoChosen(false); setImage(0); }}/> : <><Image src={activeImage.src} alt={activeImage.alt || product.imageAlt} width={900} height={900} priority unoptimized={needsUnoptimizedImage(activeImage.src)}/>{activeImage.src.includes("images.unsplash.com") ? <span className="placeholder-note">Placeholder asset</span> : null}</>}
        </div>
        {gallery.length + (video ? 1 : 0) > 1 ? <div className="thumbs" aria-label="Choose product image">{gallery.map((item, index) => <button type="button" className={!videoChosen && image === index ? "active" : ""} onClick={() => chooseImage(index)} key={`${item.src}-${index}`} aria-label={`View product image ${index + 1}`} aria-pressed={!videoChosen && image === index}><Image src={item.src} alt="" width={130} height={130} unoptimized={needsUnoptimizedImage(item.src)}/></button>)}{video && gallery[0] ? <button type="button" className={`thumb-video${videoChosen ? " active" : ""}`} onClick={() => setVideoChosen(true)} aria-label="Play product video" aria-pressed={videoChosen}><Image src={gallery[0].src} alt="" width={130} height={130} unoptimized={needsUnoptimizedImage(gallery[0].src)}/><span className="thumb-play" aria-hidden="true">▶</span></button> : null}</div> : null}
      </section>
      <section className="pdp-info">
        <p className="eyebrow">The {product.collection} Collection</p>
        <h1>{product.name}</h1>
        <div className="pdp-price shimmer">from {formatMoney(adjusted)}</div>
        <p className="pdp-rating"><span className="stars">★★★★★</span> {product.rating} out of 5 · <a href="#reviews">{product.reviewCount} reviews</a></p>
        <div className="spec-quick"><span>Metal<strong>{current.tone ? `${current.purity} ${current.tone}` : current.purity}</strong></span><span>Carat<strong>{carat}</strong></span><span>Clarity<strong>{product.clarity}</strong></span><span>Colour<strong>{product.color || "E"}</strong></span><span>Shape<strong>{product.shape}</strong></span></div>
        <div className="variant-block"><span>Metal — <span aria-live="polite">{purityLabels[current.purity]}</span></span><div className="variant-choices" role="group" aria-label="Choose metal">{purities.map(purity => <button type="button" className={`variant-choice ${current.purity === purity ? "active" : ""}`} aria-pressed={current.purity === purity} onClick={() => choosePurity(purity)} key={purity}>{purityLabels[purity]}</button>)}</div></div>
        {tones.length ? <div className="variant-block"><span>Metal tone — <span aria-live="polite">{current.tone} Gold</span></span><MetalSwatches options={tones} value={metal} onChange={chooseMetal} label="Choose metal tone"/></div> : null}
        <div className="variant-block"><span id={caratLabelId}>{product.diamondSizes ? "Diamond size" : "Diamond"}</span><OptionSelect labelledBy={caratLabelId} value={carat} onChange={setCarat} options={caratChoices(product).map(option => ({ value: option, label: product.diamondSizes ? option : `${option} · ${option === "2.00ct" ? "VVS1" : product.clarity}` }))}/></div>
        {isRing ? <div className="variant-block" ref={ringSizeGroup}><div className="variant-heading"><span id={ringSizeLabelId}>Ring size (India)</span><Link href="/ring-sizing">Size guide</Link></div><OptionSelect labelledBy={ringSizeLabelId} placeholder="Select" value={ringSize} onChange={size => { setRingSize(size); setRingSizeMissing(false); }} options={RING_SIZES.map(size => ({ value: size, label: size }))} invalid={ringSizeMissing} describedBy={ringSizeMissing ? `${ringSizeLabelId}-message` : undefined}/>{ringSizeMissing ? <p className="ring-size-message" id={`${ringSizeLabelId}-message`} role="alert">Choose a ring size to add this ring to your bag.</p> : null}</div> : null}
        {isRing ? <div className="engraving-option"><label className="engraving-toggle"><input type="checkbox" checked={engrave} onChange={event => { setEngrave(event.target.checked); setEngravingTried(false); }}/>Add engraving (free)</label>{engrave ? <div className="engraving-field"><label className="sr-only" htmlFor={engravingId}>Engraving message</label><input id={engravingId} ref={engravingInput} type="text" value={engraving} maxLength={ENGRAVING_MAX_LENGTH} onChange={event => setEngraving(event.target.value)} placeholder="Enter your engraving message" autoComplete="off" spellCheck={false} aria-invalid={Boolean(engravingMessage)} aria-describedby={engravingMessage ? `${engravingId}-count ${engravingId}-message` : `${engravingId}-count`}/><div className="engraving-meta">{engravingMessage ? <p className="engraving-message" id={`${engravingId}-message`} role="alert">{engravingMessage}</p> : null}<span className="engraving-count" id={`${engravingId}-count`}>{engraving.length} / {ENGRAVING_MAX_LENGTH}</span></div></div> : null}</div> : null}
        <div className="pdp-buttons"><button type="button" className="button" onClick={addToBag}>Add to cart</button><button type="button" className={`heart-large ${saved ? "saved" : ""}`} aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name} for later`} aria-pressed={saved} onClick={() => setSaved((value) => !value)}>{saved ? "♥" : "♡"}</button></div><ShareProduct slug={product.slug} name={product.name} image={gallery[0]?.src}/>        <div className="delivery-estimator"><strong>Delivery estimator</strong><input className="postcode" value={postcode} onChange={event => setPostcode(event.target.value)} placeholder="Enter postcode"/><p>{postcode ? "Express: arrives Jan 12 · Standard: Jan 25" : "Enter a postcode for estimated delivery"}</p></div>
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
