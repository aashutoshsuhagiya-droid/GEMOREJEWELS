import { adminRepository } from "@/lib/admin-repository";
import { CjCarousel } from "@/components/cj/cj-carousel";
import { CjIconCard } from "@/components/cj/cj-icon-card";
import { CjSection } from "@/components/cj/cj-section";
import { ringStyles } from "@/components/cj/navigation";
import { editorialImages } from "@/components/cj/media";
import { Reveal } from "./reveal";

export function StyleGrid() {
  const products = adminRepository.listProducts().filter(product => product.status === "active");
  const fallbacks = [editorialImages.ring, editorialImages.gold, editorialImages.details, editorialImages.jewellery];
  return <CjSection spacious data-cj-section="styles" aria-labelledby="styles-title">
    <Reveal><div className="section-heading center"><h2 className="cj-h2" id="styles-title">Shop Lab Diamond Engagement Rings by Style</h2><p className="lede">A setting for every kind of love. Find the one that feels like you.</p></div></Reveal>
    <CjCarousel label="Ring styles">{ringStyles.map((style, index) => {
      const product = products.find(item => item.setting.toLowerCase() === style.value.toLowerCase() && item.featured) ?? products.find(item => item.setting.toLowerCase() === style.value.toLowerCase());
      const image = product?.images.find(item => item.isPrimary)?.src || product?.images[0]?.src || fallbacks[index % fallbacks.length];
      return <CjIconCard key={style.value} title={style.label} image={image} alt={product?.name || `${style.label} diamond jewelry`} href={`/collections/${style.value === "Three-Stone" ? "wedding" : "engagement"}?${new URLSearchParams({ setting: style.value })}`}/>;
    })}</CjCarousel>
  </CjSection>;
}
