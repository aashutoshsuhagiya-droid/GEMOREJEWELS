import Link from "next/link";
import { adminRepository, toStorefrontProduct } from "@/lib/admin-repository";
import { metadataForPath } from "@/lib/seo";
import { CjSection } from "@/components/cj/cj-section";
import { CjButton } from "@/components/cj/cj-button";
import { CjCarousel } from "@/components/cj/cj-carousel";
import { ProductCard } from "@/components/commerce/product-card";

export const dynamic = "force-dynamic";
export function generateMetadata() { return metadataForPath("/gifts", "Considered gifts", "Find jewelry for the people and moments you treasure."); }
export default function GiftsPage() {
  const products = adminRepository.listProducts().filter(product => product.status === "active" && product.readyToShip).slice(0, 8).map(toStorefrontProduct);
  return <main><CjSection><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / Gifts</nav><div className="section-heading center"><p className="brand-headline">Considered gifts</p><h1>A little sparkle, a lasting feeling</h1><p className="lede">For a milestone, a new beginning or simply because they are your person.</p></div><CjCarousel label="Jewelry gifts">{products.map(product => <ProductCard key={product.slug} product={product}/>)}</CjCarousel></CjSection><CjSection background="warm" id="gift-cards"><div className="cj-editorial-grid"><div className="cj-editorial-copy"><p className="brand-headline">Gift cards</p><h2 className="cj-h2">Let them find their forever piece</h2><p>Our client care team can help with gift card enquiries, a personal message and the right way to mark your occasion.</p><CjButton href="mailto:hello@gemoirejewels.com?subject=Gift%20card%20enquiry">Enquire about a gift card</CjButton></div><div className="cj-editorial-copy" id="personalisation"><p className="brand-headline">Personalisation</p><h2 className="cj-h2">A detail that is theirs alone</h2><p>Tell us what you have in mind. We will help you explore the personal touches available for your chosen design.</p><CjButton variant="outline" href="/showroom">Book a gift consultation</CjButton></div></div></CjSection></main>;
}
