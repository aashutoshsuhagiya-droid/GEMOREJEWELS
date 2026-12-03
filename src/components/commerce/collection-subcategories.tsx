import Image from "next/image";
import type { CollectionSubcategoryGroup } from "@/data/collection-subcategories";
import { SubcategoryTileLink } from "./subcategory-tile-link";

// next/image throws for a remote host that is not in images.remotePatterns (next.config.ts), which
// would take the whole collection page down. Local files and Unsplash are resized; any other
// source is served as it is.
const needsUnoptimizedImage = (src: string) => !(src.startsWith("/") && !src.startsWith("//")) && !src.startsWith("https://images.unsplash.com/");

// The strip itself is a server component. Each tile's link is a small client component, because a tile that points at
// this page has to follow the URL as the visitor filters: it keeps their filters and shows which tile is current.
export function CollectionSubcategories({ slug, group }: { slug: string; group: CollectionSubcategoryGroup }) {
  const parent = `/collections/${slug}`;
  const headingId = `subcat-heading-${slug}`;

  return <nav className="shell subcat" aria-labelledby={headingId}>
    <h2 className="subcat-heading" id={headingId}>{group.heading}</h2>
    <ul className="subcat-list" role="list">
      {group.items.map(item => <li className="subcat-item" key={item.name}>
        {/* No link from the client yet: the tile leads to its own collection page, so nothing 404s. */}
        <SubcategoryTileLink href={item.href ?? parent} linked={item.href !== undefined}>
          <span className={`subcat-frame subcat-frame--${item.image ? group.imageFit : "empty"}`}>
            {item.image
              ? <Image className="subcat-image" src={item.image} alt="" fill sizes="(max-width: 767px) 100px, (max-width: 1023px) 96px, 120px" loading="eager" unoptimized={needsUnoptimizedImage(item.image)}/>
              : <svg className="subcat-placeholder" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M5 12 11 5h10l6 7-11 15Z M5 12h22 M11 5l5 7 5-7 M12 12l4 15 4-15"/></svg>}
          </span>
          <span className="subcat-name">{item.name}</span>
        </SubcategoryTileLink>
      </li>)}
    </ul>
  </nav>;
}
