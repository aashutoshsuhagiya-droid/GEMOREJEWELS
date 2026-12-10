"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { megaColumns, type StorefrontMenuItem } from "@/lib/menus";
import { MenuLink } from "./menu-link";
import { AnnouncementBar } from "./announcement-bar";
import { CartDrawer } from "@/components/commerce/cart-drawer";
import { useCart } from "@/components/commerce/cart-store";
import { useCurrency } from "@/components/commerce/currency-store";
import { CurrencySelector } from "./currency-selector";
import { MobileMenu } from "./mobile-menu";

// The links across the header, their mega menu panels and the mobile menu come from the menu shown in the header
// (Admin → Menus, src/lib/menus.ts), resolved on the server by the root layout.
export type HeaderCollection = { id: string; name: string; slug: string };
export type HeaderFeature = { slug: string; name: string; image: string; priceUsd: number };

function Logo() { return <Link className="logo" href="/" aria-label="GEMOIRE home"><span className="logo-main">GEMOIRE</span><span className="logo-sub">Jewels that hold time</span></Link>; }

function ConciergeBellIcon() {
  return <svg className="header-phone-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M12 5v2"/><path d="M5 18a7 7 0 0 1 14 0"/><circle cx="12" cy="4" r="1"/></svg>;
}

function SearchIcon() {
  return <svg className="header-search-icon" width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>;
}

function BagIcon() {
  return <svg className="cart-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/></svg>;
}

function HeaderPhone({ compact = false }: { compact?: boolean }) {
  return <a className={`header-phone${compact ? " header-phone-compact" : ""}`} href="tel:+918849760876" aria-label="Contact us at +91 884 976 0876"><ConciergeBellIcon/><span className="header-phone-label">Contact Us</span><span className="header-phone-number">+91 884 976 0876</span></a>;
}

// A top-level item's panel: one column per sub-item with its own sub-items (its heading, then its links), the
// sub-items without any gathered in one column, and the featured product at the right.
export function MegaMenu({ open, item, featured }: { open: boolean; item?: StorefrontMenuItem; featured?: HeaderFeature }) {
  const { formatMoney } = useCurrency();
  const columns = item ? megaColumns(item) : [];
  const template = [...columns.map(() => "1fr"), ...(featured ? ["1.1fr"] : [])].join(" ");
  return <div className={`mega ${open ? "open" : ""}`}><div className="shell mega-grid" style={{ gridTemplateColumns: template || undefined }}>{columns.map(column => <div key={column.id}>{column.title ? <h4>{column.url ? <MenuLink href={column.url}>{column.title}</MenuLink> : column.title}</h4> : null}<div className="mega-list">{column.links.map(link => <MenuLink href={link.url} key={link.id}>{link.title}</MenuLink>)}</div></div>)}{featured ? <Link href={`/products/${featured.slug}`} className="featured-menu-card"><Image src={featured.image} alt={featured.name} width={600} height={500}/><div><span className="label">Featured</span><br/>{featured.name} · {formatMoney(featured.priceUsd)}</div></Link> : null}</div></div>;
}

export function Header({ menu: items = [], featured }: { menu?: StorefrontMenuItem[]; featured?: HeaderFeature }) {
  const [menu, setMenu] = useState(false); const [megaId, setMegaId] = useState<string | null>(null); const [panel, setPanel] = useState<StorefrontMenuItem | undefined>(undefined);
  // The panel keeps its last item while it fades out.
  const openMega = (item: StorefrontMenuItem) => { setPanel(item); setMegaId(item.id); };
  const closeMega = () => setMegaId(null); const [scrolled, setScrolled] = useState(false); const { count, setOpen } = useCart();
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  // Safari does not focus buttons on click, so return focus to the hamburger explicitly.
  const closeMenu = () => { setMenu(false); hamburgerRef.current?.focus(); };
  useEffect(() => { const listen = () => setScrolled(window.scrollY > 8); listen(); window.addEventListener("scroll", listen); return () => window.removeEventListener("scroll", listen); }, []);
  return <><AnnouncementBar/><header className={`site-header ${scrolled ? "scrolled" : ""}`} onMouseLeave={closeMega}><div className="shell header-inner"><div className="header-contact desktop-only"><HeaderPhone/><CurrencySelector/></div><nav className="desktop-nav desktop-only" aria-label="Main">{items.map(item => !item.children.length ? <MenuLink key={item.id} href={item.url} onMouseEnter={closeMega} onFocus={closeMega}>{item.title}</MenuLink> : item.url ? <MenuLink className="nav-button" href={item.url} onMouseEnter={() => openMega(item)} onFocus={() => openMega(item)} key={item.id}>{item.title}</MenuLink> : <button type="button" className="nav-button" aria-expanded={megaId === item.id} onClick={() => megaId === item.id ? closeMega() : openMega(item)} onMouseEnter={() => openMega(item)} onFocus={() => openMega(item)} key={item.id}>{item.title}</button>)}</nav><div className="mobile-only header-mobile-left"><button ref={hamburgerRef} className="hamburger" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><span/><span/></button><HeaderPhone compact/></div><Logo/><div className="header-actions"><Link className="icon-link" href="/collections/engagement" aria-label="Search"><SearchIcon/></Link><Link className="icon-link account-link" href="/account">Account</Link><button className="cart-trigger" aria-label="Open shopping bag" onClick={() => setOpen(true)}><BagIcon/><span className="cart-label">Bag</span> <span className="cart-badge">{count}</span></button></div></div><MegaMenu open={megaId !== null} item={panel} featured={featured}/></header><MobileMenu open={menu} menu={items} onClose={closeMenu}/><CartDrawer /></>;
}

