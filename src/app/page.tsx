import Image from "next/image";
import Link from "next/link";
import { adminRepository } from "@/lib/admin-repository";
import { StorefrontStructuredData } from "@/components/seo/storefront-structured-data";
import { Hero } from "@/components/marketing/hero";
import { StyleGrid } from "@/components/marketing/style-grid";
import { QuizBand } from "@/components/marketing/quiz-band";
import { GoldDivider } from "@/components/marketing/gold-divider";
import { ValueStrip } from "@/components/marketing/value-strip";
import { CraftsmanshipSection } from "@/components/marketing/craftsmanship-section";
import { BrandStorySection } from "@/components/marketing/brand-story-section";
import { GemoireSpecials } from "@/components/marketing/gemoire-specials";
import { CollectionTiles } from "@/components/marketing/collection-tiles";
import { GiftingSpecials } from "@/components/marketing/gifting-specials";
import { Testimonials } from "@/components/marketing/testimonials";
import { LetUsConnect } from "@/components/marketing/lets-connect";
import { FAQAccordion } from "@/components/marketing/faq-accordion";
import { VideoGallery } from "@/components/marketing/video-gallery";
import { SplitScreenShapeHero } from "@/components/marketing/split-screen-shape-hero";
import { getSiteImages } from "@/lib/site-image-store";
import { getSiteVideos } from "@/lib/site-video-store";
import { imageNeedsUnoptimized, shapeImageKey } from "@/lib/site-images";
import { diamondShapes } from "@/lib/product-options";

export const dynamic = "force-dynamic";
// The pictures on this page are site images (Admin → Site images), the videos site videos (Admin → Site videos).
// The two client components get theirs as props.
export default function Home() { const images = getSiteImages(); const shapeImages = Object.fromEntries(diamondShapes.map(shape => [shape, images[shapeImageKey(shape)]?.src ?? ""])); const videoPosters = [1, 2, 3, 4, 5].map(number => images[`home.video.${number}`]?.src ?? ""); const siteVideos = getSiteVideos(); const tileVideos = [1, 2, 3, 4, 5].map(number => siteVideos[`home.video.${number}`] ?? ""); const ready = [images["home.ready.1"], images["home.ready.2"]]; const reviews = adminRepository.list("reviews").filter(review => review.status === "published").map(review => ({ id: review.id, name: review.customerName, city: review.city, quote: review.quote, rating: review.rating, platform: review.platform, externalUrl: review.externalUrl, productImage: review.productImage })); return <main id="top"><Hero/><SplitScreenShapeHero images={shapeImages}/><StyleGrid/><QuizBand/><section className="section section-oatmeal"><div className="shell ready-grid"><div><p className="eyebrow">Ready when you are</p><h2>Shipped this week, not next year</h2><p className="lede" style={{ marginTop: 16 }}>A small edit of quietly exceptional pieces, already crafted and waiting for their next chapter.</p><Link href="/collections/ready-to-ship" className="button">View ready-to-ship</Link></div><div className="postcard-stack">{ready.map((image, index) => image?.src ? <Image key={index} src={image.src} alt={image.alt} width={560} height={440} unoptimized={imageNeedsUnoptimized(image.src)}/> : null)}</div></div></section><GoldDivider/><ValueStrip/><CraftsmanshipSection/><BrandStorySection/><GemoireSpecials/><CollectionTiles/><GiftingSpecials/><Testimonials reviews={reviews}/><LetUsConnect/><FAQAccordion/><VideoGallery posters={videoPosters} videos={tileVideos}/><StorefrontStructuredData pathname="/"/></main>; }
