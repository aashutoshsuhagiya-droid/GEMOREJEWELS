"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnnouncementBar } from "./announcement-bar";
import { Logo } from "./logo";
import { MobileMenu } from "./mobile-menu";
import { CartDrawer } from "@/components/commerce/cart-drawer";
import { useCart } from "@/components/commerce/cart-store";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { CjIcon } from "@/components/cj/cj-icon";
import { CjMegaMenu } from "@/components/cj/cj-mega-menu";
import { CjButton } from "@/components/cj/cj-button";
import { storefrontNavigation, type HeaderCollection, type HeaderFeature } from "@/components/cj/navigation";

export type { HeaderCollection, HeaderFeature } from "@/components/cj/navigation";

export function Header({ collections = [], featured, cities = [] }: { collections?: HeaderCollection[]; featured?: HeaderFeature; cities?: string[] }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoringFocus = useRef(false);
  const header = useRef<HTMLElement>(null);
  const searchPanel = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const { count, setOpen } = useCart();
  const navigation = storefrontNavigation(cities, collections);
  const activeItem = navigation.find(item => item.id === activeMenu);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  useDialogFocus(searchPanel, () => setSearchOpen(false), searchOpen);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  useEffect(() => {
    setActiveMenu(null);
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);
  useEffect(() => {
    if (!searchOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [searchOpen]);

  function cancelClose() { if (closeTimer.current) clearTimeout(closeTimer.current); }
  function showMenu(id: string) { cancelClose(); setActiveMenu(id); }
  function scheduleClose() { cancelClose(); closeTimer.current = setTimeout(() => setActiveMenu(null), 180); }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
  return <>
    <a className="skip-link" href="#storefront-content">Skip to content</a>
    <AnnouncementBar/>
    <header ref={header} className={`site-header${scrolled ? " scrolled" : ""}`}
      onMouseLeave={scheduleClose} onMouseEnter={cancelClose}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setActiveMenu(null); }}
      onKeyDown={event => { if (event.key === "Escape") { const link = header.current?.querySelector<HTMLElement>(`[data-nav-id="${activeMenu}"]`); setActiveMenu(null); if (link && document.activeElement !== link) { restoringFocus.current = true; link.focus(); } } }}>
      <div className="shell header-inner">
        <button type="button" className="icon-link mobile-only" aria-label="Open menu" aria-expanded={mobileOpen} aria-controls="storefront-mobile-menu" onClick={() => setMobileOpen(true)}><CjIcon name="menu"/></button>
        <Logo/>
        <div className="header-actions">
          <button type="button" className="icon-link desktop-only" aria-label="Search jewelry" aria-haspopup="dialog" aria-expanded={searchOpen} aria-controls="storefront-search" onClick={() => setSearchOpen(true)}><CjIcon name="search"/></button>
          <Link className="icon-link account-link desktop-only" href="/account" aria-label="Your account"><CjIcon name="account"/><span>Account</span></Link>
          <button type="button" className="icon-link cart-trigger" aria-label={`Open cart, ${count} ${count === 1 ? "item" : "items"}`} aria-haspopup="dialog" onClick={() => setOpen(true)}><CjIcon name="bag"/><span className="cart-badge">{count}</span></button>
        </div>
      </div>
      <div className="cj-nav-strip">
        <nav className="shell desktop-nav" aria-label="Main navigation">
          {navigation.map(item => <Link key={item.id} href={item.href} className={`cj-nav-link${activeMenu === item.id ? " is-open" : ""}`} data-nav-id={item.id}
            aria-expanded={activeMenu === item.id} aria-controls={activeMenu === item.id ? `mega-${item.id}` : undefined}
            onMouseEnter={() => showMenu(item.id)} onFocus={() => { if (restoringFocus.current) restoringFocus.current = false; else showMenu(item.id); }}
            onClick={() => setActiveMenu(null)}
            onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); showMenu(item.id); requestAnimationFrame(() => header.current?.querySelector<HTMLElement>(`#mega-${item.id} a`)?.focus()); } }}>
            {item.label}{item.chevron ? <CjIcon className="cj-nav-chevron" name="chevron" size={10}/> : null}
          </Link>)}
        </nav>
        {activeItem ? <CjMegaMenu item={activeItem} featured={featured} onNavigate={() => setActiveMenu(null)}/> : null}
      </div>
    </header>
    <MobileMenu open={mobileOpen} navigation={navigation} onClose={closeMobile}/>
    <CartDrawer/>
    {searchOpen ? <div className="modal-backdrop" onMouseDown={() => setSearchOpen(false)}>
      <div ref={searchPanel} id="storefront-search" className="modal cj-search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title" onMouseDown={event => event.stopPropagation()}>
        <div className="drawer-head"><h2 id="search-title">Find your forever piece</h2><button type="button" className="icon-link" aria-label="Close search" onClick={() => setSearchOpen(false)}><CjIcon name="close"/></button></div>
        <form action="/collections/all" className="cj-search-form"><label htmlFor="jewelry-search">Search jewelry, shapes and settings</label><input id="jewelry-search" name="q" type="search" placeholder="Try oval, halo or yellow gold" data-autofocus required/><CjButton type="submit">Search<CjIcon name="search" size={18}/></CjButton></form>
      </div>
    </div> : null}
    <div id="storefront-content" tabIndex={-1}/>
  </>;
}
