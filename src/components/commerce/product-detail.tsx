"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Metal, Product, StorefrontProductImage } from "@/data/products";
import { formatAud, formatUsd } from "@/data/products";
import { sanitizeLimitedRichText } from "@/lib/safe-rich-text";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { useCart } from "./cart-store";
import { CraftTracker } from "./craft-tracker";
import { MetalSwatches } from "./metal-swatches";
import { ShapeIcon } from "./shape-selector";
import { productHref, productPrice } from "@/lib/product-options";
import { CjImage } from "@/components/cj/cj-image";
import { CjButton } from "@/components/cj/cj-button";
import { CjIcon, CjStars } from "@/components/cj/cj-icon";
import { CjAccordion } from "@/components/cj/cj-accordion";

function RichProductCopy({ value }: { value: string }) {
  if (!value.trim()) return null;
  return <div className="product-rich-copy" dangerouslySetInnerHTML={{ __html: sanitizeLimitedRichText(value) }}/>;
}

export function ProductDetail({ product, initialMetal, shapeChoices = [], deliveryWindow = "Your delivery estimate will be confirmed with your design." }: { product: Product; initialMetal?: Metal; shapeChoices?: { shape: string; slug: string }[]; deliveryWindow?: string }) {
  const { addItem } = useCart();
  const [metal, setMetal] = useState<Metal>(initialMetal ?? product.metal);
  const [carat, setCarat] = useState(product.carat);
  const [setting, setSetting] = useState(product.setting);
  const [image, setImage] = useState(0);
  const [saved, setSaved] = useState(false);
  const [arOpen, setArOpen] = useState(false);
  const arPanelRef = useRef<HTMLDivElement>(null);
  const [postcode, setPostcode] = useState("");
  const [ar, setAr] = useState({ enabled: true, note: "AR try-on is coming to the GEMOIREJEWELSLLP app." });
  useDialogFocus(arPanelRef, () => setArOpen(false), arOpen);
  useEffect(() => {
    let active = true;
    fetch("/api/storefront/settings").then(response => response.ok ? response.json() : null).then(data => { if (active && data) setAr({ enabled: Boolean(data.arEnabled), note: String(data.arNote || "AR try-on is coming to the GEMOIREJEWELSLLP app.") }); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const gallery = useMemo(() => {
    const source = (product.images ?? []).filter(item => item.src.trim());
    const fallback: StorefrontProductImage = { src: product.image, alt: product.imageAlt, isPrimary: true };
    const primary = source.find(item => item.isPrimary) ?? source[0] ?? fallback;
    const ordered = [primary, ...source.filter(item => item !== primary)];
    if (product.hoverImage && !ordered.some(item => item.src === product.hoverImage)) ordered.push({ src: product.hoverImage, alt: `Alternate view of ${product.name}` });
    return ordered.slice(0, 8);
  }, [product.hoverImage, product.image, product.imageAlt, product.images, product.name]);
  const activeImage = gallery[image] ?? gallery[0];
  const adjusted = productPrice(product, metal, carat);
  const shapes = [{ shape: product.shape, slug: product.slug }, ...shapeChoices.filter(item => item.shape !== product.shape)];

  return <>
    <main className="shell pdp-grid">
      <section className={`pdp-gallery${gallery.length === 1 ? " pdp-gallery--single" : ""}`} aria-label={`${product.name} image gallery`}>
        <div className="pdp-primary"><CjImage src={activeImage.src} alt={activeImage.alt || product.imageAlt} sizes="(max-width: 719px) 100vw, 50vw" priority/></div>
        {gallery.length > 1 ? <div className="thumbs" role="group" aria-label="Choose product image">{gallery.map((item, index) => <button type="button" className={image === index ? "active" : ""} onClick={() => setImage(index)} key={`${item.src}-${index}`} aria-label={`View product image ${index + 1}`} aria-pressed={image === index}><span><CjImage src={item.src} alt="" sizes="64px"/></span></button>)}</div> : null}
      </section>
      <section className="pdp-info">
        <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / <Link href={`/collections/${product.category}`}>{product.category === "engagement" ? "Engagement Rings" : product.category === "wedding" ? "Wedding Rings" : "Fine Jewelry"}</Link> / {product.name}</nav>
        <h1>{product.name}</h1>
        <div className="pdp-price">From {formatAud(adjusted)}<span>{formatUsd(Math.round(adjusted * .65))}</span><span>{formatAud(Math.round(adjusted / 12))}/mo over 12 months · price guide</span></div>
        <div className="pdp-rating"><CjStars rating={product.rating}/><span>{product.rating} out of 5</span><a href="#reviews">{product.reviewCount} reviews</a></div>
        <div className="variant-block" id="configure-ring"><span>Metal — <span aria-live="polite">{metal}</span></span><MetalSwatches value={metal} onChange={setMetal} label="Choose precious metal"/></div>
        <div className="variant-block"><span>Diamond shape — {product.shape}</span><div className="shape-grid" aria-label="Available diamond shapes">{shapes.map(choice => choice.slug === product.slug ? <span className="shape-card active" aria-current="true" key={choice.shape}><ShapeIcon shape={choice.shape}/><span>{choice.shape}</span></span> : <Link className="shape-card" href={productHref(choice.slug, metal)} key={choice.shape} aria-label={`Explore this setting with a ${choice.shape.toLowerCase()} diamond`}><ShapeIcon shape={choice.shape}/><span>{choice.shape}</span></Link>)}</div></div>
        <div className="variant-block"><span>Carat weight</span><div className="variant-choices" role="group" aria-label="Choose carat weight">{[...new Set([product.carat, "1.50ct", "2.00ct"])].map(option => <button type="button" className={`variant-choice ${carat === option ? "active" : ""}`} onClick={() => setCarat(option)} aria-pressed={carat === option} key={option}>{option}</button>)}</div></div>
        <div className="variant-block"><span>Setting</span><div className="variant-choices" role="group" aria-label="Choose setting">{[...new Set([product.setting, "Solitaire", "Bezel"])].map(option => <button type="button" className={`variant-choice ${setting === option ? "active" : ""}`} onClick={() => setSetting(option)} aria-pressed={setting === option} key={option}>{option}</button>)}</div></div>
        <dl className="pdp-specs"><div><dt>IGI certificate</dt><dd>{product.igeCertNo || "Available with your order"}</dd></div><div><dt>Clarity / colour</dt><dd>{product.clarity} / {product.color || "E"}</dd></div><div><dt>Diamond cut</dt><dd>{product.shape}</dd></div><div><dt>Precious metal</dt><dd>{metal}</dd></div><div><dt>Band width</dt><dd>Tailored to your setting</dd></div></dl>
        <div className="pdp-buttons">
          <CjButton onClick={() => addItem({ ...product, audPrice: adjusted, usdPrice: Math.round(adjusted * .65), metal, carat, setting })}>Add to cart</CjButton>
          <button type="button" className={`heart-large${saved ? " saved" : ""}`} aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name} for later`} aria-pressed={saved} onClick={() => setSaved(value => !value)}><CjIcon name="heart" fill={saved ? "currentColor" : "none"}/></button>
          <CjButton variant="outline" href={`/custom-design?product=${encodeURIComponent(product.slug)}#your-design`}>Build this ring</CjButton>
        </div>
        <button type="button" className="ar-button" disabled={!ar.enabled} onClick={() => setArOpen(true)} aria-haspopup="dialog" aria-expanded={arOpen} aria-controls="pdp-ar-dialog"><span>View on your hand</span><span>{ar.enabled ? "AR try-on" : "Coming soon"}</span></button>
        <Link className="pdp-quiz-link" href="/custom-design#find-your-setting">Not sure where to start? Find your setting.</Link>
        <div className="delivery-estimator"><label htmlFor="delivery-postcode">Delivery estimator</label><input id="delivery-postcode" className="postcode" value={postcode} onChange={event => setPostcode(event.target.value)} placeholder="Enter postcode" autoComplete="postal-code"/><p aria-live="polite">{postcode ? deliveryWindow : "Enter a postcode to view delivery guidance."}</p></div>
        <CjAccordion items={[
          { id: "details", question: "The details", answer: <RichProductCopy value={product.description}/> },
          ...(product.details?.trim() ? [{ id: "care", question: "Care & provenance", answer: <RichProductCopy value={product.details}/> }] : []),
          { id: "shipping", question: "Shipping & returns", answer: <p>Your jewelry travels fully insured. Delivery timing is confirmed for your design. Our team can help with returns on unworn ready-to-ship pieces.</p> },
          { id: "warranty", question: "Lifetime warranty", answer: <p>Your ring includes our lifetime manufacturing warranty and ongoing care from our client team. <Link href="/faq">Find out more about caring for your ring.</Link></p> },
          { id: "promise", question: "Our promise", answer: <p>A real lab-grown diamond, considered craftsmanship and support for every chapter. IGI certificate no. {product.igeCertNo || "pending"} is included with your order.</p> },
        ]}/>
        <CraftTracker current={1}/>
      </section>
    </main>
    {arOpen ? <div className="modal-backdrop" role="presentation" onMouseDown={() => setArOpen(false)}><div ref={arPanelRef} id="pdp-ar-dialog" className="modal" role="dialog" aria-modal="true" aria-labelledby="pdp-ar-title" aria-describedby="pdp-ar-description" onMouseDown={event => event.stopPropagation()}><div className="drawer-head"><h2 id="pdp-ar-title">Try it on, soon</h2><button type="button" className="icon-link" onClick={() => setArOpen(false)} aria-label="Close AR try-on"><CjIcon name="close"/></button></div><p id="pdp-ar-description">{ar.note} Until then, upload a hand photo and our specialists will prepare a considered scale preview.</p><input data-autofocus type="file" accept="image/*" aria-label="Upload a hand photo"/><CjButton className="mt-4" onClick={() => setArOpen(false)}>Continue</CjButton></div></div> : null}
  </>;
}