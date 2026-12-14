import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { adminRepository, toStorefrontProduct } from "@/lib/admin-repository";
import { productDetailRows } from "@/lib/metaobjects";
import { listDefinitions, listEntries } from "@/lib/metaobject-store";
import { metadataForPath, jsonLdForPath, serializeJsonLd } from "@/lib/seo";
import { richTextToPlainText } from "@/lib/safe-rich-text";
import { parseMetal } from "@/lib/product-options";
import { ProductDetail } from "@/components/commerce/product-detail";
import { RelatedCarousel } from "@/components/commerce/related-carousel";
import { relatedProducts } from "@/lib/related-products";
import { shopPayForProductPage } from "@/lib/shop-pay-server";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> { const { slug } = await params; const product = adminRepository.getProduct(slug); return metadataForPath(`/products/${slug}`, product?.name ?? "Fine lab-grown diamond jewellery", product ? richTextToPlainText(product.description) : "Fine lab-grown diamond jewellery, considered for a lifetime."); }
export default async function ProductPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ metal?: string | string[] }> }) { const { slug } = await params; const initialMetal = parseMetal((await searchParams).metal); const adminProduct = adminRepository.getProduct(slug); if (!adminProduct || adminProduct.status !== "active") {
  // No product to show here. Before answering 404, follow a saved redirect for this address: one from Admin → SEO →
  // Redirects, or the one a product left behind when its URL handle changed or it was deleted. The catch-all route
  // never sees /products/….
  const rule = adminRepository.resolveRedirect(`/products/${slug}`);
  if (rule?.type === 301) permanentRedirect(rule.to);
  if (rule?.type === 302) redirect(rule.to);
  notFound();
} const product = toStorefrontProduct(adminProduct); const shopPay = shopPayForProductPage(slug, initialMetal); const related = relatedProducts(adminProduct, adminRepository.listProducts()).map(toStorefrontProduct); const reviews = adminRepository.list("reviews").filter(review => review.productId === adminProduct.id && review.status === "published").slice(0, 3); const structuredData = jsonLdForPath(`/products/${slug}`, { ...product, description: richTextToPlainText(product.description) }); return <><ProductDetail key={`${product.slug}-${initialMetal ?? product.metal}`} product={product} initialMetal={initialMetal} shopPay={shopPay} detailRows={adminRepository.metaobjects(db => productDetailRows(adminProduct.metaobjects, listDefinitions(db), listEntries(db)))}/>{structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}/>}{related.length ? <section className="section section-oatmeal"><div className="shell"><div className="section-heading"><p className="eyebrow">A natural pairing</p><h2>You may also like</h2></div><RelatedCarousel products={related}/></div></section> : null}<section id="reviews" className="section"><div className="shell"><div className="section-heading"><p className="eyebrow">From our clients</p><h2>Reviews for this piece</h2><p className="lede">{product.rating} out of 5 from {product.reviewCount} considered reviews.</p></div><div className="review-carousel">{reviews.length ? reviews.map(review => <article className="review-card" key={review.id}><span className="stars">{"★".repeat(review.rating)}</span><blockquote>“{review.quote}”</blockquote><cite>{[review.customerName, review.city, review.source === "reviews-page" ? "" : "Verified Purchase"].filter(Boolean).join(" · ")}</cite>{review.reply?.trim() ? <p className="store-reply"><strong>Store reply</strong><br/>{review.reply}</p> : null}</article>) : <p className="lede">Thoughtful client reviews will appear here soon.</p>}</div></div></section></>; }
