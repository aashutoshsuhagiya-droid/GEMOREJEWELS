import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adminRepository, toStorefrontProduct } from "@/lib/admin-repository";
import { metadataForPath, jsonLdForPath, serializeJsonLd } from "@/lib/seo";
import { richTextToPlainText } from "@/lib/safe-rich-text";
import { parseMetal } from "@/lib/product-options";
import { ProductDetail } from "@/components/commerce/product-detail";
import { ProductCard } from "@/components/commerce/product-card";
import { CjCarousel } from "@/components/cj/cj-carousel";
import { CjSection } from "@/components/cj/cj-section";
import { CjStars } from "@/components/cj/cj-icon";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = adminRepository.getProduct(slug);
  return metadataForPath(`/products/${slug}`, product?.name ?? "Fine lab-grown diamond jewellery", product ? richTextToPlainText(product.description) : "Fine lab-grown diamond jewellery, considered for a lifetime.");
}
export default async function ProductPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ metal?: string | string[] }> }) {
  const { slug } = await params;
  const initialMetal = parseMetal((await searchParams).metal);
  const adminProduct = adminRepository.getProduct(slug);
  if (!adminProduct || adminProduct.status !== "active") notFound();
  const product = toStorefrontProduct(adminProduct);
  const activeProducts = adminRepository.listProducts().filter(item => item.status === "active");
  const related = activeProducts.filter(item => item.id !== adminProduct.id && item.collectionIds[0] === adminProduct.collectionIds[0]).slice(0, 8).map(toStorefrontProduct);
  const shapeChoices = [...new Map(activeProducts.filter(item => item.setting === adminProduct.setting).map(item => [item.shape, { shape: item.shape, slug: item.slug }])).values()];
  const reviews = adminRepository.list("reviews").filter(review => review.productId === adminProduct.id && review.status === "published");
  const structuredData = jsonLdForPath(`/products/${slug}`, { ...product, description: richTextToPlainText(product.description) });
  const international = adminRepository.getSettings().shippingZones.find(zone => zone.id === "international");
  const deliveryWindow = international?.rates.map(rate => `${rate.name}: ${rate.minDays}–${rate.maxDays} business days after dispatch`).join(" · ");
  return <>
    <ProductDetail key={`${product.slug}-${initialMetal ?? product.metal}`} product={product} initialMetal={initialMetal} shapeChoices={shapeChoices} deliveryWindow={deliveryWindow}/>
    {structuredData ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}/> : null}
    <CjSection id="reviews" aria-labelledby="product-reviews-title"><div className="section-heading"><p className="brand-headline">From our clients</p><h2 id="product-reviews-title" className="cj-h2">Reviews for this piece</h2><p className="lede">{product.rating} out of 5 from {product.reviewCount} reviews.</p></div><div className="review-carousel">{reviews.length ? reviews.map(review => <article className="review-card" key={review.id}><CjStars rating={review.rating}/><blockquote>“{review.quote}”</blockquote><cite>{review.customerName} · {review.city}</cite>{review.reply?.trim() ? <p className="store-reply"><strong>GEMOIRE reply</strong><br/>{review.reply}</p> : null}</article>) : <p className="lede">Your story could be the first for this piece.</p>}</div></CjSection>
    <CjSection background="warm" aria-labelledby="related-title"><div className="section-heading center"><h2 className="cj-h2" id="related-title">You may also like</h2><p className="lede">A little more to fall in love with.</p></div><CjCarousel label="Recommended jewelry">{related.map(item => <ProductCard product={item} key={item.slug}/>)}</CjCarousel></CjSection>
  </>;
}