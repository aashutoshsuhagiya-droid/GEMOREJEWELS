import Image from "next/image";
import Link from "next/link";
import { siteImage } from "@/lib/site-image-store";
import { siteVideo } from "@/lib/site-video-store";
import { imageNeedsUnoptimized } from "@/lib/site-images";
import { CraftsmanshipFilm } from "./craftsmanship-film";

// The film is the site video "home.craftsmanship" (Admin → Site videos), its cover the site image with the same key
// (Admin → Site images). Without a film the section shows that photo with a "coming soon" play affordance.
export function CraftsmanshipSection() {
  const poster = siteImage("home.craftsmanship");
  const film = siteVideo("home.craftsmanship");
  return (
    <section className="section section-forest showroom-home">
      <div className="shell showroom-grid">
        <div>
          <p className="eyebrow eyebrow-light">Our Craftsmanship</p>
          <h2>Crafted by hand, measured by nothing less than perfect</h2>
          <p className="craft-copy">
            Every Gemoire piece begins with a lab-grown diamond — cut to the same brilliance as a
            mined stone, without the footprint. We match each diamond to your setting, one at a time.
          </p>
          <p className="craft-copy">
            In our atelier a single craftsman designs, sets and finishes your ring by hand. Every
            prong is seated, polished and checked under the loupe before it earns the Gemoire name.
          </p>
          <p className="craft-copy">
            Before it ships, each ring is independently certified and covered by our lifetime
            warranty — so the craft you choose today stays flawless for decades.
          </p>
          <div className="craft-actions">
            <Link href="/collections/engagement" className="button button-white">Customize Now</Link>
          </div>
        </div>
        <div className="showroom-photo">
          {film ? (
            <CraftsmanshipFilm src={film} poster={poster.src} alt={poster.alt} />
          ) : (
            <div className="showroom-video-fallback">
              {poster.src ? <Image src={poster.src} alt={poster.alt} width={1000} height={650} unoptimized={imageNeedsUnoptimized(poster.src)} /> : null}
              <span className="video-coming" aria-hidden="true">
                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="24" cy="24" r="22" />
                  <path d="M19 15.5v17l14-8.5Z" fill="currentColor" stroke="none" />
                </svg>
                Our production film — coming soon
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
