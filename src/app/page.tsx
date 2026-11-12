import { adminRepository } from "@/lib/admin-repository";
import { StorefrontStructuredData } from "@/components/seo/storefront-structured-data";
import { Hero } from "@/components/marketing/hero";
import { StyleGrid } from "@/components/marketing/style-grid";
import { ValueStrip } from "@/components/marketing/value-strip";
import { ShowroomSection } from "@/components/marketing/showroom-section";
import { Testimonials } from "@/components/marketing/testimonials";
import { FAQAccordion } from "@/components/marketing/faq-accordion";
import { InstagramFeed } from "@/components/marketing/instagram-feed";
import { NewsletterBand } from "@/components/marketing/newsletter-band";
import { CjSection } from "@/components/cj/cj-section";
import { CjButton } from "@/components/cj/cj-button";
import { CjImage } from "@/components/cj/cj-image";
import { CjCarousel } from "@/components/cj/cj-carousel";
import { CjIconCard } from "@/components/cj/cj-icon-card";
import { editorialImages } from "@/components/cj/media";

export const dynamic = "force-dynamic";

export default function Home() {
  const reviews = adminRepository.list("reviews").filter(review => review.status === "published")
    .sort((a, b) => b.rating - a.rating || b.createdAt.localeCompare(a.createdAt)).slice(0, 6)
    .map(review => ({ id: review.id, name: review.customerName, city: review.city, quote: review.quote, rating: review.rating }));
  return <main id="top">
    <Hero/>
    <StyleGrid/>
    <CjSection background="warm" data-cj-section="ready-to-ship" aria-labelledby="ready-title"><div className="cj-split">
      <div className="cj-split-copy"><p className="brand-headline">Ready-To-Ship</p><h2 className="cj-h2" id="ready-title">Ready when you are</h2><p className="body-m">Some moments simply cannot wait. Discover lab-grown diamond rings that have already been crafted with care, ready for your next chapter.</p><CjButton href="/collections/ready-to-ship">Shop Ready-to-Ship Rings</CjButton></div>
      <div className="cj-split-image"><CjImage src={editorialImages.showroom} alt="Fine jewelry, ready to discover in person" sizes="(max-width: 719px) 100vw, 50vw"/></div>
    </div></CjSection>
    <ShowroomSection/>
    <Testimonials reviews={reviews}/>
    <FAQAccordion limit={8}/>
    <CjSection background="warm" className="cj-beyond" data-cj-section="beyond" aria-labelledby="beyond-title">
      <div className="section-heading center"><h2 className="cj-h2" id="beyond-title">Beyond the jewelry</h2><p className="lede">The care, people and principles behind every GEMOIRE piece.</p></div>
      <CjCarousel label="Our story" perView={1}>
        <CjIconCard title="Our promise" body="Real diamonds. Independent certification. A more considered beginning." image={editorialImages.ring} href="/our-promise" aspect="wide" action="Learn more"/>
        <CjIconCard title="The GEMOIRE difference" body="IGI-certified diamonds and lifetime care, for all the chapters ahead." image={editorialImages.jewellery} href="/our-difference" aspect="wide" action="Learn more"/>
        <CjIconCard title="Craft, not factory" body="Meet the thought, precision and human touch behind your forever piece." image={editorialImages.gold} href="/our-makers" aspect="wide" action="Learn more"/>
      </CjCarousel>
    </CjSection>
    <InstagramFeed/>
    <ValueStrip/>
    <NewsletterBand/>
    <StorefrontStructuredData pathname="/"/>
  </main>;
}