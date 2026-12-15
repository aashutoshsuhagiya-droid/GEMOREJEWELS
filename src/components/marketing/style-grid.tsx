import Image from "next/image";
import Link from "next/link";
import { siteImage } from "@/lib/site-image-store";
import { imageNeedsUnoptimized } from "@/lib/site-images";

// Each category's photo is the site image "home.category.<slug>" (Admin → Site images).
const categories = [
  { name: "Engagement Rings", slug: "engagement" },
  { name: "Wedding Rings", slug: "wedding" },
  { name: "Earrings", slug: "earrings" },
  { name: "Necklaces", slug: "necklaces" },
  { name: "Bracelets", slug: "bracelets" },
];

export function StyleGrid() {
  return <section className="section"><div className="shell">
    <div className="section-heading"><p className="eyebrow">The GEMOIRE edit</p><h2>Shop by Category</h2><p className="lede">From everyday favorites to special occasion pieces, find jewelry for every moment.</p></div>
    <div className="style-grid">{categories.map(category => { const image = siteImage(`home.category.${category.slug}`).src; return <Link href={`/collections/${category.slug}`} className="style-card" key={category.slug}>
      <div className="style-card-image">{image ? <Image src={image} alt={category.name} width={700} height={700} sizes="(max-width: 1180px) 220px, (max-width: 1440px) 20vw, 240px" unoptimized={imageNeedsUnoptimized(image)}/> : null}</div>
      <div className="style-card-text"><h3>{category.name}</h3></div>
    </Link>; })}</div>
  </div></section>;
}
