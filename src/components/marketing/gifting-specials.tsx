import Image from "next/image";
import Link from "next/link";
import { siteImage } from "@/lib/site-image-store";
import { imageNeedsUnoptimized } from "@/lib/site-images";

type GiftingTile = {
  label: string;
  href: string;
  image: string;   // the key of the tile's photo in Admin → Site images, which also holds its alt text
  position: "left" | "right";
};

const tiles: GiftingTile[] = [
  {
    label: "Gift for Her",
    href: "/collections/gift-for-her",
    image: "home.gift.her",
    position: "left"
  },
  {
    label: "Gift for Him",
    href: "/collections/gift-for-him",
    image: "home.gift.him",
    position: "right"
  }
];

const priceTiers = [
  { label: "Under $100", href: "/collections/under-100" },
  { label: "Under $200", href: "/collections/under-200" },
  { label: "Under $300", href: "/collections/under-300" }
];

export function GiftingSpecials() {
  return (
    <section className="section gifting-specials">
      <div className="shell">
        <div className="section-heading center">
          <p className="eyebrow">For the ones you keep</p>
          <h2>Gifting Special</h2>
        </div>
        <div className="gifting-grid">
          {tiles.map(tile => { const image = siteImage(tile.image); return (
            <Link className={`gifting-tile gifting-tile--${tile.position}`} href={tile.href} key={tile.label} aria-label={`${tile.label} — shop the collection`}>
              {image.src ? <Image src={image.src} alt={image.alt} fill sizes="(max-width: 900px) 100vw, 50vw" unoptimized={imageNeedsUnoptimized(image.src)} /> : null}
              <span className="gifting-tile-scrim" aria-hidden="true" />
              <span className="gifting-tile-label">
                <span className="gifting-tile-title">{tile.label}</span>
                <span className="gifting-tile-cta">Shop now</span>
              </span>
            </Link>
          ); })}
        </div>
        <div className="gifting-prices">
          {priceTiers.map(tier => (
            <Link className="gifting-price" href={tier.href} key={tier.href}>{tier.label}</Link>
          ))}
        </div>
      </div>
    </section>
  );
}
