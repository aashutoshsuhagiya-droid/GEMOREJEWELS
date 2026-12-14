"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useId, useMemo, useRef, useState } from "react";
import type { Metal, Product, StorefrontProductImage } from "@/data/products";
import { ENGRAVING_MAX_LENGTH, engravingError, normalizeEngraving } from "@/lib/engraving";
import { RING_SIZES, type RingSize } from "@/lib/ring-sizes";
import { sanitizeLimitedRichText } from "@/lib/safe-rich-text";
import { useCart } from "./cart-store";
import { MetalSwatches } from "./metal-swatches";
import { OptionSelect } from "./option-select";
import { ShareProduct } from "./share-product";
import { ShopPayButton, type ShopPayButtonProps } from "./shop-pay-button";
import { caratChoices, cartLineKey, metalOption, metalOptions, productPrice, purityLabels, type MetalPurity } from "@/lib/product-options";
import { useCurrency } from "./currency-store";

// Next resizes Unsplash placeholders and photos uploaded in the admin (/media/<id>). Any other address is served as it is.
const needsUnoptimizedImage = (src: string) => !src.startsWith("https://images.unsplash.com/") && !src.startsWith("/media/");

// The "shop" word on the Buy with Shop button. It takes the button's text colour.
function ShopWordmark() {
  return <svg className="pdp-shop-logo" xmlns="http://www.w3.org/2000/svg" width="51" height="20" viewBox="0 -2 206 81" focusable="false" aria-hidden="true"><path fill="currentColor" d="M29.514 35.18c-7.934-1.697-11.469-2.36-11.469-5.374 0-2.834 2.392-4.246 7.176-4.246 4.207 0 7.283 1.813 9.546 5.363.171.274.524.369.812.222l8.927-4.447a.616.616 0 0 0 .256-.864c-3.705-6.332-10.55-9.798-19.562-9.798-11.843 0-19.2 5.752-19.2 14.898 0 9.714 8.96 12.169 16.904 13.865 7.944 1.697 11.49 2.36 11.49 5.373 0 3.014-2.584 4.436-7.742 4.436-4.763 0-8.297-2.15-10.433-6.321a.63.63 0 0 0-.843-.274L6.47 52.364a.623.623 0 0 0-.278.843c3.535 7.006 10.785 10.947 20.47 10.947 12.334 0 19.787-5.658 19.787-15.088s-9.001-12.169-16.935-13.865v-.021ZM77.353 16.036c-5.062 0-9.536 1.77-12.75 4.92-.203.19-.534.053-.534-.221V.622a.62.62 0 0 0-.63-.622h-11.17a.62.62 0 0 0-.63.622v62.426a.62.62 0 0 0 .63.621h11.17a.62.62 0 0 0 .63-.621V35.664c0-5.289 4.11-9.345 9.653-9.345 5.542 0 9.557 3.972 9.557 9.345v27.384a.62.62 0 0 0 .63.621h11.17a.62.62 0 0 0 .63-.621V35.664c0-11.505-7.646-19.618-18.356-19.618v-.01ZM118.389 14.255c-6.065 0-11.767 1.823-15.847 4.467a.618.618 0 0 0-.202.833l4.922 8.292c.182.295.566.4.865.22a19.82 19.82 0 0 1 10.262-2.78c9.749 0 16.914 6.785 16.914 15.75 0 7.64-5.734 13.297-13.006 13.297-5.926 0-10.037-3.403-10.037-8.207 0-2.75 1.185-5.005 4.271-6.596a.607.607 0 0 0 .246-.864l-4.645-7.754a.632.632 0 0 0-.759-.264c-6.225 2.276-10.593 7.755-10.593 15.109 0 11.126 8.981 19.428 21.507 19.428 14.629 0 25.147-9.998 25.147-24.338 0-15.372-12.237-26.603-29.066-26.603l.021.01ZM180.098 15.951c-5.649 0-10.689 2.055-14.373 5.68a.313.313 0 0 1-.534-.222v-4.362a.62.62 0 0 0-.63-.621H153.68a.62.62 0 0 0-.63.621v62.331a.62.62 0 0 0 .63.622h11.169a.62.62 0 0 0 .631-.622v-20.44c0-.274.331-.41.533-.231 3.674 3.371 8.532 5.342 14.096 5.342 13.102 0 23.321-10.463 23.321-24.054 0-13.592-10.23-24.054-23.321-24.054l-.011.01Zm-2.103 37.54c-7.454 0-13.103-5.847-13.103-13.58 0-7.734 5.638-13.582 13.103-13.582 7.464 0 13.091 5.753 13.091 13.581 0 7.829-5.553 13.581-13.102 13.581h.011Z"/></svg>;
}

function RichProductCopy({ value }: { value: string }) {
  if (!value.trim()) return null;
  return <div className="product-rich-copy" dangerouslySetInnerHTML={{ __html: sanitizeLimitedRichText(value) }}/>
}

// detailRows: the product's entries of Admin → Metaobjects shown on product pages (src/lib/metaobjects.ts), listed
// under the specifications after the metal. shopPay is set by the page only when Shop Pay is fully set up
// (src/lib/shop-pay-server.ts); its button then takes the place of the stand-in Buy with Shop button.
export function ProductDetail({ product, initialMetal, detailRows = [], shopPay }: { product: Product; initialMetal?: Metal; detailRows?: Array<{ label: string; values: string[] }>; shopPay?: Pick<ShopPayButtonProps, "settings" | "openingRequest"> }) {
  const { addItem, items, setOpen } = useCart();
  const router = useRouter();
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
  // A metal with no stock cannot be bought, unless the piece is made to order. It can still be chosen, so its price shows.
  const soldOutMetals = product.soldOutMetals ?? [];
  const soldOut = soldOutMetals.includes(metal);
  const otherMetalAvailable = offered.some(option => !soldOutMetals.includes(option.name));
  const puritySoldOut = (purity: MetalPurity) => offered.filter(option => option.purity === purity).every(option => soldOutMetals.includes(option.name));

  function addToBag() {
    if (soldOut) return;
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

  // Buy with Shop goes straight to checkout with this piece in the bag. Like Add to cart it stops at a ring with no
  // size or an engraving that cannot be made (addToBag points at what is missing), and a piece that is already in
  // the bag is not added a second time.
  function buyNow() {
    if (soldOut) return;
    const ready = !(isRing && !ringSize) && !engravingProblem;
    const inBag = items.some(item => item.key === cartLineKey({ slug: product.slug, metal, carat, ringSize, engraving: isRing && engrave ? normalizeEngraving(engraving) : undefined }));
    if (!ready || !inBag) addToBag();
    if (!ready) return;
    setOpen(false);
    router.push("/checkout");
  }

  // Buy with Shop buys this piece as chosen, quantity one, and is off for the same two reasons addToBag stops.
  const shopPaySelection = useMemo(() => ({ slug: product.slug, metal, carat, ringSize, engraving: isRing && engrave ? normalizeEngraving(engraving) : undefined }), [product.slug, metal, carat, ringSize, isRing, engrave, engraving]);
  const shopPayBlocked = isRing && !ringSize ? "Choose a ring size to buy with Shop Pay." : engravingProblem ? `The engraving cannot be made yet: ${engravingProblem}` : null;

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
        <div className="variant-block"><span>Metal — <span aria-live="polite">{purityLabels[current.purity]}</span></span><div className="variant-choices" role="group" aria-label="Choose metal">{purities.map(purity => <button type="button" className={`variant-choice ${current.purity === purity ? "active" : ""}${puritySoldOut(purity) ? " sold-out" : ""}`} aria-pressed={current.purity === purity} onClick={() => choosePurity(purity)} key={purity}><span className="variant-choice-name">{purityLabels[purity]}</span>{puritySoldOut(purity) ? <span className="sr-only">, sold out</span> : null}</button>)}</div></div>
        {tones.length ? <div className="variant-block"><span>Metal tone — <span aria-live="polite">{current.tone} Gold</span></span><MetalSwatches options={tones} value={metal} onChange={chooseMetal} label="Choose metal tone" soldOut={soldOutMetals}/></div> : null}
        <div className="variant-block"><span id={caratLabelId}>{product.diamondSizes ? "Diamond size" : "Diamond"}</span><OptionSelect labelledBy={caratLabelId} value={carat} onChange={setCarat} options={caratChoices(product).map(option => ({ value: option, label: product.diamondSizes ? option : `${option} · ${option === "2.00ct" ? "VVS1" : product.clarity}` }))}/></div>
        {isRing ? <div className="variant-block" ref={ringSizeGroup}><div className="variant-heading"><span id={ringSizeLabelId}>Ring size (US)</span><Link href="/ring-sizing">Size guide</Link></div><OptionSelect labelledBy={ringSizeLabelId} placeholder="Select" value={ringSize} onChange={size => { setRingSize(size); setRingSizeMissing(false); }} options={RING_SIZES.map(size => ({ value: size, label: size }))} invalid={ringSizeMissing} describedBy={ringSizeMissing ? `${ringSizeLabelId}-message` : undefined}/>{ringSizeMissing ? <p className="ring-size-message" id={`${ringSizeLabelId}-message`} role="alert">Choose a ring size to add this ring to your bag.</p> : null}</div> : null}
        {isRing ? <div className="engraving-option"><label className="engraving-toggle"><input type="checkbox" checked={engrave} onChange={event => { setEngrave(event.target.checked); setEngravingTried(false); }}/>Add engraving (free)</label>{engrave ? <div className="engraving-field"><label className="sr-only" htmlFor={engravingId}>Engraving message</label><input id={engravingId} ref={engravingInput} type="text" value={engraving} maxLength={ENGRAVING_MAX_LENGTH} onChange={event => setEngraving(event.target.value)} placeholder="Enter your engraving message" autoComplete="off" spellCheck={false} aria-invalid={Boolean(engravingMessage)} aria-describedby={engravingMessage ? `${engravingId}-count ${engravingId}-message` : `${engravingId}-count`}/><div className="engraving-meta">{engravingMessage ? <p className="engraving-message" id={`${engravingId}-message`} role="alert">{engravingMessage}</p> : null}<span className="engraving-count" id={`${engravingId}-count`}>{engraving.length} / {ENGRAVING_MAX_LENGTH}</span></div></div> : null}</div> : null}
        <div className="pdp-buttons"><button type="button" className="button pdp-add" disabled={soldOut} onClick={addToBag}>{soldOut ? "Sold out" : "Add to cart"}</button>{soldOut && otherMetalAvailable ? <p className="pdp-sold-out-note" role="status">Sold out in {metal}. Choose another metal.</p> : null}<button type="button" className={`pdp-wishlist ${saved ? "saved" : ""}`} aria-pressed={saved} onClick={() => setSaved((value) => !value)}><svg viewBox="0 0 24 24" width="20" height="20" focusable="false" aria-hidden="true"><path d="M12 20.4s-7.6-4.7-7.6-10.3a4.4 4.4 0 0 1 7.6-3 4.4 4.4 0 0 1 7.6 3c0 5.6-7.6 10.3-7.6 10.3Z"/></svg>{saved ? "Added to Wishlist" : "Add to Wishlist"}</button>{soldOut || shopPay ? null : <button type="button" className="pdp-shop" aria-label="Buy with Shop" onClick={buyNow}><span>Buy with</span><ShopWordmark/></button>}</div>{shopPay && !soldOut ? <ShopPayButton settings={shopPay.settings} openingRequest={shopPay.openingRequest} selection={shopPaySelection} blockedReason={shopPayBlocked}/> : null}<ShareProduct slug={product.slug} name={product.name} image={gallery[0]?.src}/>        <div className="delivery-estimator"><strong>Delivery estimator</strong><input className="postcode" value={postcode} onChange={event => setPostcode(event.target.value)} placeholder="Enter postcode"/><p>{postcode ? "Express: arrives Jan 12 · Standard: Jan 25" : "Enter a postcode for estimated delivery"}</p></div>
        <div className="detail-accordions">
          <details open><summary>Product Description</summary><RichProductCopy value={product.description}/></details>
          <details><summary>Product Specifications</summary><div className="details-table"><span>Setting</span><b>{product.setting}</b><span>Diamond</span><b>{carat} {product.shape}</b><span>Clarity / colour</span><b>{product.clarity} / {product.color || "E"}</b><span>Metal</span><b>{metal}</b>{detailRows.map(row => <Fragment key={row.label}><span>{row.label}</span><b>{row.values.join(", ")}</b></Fragment>)}</div></details>
          {product.details?.trim() ? <details><summary>Care & provenance</summary><RichProductCopy value={product.details}/></details> : null}
          <details><summary>Certification</summary><p>IGI certificate no. {product.igeCertNo || "pending"} is included with your order. Download becomes available after purchase.</p></details>
          <details><summary>Shipping & Returns</summary><p>Insured delivery is complimentary. You have ten days from arrival to begin a return on unworn ready-to-ship pieces.</p></details>
          <details><summary>Our promise</summary><p>Your ring includes our lifetime manufacturing warranty and ongoing care from our client team.</p></details>
        </div>
      </section>
    </main>
  </>;
}
