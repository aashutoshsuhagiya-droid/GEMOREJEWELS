import type { CSSProperties } from "react";
import type { StorefrontMenuItem } from "@/lib/menus";
import { MenuLink } from "@/components/layout/menu-link";
import { CurrencyRatesIndicator, CurrencyRegionLabel } from "@/components/commerce/currency-store";
import { FooterNewsletter } from "@/components/layout/footer-newsletter";

// The link columns come from the menu shown in the footer (Admin → Menus, src/lib/menus.ts): each top-level item is a
// column heading and its sub-items are the column's links. The root layout resolves the menu on the server.
export function Footer({ menu = [] }: { menu?: StorefrontMenuItem[] }) {
  return (
    <footer className="footer">
      <div className="shell">
        <div className="footer-newsletter">
          <h3>Join the Club</h3>
          <FooterNewsletter />
        </div>
        <div className="footer-grid" style={{ "--footer-columns": Math.max(1, menu.length) } as CSSProperties}>
          <div>
            <div className="logo">
              <span className="logo-main">GEMOIRE</span>
              <span className="logo-sub">Jewels that hold time</span>
            </div>
            <p>Fine jewellery with a considered point of view, made for the moments you carry forward.</p>
            <div className="footer-socials">
              {["IG", "TT", "FB", "YT", "P", "in"].map((s, idx) => {
                const labels = ["Instagram", "TikTok", "Facebook", "YouTube", "Pinterest", "LinkedIn"];
                return <a key={s} href="#top" aria-label={labels[idx]} className="footer-social">{s}</a>;
              })}
            </div>
          </div>
          {menu.map((group) => (
            <div key={group.id}>
              <h4>{group.url ? <MenuLink href={group.url}>{group.title}</MenuLink> : group.title}</h4>
              <div className="footer-links">
                {group.children.map((link) => (
                  <MenuLink key={link.id} href={link.url}>{link.title}</MenuLink>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="footer-bottom">
          <div className="footer-payments">
            <span className="payment-pill">Visa</span>
            <span className="payment-pill">Mastercard</span>
            <span className="payment-pill">Amex</span>
            <span className="payment-pill">PayPal</span>
          </div>
          <div className="footer-legal">
            <span>Secure checkout · SSL encrypted</span>
            <CurrencyRegionLabel />
            <CurrencyRatesIndicator />
            <span>Shipping · Returns · Payment · Privacy · Terms</span>
            <span>© 2026 GEMOIREJEWELSLLP</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
