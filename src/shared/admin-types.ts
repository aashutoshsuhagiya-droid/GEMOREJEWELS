import type { DiamondSizePrices } from "@/lib/diamond-sizes";
import type { MetalPrices } from "@/lib/product-options";
import type { Metal } from "@/data/products";
import type { Discount as DiscountRecord, OrderDiscount } from "@/lib/discounts";

// A discount is the record of src/lib/discounts.ts, where all of its rules are.
export type Discount = DiscountRecord;

export type RecordStatus = "active" | "draft" | "archived";
export type OrderStatus = "Pending" | "Processing" | "Crafting" | "Shipped" | "Delivered" | "Cancelled";
export type PaymentStatus = "Paid" | "Pending" | "Refunded";
export type InvoiceStatus = "paid" | "due" | "refunded" | "credit-note";
export type ProductImage = { src: string; alt: string; isPrimary: boolean };

export type AdminProduct = {
  jewelryType: "ring" | "earring" | "bracelet" | "necklace" | "loose-stone";
  id: string; slug: string; name: string; collectionIds: string[]; metal: string[]; shape: string; setting: string;
  carat: string; clarity: string; color: string; priceAud: number; priceUsd: number; cost: number; sku: string;
  stock: number; igeCertNo: string; images: ProductImage[]; hoverImage?: string; badges: string[]; description: string;
  // metaobjects: the entries of Admin → Metaobjects the product has, by definition id (src/lib/metaobjects.ts).
  metaobjects?: Record<string, string[]>;
  details?: string; seoTitle?: string; seoDescription?: string; ogImage?: string; jsonLdEnabled?: boolean;
  readyToShip: boolean; featured: boolean; status: RecordStatus; createdAt: string; rating: number; reviewCount: number; baseCurrency?: "USD";
  // Diamond size dropdown on the product page (src/lib/diamond-sizes.ts). Absent on older records, which means off.
  diamondSizeOptions?: boolean; diamondSizePrices?: DiamondSizePrices;
  // metal lists the metals the product is offered in, the one it opens on first. metalPrices holds what each adds
  // to the price (src/lib/product-options.ts). Older records have no metalPrices and offer the four original metals.
  metalPrices?: MetalPrices;
  // Stock is counted per metal (src/lib/inventory.ts). stockByMetal holds what is Available in each metal: whole
  // numbers, below 0 for a made-to-order piece sold with nothing in stock. Only the server changes it, and writes the
  // history with it (src/lib/inventory-store.ts). It also sets `stock` on every write: the offered metals' Available
  // added up, a negative counted as 0. continueSelling keeps a metal with nothing Available on sale. lowStockAt is
  // where a row starts to show as Low: 5 when absent, 0 for never.
  stockByMetal?: Partial<Record<Metal, number>>; continueSelling?: boolean; lowStockAt?: number;
  // One optional video, the last thumbnail of the product page's gallery (src/lib/site-videos.ts). width, height and
  // duration are known for an uploaded file. Older records have none.
  video?: { src: string; width?: number; height?: number; duration?: number | null };
};
// metal is written by checkout since stock is counted per metal. Older lines have it only inside the variant text.
export type OrderItem = { productId: string; variant: string; qty: number; lineTotal: number; hsnCode: string; metal?: Metal };
// by: who did it, for entries written since Admin → Orders has its own page. comment: a note the admin left on the
// timeline (stage holds its text); it is never read as a stage.
export type OrderTimelineEntry = { stage: string; at: string; by?: string; comment?: boolean };
// Where an order's pieces go: copied from the checkout or the draft when the order is placed, so a later change to
// the customer's record does not change where a sent parcel went. Orders from before read the customer's address.
export type OrderShipTo = { name: string; address: string; phone?: string };
export type Order = {
  id: string; code: string; customerId: string; items: OrderItem[]; subtotal: number; gstRate: number; gstAmount: number;
  shipping: number; totalAud: number; totalUsd: number; status: OrderStatus; paymentStatus: PaymentStatus; paymentMethod: string;
  createdAt: string; timeline: OrderTimelineEntry[]; craftStage: 0 | 1 | 2 | 3; trackingCode?: string; notes?: string;
  // Typed in Mark as fulfilled (src/lib/order-index.ts reads them). tags and archived are the admin's own filing:
  // an archived order leaves the Open view. source: "Draft order" for an order made in the admin.
  carrier?: string; trackingUrl?: string; tags?: string[]; archived?: boolean; source?: "Online Store" | "Draft order"; shipTo?: OrderShipTo;
  discountCode?: string; discountAmount?: number; baseCurrency?: "USD";
  // Each discount the order used (src/lib/discounts.ts), with what it took off. discountAmount is their total and
  // discountCode their labels joined with ", ", which is what the invoice prints. Orders from before have neither list.
  discounts?: OrderDiscount[];
  // Set on an order paid with the Shop Pay button (src/lib/shop-pay-server.ts): the source identifier of its
  // Shop Pay session and the receipts Shopify returned for it. Such an order is marked paid only after Shopify confirms.
  shopPay?: { sourceIdentifier: string; receiptTokens?: string[] };
};
export type Customer = { id: string; name: string; email: string; tags: string[]; totalSpent: number; orderCount: number; notes: string; address: string; createdAt: string; vasStatus: "Active" | "None"; baseCurrency?: "USD" };
export type InvoiceLine = { desc: string; hsn: string; qty: number; rate: number; amount: number };
export type InvoiceBillingSnapshot = { storeName: string; gstin: string; cin: string; gstRate: number; splitGst: boolean; footer: string; bankDetails: { accountName: string; bankName: string; accountNumber: string; bic: string } };
export type Invoice = { id: string; number: string; orderId: string; customerId: string; issuedAt: string; dueAt: string; lines: InvoiceLine[]; subtotal: number; cgst: number; sgst: number; shipping: number; totalAud: number; totalUsd: number; status: InvoiceStatus; stampDate?: string; creditNoteId?: string; method?: string; discountCode?: string; discountAmount?: number; billingSnapshot?: InvoiceBillingSnapshot; baseCurrency?: "USD" };
export type CreditNote = { id: string; number: string; invoiceId: string; orderId: string; amount: number; reason: string; createdAt: string; baseCurrency?: "USD" };
// A condition an automatic collection reads from a product. The fields, their relations and what a value may be are in
// src/lib/collection-rules.ts, which is the only place that decides whether a product matches.
export type CollectionCondition = { field: string; relation: string; value: string };
export type CollectionRule = { match: "all" | "any"; conditions: CollectionCondition[] };
// description is the one-line intro under the page title, coverImage the share image, and homepage the "Show in the
// header menu" switch. A record whose slug is one of src/data/built-in-collections.ts is that built-in page's own
// record: its products come from the rule in the code and its productIds mean nothing.
export type Collection = {
  id: string; name: string; slug: string; description: string; coverImage: string; productIds: string[]; homepage: boolean; homepageOrder: number; megaProductId?: string; revenue30d: number; baseCurrency?: "USD";
  eyebrow?: string;       // the small line above the title
  about?: string;         // limited rich text for the About section. Absent: never set. "": deliberately empty
  hidden?: boolean;       // absent or false: visible
  rule?: CollectionRule;  // present: automatic. Absent: products are chosen by hand
};
// phone is set by the welcome offer popup (src/lib/welcome-offer.ts): "+" and 8 to 15 digits. Absent on every other record.
export type Subscriber = { id: string; email: string; addedAt: string; source: string; unsubscribed: boolean; phone?: string };
export type InstagramItem = { id: string; src: string; productId?: string; position: number; underReview: boolean };
export type SeoPage = { id: string; pageType: "home" | "collection" | "product" | "faq" | "showroom" | "404" | "cart" | "checkout"; slug: string; title: string; description: string; canonical: string; ogImage: string; jsonLdType: "WebSite" | "Product" | "FAQPage" | "Event" | "Article"; status: "published" | "draft" };
export type SeoSite = { id: "site"; titleTemplate: string; defaultOg: { image: string; siteName: string; description: string }; structuredData: { product: boolean; faq: boolean; breadcrumbs: boolean }; lastGenerated: string;
  // Admin → SEO → Sitemap & Robots and Google (src/lib/seo-rules.ts). Absent or "": the site's own robots.txt, no Google code.
  robotsTxt?: string; googleVerification?: string; gaMeasurementId?: string };
export type RedirectRule = { id: string; from: string; to: string; type: 301 | 302; hits: number; active: boolean };
export type SeoAnalytics = { id: "analytics"; topTerms: Array<{ term: string; clicks: number; ctr: number; position: number; trend: "up" | "down" }>; landingPages: Array<{ page: string; clicks: number; impressions: number }>; vitals: { LCP: number; CLS: number; INP: number }; orphanedPages: number; notFoundClicks: number };
export type Faq = { id: string; question: string; answer: string; position: number; published: boolean };
// "pending": sent from the /reviews page's form and not shown anywhere until it is published in Admin → Reviews.
// productId is "" for a review of the whole experience rather than one piece. email (only from the form) is shown to
// the admin and never on the site.
export type Review = { id: string; productId: string; customerName: string; city: string; rating: number; quote: string; status: "published" | "hidden" | "pending"; reply?: string; createdAt: string; platform?: "Google" | "Trustpilot" | "Jagga" | "Facebook"; externalUrl?: string; productImage?: string; email?: string; source?: "reviews-page" };
// body: HTML in the set of src/lib/blog-content.ts (older posts: paragraphs and four tags, read the same way).
// category is the post's blog (Shopify's "Blog"). publishDate is when it shows: a draft never, a published post
// from that time. The optional fields came with Admin → Blog posts in Shopify's layout.
export type BlogPost = { id: string; title: string; slug: string; cover: string; body: string; category: string; publishDate: string; excerpt: string; status: "draft" | "published"; coverAlt?: string; author?: string; tags?: string[]; seoTitle?: string; seoDescription?: string; createdAt?: string; editedAt?: string };
export type Booking = { id: string; name: string; email: string; city: string; date: string; preferredTime: string; status: "New" | "Confirmed" | "No-show" };
export type CraftStage = { id: string; orderId: string; stage: 0 | 1 | 2 | 3; dates: string[]; expectedDates: string[]; blocked?: boolean; note?: string };
export type QuizQuestion = { id: string; question: string; answers: string[]; position: number };
export type QuizOutcome = { id: string; first: number; second: number; styles: string[] };
export type ShippingRate = { id: "express" | "standard"; name: string; cost: number; minDays: number; maxDays: number };
export type ShippingZone = { id: string; name: string; rates: ShippingRate[] };
// The welcome offer popup (Admin → Welcome offer). The rules and the defaults are in src/lib/welcome-offer.ts.
export type WelcomeOfferSettings = {
  enabled: boolean;
  discountId: string;      // the id of a Discount, or "" when none is chosen
  heading: string;         // 60 characters at most
  text: string;            // 140 characters at most
  delaySeconds: number;    // a whole number from 5 to 600
  exitIntent: boolean;
  askPhone: boolean;
  showAgainDays: number;   // a whole number from 1 to 90
};
export type CrawlerSignature = { id: string; name: string; token: string; createdAt: string };
export type StorePreferences = {
  privateMode: boolean;
  restrictB2B: boolean;
  socialSharingImage: string;
  homePageTitle: string;
  metaDescription: string;
  automaticHreflang: boolean;
  trustedDomains: string[];
  crawlerSignatures: CrawlerSignature[];
};
export type StoreSettings = {
  id: "settings";
  storeName: string;
  storefrontPassword?: string;
  currencyPair: string;
  baseCurrency?: "USD";
  locale: string;
  timezone: string;
  freeShippingThreshold: number;
  shippingZones: ShippingZone[];
  paymentEnabled: boolean;
  bankDetails: { accountName: string; bankName: string; accountNumber: string; bic: string };
  cities: string[];
  billing: { prefix: string; gstin: string; cin: string; gstRate: number; splitGst: boolean; ringHsn: string; earringHsn: string; braceletHsn: string; autoEmail: boolean; footer: string };
  igi: { issuer: string; certificateUrl: string };
  instagramConnected: boolean;
  quizPublished: boolean;
  instagramHandle: string;
  welcomeOffer: WelcomeOfferSettings;
  preferences: StorePreferences;
};
export type EntityName = "products" | "orders" | "customers" | "invoices" | "creditNotes" | "collections" | "discounts" | "subscribers" | "instagram" | "seoPages" | "redirects" | "faqs" | "reviews" | "blog" | "bookings" | "craft" | "quizQuestions" | "quizOutcomes";
export type EntityMap = { products: AdminProduct; orders: Order; customers: Customer; invoices: Invoice; creditNotes: CreditNote; collections: Collection; discounts: Discount; subscribers: Subscriber; instagram: InstagramItem; seoPages: SeoPage; redirects: RedirectRule; faqs: Faq; reviews: Review; blog: BlogPost; bookings: Booking; craft: CraftStage; quizQuestions: QuizQuestion; quizOutcomes: QuizOutcome };
