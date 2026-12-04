// "Share this product" on the product page (src/components/commerce/share-product.tsx):
// the address that is shared, and where each button sends the shopper.

export type ShareTarget = { id: "whatsapp" | "facebook" | "linkedin" | "pinterest"; label: string; href: string };

// The product's own address, without the metal or any other query, so every share of a piece is the same link.
export function productShareUrl(origin: string, slug: string) {
  return `${origin.replace(/\/+$/, "")}/products/${encodeURIComponent(slug)}`;
}

export function productShareTitle(name: string) {
  return `${name} from GEMOIRE`;
}

// Instagram is not here: it has no address a website can open to share a link.
// Pinterest gets the picture only when it is a web address; an image the admin uploaded is a data: URL.
export function shareTargets({ url, title, image }: { url: string; title: string; image?: string }): ShareTarget[] {
  const address = encodeURIComponent(url);
  const media = image && /^https?:\/\//i.test(image) ? `&media=${encodeURIComponent(image)}` : "";
  return [
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${address}` },
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${address}` },
    { id: "pinterest", label: "Pinterest", href: `https://www.pinterest.com/pin/create/button/?url=${address}${media}&description=${encodeURIComponent(title)}` },
  ];
}
