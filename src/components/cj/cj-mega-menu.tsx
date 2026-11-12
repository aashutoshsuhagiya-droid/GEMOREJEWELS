import Link from "next/link";
import { CjImage } from "./cj-image";
import { CjIcon } from "./cj-icon";
import type { HeaderFeature, NavigationItem } from "./navigation";

export function CjMegaMenu({ item, featured, onNavigate }: { item: NavigationItem; featured?: HeaderFeature; onNavigate?: () => void }) {
  return <div className="cj-mega-menu" id={`mega-${item.id}`} aria-label={`${item.label.toLowerCase()} links`}>
    <div className="shell cj-mega-grid">
      {item.groups.map(group => <div className="cj-mega-column" key={group.label}><h2>{group.label}</h2><ul>{group.links.map(link => <li key={`${link.label}-${link.href}`}><Link href={link.href} onClick={onNavigate}>{link.label}</Link></li>)}</ul></div>)}
      {featured ? <Link className="cj-mega-feature" href={`/products/${featured.slug}`} onClick={onNavigate}>
        <div className="cj-mega-feature-image"><CjImage src={featured.image} alt={featured.name} sizes="240px"/></div>
        <span className="brand-headline">In the spotlight</span><strong>{featured.name}</strong><span>From AUD ${featured.priceAud.toLocaleString("en-AU")} <CjIcon name="arrow" size={18}/></span>
      </Link> : <div className="cj-mega-consult"><p className="brand-headline">Made around you</p><h3>Begin with a conversation.</h3><Link href="/showroom" onClick={onNavigate}>Visit a showroom <CjIcon name="arrow" size={18}/></Link></div>}
    </div>
  </div>;
}
