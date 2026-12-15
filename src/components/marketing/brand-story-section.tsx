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
          <h2>Why Choose Gemoire Jewels?</h2>
          <p className="brand-story-text">
            At Gemoire, we believe fine jewelry should be beautiful, meaningful and made with care.
          </p>
          <p className="brand-story-text">
            We bring together lab-grown diamonds, thoughtful designs and quality craftsmanship to
            create jewelry for life’s special moments and everyday wear.
          </p>
          <p className="brand-story-text">
            From choosing your diamond to the final details, we want every piece to feel personal
            and worth keeping.
          </p>
          <Link href="/about" className="button button-outline">About us</Link>
        </div>
      </div>
    </section>
  );
}
