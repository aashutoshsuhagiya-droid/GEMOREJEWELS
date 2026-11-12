export type HeaderCollection = { id: string; name: string; slug: string };
export type HeaderFeature = { slug: string; name: string; image: string; priceAud: number };
export type NavigationLink = { label: string; href: string };
export type NavigationGroup = { label: string; links: NavigationLink[] };
export type NavigationItem = { id: string; label: string; href: string; chevron: boolean; groups: NavigationGroup[] };

const collectionLink = (label: string, slug: string, query?: Record<string, string>): NavigationLink => ({ label, href: `/collections/${slug}${query ? `?${new URLSearchParams(query)}` : ""}` });
export const ringStyles = [
  { label: "Solitaire", value: "Solitaire" }, { label: "Bezel", value: "Bezel" },
  { label: "Toi Et Moi", value: "Toi et Moi" }, { label: "Three Stone", value: "Three-Stone" },
  { label: "Halo", value: "Halo" }, { label: "East-West", value: "East-West" },
];
export const gemShapes = ["Round", "Oval", "Pear", "Emerald", "Radiant", "Cushion", "Marquise", "Princess", "Asscher", "Heart"];

export function storefrontNavigation(cities: string[], collections: HeaderCollection[] = []): NavigationItem[] {
  const metals = ["Platinum", "18ct Yellow Gold", "18ct Rose Gold", "18ct White Gold"];
  return [
    { id: "engagement", label: "ENGAGEMENT RINGS", href: "/collections/engagement", chevron: true, groups: [
      { label: "Discover", links: [{ label: "Build a Ring", href: "/custom-design" }, collectionLink("All Engagement Rings", "engagement"), collectionLink("New Arrivals", "engagement", { new: "1" }), { label: "Custom-Made", href: "/custom-design#how-it-works" }, collectionLink("Ready-to-Ship", "ready-to-ship")] },
      { label: "By style", links: ringStyles.map(style => collectionLink(style.label, style.value === "Three-Stone" ? "wedding" : "engagement", { setting: style.value })) },
      { label: "By metal", links: metals.map(metal => collectionLink(metal, "engagement", { metal })) },
      { label: "Our collections", links: [...collections.map(collection => collectionLink(collection.name, collection.slug)), { label: "Find your setting", href: "/custom-design#find-your-setting" }] },
    ] },
    { id: "wedding", label: "WEDDING RINGS", href: "/collections/wedding", chevron: true, groups: [
      { label: "Women's", links: [collectionLink("All Women's Rings", "wedding"), ...["Pavé", "Curved", "Accents"].map(q => collectionLink(q, "wedding", { q }))] },
      { label: "Men's", links: [collectionLink("All Men's Rings", "wedding"), ...["Classic", "Multi-Colour", "Unique"].map(q => collectionLink(q, "wedding", { q }))] },
      { label: "By metal", links: metals.map(metal => collectionLink(metal, "wedding", { metal })) },
      { label: "Make it yours", links: [{ label: "Personalisation", href: "/custom-design" }, { label: "Ring sizing", href: "/faq" }, { label: "Visit a showroom", href: "/showroom" }] },
    ] },
    { id: "fine-jewelry", label: "FINE JEWELRY", href: "/collections/fine-jewelry", chevron: true, groups: [
      { label: "Fine jewelry", links: [collectionLink("All Fine Jewelry", "fine-jewelry"), collectionLink("Rings", "fine-jewelry", { q: "ring" }), collectionLink("Earrings", "fine-jewelry", { q: "earring, hoop, drop" }), collectionLink("Bracelets", "fine-jewelry", { q: "bracelet" })] },
      { label: "Everyday diamonds", links: [collectionLink("Chains", "fine-jewelry", { q: "chain" }), collectionLink("Pendants", "fine-jewelry", { q: "pendant" }), collectionLink("New Arrivals", "fine-jewelry", { new: "1" })] },
      { label: "A meaningful gift", links: [{ label: "Gifts", href: "/gifts" }, { label: "Gift cards", href: "/gifts#gift-cards" }, { label: "Personalisation", href: "/gifts#personalisation" }] },
      { label: "The GEMOIRE difference", links: [{ label: "Our promise", href: "/our-promise" }, { label: "Lifetime care", href: "/our-difference" }, { label: "Our makers", href: "/our-makers" }] },
    ] },
    { id: "custom-design", label: "CUSTOM DESIGN", href: "/custom-design", chevron: false, groups: [
      { label: "Your ring, your way", links: [{ label: "How it works", href: "/custom-design#how-it-works" }, { label: "Build a Ring", href: "/custom-design#shapes" }, { label: "Find your setting", href: "/custom-design#find-your-setting" }] },
      { label: "Gem shapes", links: gemShapes.slice(0, 5).map(shape => collectionLink(shape, "engagement", { shape })) },
      { label: "More shapes", links: gemShapes.slice(5).map(shape => collectionLink(shape, "engagement", { shape })) },
      { label: "Here to help", links: [{ label: "Diamond education", href: "/faq" }, { label: "Book a consultation", href: "/showroom" }, { label: "Our craft", href: "/our-makers" }] },
    ] },
    { id: "gifts", label: "GIFTS", href: "/gifts", chevron: true, groups: [
      { label: "Considered gifts", links: [{ label: "All gifts", href: "/gifts" }, { label: "Gift cards", href: "/gifts#gift-cards" }, { label: "Personalisation", href: "/gifts#personalisation" }, collectionLink("Ready-to-Ship", "ready-to-ship")] },
      { label: "Visit a showroom", links: cities.slice(0, 3).map(city => ({ label: city, href: `/showroom?${new URLSearchParams({ city })}` })) },
      { label: "Across India", links: cities.slice(3).map(city => ({ label: city, href: `/showroom?${new URLSearchParams({ city })}` })) },
      { label: "Client care", links: [{ label: "Shipping & returns", href: "/faq" }, { label: "Lifetime warranty", href: "/our-difference" }, { label: "Contact us", href: "mailto:hello@gemoirejewels.com" }] },
    ] },
  ];
}
