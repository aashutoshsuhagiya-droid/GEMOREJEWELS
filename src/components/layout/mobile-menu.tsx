"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { CjIcon } from "@/components/cj/cj-icon";
import type { NavigationItem } from "@/components/cj/navigation";
import { Logo } from "./logo";

export function MobileMenu({ open, navigation, onClose }: { open: boolean; navigation: NavigationItem[]; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useDialogFocus(panel, onClose, open);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const media = window.matchMedia("(min-width: 1024px)");
    const handle = () => { if (media.matches) onClose(); };
    media.addEventListener("change", handle);
    return () => { document.body.style.overflow = previous; media.removeEventListener("change", handle); };
  }, [open, onClose]);

  return <aside ref={panel} id="storefront-mobile-menu" className={`mobile-menu${open ? " open" : ""}`} role="dialog" aria-modal={open ? true : undefined} aria-label="Main navigation" aria-hidden={!open} inert={!open}>
    <div className="mobile-menu-top"><Logo/><button type="button" className="mobile-menu-close" data-autofocus onClick={onClose} aria-label="Close menu"><CjIcon name="close"/></button></div>
    <form action="/collections/all" className="mobile-search-form"><label className="sr-only" htmlFor="mobile-jewelry-search">Search jewelry</label><input id="mobile-jewelry-search" className="mobile-search" type="search" name="q" placeholder="Search jewelry and settings" required/><button type="submit" aria-label="Search"><CjIcon name="search"/></button></form>
    <nav aria-label="Mobile navigation">{navigation.map(item => <details key={item.id}><summary>{item.label}<CjIcon name="chevron" size={16}/></summary><Link className="mobile-shop-all" href={item.href} onClick={onClose}>Explore {item.label.toLowerCase()}<CjIcon name="arrow" size={18}/></Link>{item.groups.map(group => <div className="mobile-link-group" key={group.label}><h3>{group.label}</h3>{group.links.map(link => <Link href={link.href} key={`${link.label}-${link.href}`} onClick={onClose}>{link.label}</Link>)}</div>)}</details>)}</nav>
    <div className="mobile-utility"><Link href="/account" onClick={onClose}>Your account<CjIcon name="account" size={20}/></Link><Link href="/showroom" onClick={onClose}>Visit a showroom<CjIcon name="pin" size={20}/></Link><p>AUD / USD · Crafted for your story</p></div>
  </aside>;
}