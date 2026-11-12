import { adminRepository } from "@/lib/admin-repository";
import { CjSection } from "@/components/cj/cj-section";
import { CjButton } from "@/components/cj/cj-button";
import { CjImage } from "@/components/cj/cj-image";
import { editorialImages } from "@/components/cj/media";

export function ShowroomSection() {
  const cities = adminRepository.getSettings().cities;
  const cityList = cities.length > 1 ? `${cities.slice(0, -1).join(", ")} & ${cities.at(-1)}` : cities[0];
  return <CjSection data-cj-section="showrooms" aria-labelledby="home-showroom-title"><div className="cj-showroom-panel">
    <div className="cj-showroom-frame"><div className="cj-showroom-image"><CjImage src={editorialImages.showroom} alt="A closer look at the details of fine jewelry" sizes="(max-width: 719px) 100vw, 45vw"/></div></div>
    <div className="cj-split-copy"><p className="brand-headline">Visit a showroom</p><h2 className="cj-h2" id="home-showroom-title">Our showrooms, across India</h2><p className="body-m">{cityList ? `Open now in ${cityList}.` : "Discover your nearest GEMOIRE showroom."} Try on your favourites, compare diamonds and make space for a little magic.</p><CjButton href="/showroom">Book an appointment</CjButton></div>
  </div></CjSection>;
}