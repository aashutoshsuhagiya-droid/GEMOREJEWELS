import { CjButton } from "@/components/cj/cj-button";
import { CjImage } from "@/components/cj/cj-image";
import { CjSection } from "@/components/cj/cj-section";
import { editorialImages, jewelleryBlur } from "@/components/cj/media";

export function Hero() {
  return <CjSection contained={false} className="cj-hero" data-cj-section="hero" aria-labelledby="hero-title">
    <CjImage src={editorialImages.hero} alt="A diamond ring catching the light" sizes="100vw" priority placeholder="blur" blurDataURL={jewelleryBlur}/>
    <div className="cj-hero-copy">
      <p className="brand-headline">Engagement Rings</p>
      <h1 className="cj-hero-h1" id="hero-title">Find the ring you&apos;ll love forever</h1>
      <p className="body-l">Exceptional lab-grown diamonds. Thoughtfully crafted in precious metal, for a love that is entirely your own.</p>
      <div className="hero-actions"><CjButton href="/collections/engagement" variant="inverted">Shop Engagement Rings</CjButton><CjButton href="/collections/ready-to-ship" variant="ghost">Shop Ready-to-Ship</CjButton></div>
    </div>
  </CjSection>;
}
