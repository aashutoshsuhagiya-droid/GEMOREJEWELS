import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { adminRepository, toStorefrontProduct } from "@/lib/admin-repository";
import { metadataForPath } from "@/lib/seo";
import { StorefrontStructuredData } from "@/components/seo/storefront-structured-data";
import { builtInCollection, selectBuiltInProducts } from "@/data/built-in-collections";
import { collectionSubcategories } from "@/data/collection-subcategories";
import { collectionContent } from "@/data/collection-content";
import { CollectionSubcategories } from "@/components/commerce/collection-subcategories";
import { CollectionContent } from "@/components/commerce/collection-content";
import { CollectionClient } from "./collection-client";
import { siteImage } from "@/lib/site-image-store";
import { shapeTileImageKey, subcategoryImageKey } from "@/lib/site-images";
import { diamondShapes } from "@/lib/product-options";
import type { ShapeTileImages } from "@/components/commerce/shape-selector";

export const dynamic = "force-dynamic";

// What /collections/<slug> shows. The address is one of the site's built-in pages (src/data/built-in-collections.ts),
// a collection made in Admin → Collections, or neither. A built-in page can have a record too: the record then
// supplies the title and the texts, and the page keeps its own products.
// A hidden collection has no page. A built-in page cannot be hidden.
function collectionDetails(slug: string) {
  const builtIn = builtInCollection(slug);
  const record = adminRepository.list("collections").find(collection => collection.slug === slug);
  if (!builtIn && (!record || record.hidden)) return undefined;
  return {
    builtIn,
    record,
    title: record?.name || builtIn?.title || "",
    eyebrow: record?.eyebrow?.trim() || builtIn?.eyebrow || "A GEMOIRE collection",
    // The record's intro line, also when it is empty: an empty intro shows no paragraph.
    description: record ? record.description : builtIn?.description ?? "",
  };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const details = collectionDetails(slug);
  return metadataForPath(`/collections/${slug}`, details?.title || "Collection", details?.description || "A considered GEMOIREJEWELSLLP collection.");
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const details = collectionDetails(slug);
  if (!details) {
    // No page here. Before answering 404, follow a saved redirect for this address: one from Admin → SEO → Redirects,
    // or the one a collection left behind when its URL handle changed. The catch-all route never sees /collections/….
    const rule = adminRepository.resolveRedirect(`/collections/${slug}`);
    if (rule?.type === 301) permanentRedirect(rule.to);
    if (rule?.type === 302) redirect(rule.to);
    notFound();
  }
  const { builtIn, record } = details;
  const activeProducts = adminRepository.listProducts().filter(product => product.status === "active");
  // A built-in page always uses its rule, with or without a record. Any other collection shows its members that are active.
  const memberIds = new Set(record?.productIds ?? []);
  const collection = builtIn ? selectBuiltInProducts(slug, activeProducts.map(toStorefrontProduct)) : activeProducts.filter(product => memberIds.has(product.id)).map(toStorefrontProduct);
  const jewelryType = builtIn?.jewelryType;
  const priceCap = builtIn?.priceCap;
  const subcategoryGroup = Object.hasOwn(collectionSubcategories, slug) ? collectionSubcategories[slug] : undefined;
  // Each tile shows its site image (Admin → Site images), whose default is the image in the data file.
  const subcategories = subcategoryGroup ? { ...subcategoryGroup, items: subcategoryGroup.items.map(item => ({ ...item, image: siteImage(subcategoryImageKey(slug, item.name)).src || undefined })) } : undefined;
  // A collection without a strip shows the row of shape buttons instead. Each button shows its site image (Admin →
  // Site images, "Shape filter tiles") once one is uploaded, and its line icon until then.
  const shapeImages: ShapeTileImages = {};
  if (!subcategories) for (const shape of diamondShapes) { const src = siteImage(shapeTileImageKey(shape)).src; if (src) shapeImages[shape] = src; }
  const content = Object.hasOwn(collectionContent, slug) ? collectionContent[slug] : undefined;
  // The About section shows the record's Description once it has one (an empty one shows no section). Until then
  // it shows the paragraphs in src/data/collection-content.ts. The FAQs always come from that file.
  return <main><section className="page-top"><div className="shell"><p className="breadcrumb">Home / {details.title}</p><div className="plp-top"><div><p className="eyebrow">{details.eyebrow}</p><h1>{details.title}</h1>{details.description ? <p className="lede">{details.description}</p> : null}</div></div></div></section>{subcategories ? <CollectionSubcategories slug={slug} group={subcategories}/> : null}{((slug === "loose-stones" || jewelryType || priceCap !== undefined) && collection.length === 0) ? <section className="shell empty-state collection-empty" aria-label={`${details.title} coming soon`}><p className="eyebrow">Nothing here yet</p><p className="lede">{priceCap !== undefined ? "Thoughtful pieces in this price tier are on the way — explore our gifting collection in the meantime." : slug === "loose-stones" ? "Our loose stones atelier is opening soon. Book a consultation and we'll source your stone." : "Book a consultation and we'll help you find your piece."}</p><Link className="button button-outline" href={priceCap !== undefined ? "/collections/gifts" : "/showroom"}>{priceCap !== undefined ? "Explore gifting" : "Book a consultation"}</Link></section> : <CollectionClient products={collection} defaultSort={slug === "sale" ? "low" : "featured"} hasStrip={Boolean(subcategories)} shapeImages={shapeImages}/>}<CollectionContent title={details.title} content={content} about={record?.about}/><StorefrontStructuredData pathname={`/collections/${slug}`} faqs={content?.faqs}/></main>;
}
