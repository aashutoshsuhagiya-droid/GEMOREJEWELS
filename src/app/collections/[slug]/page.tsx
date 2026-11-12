import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminRepository, toStorefrontProduct } from "@/lib/admin-repository";
import { metadataForPath } from "@/lib/seo";
import { StorefrontStructuredData } from "@/components/seo/storefront-structured-data";
import { catalogFiltersFromQuery } from "@/components/cj/catalog-filters";
import { CollectionClient } from "./collection-client";

const copy: Record<string, { title: string; eyebrow: string; description: string; category?: string }> = {
  engagement: { title: "Engagement Rings", eyebrow: "A lifetime moment", description: "Lab-grown diamond rings that make the beginning feel entirely like you.", category: "engagement" },
  wedding: { title: "Wedding Rings", eyebrow: "Made to meet in the middle", description: "Considered bands and three-stone designs for the promise you make every day.", category: "wedding" },
  "fine-jewelry": { title: "Fine Jewelry", eyebrow: "Quietly unforgettable", description: "Diamond details designed to become part of your own signature.", category: "fine-jewelry" },
  "ready-to-ship": { title: "Ready-to-Ship", eyebrow: "Ready when you are", description: "Thoughtfully crafted pieces, ready for their next chapter." },
  all: { title: "All Jewelry", eyebrow: "The GEMOIRE collection", description: "Explore every shape, setting and little detail that speaks to you." },
};
export const dynamic = "force-dynamic";
type Query = Record<string, string | string[] | undefined>;

function collectionDetails(slug: string) {
  const record = adminRepository.list("collections").find(collection => collection.slug === slug);
  return { record, details: record ? { title: record.name, eyebrow: "A GEMOIRE collection", description: record.description } : copy[slug] };
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { details } = collectionDetails(slug);
  return metadataForPath(`/collections/${slug}`, details?.title ?? "Collection", details?.description ?? "A considered GEMOIREJEWELSLLP collection.");
}
export default async function CollectionPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  const { slug } = await params;
  const query = await searchParams;
  const { record, details } = collectionDetails(slug);
  if (!details) notFound();
  const activeProducts = adminRepository.listProducts().filter(product => product.status === "active");
  const memberIds = record ? new Set(record.productIds) : null;
  const products = activeProducts.map(product => ({ ...toStorefrontProduct(product), metals: product.metal }));
  const collection = slug === "all" ? products : slug === "ready-to-ship" ? products.filter(product => product.readyToShip) : memberIds ? products.filter(product => memberIds.has(product.id)) : details.category ? products.filter(product => product.category === details.category) : [];
  const initialFilters = catalogFiltersFromQuery(query);
  const search = (Array.isArray(query.q) ? query.q[0] : query.q)?.trim().slice(0, 200) || "";
  const newArrivals = query.new === "1";
  const crumb = initialFilters.setting?.[0] || initialFilters.shape?.[0];
  return <main>
    <section className="page-top"><div className="shell"><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / {details.title}{crumb ? ` / ${crumb}` : ""}</nav><div className="plp-top"><div><h1>{details.title}</h1><p className="lede">{details.description}</p></div></div></div></section>
    <CollectionClient key={JSON.stringify([slug, initialFilters, search, newArrivals])} products={collection} initialFilters={initialFilters} search={search} newArrivals={newArrivals} noun={["fine-jewelry", "all"].includes(slug) ? "pieces" : "rings"}/>
    <StorefrontStructuredData pathname={`/collections/${slug}`}/>
  </main>;
}