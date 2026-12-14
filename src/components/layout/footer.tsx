import type { CSSProperties } from "react";
import type { StorefrontMenuItem } from "@/lib/menus";
import { MenuLink } from "@/components/layout/menu-link";
import { CurrencyRatesIndicator, CurrencyRegionLabel } from "@/components/commerce/currency-store";
import { FooterNewsletter } from "@/components/layout/footer-newsletter";

const SOCIAL_LINKS = [
  { id: "instagram", label: "Instagram", icon: "/icons/social/instagram.svg" },
  { id: "tiktok", label: "TikTok", icon: "/icons/social/tiktok.svg" },
  { id: "facebook", label: "Facebook", icon: "/icons/social/facebook.svg" },
  { id: "youtube", label: "YouTube", icon: "/icons/social/youtube.svg" },
  { id: "pinterest", label: "Pinterest", icon: "/icons/social/pinterest.svg" },
  { id: "linkedin", label: "LinkedIn", icon: "/icons/social/linkedin.svg" },
] as const;

const PAYMENT_METHODS = [
  { id: "visa", label: "Visa", icon: "/icons/payments/visa.svg" },
  { id: "mastercard", label: "Mastercard", icon: "/icons/payments/mastercard.svg" },
  { id: "amex", label: "American Express", icon: "/icons/payments/amex.svg" },
  { id: "paypal", label: "PayPal", icon: "/icons/payments/paypal.svg" },
] as const;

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
              {SOCIAL_LINKS.map((item) => (
                <a key={item.id} href="#top" aria-label={item.label} title={item.label} className="footer-social">
                  <img src={item.icon} alt="" width={18} height={18} className="footer-social-icon" aria-hidden="true" />
                </a>
              ))}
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
          <div className="footer-payments" aria-label="Accepted payment methods">
            {PAYMENT_METHODS.map((method) => (
              <img
                key={method.id}
                src={method.icon}
                alt={method.label}
                title={method.label}
                width={47}
                height={30}
                className="payment-badge"
              />
            ))}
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
