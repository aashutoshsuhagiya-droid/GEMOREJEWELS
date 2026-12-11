import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./storefront.css";
import { CartProvider } from "@/components/commerce/cart-store";
import { CurrencyProvider } from "@/components/commerce/currency-store";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { metadataForPath } from "@/lib/seo";
import { adminRepository } from "@/lib/admin-repository";
import { WelcomeOffer } from "@/components/marketing/welcome-offer";
import { siteImage } from "@/lib/site-image-store";
import { welcomeOfferConfig } from "@/lib/welcome-offer";
import { storefrontMenus } from "@/lib/menu-store";
import { resolveMenuItems } from "@/lib/menus";
import { headers } from "next/headers";
import { hasPrivateStorefrontAccess } from "@/lib/private-storefront-access";
import { PrivateStorefrontGate } from "@/components/marketing/private-storefront-gate";
import { GoogleAnalytics } from "@/components/seo/google-analytics";

const editorial = localFont({
  src: "./fonts/cormorant-garamond-latin-variable.woff2",
  weight: "300 700",
  style: "normal",
  variable: "--font-editorial",
  display: "swap",
  preload: true,
  adjustFontFallback: "Times New Roman",
  fallback: ["Georgia", "serif"],
});
const ui = localFont({
  src: "./fonts/geist-latin-variable.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-ui",
  display: "swap",
  preload: true,
  adjustFontFallback: "Arial",
  fallback: ["Arial", "sans-serif"],
});

export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata { return metadataForPath("/", "Fine lab-grown diamond jewellery", "Fine lab-grown diamond jewellery, considered for a lifetime."); }

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const requestPath = (await headers()).get("x-gemoire-pathname") ?? "";
  const settings = adminRepository.getSettings();
  // The mega menu lists the collections whose "Show in the header menu" is on (Admin → Collections) and that are not
  // hidden, in the menu order set there. Only those can supply the featured tile.
  const collectionRecords = adminRepository.list("collections").filter(collection => collection.homepage && !collection.hidden).sort((a, b) => a.homepageOrder - b.homepageOrder);
  // The header and footer menus (Admin → Menus). The header menu's automatic "Collections" item lists the collections
  // above, in their menu order.
  const placedMenus = adminRepository.menus(db => storefrontMenus(db));
  const autoLists = { "header-collections": collectionRecords.map(({ name, slug }) => ({ title: name, url: `/collections/${slug}` })) };
  const mainMenu = resolveMenuItems(placedMenus.header?.items ?? [], autoLists);
  const footerMenu = resolveMenuItems(placedMenus.footer?.items ?? [], autoLists);
  const products = adminRepository.listProducts().filter(product => product.status === "active");
  const featureId = collectionRecords.find(collection => collection.megaProductId)?.megaProductId;
  const featureProduct = products.find(product => product.id === featureId) ?? products.find(product => product.featured);
  const featured = featureProduct ? { slug: featureProduct.slug, name: featureProduct.name, image: featureProduct.images.find(image => image.isPrimary)?.src ?? featureProduct.images[0]?.src ?? "", priceUsd: featureProduct.priceUsd } : undefined;
  // The welcome offer popup. It gets what it shows, never the code or the discount's id: client component props are
  // written into the page's HTML. null while the offer is not live.
  const welcome = adminRepository.getWelcomeOffer();
  const welcomeOffer = welcome.live && welcome.discount ? welcomeOfferConfig(welcome.settings, welcome.discount) : null;
  const welcomePicture = siteImage("welcome.picture").src;
  const privateStore = Boolean(requestPath && !requestPath.startsWith("/admin") && !requestPath.startsWith("/login") && settings.preferences.privateMode && settings.storefrontPassword && !(await hasPrivateStorefrontAccess(settings.storefrontPassword)));
  return <html lang="en" className={`${editorial.variable} ${ui.variable}`}><body>{privateStore ? <PrivateStorefrontGate storeName={settings.storeName}/> : <><a href="#top" className="skip-link">Skip to main content</a><CurrencyProvider><CartProvider><Header menu={mainMenu} featured={featured}/>{children}<Footer menu={footerMenu}/><WelcomeOffer config={welcomeOffer} picture={welcomePicture}/></CartProvider></CurrencyProvider><GoogleAnalytics id={adminRepository.getSeoSite().gaMeasurementId ?? ""}/></>}</body></html>;
}
