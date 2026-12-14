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

function AccountIcon() {
  return <svg className="account-icon" width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>;
}

// Desktop (1024px and wider): the header scrolls away with the page. Once no more than PIN_AT px of it is left on
// screen, it comes back pinned to the top as one row: logo, links, then search, account, bag, Contact Us and the
// currency ("PINNED HEADER" in storefront.css). While it is pinned, an empty spacer as tall as the full header keeps
// its place, so nothing below it moves. Below 1024px the header is the sticky one-row header it always was.
const PIN_AT = 64;
// "row": everything fits in the pinned row. "tight": the links fit only without Contact Us and the currency. "off":
// they don't fit even then, so the header stays the sticky two-row header it was before.
type PinMode = "row" | "tight" | "off";
type PinFit = { mode: PinMode; height: number };

// Lays a hidden copy of the header out with `classes` and returns what `read` measures on it. The copy is fixed to
// the top of the screen, so the page never moves while it is measured.
function measureCopy<T>(header: HTMLElement, classes: string, read: (copy: HTMLElement) => T): T {
  const copy = header.cloneNode(true) as HTMLElement;
  copy.querySelector(".mega")?.remove();
  copy.className = `site-header pin-probe ${classes}`;
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  document.body.append(copy);
  try { return read(copy); } finally { copy.remove(); }
}
const linksFit = (copy: HTMLElement) => { const row = copy.querySelector<HTMLElement>(".desktop-nav"); return !row || row.scrollWidth <= row.clientWidth; };

export function Header({ menu: items = [], featured }: { menu?: StorefrontMenuItem[]; featured?: HeaderFeature }) {
  const [menu, setMenu] = useState(false); const [megaId, setMegaId] = useState<string | null>(null); const [panel, setPanel] = useState<StorefrontMenuItem | undefined>(undefined);
  // The panel keeps its last item while it fades out.
  const openMega = (item: StorefrontMenuItem) => { setPanel(item); setMegaId(item.id); };
  const closeMega = () => setMegaId(null); const [scrolled, setScrolled] = useState(false); const { count, setOpen } = useCart();
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  // Safari does not focus buttons on click, so return focus to the hamburger explicitly.
  const closeMenu = () => { setMenu(false); hamburgerRef.current?.focus(); };
  const headerRef = useRef<HTMLElement>(null); const spacerRef = useRef<HTMLDivElement>(null);
  // How the pinned row fits at this width, and the full header's height once scrolled (with the 1px border
  // `.scrolled` adds): the spacer's height. Null until measured on a desktop width.
  const [fit, setFit] = useState<PinFit | null>(null); const [pinned, setPinned] = useState(false);
  // Measured on mount and again when the width, the fonts or the links change.
  useEffect(() => {
    const header = headerRef.current; if (!header) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    let frame = 0;
    const measure = () => {
      frame = 0; if (!desktop.matches) return;
      const height = measureCopy(header, "scrolled", copy => copy.getBoundingClientRect().height);
      const mode: PinMode = measureCopy(header, "scrolled pinned", linksFit) ? "row" : measureCopy(header, "scrolled pinned pin-tight", linksFit) ? "tight" : "off";
      setFit(last => last?.mode === mode && last.height === height ? last : { mode, height });
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    void document.fonts?.ready.then(later);
    window.addEventListener("resize", later); desktop.addEventListener("change", later);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", later); desktop.removeEventListener("change", later); };
  }, [items]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const listen = () => {
      setScrolled(window.scrollY > 8);
      const header = headerRef.current, spacer = spacerRef.current; if (!header || !spacer) return;
      // The spacer comes right after the header and is empty until the header is pinned, so its lower edge is always
      // where the full header ends.
      const pin = desktop.matches && !!fit && fit.mode !== "off" && spacer.getBoundingClientRect().bottom <= PIN_AT;
      if (pin === header.classList.contains("pinned")) return;
      setPinned(pin); setMegaId(null);
    };
    listen();
    window.addEventListener("scroll", listen, { passive: true }); window.addEventListener("resize", listen); desktop.addEventListener("change", listen);
    return () => { window.removeEventListener("scroll", listen); window.removeEventListener("resize", listen); desktop.removeEventListener("change", listen); };
  }, [fit]);
  return <><AnnouncementBar/><header ref={headerRef} className={`site-header ${scrolled ? "scrolled" : ""}${pinned ? " pinned" : ""}${fit?.mode === "tight" ? " pin-tight" : fit?.mode === "off" ? " no-pin" : ""}`} onMouseLeave={closeMega}><div className="shell header-inner"><div className="header-contact desktop-only"><HeaderPhone/><CurrencySelector/></div><nav className="desktop-nav desktop-only" aria-label="Main">{items.map(item => !item.children.length ? <MenuLink key={item.id} href={item.url} onMouseEnter={closeMega} onFocus={closeMega}>{item.title}</MenuLink> : item.url ? <MenuLink className="nav-button" href={item.url} onMouseEnter={() => openMega(item)} onFocus={() => openMega(item)} key={item.id}>{item.title}</MenuLink> : <button type="button" className="nav-button" aria-expanded={megaId === item.id} onClick={() => megaId === item.id ? closeMega() : openMega(item)} onMouseEnter={() => openMega(item)} onFocus={() => openMega(item)} key={item.id}>{item.title}</button>)}</nav><div className="mobile-only header-mobile-left"><button ref={hamburgerRef} className="hamburger" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><span/><span/></button><HeaderPhone compact/></div><Logo/><div className="header-actions"><Link className="icon-link" href="/collections/engagement" aria-label="Search"><SearchIcon/></Link><Link className="icon-link account-link" href="/account" aria-label="Account"><AccountIcon/><span className="account-label">Account</span></Link><button className="cart-trigger" aria-label="Open shopping bag" onClick={() => setOpen(true)}><BagIcon/><span className="cart-label">Bag</span> <span className="cart-badge">{count}</span></button></div></div><MegaMenu open={megaId !== null} item={panel} featured={featured}/></header><div ref={spacerRef} className="site-header-spacer" aria-hidden="true" style={pinned && fit ? { height: fit.height } : undefined}/><MobileMenu open={menu} menu={items} onClose={closeMenu}/><CartDrawer /></>;
}

