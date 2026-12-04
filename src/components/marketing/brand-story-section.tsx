import Image from "next/image";
import Link from "next/link";
import { siteImage } from "@/lib/site-image-store";
import { imageNeedsUnoptimized } from "@/lib/site-images";

export function BrandStorySection() {
  const photos = [siteImage("home.story.1").src, siteImage("home.story.2").src];
  return (
    <section className="section brand-story">
      <div className="shell brand-story-grid">
        <div className="brand-story-images" aria-hidden="true">
          <div className="brand-story-photo">
            {photos[0] ? <Image src={photos[0]} alt="" width={420} height={420} unoptimized={imageNeedsUnoptimized(photos[0])} /> : null}
          </div>
          <div className="brand-story-photo brand-story-photo--offset">
            {photos[1] ? <Image src={photos[1]} alt="" width={420} height={420} unoptimized={imageNeedsUnoptimized(photos[1])} /> : null}
          </div>
        </div>
        <div className="brand-story-content">
          <p className="eyebrow">Who we are</p>
          <h2>Jewelry, made to be kept for a lifetime</h2>
          <p className="brand-story-text">
            Gemoire was built on one idea: fine jewellery should be honest. Every piece begins with
            a lab-grown diamond — the same chemistry as a mined stone, made to be accessible and
            free from conflict.
          </p>
          <p className="brand-story-text">
            Each ring is set by hand in our atelier, one piece at a time, then independently
            certified and backed by a lifetime warranty.
          </p>
          <p className="brand-story-text">
            Because our stones are grown in tightly controlled environments, their origin is fully
            traceable and their footprint far lighter — responsible jewellery, without compromise.
          </p>
          <Link href="/about" className="button button-outline">About us</Link>
        </div>
      </div>
    </section>
  );
}
