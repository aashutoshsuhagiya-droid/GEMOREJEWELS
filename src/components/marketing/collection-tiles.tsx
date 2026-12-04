import Image from "next/image";
import Link from "next/link";
import { siteImage } from "@/lib/site-image-store";
import { imageNeedsUnoptimized } from "@/lib/site-images";

// image is the key of the tile's photo in Admin → Site images.
const tiles = [
  {
    name: "Best Sellers",
    eyebrow: "Our most-loved rings",
    href: "/collections/best-sellers",
    image: "home.collection.best-sellers",
  },
  {
    name: "Gemstone Jewelry",
    eyebrow: "Quietly unforgettable pieces",
    href: "/collections/fine-jewelry",
    image: "home.collection.gemstone",
  },
  {
    name: "Lab Grown Diamonds",
    eyebrow: "Certified, ready to set",
    href: "/collections/loose-stones",
    image: "home.collection.lab-diamonds",
  },
];

export function CollectionTiles() {
  return (
    <section className="section collection-tiles-section">
      <div className="shell">
        <div className="section-heading center">
          <p className="eyebrow">Shop by collection</p>
          <h2>The collections to know</h2>
        </div>
        <div className="collection-tiles">
          {tiles.map(tile => { const image = siteImage(tile.image).src; return (
            <Link className="collection-tile" href={tile.href} key={tile.name}>
              <span className="collection-tile-media">
                {image ? <Image src={image} alt={`${tile.name} collection`} fill sizes="(max-width: 900px) 100vw, 33vw" unoptimized={imageNeedsUnoptimized(image)} /> : null}
              </span>
              <span className="collection-tile-plate">
                <span className="eyebrow">{tile.eyebrow}</span>
                <span className="collection-tile-name">{tile.name}</span>
                <span className="collection-tile-explore">Explore&nbsp;&rarr;</span>
              </span>
            </Link>
          ); })}
        </div>
      </div>
    </section>
  );
}
