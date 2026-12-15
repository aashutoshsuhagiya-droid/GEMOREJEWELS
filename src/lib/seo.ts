import "server-only";

import type { Metadata } from "next";
import { adminRepository } from "./admin-repository";
import { normalizeSiteCanonical, siteUrl } from "@/shared/site-config";
import type { ProductAvailability } from "@/lib/inventory";
type JsonLdNode = Record<string, unknown>;

// fallbackImage: the picture a shared link shows when the page has no social image of its own (a blog story's cover).
export function metadataForPath(pathname: string, fallbackTitle: string, fallbackDescription: string, fallbackImage?: string): Metadata {
  const page = adminRepository.findSeoPage(pathname);
  const site = adminRepository.getSeoSite();
  const preferences = adminRepository.getSettings().preferences;
  const pageTitle = pathname === "/" && preferences.homePageTitle ? preferences.homePageTitle : page?.title || fallbackTitle;
  const title = site.titleTemplate.includes("{page}") ? site.titleTemplate.replaceAll("{page}", pageTitle) : site.titleTemplate || pageTitle;
  const description = pathname === "/" && preferences.metaDescription ? preferences.metaDescription : page?.description || fallbackDescription || site.defaultOg.description;
  const socialDescription = description || site.defaultOg.description;
  const image = pathname === "/" && preferences.socialSharingImage ? preferences.socialSharingImage : page?.ogImage || fallbackImage || site.defaultOg.image;
  const canonical = normalizeSiteCanonical(page?.canonical, pathname);

  return {
    title,
    description,
    alternates: preferences.automaticHreflang ? { canonical, languages: { "en-AU": canonical, "en-US": canonical, "x-default": canonical } } : { canonical },
    openGraph: {
      title: String(title),
      description: socialDescription,
      images: [{ url: image }],
      siteName: site.defaultOg.siteName,
      url: canonical,
      type: "website",
    },
    // The large picture card X (Twitter) shows for a shared link. WhatsApp and Facebook read the Open Graph tags above.
    twitter: { card: "summary_large_image", title: String(title), description: socialDescription, images: [image] },
    // Google Search Console's ownership check (Admin → SEO → Google). Checked again here: it is written into the page.
    verification: site.googleVerification && /^[A-Za-z0-9_-]{20,100}$/.test(site.googleVerification) ? { google: site.googleVerification } : undefined,
    robots: page?.status === "draft" ? { index: false, follow: false } : undefined,
  };
}

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function breadcrumbNode(pathname: string, finalLabel?: string): JsonLdNode | null {
  const segments = pathname.split("/").filter(Boolean);
  if (!segments.length) return null;

  return {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl("/") },
      ...segments.map((segment, index) => ({
        "@type": "ListItem",
        position: index + 2,
        name: index === segments.length - 1 && finalLabel
          ? finalLabel
          : segment.replaceAll("-", " ").replace(/\b\w/g, letter => letter.toUpperCase()),
        item: siteUrl(`/${segments.slice(0, index + 1).join("/")}`),
      })),
    ],
  };
}

export function jsonLdForPath(
  pathname: string,
  product?: { name: string; description: string; image: string; usdPrice: number; rating: number; reviewCount: number; availability?: ProductAvailability },
  faqs?: ReadonlyArray<{ question: string; answer: string }>,
) {
  const site = adminRepository.getSeoSite();
  const page = adminRepository.findSeoPage(pathname);
  const preferences = adminRepository.getSettings().preferences;
  const nodes: JsonLdNode[] = [];

  if (!product && page?.jsonLdType === "WebSite" && pathname === "/") {
    nodes.push({ "@type": "WebSite", name: site.defaultOg.siteName, url: siteUrl("/"), description: preferences.metaDescription || page.description || site.defaultOg.description });
  }

  // Who runs the site, for Google's knowledge panel: the name, the address of the site and its Instagram profile.
  if (!product && pathname === "/") {
    const handle = adminRepository.getSettings().instagramHandle.trim().replace(/^@/, "");
    nodes.push({ "@type": "Organization", name: site.defaultOg.siteName, url: siteUrl("/"), ...(/^[A-Za-z0-9._]{1,30}$/.test(handle) ? { sameAs: [`https://www.instagram.com/${handle}`] } : {}) });
  }

  if (!product && page?.jsonLdType === "Event") {
    nodes.push({ "@type": "Event", name: page.title, description: page.description, url: normalizeSiteCanonical(page.canonical, pathname), eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", eventStatus: "https://schema.org/EventScheduled" });
  }

  if (!product && page?.jsonLdType === "Article") {
    nodes.push({ "@type": "Article", headline: page.title, description: page.description, url: normalizeSiteCanonical(page.canonical, pathname), image: page.ogImage || site.defaultOg.image });
  }

  if (product && site.structuredData.product && page?.jsonLdType === "Product") {
    nodes.push({
      "@type": "Product",
      name: product.name,
      description: product.description,
      image: product.image,
      offers: {
        "@type": "Offer",
        priceCurrency: "USD",
        price: product.usdPrice,
        // InStock when any offered metal has stock, BackOrder for a made-to-order piece with none, otherwise OutOfStock.
        availability: `https://schema.org/${product.availability ?? "InStock"}`,
      },
      ...(product.reviewCount > 0 ? { aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: product.rating,
        reviewCount: product.reviewCount,
      } } : {}),
    });
  }

  if (pathname === "/faq" && site.structuredData.faq && page?.jsonLdType === "FAQPage") {
    nodes.push({
      "@type": "FAQPage",
      mainEntity: adminRepository.list("faqs").filter(faq => faq.published).sort((a, b) => a.position - b.position).map(faq => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    });
  }

  // Questions a page shows itself (the FAQ list at the bottom of a collection page). /faq, above, reads its own list.
  if (faqs?.length && site.structuredData.faq) {
    nodes.push({
      "@type": "FAQPage",
      mainEntity: faqs.map(faq => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    });
  }

  if (site.structuredData.breadcrumbs) {
    const breadcrumbs = breadcrumbNode(pathname, product?.name ?? page?.title);
    if (breadcrumbs) nodes.push(breadcrumbs);
  }

  if (!nodes.length) return null;
  if (nodes.length === 1) return { "@context": "https://schema.org", ...nodes[0] };
  return { "@context": "https://schema.org", "@graph": nodes };
}
