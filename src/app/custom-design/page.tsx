import Link from "next/link";
import { adminRepository } from "@/lib/admin-repository";
import { metadataForPath } from "@/lib/seo";
import { CjSection } from "@/components/cj/cj-section";
import { CjButton } from "@/components/cj/cj-button";
import { CjImage } from "@/components/cj/cj-image";
import { editorialImages } from "@/components/cj/media";
import { ShapeSelector } from "@/components/commerce/shape-selector";
import { QuizBand } from "@/components/marketing/quiz-band";

export const dynamic = "force-dynamic";
export function generateMetadata() { return metadataForPath("/custom-design", "Custom design", "Create your own meaningful beginning with a GEMOIRE design consultation."); }
export default async function CustomDesignPage({ searchParams }: { searchParams: Promise<{ product?: string | string[] }> }) {
  const { product: value } = await searchParams;
  const slug = Array.isArray(value) ? value[0] : value;
  const selected = slug ? adminRepository.getProduct(slug) : undefined;
  const product = selected?.status === "active" ? selected : undefined;
  return <main>
    <CjSection id="your-design"><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / Custom Design</nav><div className="cj-editorial-grid"><div className="cj-editorial-copy"><p className="brand-headline">Custom design</p><h1>{product ? `Make ${product.name} your own` : "Your story, set in a ring"}</h1><p className="body-l">Start with the shape you love. Make room for the details that are yours alone.</p><p>Choose a precious metal, explore your diamond options or sit down with a specialist to bring your ideas together.</p><CjButton href={product ? `/products/${product.slug}#configure-ring` : "/collections/engagement"}>{product ? "Choose your metal & diamond" : "Build a ring"}</CjButton><CjButton variant="outline" href="/showroom">Book a design consultation</CjButton></div><div className="cj-editorial-image"><CjImage src={product?.images.find(image => image.isPrimary)?.src || editorialImages.ring} alt={product?.name || "A diamond ring, made for your story"} sizes="(max-width: 719px) 100vw, 50vw"/></div></div></CjSection>
    <CjSection background="warm" id="how-it-works"><div className="section-heading center"><p className="brand-headline">How it works</p><h2 className="cj-h2">From a little idea to a lifetime piece</h2></div><div className="cj-steps"><article><span>01</span><h3 className="cj-h3">Find your inspiration</h3><p>Explore silhouettes, compare diamond shapes and discover the details that catch your eye.</p></article><article><span>02</span><h3 className="cj-h3">Make it yours</h3><p>Choose your metal and diamond, or book a private consultation for a personal design.</p></article><article><span>03</span><h3 className="cj-h3">Follow the craft</h3><p>Once your order begins, follow its progress in your account until the day it arrives.</p></article></div></CjSection>
    <CjSection id="shapes"><div className="section-heading center"><h2 className="cj-h2">Begin with a diamond shape</h2><p className="lede">Find the silhouette you will love from every angle.</p></div><ShapeSelector/></CjSection>
    <div id="find-your-setting"><QuizBand/></div>
  </main>;
}
