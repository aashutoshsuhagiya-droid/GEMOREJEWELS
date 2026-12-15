import "server-only";

import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type {
  AdminProduct, Booking, Collection, CraftStage, CreditNote, Customer, Discount, EntityMap, EntityName, Faq, InstagramItem,
  Invoice, InvoiceBillingSnapshot, Order, OrderStatus, PaymentStatus, QuizOutcome, QuizQuestion, RedirectRule, Review, SeoAnalytics, SeoPage, SeoSite,
  StorePreferences, StoreSettings, Subscriber, BlogPost
} from "@/shared/admin-types";
import { siteUrl } from "@/shared/site-config";
import { sqliteDatabasePath, videoDirectory } from "@/lib/sqlite-storage";
import { videoSrcProblem, type SiteVideoSetting, type SiteVideoSettings } from "@/lib/site-videos";
import { STATIC_USD_RATES } from "@/lib/currency";
import { inferJewelryType, migrateProductJewelryTypes } from "@/lib/jewelry-type";
import { diamondSizeChoices, type DiamondSizeChoice } from "@/lib/diamond-sizes";
import { caratChoices, metalChoices, parseMetal, productPrice, type MetalChoice } from "@/lib/product-options";
import type { Metal } from "@/data/products";
import { engravingError, engravingText, normalizeEngraving } from "@/lib/engraving";
import { isRingSize, ringSizeText } from "@/lib/ring-sizes";
import type { SiteImageOverride, SiteImageOverrides } from "@/lib/site-images";
import { WELCOME_OFFER_DEFAULTS, normalizeWelcomeOffer, welcomeOfferState } from "@/lib/welcome-offer";
import { CHECKOUT_ACTOR, checkoutStockProblem, isOpenOrder, productAvailability, soldOutMetals, storedAvailable, type AdjustmentRequest, type InventoryEvent, type ProductAvailability } from "@/lib/inventory";
import { adjustStock, changeStock, clearInventoryLog, createInventoryLog, inventoryHistory, inventoryHistoryProducts, inventoryList, offeredMetals, orderStock, recordProductDeleted, saveProduct, startInventoryTracking, type HistoryFilter } from "@/lib/inventory-store";
import { productDeleteProblem } from "@/lib/purchase-order-store";
import { isBuiltInSlug, selectBuiltInProducts } from "@/data/built-in-collections";
import { applyManualMembers, handPickedIds, hasHandPicked, readCollectionInput, reconcileMembership } from "@/lib/collection-rules";
import { normalizeRedirect } from "@/lib/redirect-rules";
import { claimPathWrites, movedPathWrites } from "@/lib/seo-rules";
import { migrateLegacyDiscount, quoteInUsd, toCents, fromCents, type DiscountQuote, type LegacyDiscount, type PricingLine } from "@/lib/discounts";
import { ensureMenus, updateFooterLayoutOnce } from "@/lib/menu-store";
import { ensureMetaobjects } from "@/lib/metaobject-store";
import { fulfilOrder } from "@/lib/order-store";
import type { CheckoutLineSnapshot } from "@/lib/abandoned-checkouts";
import { DiscountsChangedError, collectionDiscountProblem, moveLegacyDiscounts, orderDiscounts, priceBagFor, productDiscountProblem, recordDiscountUse, type Membership as DiscountMembership } from "@/lib/discount-store";
import { SHOP_PAY_PAYMENT_METHOD, type ShopPayAttempt, type ShopPaySelection, type ShopPaySessionRecord } from "@/lib/shop-pay";
import { faqs as storeFaqs, previousSeedFaqs } from "@/data/faqs";

type Sqlite = Database.Database;
// __gemoireInventoryDbV2: the history table gained the Incoming and purchase order columns. A server that was already
// running set the first marker before they existed, so the marker was renamed to make it add them.
declare global { var __gemoireDb: Sqlite | undefined; var __gemoireMediaDb: Sqlite | undefined; var __gemoireInventoryDbV2: Sqlite | undefined; var __gemoireDiscountsDb: Sqlite | undefined; var __gemoireMenusDb: Sqlite | undefined; var __gemoireMetaobjectsDb: Sqlite | undefined; var __gemoireFaqContentDb: Sqlite | undefined; }

const imagePool = [
  "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1506630448388-4e683c67ddb0?auto=format&fit=crop&w=1200&q=85"
];
const firstNames = ["Maya", "Elliot", "Priya", "Olivia", "Amir", "Sofia", "Arjun", "Zoe", "Noah", "Isla"];
const lastNames = ["Rao", "Bennett", "Patel", "Nguyen", "Morgan", "Kim", "Wilson", "Singh"];
const settingsSeed: StoreSettings = {
  id: "settings", storeName: "GEMOIREJEWELSLLP", storefrontPassword: "", currencyPair: "USD + local currencies", baseCurrency: "USD", locale: "en-US", timezone: "Australia/Sydney", freeShippingThreshold: 26,
  shippingZones: [
    { id: "australia", name: "Australia", rates: [{ id: "express", name: "Express", cost: 0, minDays: 1, maxDays: 3 }, { id: "standard", name: "Standard", cost: 10, minDays: 3, maxDays: 7 }] },
    { id: "international", name: "International", rates: [{ id: "express", name: "Express", cost: 42, minDays: 4, maxDays: 8 }, { id: "standard", name: "Standard", cost: 23, minDays: 8, maxDays: 14 }] }
  ],
  paymentEnabled: true,
  bankDetails: { accountName: "GEMOIREJEWELSLLP", bankName: "GEMOIRE Demo Bank", accountNumber: "0000 2026 0041", bic: "GEMOAU2S" },
  cities: ["Los Angeles", "Houston", "San Diego", "Austin", "San Francisco"],
  quizPublished: true, instagramHandle: "@GEMOIREJEWELSLLP",
  instagramConnected: false,
  igi: { issuer: "International Gemological Institute", certificateUrl: "https://www.igi.org/verify-your-report" },
  billing: { prefix: "INV-GM-", gstin: "06ABCDE1234F1Z5", cin: "U74999MH2026PLC000001", gstRate: 18, splitGst: true, ringHsn: "7113", earringHsn: "7113", braceletHsn: "7113", autoEmail: true, footer: "Crafting begins on the date shared in your tracker." },
  welcomeOffer: WELCOME_OFFER_DEFAULTS,
  preferences: {
    privateMode: false,
    restrictB2B: false,
    socialSharingImage: imagePool[0],
    homePageTitle: "Fine lab-grown diamond jewellery",
    metaDescription: "A diamond cut to make a lifetime moment feel effortless.",
    automaticHreflang: true,
    trustedDomains: [],
    crawlerSignatures: []
  }
};
function invoiceBillingSnapshot(settings: StoreSettings): InvoiceBillingSnapshot {
  return {
    storeName: settings.storeName,
    gstin: settings.billing.gstin,
    cin: settings.billing.cin,
    gstRate: settings.billing.gstRate,
    splitGst: settings.billing.splitGst,
    footer: settings.billing.footer,
    bankDetails: { ...settings.bankDetails }
  };
}
const seoSiteSeed: SeoSite = { id: "site", titleTemplate: "{page} · GEMOIREJEWELSLLP", defaultOg: { image: imagePool[0], siteName: "GEMOIREJEWELSLLP", description: "Lab-grown diamond jewellery, considered for a lifetime." }, structuredData: { product: true, faq: true, breadcrumbs: true }, lastGenerated: new Date().toISOString() };
const seoAnalyticsSeed: SeoAnalytics = { id: "analytics", topTerms: [{ term: "lab grown oval ring", clicks: 1240, ctr: 6.4, position: 2.1, trend: "up" }, { term: "engagement rings australia", clicks: 827, ctr: 4.9, position: 4.8, trend: "up" }, { term: "three stone diamond ring", clicks: 412, ctr: 3.7, position: 7.2, trend: "down" }], landingPages: [{ page: "/collections/engagement", clicks: 1980, impressions: 18500 }, { page: "/", clicks: 1440, impressions: 11200 }, { page: "/collections/wedding", clicks: 710, impressions: 7600 }], vitals: { LCP: 2.1, CLS: 0.03, INP: 148 }, orphanedPages: 2, notFoundClicks: 7 };

function isoDaysAgo(days: number) { const date = new Date(); date.setDate(date.getDate() - days); return date.toISOString(); }
function slugify(text: string) { return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }
function makeProducts(): AdminProduct[] {
  const designs = ["Aaria Classic Solitaire", "Aaria East-West Oval", "Aaria Bezel Light", "Aaria Pear Poise", "Aaria Emerald Line", "Aaria Marquise Arc", "Aaria Cushion Frame", "Aaria Radiant Still", "Kavya Halo Bloom", "Kavya Round Halo", "Kavya Pear Halo", "Kavya Cushion Glow", "Kavya Emerald Halo", "Kavya Radiant Bloom", "Kavya Secret Halo", "Kavya Toi Et Moi", "Mira Three-Stone", "Mira Oval Trilogy", "Mira Emerald Trio", "Mira Pear Trilogy", "Mira Diamond Band", "Mira Soft Curve", "Mira Diamond Hoops", "Mira Pendant Light", "Aaria Floating Marquise", "Aaria Oval Crest", "Kavya Starlight Halo", "Kavya Double Halo", "Mira Open Band", "Mira Pavé Curve", "Aaria Cathedral Oval", "Aaria North Star", "Kavya Petal Halo", "Kavya Elongated Cushion", "Mira Petite Trilogy", "Mira Golden Hoop", "Aaria Compass Set", "Kavya Heart Halo", "Mira Brilliance Band", "Mira Diamond Drop"];
  type LooseStoneSeed = { name: string; slug: string; carat: string; clarity: string; color: string; shape: string; setting: string; priceUsd: number; sku: string; igeCertNo: string; badges: AdminProduct["badges"] };
  const looseStones: AdminProduct[] = ([
    { name: "1.00ct Round Lab-Grown Diamond (D/VS1)", slug: "lab-round-1-00ct-d-vs1", carat: "1.00ct", clarity: "VS1", color: "D", shape: "Round", setting: "Loose Stone", priceUsd: 1620, sku: "GM-LS-101", igeCertNo: "IGI-GL-40281", badges: ["New"] },
    { name: "1.50ct Cushion Lab-Grown Diamond (E/VVS2)", slug: "lab-cushion-1-50ct-e-vvs2", carat: "1.50ct", clarity: "VVS2", color: "E", shape: "Cushion", setting: "Loose Stone", priceUsd: 2480, sku: "GM-LS-102", igeCertNo: "IGI-GL-40282", badges: [] },
    { name: "2.00ct Oval Lab-Grown Diamond (F/VS1)", slug: "lab-oval-2-00ct-f-vs1", carat: "2.00ct", clarity: "VS1", color: "F", shape: "Oval", setting: "Loose Stone", priceUsd: 3350, sku: "GM-LS-103", igeCertNo: "IGI-GL-40283", badges: ["Bestseller"] },
    { name: "1.25ct Asscher Lab-Grown Diamond (E/VVS1)", slug: "lab-asscher-1-25ct-e-vvs1", carat: "1.25ct", clarity: "VVS1", color: "E", shape: "Asscher", setting: "Loose Stone", priceUsd: 2140, sku: "GM-LS-104", igeCertNo: "IGI-GL-40284", badges: [] },
    { name: "1.75ct Pear Lab-Grown Diamond (D/VVS2)", slug: "lab-pear-1-75ct-d-vvs2", carat: "1.75ct", clarity: "VVS2", color: "D", shape: "Pear", setting: "Loose Stone", priceUsd: 2960, sku: "GM-LS-105", igeCertNo: "IGI-GL-40285", badges: ["New"] }
  ] as LooseStoneSeed[]).map((stone, index) => ({
    jewelryType: "loose-stone" as const,
    id: `prod-ls-${index + 1}`,
    collectionIds: [] as string[],
    metal: ["Platinum"] as string[],
    priceUsd: stone.priceUsd,
    priceAud: Math.round(stone.priceUsd * STATIC_USD_RATES.AUD),
    cost: Math.round(stone.priceUsd * .4),
    stock: 12 + index * 2,
    images: [{ src: imagePool[3], alt: `Certified loose lab-grown diamond — ${stone.name}`, isPrimary: true }, { src: imagePool[0], alt: `Loose diamond setting reference for ${stone.name}`, isPrimary: false }],
    hoverImage: imagePool[0],
    badges: stone.badges,
    description: "An independent certified lab-grown diamond, ready to set into a Gemoire design of your choosing.",
    details: "<h3>Certified loose stone</h3>Every loose diamond is independently certified and ready for a bespoke setting. <strong>Book a consultation</strong> to plan your piece.",
    seoTitle: stone.name,
    seoDescription: "Certified loose lab-grown diamond, ready to set.",
    ogImage: imagePool[3],
    jsonLdEnabled: true,
    readyToShip: true,
    featured: false,
    status: "active" as const,
    createdAt: isoDaysAgo(30 + index),
    rating: Number((4.8 + (index % 2) * .1).toFixed(1)),
    reviewCount: 6 + index * 3,
    baseCurrency: "USD" as const,
    name: stone.name,
    slug: stone.slug,
    carat: stone.carat,
    clarity: stone.clarity,
    color: stone.color,
    shape: stone.shape,
    setting: stone.setting,
    sku: stone.sku,
    igeCertNo: stone.igeCertNo
  }));
  type GiftSeed = { name: string; slug: string; jewelryType: AdminProduct["jewelryType"]; shape: string; setting: string; carat: string; clarity: string; color: string; priceUsd: number; sku: string; igeCertNo: string; badges: AdminProduct["badges"]; metal: string[] };
  const giftProducts: AdminProduct[] = ([
    { name: "18ct Gold Initials Charm", slug: "gold-initials-charm", jewelryType: "necklace", shape: "Round", setting: "Charm", carat: "0.05ct", clarity: "VVS2", color: "E", priceUsd: 85, sku: "GM-GF-201", igeCertNo: "IGI-GL-41201", badges: [], metal: ["18ct Yellow Gold"] },
    { name: "Platinum Thin Wedding Band", slug: "platinum-thin-band", jewelryType: "ring", shape: "Round", setting: "Band", carat: "0.10ct", clarity: "VVS1", color: "D", priceUsd: 195, sku: "GM-GF-202", igeCertNo: "IGI-GL-41202", badges: [], metal: ["Platinum"] },
    { name: "18ct Gold Signet Ring", slug: "gold-signet-ring", jewelryType: "ring", shape: "Cushion", setting: "Signet", carat: "0.20ct", clarity: "VS1", color: "E", priceUsd: 285, sku: "GM-GF-203", igeCertNo: "IGI-GL-41203", badges: ["New"], metal: ["18ct Yellow Gold"] },
    { name: "Platinum Signet Ring", slug: "platinum-signet-ring", jewelryType: "ring", shape: "Cushion", setting: "Signet", carat: "0.20ct", clarity: "VS1", color: "D", priceUsd: 390, sku: "GM-GF-204", igeCertNo: "IGI-GL-41204", badges: [], metal: ["Platinum"] }
  ] as GiftSeed[]).map((gift, index) => ({
    jewelryType: gift.jewelryType,
    id: `prod-gf-${index + 1}`,
    slug: gift.slug,
    name: gift.name,
    collectionIds: [] as string[],
    metal: gift.metal,
    shape: gift.shape,
    setting: gift.setting,
    carat: gift.carat,
    clarity: gift.clarity,
    color: gift.color,
    priceUsd: gift.priceUsd,
    priceAud: Math.round(gift.priceUsd * STATIC_USD_RATES.AUD),
    cost: Math.round(gift.priceUsd * .4),
    sku: gift.sku,
    stock: 20 + index * 4,
    igeCertNo: gift.igeCertNo,
    images: [{ src: imagePool[4], alt: `Placeholder product photography for ${gift.name}`, isPrimary: true }, { src: imagePool[3], alt: `Alt view for ${gift.name}`, isPrimary: false }],
    hoverImage: imagePool[3],
    badges: gift.badges,
    description: "A thoughtful, individually made Gemoire piece — a considered gift for the people you keep.",
    details: "<h3>A considered gift</h3>Hand-finished and presented with complimentary packaging and a lifetime care promise.",
    seoTitle: gift.name,
    seoDescription: "A thoughtful lab-grown diamond gift from Gemoire.",
    ogImage: imagePool[4],
    jsonLdEnabled: true,
    readyToShip: true,
    featured: false,
    status: "active" as const,
    createdAt: isoDaysAgo(20 + index),
    rating: Number((4.7 + (index % 2) * .1).toFixed(1)),
    reviewCount: 4 + index * 2,
    baseCurrency: "USD" as const
  }));
  const shapes = ["Round", "Oval", "Emerald", "Pear", "Cushion", "Marquise", "Radiant"];
  const settings = ["Solitaire", "Halo", "Bezel", "Three-Stone", "Toi et Moi", "East-West"];
  const ringProducts: AdminProduct[] = designs.map((name, index) => {
    const collection = name.startsWith("Aaria") ? "aaria" : name.startsWith("Kavya") ? "kavya" : "mira";
    const priceUsd = 1749 + index * 75;
    const priceAud = Math.round(priceUsd * STATIC_USD_RATES.AUD);
    const image = imagePool[index % imagePool.length];
    const description = "A considered balance of lab-grown diamond and precious metal, made for a lifetime of ordinary and extraordinary moments.";
    return { jewelryType: inferJewelryType(name), id: `prod-${String(index + 1).padStart(3, "0")}`, slug: slugify(name), name, collectionIds: [collection], metal: index % 4 === 0 ? ["Platinum"] : index % 4 === 1 ? ["18ct Yellow Gold", "18ct White Gold"] : index % 4 === 2 ? ["18ct Rose Gold"] : ["18ct White Gold"], shape: shapes[index % shapes.length], setting: settings[index % settings.length], carat: `${(0.8 + (index % 8) * 0.15).toFixed(2)}ct`, clarity: index % 2 ? "VS1" : "VVS2", color: index % 3 ? "E" : "F", priceAud, priceUsd, cost: Math.round(priceUsd * .42), sku: `GM-${collection.slice(0, 3).toUpperCase()}-${String(index + 1).padStart(3, "0")}`, stock: (index * 3 + 2) % 17, igeCertNo: `IGI-GL-${39280 + index}`, images: [{ src: image, alt: `Placeholder product photography for ${name}`, isPrimary: true }, { src: imagePool[(index + 1) % imagePool.length], alt: `Hover placeholder for ${name}`, isPrimary: false }], hoverImage: imagePool[(index + 1) % imagePool.length], badges: index % 9 === 0 ? ["New"] : index % 7 === 0 ? ["Bestseller"] : [], description, details: "<h3>Made with intention</h3>Responsibly crafted in precious metal with a certified lab-grown diamond. <strong>Complimentary lifetime care</strong> is included.", seoTitle: name, seoDescription: description, ogImage: image, jsonLdEnabled: true, readyToShip: index % 5 === 0, featured: index < 6, status: (index % 13 === 0 ? "draft" : "active") as AdminProduct["status"], createdAt: isoDaysAgo(90 - index), rating: Number((4.6 + (index % 4) * .1).toFixed(1)), reviewCount: 18 + index * 7, baseCurrency: "USD" };
  });
  return ringProducts.concat(looseStones, ...giftProducts);
}
function makeCustomers(): Customer[] { return Array.from({ length: 80 }, (_, index) => { const first = firstNames[index % firstNames.length]; const last = lastNames[index % lastNames.length]; return { id: `cust-${String(index + 1).padStart(3, "0")}`, name: `${first} ${last}`, email: `${first.toLowerCase()}.${last.toLowerCase()}${index + 1}@example.com`, tags: index % 9 === 0 ? ["VIP"] : index % 4 === 0 ? ["Repeat"] : index % 7 === 0 ? ["Proposal-Season"] : [], totalSpent: 0, orderCount: 0, notes: index % 11 === 0 ? "Prefers a quiet, considered client-service experience." : "", address: `${10 + index} Collins Street, Melbourne VIC 3000`, createdAt: isoDaysAgo(120 - index), vasStatus: index % 5 === 0 ? "Active" : "None", baseCurrency: "USD" }; }); }
function makeOrders(products: AdminProduct[], customers: Customer[]): Order[] { return Array.from({ length: 60 }, (_, index) => { const product = products[index % products.length]; const quantity = index % 11 === 0 ? 2 : 1; const subtotal = product.priceUsd * quantity; const gstAmount = Math.round(subtotal * .18); const shipping = subtotal > settingsSeed.freeShippingThreshold ? 0 : 16; const totalUsd = subtotal + gstAmount + shipping; const status: OrderStatus = index % 17 === 0 ? "Cancelled" : index % 8 === 0 ? "Delivered" : index % 5 === 0 ? "Shipped" : index % 3 === 0 ? "Crafting" : "Processing"; const paymentStatus: PaymentStatus = status === "Cancelled" ? "Refunded" : index % 6 === 0 ? "Pending" : "Paid"; const createdAt = isoDaysAgo(index + 1); return { id: `order-${String(index + 1).padStart(3, "0")}`, code: `GM-2026-${String(index + 1).padStart(4, "0")}`, customerId: customers[index % customers.length].id, items: [{ productId: product.id, variant: `${product.carat} · ${product.metal[0]}`, qty: quantity, lineTotal: subtotal, hsnCode: "7113" }], subtotal, gstRate: 18, gstAmount, shipping, totalAud: Math.round(totalUsd * STATIC_USD_RATES.AUD), totalUsd, status, paymentStatus, paymentMethod: index % 2 ? "Visa" : "G Pay", createdAt, timeline: [{ stage: "Order created", at: createdAt }, ...(paymentStatus === "Paid" ? [{ stage: "Payment received", at: isoDaysAgo(index) }] : []), ...(status !== "Processing" && status !== "Cancelled" ? [{ stage: "Crafting started", at: isoDaysAgo(Math.max(0, index - 1)) }] : []), ...(status === "Shipped" || status === "Delivered" ? [{ stage: "Shipped", at: isoDaysAgo(Math.max(0, index - 2)) }] : [])], craftStage: status === "Delivered" || status === "Shipped" ? 3 : status === "Crafting" ? 1 : 0, trackingCode: status === "Shipped" || status === "Delivered" ? `GMX${20260000 + index}` : undefined, notes: index % 10 === 0 ? "Please call before delivery." : "", baseCurrency: "USD" }; }); }
function makeInvoices(orders: Order[]): Invoice[] { return orders.filter(order => order.paymentStatus === "Paid" || order.paymentStatus === "Refunded").map((order, index) => ({ id: `invoice-${String(index + 1).padStart(3, "0")}`, number: `${settingsSeed.billing.prefix}2026-${String(index + 1).padStart(4, "0")}`, orderId: order.id, customerId: order.customerId, issuedAt: order.createdAt, dueAt: order.createdAt, lines: order.items.map(item => ({ desc: `GEMOIREJEWELSLLP fine jewellery · ${item.variant}`, hsn: item.hsnCode, qty: item.qty, rate: Math.round(item.lineTotal / item.qty), amount: item.lineTotal })), subtotal: order.subtotal, cgst: Math.round(order.gstAmount / 2), sgst: Math.round(order.gstAmount / 2), shipping: order.shipping, totalAud: order.totalAud, totalUsd: order.totalUsd, status: order.paymentStatus === "Refunded" ? "refunded" : "paid", stampDate: order.createdAt, method: order.paymentMethod, billingSnapshot: invoiceBillingSnapshot(settingsSeed), baseCurrency: "USD" })); }

function database(): Sqlite {
  if (global.__gemoireDb) {
    migrateProductJewelryTypes(global.__gemoireDb);
    ensureInventory(global.__gemoireDb);
    ensureDiscounts(global.__gemoireDb);
    ensureMenusOnce(global.__gemoireDb);
    ensureMetaobjectsOnce(global.__gemoireDb);
    replaceSeedFaqsOnce(global.__gemoireDb);
    return global.__gemoireDb;
  }
  const filename = sqliteDatabasePath();
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS entity_store (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(kind, id)); CREATE TABLE IF NOT EXISTS meta_store (key TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL);");
  global.__gemoireDb = db;
  seed(db);
  migrateStoredCurrencyToUsd(db);
  migrateProductJewelryTypes(db);
  ensureInventory(db);
  ensureDiscounts(db);
  ensureMenusOnce(db);
  ensureMetaobjectsOnce(db);
  replaceSeedFaqsOnce(db);
  synchronizeAllProductReviewSummaries();
  return db;
}
// The FAQ list of src/data/faqs.ts (2026-12-15), once per database. FAQs still exactly as first seeded (faq-1 to
// faq-8) are removed, the new ones go first, and FAQs the owner added or edited stay, after them. The key is written
// even when nothing changed, so a FAQ deleted in Admin → FAQs stays deleted after a restart. Called on every
// database() call, like the menus, so a server that was already running gets the new list too.
const FAQ_CONTENT_KEY = "faq-content-2026-12-15";
const faqRecord = (faq: (typeof storeFaqs)[number], index: number): Faq => ({ ...faq, position: index, published: true });
function replaceSeedFaqsOnce(db: Sqlite) {
  if (global.__gemoireFaqContentDb === db) return;
  global.__gemoireFaqContentDb = db;
  try { replaceSeedFaqs(db); } catch (error) { global.__gemoireFaqContentDb = undefined; throw error; }
}
function replaceSeedFaqs(db: Sqlite) {
  const done = () => Boolean(db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(FAQ_CONTENT_KEY));
  if (done()) return;
  db.transaction(() => {
    if (done()) return;
    const stored = (db.prepare("SELECT json FROM entity_store WHERE kind='faqs'").all() as { json: string }[]).map(row => JSON.parse(row.json) as Faq);
    const asSeeded = (faq: Faq) => previousSeedFaqs.some((seed, index) => faq.id === `faq-${index + 1}` && faq.question === seed.question && faq.answer === seed.answer);
    const isNew = (faq: Faq) => storeFaqs.some(item => item.id === faq.id);
    stored.filter(asSeeded).forEach(faq => db.prepare("DELETE FROM entity_store WHERE kind='faqs' AND id=?").run(faq.id));
    storeFaqs.map(faqRecord).filter(faq => !stored.some(item => item.id === faq.id)).forEach(faq => put(db, "faqs", faq));
    stored.filter(faq => !asSeeded(faq) && !isNew(faq)).sort((a, b) => a.position - b.position)
      .forEach((faq, index) => put(db, "faqs", { ...faq, position: storeFaqs.length + index }));
    putMeta(db, FAQ_CONTENT_KEY, { completedAt: new Date().toISOString() });
  }).immediate();
}
// Admin → Metaobjects' starting lists (src/lib/metaobject-store.ts), once per database, like the menus.
function ensureMetaobjectsOnce(db: Sqlite) {
  if (global.__gemoireMetaobjectsDb === db) return;
  global.__gemoireMetaobjectsDb = db;
  try { ensureMetaobjects(db); } catch (error) { global.__gemoireMetaobjectsDb = undefined; throw error; }
}
// The header and footer menus (src/lib/menu-store.ts): a database without them gets the links the storefront showed
// before menus could be edited. Called on every database() call, like ensureDiscounts, so a running server gets them.
// A footer still as it was seeded before 2026-12-15 gets the owner's new footer links, once.
function ensureMenusOnce(db: Sqlite) {
  if (global.__gemoireMenusDb === db) return;
  global.__gemoireMenusDb = db;
  try { ensureMenus(db); updateFooterLayoutOnce(db); } catch (error) { global.__gemoireMenusDb = undefined; throw error; }
}
// Discounts saved before they could combine are moved to the record of src/lib/discounts.ts. Called on every
// database() call, like ensureInventory, so a server that was already running moves them too. Records in the new
// shape are left alone, so this does nothing once they are moved.
function ensureDiscounts(db: Sqlite) {
  if (global.__gemoireDiscountsDb === db) return;
  global.__gemoireDiscountsDb = db;
  try { moveLegacyDiscounts(db); } catch (error) { global.__gemoireDiscountsDb = undefined; throw error; }
}
// Stock per metal and its history (src/lib/inventory-store.ts). Called on every database() call, not only the first
// open, so a server that was already running before this code was added still gets the table and the starting
// balances. The starting balances are written once for a database, after the seed, because they count open orders.
function ensureInventory(db: Sqlite) {
  if (global.__gemoireInventoryDbV2 === db) return;
  global.__gemoireInventoryDbV2 = db;
  try { createInventoryLog(db); startInventoryTracking(db); } catch (error) { global.__gemoireInventoryDbV2 = undefined; throw error; }
}
function put<T extends { id: string }>(db: Sqlite, kind: string, value: T) { db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (@kind,@id,@json,@updatedAt) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run({ kind, id: value.id, json: JSON.stringify(value), updatedAt: new Date().toISOString() }); }
function putMeta<T>(db: Sqlite, key: string, value: T) { db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (@key,@json,@updatedAt) ON CONFLICT(key) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run({ key, json: JSON.stringify(value), updatedAt: new Date().toISOString() }); }
function migrateStoredCurrencyToUsd(db: Sqlite) {
  const migrationKey = "currency-base-usd-v1";
  if (db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(migrationKey)) return;
  const updateEntity = db.prepare("UPDATE entity_store SET json=?, updated_at=? WHERE kind=? AND id=?");
  const migrateKind = <T extends { id: string }>(kind: string, convert: (value: T) => T) => {
    const rows = db.prepare("SELECT id, json FROM entity_store WHERE kind=?").all(kind) as Array<{ id: string; json: string }>;
    for (const row of rows) updateEntity.run(JSON.stringify(convert(JSON.parse(row.json) as T)), new Date().toISOString(), kind, row.id);
  };
  const usdFactor = (totalAud: number, totalUsd: number) => totalAud > 0 && totalUsd > 0 ? totalUsd / totalAud : .65;
  const convertMoney = (value: number | undefined, factor: number) => value === undefined ? undefined : Math.round(value * factor);

  db.transaction(() => {
    migrateKind<AdminProduct>("products", product => product.baseCurrency === "USD" ? product : { ...product, cost: Math.round(product.cost * .65), baseCurrency: "USD" });
    migrateKind<Order>("orders", order => {
      if (order.baseCurrency === "USD") return order;
      const factor = usdFactor(order.totalAud, order.totalUsd);
      return { ...order, items: order.items.map(item => ({ ...item, lineTotal: Math.round(item.lineTotal * factor) })), subtotal: Math.round(order.subtotal * factor), gstAmount: Math.round(order.gstAmount * factor), shipping: Math.round(order.shipping * factor), discountAmount: convertMoney(order.discountAmount, factor), baseCurrency: "USD" };
    });
    migrateKind<Invoice>("invoices", invoice => {
      if (invoice.baseCurrency === "USD") return invoice;
      const factor = usdFactor(invoice.totalAud, invoice.totalUsd);
      return { ...invoice, lines: invoice.lines.map(line => ({ ...line, rate: Math.round(line.rate * factor), amount: Math.round(line.amount * factor) })), subtotal: Math.round(invoice.subtotal * factor), cgst: Math.round(invoice.cgst * factor), sgst: Math.round(invoice.sgst * factor), shipping: Math.round(invoice.shipping * factor), discountAmount: convertMoney(invoice.discountAmount, factor), baseCurrency: "USD" };
    });
    migrateKind<Customer>("customers", customer => customer.baseCurrency === "USD" ? customer : { ...customer, totalSpent: Math.round(customer.totalSpent * .65), baseCurrency: "USD" });
    migrateKind<CreditNote>("creditNotes", credit => credit.baseCurrency === "USD" ? credit : { ...credit, amount: Math.round(credit.amount * .65), baseCurrency: "USD" });
    migrateKind<Collection>("collections", collection => collection.baseCurrency === "USD" ? collection : { ...collection, revenue30d: Math.round(collection.revenue30d * .65), baseCurrency: "USD" });
    migrateKind<LegacyDiscount>("discounts", discount => discount.baseCurrency === "USD" ? discount : { ...discount, value: discount.type === "fixed" ? Math.round(discount.value * .65) : discount.value, baseCurrency: "USD" });
    const settingsRow = db.prepare("SELECT json FROM meta_store WHERE key='settings'").get() as { json: string } | undefined;
    if (settingsRow) {
      const settings = JSON.parse(settingsRow.json) as StoreSettings;
      if (settings.baseCurrency !== "USD") putMeta(db, "settings", { ...settings, currencyPair: "USD + local currencies", baseCurrency: "USD", locale: "en-US", freeShippingThreshold: Math.round(settings.freeShippingThreshold * .65), shippingZones: settings.shippingZones.map(zone => ({ ...zone, rates: zone.rates.map(rate => ({ ...rate, cost: Math.round(rate.cost * .65) })) })) });
    }
    putMeta(db, migrationKey, { completedAt: new Date().toISOString(), baseCurrency: "USD" });
  })();
}
function seed(db: Sqlite) {
  const seeded = db.prepare("SELECT json FROM meta_store WHERE key='seed-version'").get() as { json: string } | undefined;
  if (seeded?.json === '"2026-11-admin-v5"') return;
  const products = makeProducts(); const customers = makeCustomers(); const orders = makeOrders(products, customers);
  orders.forEach(order => { const customer = customers.find(item => item.id === order.customerId)!; if (order.paymentStatus !== "Pending") customer.totalSpent += order.totalUsd; customer.orderCount += 1; });
  const collections: Collection[] = ["Aaria", "Kavya", "Mira"].map((name, index) => ({ id: name.toLowerCase(), name, slug: name.toLowerCase(), description: `${name} is a quietly considered GEMOIREJEWELSLLP collection.`, coverImage: imagePool[index], productIds: products.filter(product => product.collectionIds.includes(name.toLowerCase())).map(product => product.id), homepage: true, homepageOrder: index, megaProductId: products[index].id, revenue30d: 18655 + index * 5616, baseCurrency: "USD" as const })).concat([{ id: "ready-to-ship", name: "Ready-to-Ship", slug: "ready-to-ship", description: "Pieces ready to begin their next chapter this week.", coverImage: imagePool[3], productIds: products.filter(product => product.readyToShip).map(product => product.id), homepage: true, homepageOrder: 3, megaProductId: products[4].id, revenue30d: 13930, baseCurrency: "USD" as const }]);
  const faqs: Faq[] = [...storeFaqs].map(faqRecord);
  type ReviewPlatform = "Google" | "Trustpilot" | "Jagga" | "Facebook";
  const platforms: ReviewPlatform[] = ["Google", "Trustpilot", "Jagga", "Facebook"];
  const platformReviewBase: Record<ReviewPlatform, string> = {
    Google: "https://www.google.com/maps/reviews/",
    Trustpilot: "https://www.trustpilot.com/reviews/",
    Jagga: "https://www.jagga.com/reviews/",
    Facebook: "https://www.facebook.com/GEMOIREJEWELSLLP/reviews/"
  };
  const reviewQuotes = [
    "The whole experience felt unhurried, considered and beautifully personal.",
    "Absolutely stunning. The ring held more light than we expected and my partner loved every step of the process.",
    "5 stars — the craftsmanship is genuinely top-notch and the documentation came with everything, as promised.",
    "Visited the atelier and the team was outstanding. They answered every question with patience and clarity.",
    "Simple, beautiful piece, constructed in a timely manner with constant notes keeping us informed.",
    "I've definitely purchased more items from this store. The quality of the first one alone was more than enough to win me over.",
    "Simply beautiful work, carried out with a quiet attention to detail that you can feel the moment you open the box.",
    "Care, patience, and follow-through — that's the short version of our whole experience with this piece.",
    "I've already sent my recommendation to three friends. It's the kind of service that's genuinely hard to find these days.",
    "From the first message to the final delivery, every step felt considered. Exactly the kind of studio I'd choose again.",
    "The certificate, the packaging, the follow-up notes — all thoughtful. This is the kind of care you expect from a brand of this standard.",
    "A lifetime promise kept. The piece arrived beautifully made, exactly as described, with no surprises.",
    "The team went above and beyond — every detail was handled with genuine care. Highly recommend.",
    "I was nervous about buying online, but the live consultation and the certificate put my mind at ease.",
    "Fast, insured shipping and the ring arrived in beautiful packaging. Exceeded every expectation.",
    "This is my second purchase and the quality keeps getting better. A studio you can genuinely trust."
  ];
  const reviews: Review[] = Array.from({ length: 16 }, (_, index) => {
    const platform = platforms[index % platforms.length] ?? "Google";
    const product = products[index % products.length];
    const primaryImage = product.images.find(item => item.isPrimary)?.src ?? imagePool[index % imagePool.length];
    return {
      id: `review-${index + 1}`,
      productId: product.id,
      customerName: customers[index].name,
      city: ["Melbourne", "Sydney", "Brisbane"][index % 3],
      rating: index % 5 === 0 ? 4 : 5,
      quote: reviewQuotes[index],
      status: "published",
      createdAt: isoDaysAgo(index + 3),
      reply: index % 3 === 0 ? "Thank you for trusting us with such a meaningful piece." : undefined,
      platform,
      externalUrl: `${platformReviewBase[platform]}gm-review-${index + 1}`,
      productImage: primaryImage
    };
  });
  // The two demo codes, written as they were before discounts could combine and moved like any stored record.
  const legacyDiscounts: LegacyDiscount[] = [{ id: "disc-1", code: "GEMOIRE-10", type: "percentage", value: 10, scope: "sitewide", expiresAt: "2026-12-31", usageCount: 34, usageCap: 100, status: "active" }, { id: "disc-2", code: "SHIPWITHCARE", type: "shipping", value: 0, scope: "sitewide", expiresAt: "2027-01-31", usageCount: 18, usageCap: 50, status: "active" }];
  const discounts: Discount[] = legacyDiscounts.map(old => migrateLegacyDiscount(old, { now: new Date().toISOString(), products, collections, isBuiltInSlug }));
  const subscribers: Subscriber[] = Array.from({ length: 60 }, (_, index) => ({ id: `sub-${index + 1}`, email: `considered.client${index + 1}@example.com`, addedAt: isoDaysAgo(index), source: index % 2 ? "Newsletter band" : "Checkout", unsubscribed: index % 17 === 0 }));
  const instagram: InstagramItem[] = Array.from({ length: 10 }, (_, index) => ({ id: `ig-${index + 1}`, src: imagePool[index % imagePool.length], productId: products[index].id, position: index, underReview: index % 4 === 0 }));
  const blog: BlogPost[] = ["A diamond shaped around your day", "How a ring comes to life", "A considered guide to lab-grown", "The art of the three-stone ring"].map((title, index) => ({ id: `blog-${index + 1}`, title, slug: slugify(title), cover: imagePool[index], body: "A thoughtful editorial note from the GEMOIREJEWELSLLP studio.", category: ["Guides", "Craft", "Diamond education", "Style"][index], publishDate: isoDaysAgo(index * 8), excerpt: "A short, considered introduction to the details that make a piece feel like yours.", status: index === 3 ? "draft" : "published" }));
  const bookings: Booking[] = ["Los Angeles", "Houston", "San Diego", "Austin", "San Francisco"].map((city, index) => ({ id: `booking-${index + 1}`, name: customers[index].name, email: customers[index].email, city, date: new Date(Date.now() + (index + 2) * 86400000).toISOString().slice(0, 10), preferredTime: "11:00", status: index === 0 ? "New" : "Confirmed" }));
  const craft: CraftStage[] = orders.slice(0, 16).map(order => ({ id: order.id, orderId: order.id, stage: order.craftStage, dates: [order.createdAt, isoDaysAgo(3), isoDaysAgo(1), isoDaysAgo(0)], expectedDates: [isoDaysAgo(-2), isoDaysAgo(-12), isoDaysAgo(-18), isoDaysAgo(-25)], blocked: false }));
  const quizQuestions: QuizQuestion[] = ["What feels most like you?", "How does your ring need to live?", "Choose your kind of sparkle"].map((question, index) => ({ id: `quiz-${index + 1}`, question, answers: index === 0 ? ["Understated and enduring", "Romantic and expressive", "Distinctly modern"] : index === 1 ? ["Quietly every day", "Ready for anything", "Made for a little attention"] : ["A single clear point", "A halo of light", "A considered balance"], position: index }));
  const quizOutcomes: QuizOutcome[] = Array.from({ length: 9 }, (_, index) => ({ id: `outcome-${index}`, first: Math.floor(index / 3), second: index % 3, styles: index % 2 ? ["Halo", "Toi et Moi"] : ["Solitaire", "Bezel"] }));
  const seoPages: SeoPage[] = [
    { id: "seo-home", pageType: "home", slug: "/", title: "Fine lab-grown diamond jewellery", description: "A diamond cut to make a lifetime moment feel effortless.", canonical: siteUrl("/"), ogImage: imagePool[0], jsonLdType: "WebSite", status: "published" },
    { id: "seo-faq", pageType: "faq", slug: "/faq", title: "Diamond FAQs", description: "Clear answers for every considered diamond decision.", canonical: siteUrl("/faq"), ogImage: imagePool[1], jsonLdType: "FAQPage", status: "published" },
    { id: "seo-showroom", pageType: "showroom", slug: "/showroom", title: "Visit a GEMOIREJEWELSLLP showroom", description: "Private appointments in five considered cities.", canonical: siteUrl("/showroom"), ogImage: imagePool[2], jsonLdType: "Event", status: "published" },
    { id: "seo-cart", pageType: "cart", slug: "/cart", title: "Your bag", description: "", canonical: siteUrl("/cart"), ogImage: imagePool[0], jsonLdType: "WebSite", status: "draft" },
    ...products.map((product): SeoPage => ({ id: `seo-${product.id}`, pageType: "product", slug: `/products/${product.slug}`, title: product.name, description: product.description, canonical: siteUrl(`/products/${product.slug}`), ogImage: product.images[0].src, jsonLdType: "Product", status: product.status === "active" ? "published" : "draft" }))
  ];
  seoPages.push(
    ...collections.map(collection => ({ id: `seo-collection-${collection.id}`, pageType: "collection" as const, slug: `/collections/${collection.slug}`, title: `${collection.name} collection`, description: collection.description, canonical: siteUrl(`/collections/${collection.slug}`), ogImage: collection.coverImage, jsonLdType: "WebSite" as const, status: "published" as const })),
    ...[{ slug: "engagement", title: "Engagement Rings", description: "Lab-grown diamond rings that make the beginning feel entirely like you." }, { slug: "wedding", title: "Wedding Rings", description: "Considered bands and three-stone designs for the promise you make every day." }, { slug: "fine-jewelry", title: "Fine Jewellery", description: "Diamond details designed to become part of your own signature." }, { slug: "sale", title: "Sale", description: "Considered pieces, priced to be collected." }, { slug: "loose-stones", title: "Loose Stones", description: "Loose lab-grown diamonds for bespoke settings." }, { slug: "best-sellers", title: "Best Sellers", description: "The pieces our clients keep coming back for." }, { slug: "gift-for-her", title: "Gift for Her", description: "Necklaces, earrings and delicate pieces made to be kept." }, { slug: "gift-for-him", title: "Gift for Him", description: "Considered pieces for the people you keep." }, { slug: "under-100", title: "Gifts under $100", description: "Thoughtful pieces under $100." }, { slug: "under-200", title: "Gifts under $200", description: "Thoughtful pieces under $200." }, { slug: "under-300", title: "Gifts under $300", description: "Thoughtful pieces under $300." }, { slug: "gifts", title: "Gifts", description: "Pieces chosen for the people you keep." }, { slug: "earrings", title: "Earrings", description: "Considered earrings from quiet studs to statement drops." }, { slug: "bracelets", title: "Bracelets", description: "Delicate bracelets designed to layer with everything." }, { slug: "necklaces", title: "Necklaces", description: "Pendants and chains that finish the way you start." }].map((page, index) => ({ id: `seo-plp-${page.slug}`, pageType: "collection" as const, slug: `/collections/${page.slug}`, title: page.title, description: page.description, canonical: siteUrl(`/collections/${page.slug}`), ogImage: imagePool[index % imagePool.length], jsonLdType: "WebSite" as const, status: "published" as const })),
    { id: "seo-checkout", pageType: "checkout", slug: "/checkout", title: "Checkout", description: "Complete your considered GEMOIREJEWELSLLP order.", canonical: siteUrl("/checkout"), ogImage: imagePool[0], jsonLdType: "WebSite", status: "draft" },
    { id: "seo-404", pageType: "404", slug: "/404", title: "Lost your way?", description: "Find a considered place to begin with GEMOIREJEWELSLLP.", canonical: siteUrl("/404"), ogImage: imagePool[0], jsonLdType: "WebSite", status: "draft" }
  );
  const redirects: RedirectRule[] = [{ id: "redirect-1", from: "/rings/old-solitaire", to: "/products/aaria-classic-solitaire", type: 301, hits: 28, active: true }];
  const invoices = makeInvoices(orders);
  const creditNotes: CreditNote[] = invoices.filter(invoice => invoice.status === "refunded").slice(0, 2).map((invoice, index) => ({ id: `credit-${index + 1}`, number: `CN-GM-2026-${String(index + 1).padStart(4, "0")}`, invoiceId: invoice.id, orderId: invoice.orderId, amount: invoice.totalUsd, reason: index === 0 ? "Cancelled before dispatch" : "Returned to studio", createdAt: isoDaysAgo(4 + index * 12), baseCurrency: "USD" }));
  creditNotes.forEach(credit => { const invoice = invoices.find(item => item.id === credit.invoiceId); if (invoice) invoice.creditNoteId = credit.id; });
  ([ ["products", products], ["customers", customers], ["orders", orders], ["invoices", invoices], ["creditNotes", creditNotes], ["collections", collections], ["faqs", faqs], ["reviews", reviews], ["discounts", discounts], ["subscribers", subscribers], ["instagram", instagram], ["blog", blog], ["bookings", bookings], ["craft", craft], ["quizQuestions", quizQuestions], ["quizOutcomes", quizOutcomes], ["seoPages", seoPages], ["redirects", redirects] ] as Array<[string, Array<{ id: string }>]>) .forEach(([kind, values]) => values.forEach(value => put(db, kind, value)));
  putMeta(db, "settings", settingsSeed); putMeta(db, "seo-site", seoSiteSeed); putMeta(db, "seo-analytics", seoAnalyticsSeed); putMeta(db, "seed-version", "2026-11-admin-v5");
}

function getMeta<T>(key: string): T { const row = database().prepare("SELECT json FROM meta_store WHERE key=?").get(key) as { json: string } | undefined; if (!row) throw new Error(`Missing admin meta ${key}`); return JSON.parse(row.json) as T; }
function setMeta<T>(key: string, value: T) { putMeta(database(), key, value); return value; }
function entityList<K extends EntityName>(kind: K): EntityMap[K][] { return (database().prepare("SELECT json FROM entity_store WHERE kind=? ORDER BY updated_at DESC").all(kind) as { json: string }[]).map(row => JSON.parse(row.json) as EntityMap[K]); }
function entityGet<K extends EntityName>(kind: K, id: string): EntityMap[K] | undefined { const row = database().prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(kind, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as EntityMap[K] : undefined; }

// Uploaded images (Admin → Site images, product photos, blog covers) are stored as bytes in media_store and served by
// src/app/media/[id]/route.ts. The id is a hash of the bytes plus the file type, so the same file is stored once and an
// address never changes what it shows. The table is made here, not in database(), so a server that was already
// running before this code was added still gets it.
type StoredMedia = { id: string; mime: string; bytes: Buffer; size: number; width: number; height: number };
const MEDIA_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
function mediaDatabase(): Sqlite {
  const db = database();
  if (global.__gemoireMediaDb !== db) {
    db.exec("CREATE TABLE IF NOT EXISTS media_store (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL, size INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, created_at TEXT NOT NULL);");
    // Admin → Files (src/lib/file-store.ts): a file's name, alt text and folder, and kept = 1 for a file uploaded
    // there, which the clean-up of unused uploads leaves alone. Added to a table made before Files existed.
    const columns = new Set((db.prepare("PRAGMA table_info(media_store)").all() as Array<{ name: string }>).map(column => column.name));
    for (const [name, type] of [["name", "TEXT"], ["alt", "TEXT"], ["folder_id", "TEXT"], ["kept", "INTEGER NOT NULL DEFAULT 0"]] as const) if (!columns.has(name)) db.exec(`ALTER TABLE media_store ADD COLUMN ${name} ${type}`);
    db.exec("CREATE TABLE IF NOT EXISTS media_folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);");
    // Videos are files in the videos folder beside the database (src/lib/video-store.ts). A row per stored file, and
    // one per upload that is still arriving in parts.
    db.exec("CREATE TABLE IF NOT EXISTS video_store (id TEXT PRIMARY KEY, size INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, duration REAL, created_at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS video_upload_store (id TEXT PRIMARY KEY, size INTEGER NOT NULL, received INTEGER NOT NULL, created_at TEXT NOT NULL);");
    global.__gemoireMediaDb = db;
  }
  return db;
}
// Removes uploads that no record points at any more. A week's grace keeps a file that was uploaded into a form
// (a product, a blog post) that has not been saved yet.
function pruneUnusedMedia(db: Sqlite) {
  const cutoff = new Date(Date.now() - MEDIA_GRACE_MS).toISOString();
  // A file uploaded through Admin → Files is the admin's to delete, used or not.
  const old = db.prepare("SELECT id FROM media_store WHERE created_at < ? AND kept = 0").all(cutoff) as { id: string }[];
  if (!old.length) return;
  const used = db.prepare("SELECT 1 FROM entity_store WHERE instr(json, @needle) UNION ALL SELECT 1 FROM meta_store WHERE instr(json, @needle) LIMIT 1");
  const remove = db.prepare("DELETE FROM media_store WHERE id=?");
  for (const { id } of old) if (!used.get({ needle: `/media/${id}` })) remove.run(id);
}
// The same rule for stored videos. Answers with the ids it removed, so the caller deletes their files.
type StoredVideo = { id: string; size: number; width: number; height: number; duration: number | null; created_at: string };
type VideoUpload = { id: string; size: number; received: number; created_at: string };
function pruneUnusedVideos(db: Sqlite): string[] {
  const cutoff = new Date(Date.now() - MEDIA_GRACE_MS).toISOString();
  const old = db.prepare("SELECT id FROM video_store WHERE created_at < ?").all(cutoff) as { id: string }[];
  if (!old.length) return [];
  const used = db.prepare("SELECT 1 FROM entity_store WHERE instr(json, @needle) UNION ALL SELECT 1 FROM meta_store WHERE instr(json, @needle) LIMIT 1");
  const remove = db.prepare("DELETE FROM video_store WHERE id=?");
  const removed: string[] = [];
  for (const { id } of old) if (!used.get({ needle: `/media/${id}` })) { remove.run(id); removed.push(id); }
  return removed;
}
function siteVideoSettings(): SiteVideoSettings {
  const row = database().prepare("SELECT json FROM meta_store WHERE key='site-videos'").get() as { json: string } | undefined;
  if (!row) return {};
  try { const stored = JSON.parse(row.json) as unknown; return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as SiteVideoSettings : {}; } catch { return {}; }
}
function siteImageOverrides(): SiteImageOverrides {
  const row = database().prepare("SELECT json FROM meta_store WHERE key='site-images'").get() as { json: string } | undefined;
  if (!row) return {};
  try { const stored = JSON.parse(row.json) as unknown; return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as SiteImageOverrides : {}; } catch { return {}; }
}

function normalizePreferences(value: Partial<StorePreferences> | undefined, fallback: StorePreferences): StorePreferences {
  const trustedDomains = Array.isArray(value?.trustedDomains)
    ? value.trustedDomains.map(item => String(item).trim().toLowerCase()).filter(item => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(item)).slice(0, 50)
    : fallback.trustedDomains;
  const crawlerSignatures = Array.isArray(value?.crawlerSignatures)
    ? value.crawlerSignatures.filter(item => item && typeof item === "object").map(item => ({ id: String(item.id), name: String(item.name || "Crawler signature"), token: String(item.token), createdAt: String(item.createdAt) })).filter(item => item.id && item.token && item.createdAt).slice(0, 25)
    : fallback.crawlerSignatures;
  return {
    ...fallback,
    ...value,
    socialSharingImage: typeof value?.socialSharingImage === "string" ? value.socialSharingImage.trim() : fallback.socialSharingImage,
    homePageTitle: typeof value?.homePageTitle === "string" ? value.homePageTitle.trim().slice(0, 70) : fallback.homePageTitle,
    metaDescription: typeof value?.metaDescription === "string" ? value.metaDescription.trim().slice(0, 320) : fallback.metaDescription,
    trustedDomains,
    crawlerSignatures
  };
}

function currentSettings(): StoreSettings {
  const stored = getMeta<Partial<StoreSettings> & Pick<StoreSettings, "id" | "billing">>("settings");
  return { ...settingsSeed, ...stored, billing: { ...settingsSeed.billing, ...stored.billing }, bankDetails: { ...settingsSeed.bankDetails, ...stored.bankDetails }, igi: { ...settingsSeed.igi, ...stored.igi }, welcomeOffer: normalizeWelcomeOffer(stored.welcomeOffer, settingsSeed.welcomeOffer), preferences: normalizePreferences(stored.preferences, settingsSeed.preferences), shippingZones: stored.shippingZones?.length ? stored.shippingZones : settingsSeed.shippingZones };
}

function synchronizeProductReviewSummary(productId: string) {
  const product = entityGet("products", productId);
  if (!product) return;
  const reviews = entityList("reviews").filter(review => review.productId === productId && review.status === "published");
  const reviewCount = reviews.length;
  const rating = reviewCount ? Number((reviews.reduce((sum, review) => sum + review.rating, 0) / reviewCount).toFixed(1)) : 0;
  if (product.reviewCount === reviewCount && product.rating === rating) return;
  put(database(), "products", { ...product, reviewCount, rating });
}

function synchronizeAllProductReviewSummaries() {
  entityList("products").forEach(product => synchronizeProductReviewSummary(product.id));
}

function synchronizeProductSeo(product: AdminProduct) {
  const existing = entityGet("seoPages", `seo-${product.id}`);
  const value: SeoPage = {
    id: `seo-${product.id}`,
    pageType: "product",
    slug: `/products/${product.slug}`,
    title: product.seoTitle?.trim() || existing?.title || product.name,
    description: product.seoDescription?.trim() || existing?.description || product.description,
    canonical: existing?.canonical && existing.slug === `/products/${product.slug}` ? existing.canonical : siteUrl(`/products/${product.slug}`),
    ogImage: product.ogImage?.trim() || existing?.ogImage || product.images.find(image => image.isPrimary)?.src || imagePool[0],
    jsonLdType: product.jsonLdEnabled === false ? "WebSite" : product.jsonLdEnabled === true ? "Product" : existing?.jsonLdType ?? "Product",
    status: product.status === "active" ? "published" : "draft"
  };
  put(database(), "seoPages", value);
}

function synchronizeProductFieldsFromSeo(page: SeoPage) {
  if (page.pageType !== "product") return;
  const product = entityList("products").find(item => `seo-${item.id}` === page.id || `/products/${item.slug}` === page.slug);
  if (!product) return;
  put(database(), "products", {
    ...product,
    seoTitle: page.title,
    seoDescription: page.description,
    ogImage: page.ogImage,
    jsonLdEnabled: page.jsonLdType === "Product"
  });
}

// ── Collections ──
// Every write of a collection or a product passes through adminRepository.upsert and remove, which call the functions
// below inside one transaction. So these rules hold for the collection editor, the product editor and a hand-made
// request alike. The checks that need no database are in src/lib/collection-rules.ts.

export type CollectionSaveOptions = {
  // Marks the first save of a built-in page's own record (src/data/built-in-collections.ts). Without it no collection
  // can take a built-in page's URL handle. Later saves are known by the record's id.
  builtIn?: boolean;
  // The editor's Page title and Meta description. Left out, the search listing keeps the texts it has.
  seo?: { title: string; description: string } | null;
  // Leave a 301 redirect at the old address when the URL handle changes.
  redirect?: boolean;
  // The request means a new collection, so it must not land on a record that exists.
  create?: boolean;
};

type Membership = { products: AdminProduct[]; collections: Collection[] };

// A record that only follows another record's save keeps its updated_at. Lists are read newest first, so a normal
// write would move a product to the top of the storefront because a collection was edited.
function putQuietly<T extends { id: string }>(db: Sqlite, kind: string, value: T) {
  const result = db.prepare("UPDATE entity_store SET json=? WHERE kind=? AND id=?").run(JSON.stringify(value), kind, value.id);
  if (!result.changes) put(db, kind, value);
}

// The ids of the products a built-in page shows now: its rule in the code, run over the active products.
function builtInProductIds(slug: string, products: AdminProduct[] = entityList("products")): string[] {
  return selectBuiltInProducts(slug, products.filter(product => product.status === "active").map(toStorefrontProduct)).map(product => product.id);
}

// Writes what reconcileMembership changed. `saved` is the record this save is about, written as a normal save.
// Everything else is written only when it changed, and quietly.
function writeMembership(db: Sqlite, stored: Membership, next: Membership, saved: { kind: "products" | "collections"; id: string } | null) {
  const storedProducts = new Map(stored.products.map(product => [product.id, product]));
  const storedCollections = new Map(stored.collections.map(collection => [collection.id, collection]));
  for (const product of next.products) {
    if (saved?.kind === "products" && product.id === saved.id) put(db, "products", product);
    else if (product !== storedProducts.get(product.id)) putQuietly(db, "products", product);
  }
  for (const collection of next.collections) {
    if (saved?.kind === "collections" && collection.id === saved.id) put(db, "collections", collection);
    else if (collection !== storedCollections.get(collection.id)) putQuietly(db, "collections", collection);
  }
}

// Saving a product makes the collections follow. The request chooses the hand-picked collections. It cannot add or
// remove an automatic one: those are worked out again from every collection's conditions.
function saveProductMembership(db: Sqlite, product: AdminProduct): AdminProduct {
  const stored: Membership = { products: entityList("products"), collections: entityList("collections") };
  const previous = stored.products.find(item => item.id === product.id);
  const collectionIds = handPickedIds(product.collectionIds, previous?.collectionIds, stored.collections);
  if (!hasHandPicked(collectionIds, stored.collections)) throw new Error("Products require at least one collection chosen by hand. Automatic collections add themselves and do not count.");
  const candidate: AdminProduct = { ...product, collectionIds };
  const products = previous ? stored.products.map(item => item.id === product.id ? candidate : item) : [candidate, ...stored.products];
  const next = reconcileMembership(products, stored.collections);
  writeMembership(db, stored, next, { kind: "products", id: product.id });
  return next.products.find(item => item.id === product.id) ?? candidate;
}

// One search listing per address. The collection's listing is the SEO page that already has its path, whatever that
// page's id (the built-in pages were seeded as seo-plp-<slug>), and a new one is made only when there is none. When
// the URL handle changes, the listing moves to the new path.
function synchronizeCollectionSeo(db: Sqlite, collection: Collection, previous: Collection | undefined, seo: { title: string; description: string } | null) {
  const path = `/collections/${collection.slug}`;
  const oldPath = previous && previous.slug !== collection.slug ? `/collections/${previous.slug}` : undefined;
  const listings = entityList("seoPages").filter(page => page.slug === path || page.slug === oldPath);
  const page = listings.find(item => item.slug === oldPath) ?? listings[0];
  for (const other of listings) if (other !== page) db.prepare("DELETE FROM entity_store WHERE kind='seoPages' AND id=?").run(other.id);
  // An empty Page title or Meta description means "use the collection's title" or "use its intro line". The text is
  // stored, so Admin → SEO shows a complete listing, and it keeps following the collection until one is typed.
  const title = seo ? seo.title : page && !(previous && page.title === previous.name) ? page.title : "";
  const description = seo ? seo.description : page && !(previous && page.description === previous.description) ? page.description : "";
  // The share image follows the collection's image unless Admin → SEO holds a different one for this page.
  const imageFollows = !page?.ogImage || !previous || page.ogImage === previous.coverImage;
  put(db, "seoPages", {
    id: page?.id ?? `seo-collection-${collection.id}`,
    pageType: "collection",
    slug: path,
    title: title || collection.name,
    description: description || collection.description,
    canonical: page?.canonical && page.slug === path ? page.canonical : siteUrl(path),
    ogImage: imageFollows ? collection.coverImage : page.ogImage,
    jsonLdType: page?.jsonLdType ?? "WebSite",
    status: collection.hidden ? "draft" : "published"
  } satisfies SeoPage);
}

// When a collection arrives at an address (it is new, or its URL handle changed), an active redirect away from that
// address is switched off, so a collection that is renamed back is not shadowed by the redirect its first rename left.
// With `leaveRedirect`, the old address then answers with a 301 to the new one.
function synchronizeCollectionRedirects(db: Sqlite, collection: Collection, previous: Collection | undefined, leaveRedirect: boolean) {
  if (previous && previous.slug === collection.slug) return;
  const path = `/collections/${collection.slug}`;
  for (const rule of entityList("redirects")) if (rule.active && rule.from === path) put(db, "redirects", { ...rule, active: false });
  if (!previous || !leaveRedirect) return;
  const oldPath = `/collections/${previous.slug}`;
  const rules = entityList("redirects");
  const existing = rules.find(rule => rule.from === oldPath);
  put(db, "redirects", normalizeRedirect({ id: existing?.id ?? `redirect-${crypto.randomUUID()}`, from: oldPath, to: path, type: 301, hits: existing?.hits ?? 0, active: true }, rules));
}

// The redirects a product or a blog story writes by itself (src/lib/seo-rules.ts). `previous` is where the page was
// before this save and whether visitors could have seen it there; absent for a new page.
//   - A page that was live and whose address changed: the old address answers with a 301 to the new one.
//   - A new page, or a draft whose address changed: a saved redirect away from its address is switched off.
function synchronizePathRedirects(db: Sqlite, path: string, previous?: { path: string; wasLive: boolean }) {
  if (previous?.path === path) return;
  const rules = entityList("redirects");
  const writes = previous?.wasLive ? movedPathWrites(rules, previous.path, path, `redirect-${crypto.randomUUID()}`) : claimPathWrites(rules, path);
  for (const rule of writes) put(db, "redirects", rule);
}

// A deleted page's address answers with a 301 to `target`, a page that is still there.
function leaveDeletedRedirect(db: Sqlite, path: string, target: string) {
  for (const rule of movedPathWrites(entityList("redirects"), path, target, `redirect-${crypto.randomUUID()}`, false)) put(db, "redirects", rule);
}

function saveCollection(db: Sqlite, value: Collection, options: CollectionSaveOptions = {}): Collection {
  const read = readCollectionInput(value);
  if (read.error !== undefined) throw new Error(read.error);
  const input = read.input;
  const stored: Membership = { products: entityList("products"), collections: entityList("collections") };
  const previous = stored.collections.find(collection => collection.id === input.id);
  if (previous && options.create) throw new Error("A collection with this id exists already. Reload the page and try again.");
  // /admin/collections/new is the empty editor, and a built-in page's slug as an id opens that page.
  if (!previous && (input.id === "new" || (isBuiltInSlug(input.id) && input.slug !== input.id))) throw new Error(`A collection cannot have the id "${input.id}". Choose another name.`);

  // Built-in addresses are reserved. A save is "the built-in page's own record" when the record with this id already
  // holds that page's slug, or, the first time, when the request says so (options.builtIn) and no record holds it yet.
  if (previous && isBuiltInSlug(previous.slug)) {
    if (input.slug !== previous.slug) throw new Error(`${previous.name} is one of the site's own pages, so its URL handle cannot change.`);
  } else if (isBuiltInSlug(input.slug) && !(options.builtIn && !previous)) {
    throw new Error(`/collections/${input.slug} is one of the site's own pages. Choose another URL handle.`);
  }
  if (stored.collections.some(collection => collection.id !== input.id && collection.slug === input.slug)) throw new Error(`Another collection already uses the URL handle "${input.slug}".`);
  const builtIn = isBuiltInSlug(input.slug);
  if (builtIn && input.hidden) throw new Error("One of the site's own pages cannot be hidden.");
  if (builtIn && input.rule) throw new Error("One of the site's own pages chooses its products by itself, so it cannot have conditions.");

  const known = new Set(stored.products.map(product => product.id));
  // A collection keeps its place in the header menu. One that is new, or newly switched into the menu, goes to the end.
  const joinsMenu = !previous || (input.homepage && !previous.homepage);
  const record: Collection = {
    id: input.id,
    name: input.name,
    slug: input.slug,
    description: input.description,
    coverImage: input.coverImage,
    // By hand: the request's list. Automatic: worked out below, whatever the request sent. Built-in: left as it is.
    productIds: builtIn || input.rule ? previous?.productIds ?? [] : input.productIds.filter(id => known.has(id)),
    homepage: input.homepage,
    homepageOrder: joinsMenu ? Math.max(-1, ...stored.collections.filter(collection => collection.id !== input.id).map(collection => collection.homepageOrder)) + 1 : previous.homepageOrder,
    megaProductId: input.megaProductId,
    revenue30d: previous?.revenue30d ?? 0,
    baseCurrency: "USD",
    ...(input.eyebrow ? { eyebrow: input.eyebrow } : {}),
    ...(input.about !== undefined ? { about: input.about } : {}),
    ...(input.hidden ? { hidden: true } : {}),
    ...(input.rule ? { rule: input.rule } : {})
  };

  // Saving a collection makes the products follow.
  const products = builtIn || record.rule ? stored.products : applyManualMembers(stored.products, record.id, record.productIds);
  const collections = previous ? stored.collections.map(collection => collection.id === record.id ? record : collection) : [record, ...stored.collections];
  const next = reconcileMembership(products, collections);
  // The featured tile is a member of the collection. For a built-in page: a product its rule selects.
  if (builtIn && record.megaProductId && !builtInProductIds(record.slug, next.products).includes(record.megaProductId)) {
    next.collections = next.collections.map(collection => collection.id === record.id ? { ...collection, megaProductId: undefined } : collection);
  }
  writeMembership(db, stored, next, { kind: "collections", id: record.id });
  const saved = next.collections.find(collection => collection.id === record.id) ?? record;
  synchronizeCollectionSeo(db, saved, previous, options.seo ?? null);
  synchronizeCollectionRedirects(db, saved, previous, options.redirect === true);
  return saved;
}

function removeCollection(db: Sqlite, id: string) {
  const stored: Membership = { products: entityList("products"), collections: entityList("collections") };
  const collection = stored.collections.find(item => item.id === id);
  if (!collection) return;
  if (isBuiltInSlug(collection.slug)) throw new Error(`${collection.name} is one of the site's own pages and cannot be deleted.`);
  // A collection a discount names (in what it applies to, buys or gets) is kept until the discount lets go of it.
  const discountProblem = collectionDiscountProblem(db, id);
  if (discountProblem) throw new Error(discountProblem);
  db.prepare("DELETE FROM entity_store WHERE kind='collections' AND id=?").run(id);
  const path = `/collections/${collection.slug}`;
  for (const page of entityList("seoPages")) if (page.slug === path || page.id === `seo-collection-${id}`) db.prepare("DELETE FROM entity_store WHERE kind='seoPages' AND id=?").run(page.id);
  // Its products lose the membership. They are not deleted.
  writeMembership(db, stored, reconcileMembership(stored.products, stored.collections.filter(item => item.id !== id)), null);
}

// key is the bag's own line key (cartLineKey), sent back unchanged so the bag can find each line's discount.
type StorefrontLineInput = { key?: string; slug: string; quantity: number; usdPrice?: number; metal?: string; carat?: string; ringSize?: string; engraving?: string };
type StorefrontSelection = { product: AdminProduct; quantity: number; price: number; variant: string; metal: Metal };

function selectStorefrontProducts(items: StorefrontLineInput[]): StorefrontSelection[] {
  const selections = items.map(item => {
    const product = entityList("products").find(candidate => candidate.slug === item.slug && candidate.status === "active");
    if (!product) throw new Error("One of the selected pieces is no longer available.");
    const quantity = Math.max(1, Math.min(9, Math.floor(Number(item.quantity) || 1)));
    // Every line is priced here, from the metal and the carat the product offers, never from the browser's price.
    const offer = toStorefrontProduct(product);
    const metal = parseMetal(item.metal ?? offer.metal);
    const carat = item.carat ?? product.carat;
    if (!metal || !offer.metals.some(choice => choice.name === metal) || !caratChoices(offer).includes(carat)) throw new Error(`The size or metal chosen for ${product.name} is no longer available. Remove it from your bag and choose it again.`);
    // The setting is no longer a choice on the product page, so an order always records the product's own.
    const ringSize = orderedRingSize(product, item);
    const engraving = orderedEngraving(product, item);
    const variant = [carat, metal, product.setting, ringSize && ringSizeText(ringSize), engraving && engravingText(engraving)].filter(Boolean).join(" · ");
    return { product, quantity, price: productPrice(offer, metal, carat), variant, metal };
  });
  // Stock is counted per product and metal: lines of one piece in one metal are added together, whatever their size.
  const problem = checkoutStockProblem(selections.map(({ product, metal, quantity }) => ({ productId: product.id, name: product.name, metal, quantity, available: storedAvailable(product, offeredMetals(product))[metal] ?? 0, continueSelling: product.continueSelling })));
  if (problem) throw new Error(problem);
  return selections;
}

// Every ring is made to one of the sizes the product page offers. Other pieces have no ring size.
function orderedRingSize(product: AdminProduct, item: StorefrontLineInput) {
  if (product.jewelryType !== "ring") return undefined;
  if (!isRingSize(item.ringSize)) throw new Error(`Choose a ring size for ${product.name}. Remove it from your bag and add it again with a size.`);
  return item.ringSize;
}

// Engraving is free and offered on rings only. The product page's rules are checked again here, because
// the text comes from the browser and ends up on the order and the invoice.
function orderedEngraving(product: AdminProduct, item: StorefrontLineInput) {
  if (item.engraving === undefined || item.engraving === "") return undefined;
  const text = typeof item.engraving === "string" ? item.engraving : "";
  const problem = product.jewelryType !== "ring" ? "Only rings can be engraved." : engravingError(text);
  if (problem) throw new Error(`The engraving for ${product.name} cannot be made. ${problem} Remove it from your bag and add it again.`);
  return normalizeEngraving(text);
}

// The bag's lines as the discount rules read them: priced here, in cents.
function pricingLines(items: StorefrontLineInput[], selections: StorefrontSelection[]): PricingLine[] {
  return selections.map((selection, index) => ({ key: typeof items[index]?.key === "string" ? items[index].key! : String(index), productId: selection.product.id, unitCents: toCents(selection.price), quantity: selection.quantity }));
}

// What a priced bag comes to as an order: the tax on what is left after the discounts, then the shipping. Checkout
// and the draft editor's preview both read it here, so a draft shows the total its order will have.
function orderTotals(priced: { subtotal: number; discountTotal: number; freeShipping: boolean }, settings: StoreSettings) {
  const subtotal = fromCents(priced.subtotal);
  const discountAmount = fromCents(priced.discountTotal);
  const taxableSubtotal = fromCents(priced.subtotal - priced.discountTotal);
  const gstAmount = Math.round(taxableSubtotal * settings.billing.gstRate / 100);
  const shipping = priced.freeShipping || taxableSubtotal >= settings.freeShippingThreshold ? 0 : 16;
  const totalUsd = fromCents(priced.subtotal - priced.discountTotal + toCents(gstAmount) + toCents(shipping));
  return { subtotal, discountAmount, gstAmount, shipping, totalUsd };
}

// The built-in pages' products, which the discount rules need for a discount that names one.
const discountMembership: DiscountMembership = { builtInProductIds: slug => builtInProductIds(slug) };

function hsnForProduct(product: AdminProduct, settings: StoreSettings) {
  const name = product.name.toLowerCase();
  if (name.includes("earring") || name.includes("hoop") || name.includes("drop")) return settings.billing.earringHsn;
  if (name.includes("bracelet") || name.includes("bangle")) return settings.billing.braceletHsn;
  return settings.billing.ringHsn;
}

// Discounts change only through src/lib/discount-store.ts, which checks every rule.
const DISCOUNTS_ELSEWHERE = "Discounts are saved through Admin → Discounts.";

// ---- Shop Pay: the "Buy with Shop" button on the product page (src/lib/shop-pay-server.ts) ----
// Sessions are kept under a kind of their own that is not an EntityName, so the admin's generic
// /api/admin/[resource] routes can neither read nor write them.
const SHOP_PAY_SESSIONS = "shopPaySessions";
export type ShopPayPriced = { product: AdminProduct; price: number; variant: string; totals: ReturnType<typeof orderTotals> };

// One piece, quantity one, no discount: the tax and shipping rule of a normal order (orderTotals above).
function shopPayTotals(price: number, settings: StoreSettings) {
  return orderTotals({ subtotal: toCents(price), discountTotal: 0, freeShipping: false }, settings);
}

function shopPaySession(id: string): ShopPaySessionRecord | undefined {
  const row = database().prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(SHOP_PAY_SESSIONS, id) as { json: string } | undefined;
  return row ? JSON.parse(row.json) as ShopPaySessionRecord : undefined;
}

export const adminRepository = {
  list: entityList,
  get: entityGet,
  // options: a collection save's options, and actor, the signed-in admin's email, which the inventory history names for
  // a new product's opening stock.
  upsert<K extends EntityName>(kind: K, value: EntityMap[K], options: CollectionSaveOptions & { actor?: string } = {}) {
    if (kind === "discounts") throw new Error(DISCOUNTS_ELSEWHERE);
    const db = database();
    const previousReview = kind === "reviews" ? entityGet("reviews", value.id) : undefined;
    // Where the page was before this save, for the redirect a changed URL handle leaves behind.
    const previousProduct = kind === "products" ? entityGet("products", value.id) : undefined;
    if (kind === "products") {
      const product = value as AdminProduct;
      value = { ...product, jewelryType: product.jewelryType ?? entityGet("products", product.id)?.jewelryType ?? "ring" } as EntityMap[K];
    }
    db.transaction(() => {
      // A product whose URL handle changed leaves a redirect at its old address. Written first, inside this
      // transaction: a save that is refused below takes the redirect back with it.
      if (kind === "products") synchronizePathRedirects(db, `/products/${(value as AdminProduct).slug}`, previousProduct ? { path: `/products/${previousProduct.slug}`, wasLive: previousProduct.status !== "draft" } : undefined);
      // Collections and products are checked and written by the collection rules above, with their membership.
      if (kind === "collections") { value = saveCollection(db, value as Collection, options) as EntityMap[K]; return; }
      // A product write never changes the quantities of a saved product: saveProduct (src/lib/inventory-store.ts) keeps the
      // stored ones and records a new product's opening stock. saveProductMembership does the write, with its collections.
      if (kind === "products") {
        const id = (value as AdminProduct).id;
        saveProduct(db, value as AdminProduct, options.actor ?? "Admin", product => { saveProductMembership(db, product); });
        value = entityGet("products", id) as EntityMap[K];
        synchronizeProductSeo(value as AdminProduct);
        return;
      }
      put(db, kind, value);
      if (kind === "seoPages") synchronizeProductFieldsFromSeo(value as SeoPage);
      if (kind === "reviews") {
        const review = value as Review;
        synchronizeProductReviewSummary(review.productId);
        if (previousReview && previousReview.productId !== review.productId) synchronizeProductReviewSummary(previousReview.productId);
      }
    })();
    return value;
  },
  remove(kind: EntityName, id: string, actor = "Admin") {
    if (kind === "discounts") throw new Error(DISCOUNTS_ELSEWHERE);
    const db = database();
    const removedReview = kind === "reviews" ? entityGet("reviews", id) : undefined;
    const removedProduct = kind === "products" ? entityGet("products", id) : undefined;
    db.transaction(() => {
      // Refused for a built-in page's record and while a discount names the collection.
      if (kind === "collections") { removeCollection(db, id); return; }
      // A product a discount names is kept: the discount would apply to nothing that exists.
      const namedProblem = kind === "products" ? productDiscountProblem(db, id) : null;
      if (namedProblem) throw new Error(namedProblem);
      // A product with pieces still to come on a purchase order is kept: they would be received into nothing.
      const incomingProblem = kind === "products" ? productDeleteProblem(db, id) : null;
      if (incomingProblem) throw new Error(incomingProblem);
      if (kind === "products") recordProductDeleted(db, id, actor);
      db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(kind, id);
      if (removedReview) synchronizeProductReviewSummary(removedReview.productId);
      // A product visitors could have seen leaves a redirect to the first of its collections that is not hidden (the
      // home page when it has none). Blog posts are saved and deleted in src/lib/blog-store.ts.
      if (removedProduct && removedProduct.status !== "draft") {
        const collections = entityList("collections");
        const home = removedProduct.collectionIds.map(collectionId => collections.find(collection => collection.id === collectionId)).find(collection => collection && !collection.hidden);
        leaveDeletedRedirect(db, `/products/${removedProduct.slug}`, home ? `/collections/${home.slug}` : "/");
      }
      if (kind === "products") {
        db.prepare("DELETE FROM entity_store WHERE kind='seoPages' AND id=?").run(`seo-${id}`);
        db.prepare("DELETE FROM entity_store WHERE kind='reviews' AND json_extract(json, '$.productId')=?").run(id);
        entityList("collections").forEach(collection => {
          if (collection.productIds.includes(id)) put(db, "collections", { ...collection, productIds: collection.productIds.filter(productId => productId !== id), megaProductId: collection.megaProductId === id ? undefined : collection.megaProductId });
        });
      }
    })();
  },
  // The order of the collections in the header's mega menu: the listed ids first, in this order, then the rest.
  setCollectionMenuOrder(ids: string[]) {
    const db = database();
    db.transaction(() => {
      const collections = entityList("collections");
      const listed = [...new Set(ids)].flatMap(id => collections.filter(collection => collection.id === id));
      const rest = collections.filter(collection => !listed.includes(collection)).sort((a, b) => a.homepageOrder - b.homepageOrder);
      [...listed, ...rest].forEach((collection, homepageOrder) => { if (collection.homepageOrder !== homepageOrder) putQuietly(db, "collections", { ...collection, homepageOrder }); });
    })();
    return entityList("collections");
  },
  // The ids of the products a built-in collection page shows now (src/data/built-in-collections.ts).
  builtInProductIds(slug: string) { return builtInProductIds(slug); },
  listProducts() { return entityList("products"); },
  // Changes a stored product's status or its photos (their alt text) and nothing else: Set as draft and Archive on
  // Admin → Products, and the Alt text tab of Admin → SEO. No collection rule reads either field, so the product's
  // collections are not checked again here. A full save would refuse a product that is in no hand-picked collection
  // (the sample loose stones and signet rings), and such a product must still be archivable. Its stock stays as
  // stored (saveProduct), and its search listing follows its status.
  updateProductFields(id: string, patch: Partial<Pick<AdminProduct, "status" | "images">>, actor = "Admin") {
    const db = database();
    db.transaction(() => {
      const stored = entityGet("products", id);
      if (!stored) throw new Error("That product no longer exists.");
      saveProduct(db, { ...stored, ...patch }, actor, product => { put(db, "products", product); });
      synchronizeProductSeo(entityGet("products", id) as AdminProduct);
    })();
    return entityGet("products", id) as AdminProduct;
  },
  getProduct(slug: string) { return entityList("products").find(product => product.slug === slug); },
  listOrders() { return entityList("orders").sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
  listCustomers() { return entityList("customers").sort((a, b) => b.totalSpent - a.totalSpent); },
  listInvoices() { return entityList("invoices").sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)); },
  getSettings() { return currentSettings(); },
  updateSettings(patch: Partial<StoreSettings>) { const current = currentSettings(); return setMeta("settings", { ...current, ...patch, billing: patch.billing ? { ...current.billing, ...patch.billing } : current.billing, bankDetails: patch.bankDetails ? { ...current.bankDetails, ...patch.bankDetails } : current.bankDetails, igi: patch.igi ? { ...current.igi, ...patch.igi } : current.igi, welcomeOffer: patch.welcomeOffer ? normalizeWelcomeOffer(patch.welcomeOffer, current.welcomeOffer) : current.welcomeOffer, preferences: patch.preferences ? normalizePreferences({ ...current.preferences, ...patch.preferences }, current.preferences) : current.preferences }); },
  createCrawlerSignature() { const current = currentSettings(); const signature = { id: `crawler-${crypto.randomUUID()}`, name: "Crawler signature", token: `gemoire_${crypto.randomUUID().replaceAll("-", "")}`, createdAt: new Date().toISOString() }; return setMeta("settings", { ...current, preferences: { ...current.preferences, crawlerSignatures: [signature, ...current.preferences.crawlerSignatures] } }); },
  // The welcome offer popup: its settings, the discount it gives, whether it shows on the storefront, and if not, why.
  getWelcomeOffer() { const settings = currentSettings().welcomeOffer; return { settings, ...welcomeOfferState(settings, entityList("discounts")) }; },
  getSeoSite() { return getMeta<SeoSite>("seo-site"); },
  updateSeoSite(patch: Partial<SeoSite>) { return setMeta("seo-site", { ...getMeta<SeoSite>("seo-site"), ...patch }); },
  getSeoAnalytics() { return getMeta<SeoAnalytics>("seo-analytics"); },
  findSeoPage(slug: string) { return entityList("seoPages").find(page => page.slug === slug); },
  // The bag's discounts (/api/discounts/quote): the codes the shopper added, every automatic discount, and, once the
  // email is known, the discounts for some customers. Priced here, from the server's own prices.
  quoteDiscounts(input: { items: StorefrontLineInput[]; codes?: unknown; email?: unknown }): DiscountQuote {
    if (!input.items.length) throw new Error("Your bag is empty.");
    const db = database();
    const selections = selectStorefrontProducts(input.items);
    return quoteInUsd(priceBagFor(db, discountMembership, { lines: pricingLines(input.items, selections), codes: input.codes, email: input.email }));
  },
  // What an order for these lines would come to right now, priced and checked against the stock as checkout does
  // (Admin → Orders → Drafts shows it before the order is made). It throws checkout's own refusals.
  quoteOrder(input: { items: StorefrontLineInput[]; codes?: unknown; email?: unknown }) {
    if (!input.items.length) throw new Error("Your bag is empty.");
    const db = database();
    const settings = currentSettings();
    const selections = selectStorefrontProducts(input.items);
    const priced = priceBagFor(db, discountMembership, { lines: pricingLines(input.items, selections), codes: input.codes, email: input.email });
    const quote = quoteInUsd(priced);
    return {
      lines: selections.map((selection, index) => ({ productId: selection.product.id, name: selection.product.name, variant: selection.variant, unit: selection.price, quantity: selection.quantity, discount: quote.lines[index]?.discount ?? 0 })),
      applied: quote.applied.map(item => ({ label: item.label, method: item.method, type: item.type, amount: item.amount })),
      codes: quote.codes,
      gstRate: settings.billing.gstRate,
      ...orderTotals(priced, settings),
    };
  },
  // The bag as a record for Admin → Orders → Abandoned checkouts, each line priced from the server's own prices. A
  // line the product page would no longer offer (product gone, metal or size dropped) is left out. Stock is not
  // checked: this is a record of what the shopper wanted, not an order.
  checkoutLines(items: ReadonlyArray<Record<string, unknown>>): CheckoutLineSnapshot[] {
    const products = entityList("products");
    return items.slice(0, 20).flatMap(item => {
      const product = products.find(candidate => candidate.slug === item.slug && candidate.status === "active");
      if (!product) return [];
      const offer = toStorefrontProduct(product);
      const metal = parseMetal(typeof item.metal === "string" ? item.metal : offer.metal);
      const carat = typeof item.carat === "string" ? item.carat : product.carat;
      if (!metal || !offer.metals.some(choice => choice.name === metal) || !caratChoices(offer).includes(carat)) return [];
      const quantity = Math.max(1, Math.min(9, Math.floor(Number(item.quantity) || 1)));
      const ringSize = product.jewelryType === "ring" && isRingSize(item.ringSize) ? item.ringSize : undefined;
      const engraving = product.jewelryType === "ring" && typeof item.engraving === "string" && item.engraving && !engravingError(item.engraving) ? normalizeEngraving(item.engraving) : undefined;
      const variant = [carat, metal, product.setting, ringSize && ringSizeText(ringSize), engraving && engravingText(engraving)].filter(Boolean).join(" · ");
      const image = product.images?.find(picture => picture.isPrimary)?.src ?? product.images?.[0]?.src ?? "";
      return [{ productId: product.id, slug: product.slug, name: product.name, image, variant, metal, carat, ...(ringSize ? { ringSize } : {}), ...(engraving ? { engraving } : {}), quantity, unit: productPrice(offer, metal, carat) }];
    });
  },
  // The products a draft order can hold, each with the metals and diamond sizes its page offers and what every
  // combination costs. The editor shows these; the order is still priced on the server when it is made.
  draftCatalog() {
    return entityList("products").filter(product => product.status === "active").map(product => {
      const offer = toStorefrontProduct(product);
      const carats = caratChoices(offer);
      const available = storedAvailable(product, offeredMetals(product));
      return {
        id: product.id, slug: product.slug, name: product.name, sku: product.sku, isRing: product.jewelryType === "ring",
        image: product.images?.find(image => image.isPrimary)?.src ?? product.images?.[0]?.src ?? "",
        metal: offer.metal as string, carat: product.carat, metals: offer.metals.map(choice => choice.name as string), carats,
        prices: Object.fromEntries(offer.metals.flatMap(choice => carats.map(carat => [`${choice.name}|${carat}`, productPrice(offer, choice.name, carat)]))) as Record<string, number>,
        available: Object.fromEntries(offer.metals.map(choice => [choice.name, available[choice.name] ?? 0])) as Record<string, number>,
        continueSelling: product.continueSelling === true,
      };
    }).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  },
  // The discounts are priced again inside the order's transaction, with the checkout email. expectedDiscount is the
  // discount total the shopper saw: when the bag would now get less, no order is placed (DiscountsChangedError).
  // admin: the order is made in Admin → Orders → Drafts, not by a shopper. It is priced, checked against the stock and
  // counted exactly as a checkout order is; only who placed it, whether it is already paid, and its note and tags differ.
  createStorefrontOrder(input: { customer: { name: string; email: string; address: string; phone?: string }; items: StorefrontLineInput[]; codes?: unknown; expectedDiscount?: unknown; admin?: { actor: string; paid: boolean; note?: string; tags?: string[] } }) {
    if (!input.items.length) throw new Error("Your bag is empty.");
    const db = database();
    return db.transaction(() => {
      const settings = currentSettings();
      const paymentCaptured = input.admin ? input.admin.paid : settings.paymentEnabled;
      const placedBy = input.admin?.actor;
      const products = selectStorefrontProducts(input.items);
      const priced = priceBagFor(db, discountMembership, { lines: pricingLines(input.items, products), codes: input.codes, email: input.customer.email });
      if (typeof input.expectedDiscount === "number" && Number.isFinite(input.expectedDiscount) && priced.discountTotal < toCents(input.expectedDiscount)) throw new DiscountsChangedError(quoteInUsd(priced));
      const createdAt = new Date().toISOString();
      const { subtotal, discountAmount, gstAmount, shipping, totalUsd } = orderTotals(priced, settings);
      const appliedDiscounts = orderDiscounts(priced.applied);
      const totalAud = Math.round(totalUsd * STATIC_USD_RATES.AUD);
      const email = input.customer.email.trim().toLowerCase();
      if (!email) throw new Error("An email address is required to create your order.");
      const customerName = input.customer.name.trim() || "GEMOIREJEWELSLLP client";
      const existingCustomer = entityList("customers").find(customer => customer.email.toLowerCase() === email);
      const customer: Customer = existingCustomer ? { ...existingCustomer, name: customerName, address: input.customer.address.trim() || existingCustomer.address, totalSpent: existingCustomer.totalSpent + (paymentCaptured ? totalUsd : 0), orderCount: existingCustomer.orderCount + 1, baseCurrency: "USD" } : { id: `cust-${crypto.randomUUID()}`, name: customerName, email, tags: [], totalSpent: paymentCaptured ? totalUsd : 0, orderCount: 1, notes: "", address: input.customer.address.trim() || "Address supplied at checkout", createdAt, vasStatus: "None", baseCurrency: "USD" };
      const orderNumber = Math.max(0, ...entityList("orders").map(order => Number(order.code.split("-").at(-1)) || 0)) + 1;
      const invoiceNumber = Math.max(0, ...entityList("invoices").map(invoice => Number(invoice.number.split("-").at(-1)) || 0)) + 1;
      const order: Order = { id: `order-${crypto.randomUUID()}`, code: `GM-2026-${String(orderNumber).padStart(4, "0")}`, customerId: customer.id, items: products.map(item => ({ productId: item.product.id, variant: item.variant, qty: item.quantity, lineTotal: item.price * item.quantity, hsnCode: hsnForProduct(item.product, settings), metal: item.metal })), subtotal, gstRate: settings.billing.gstRate, gstAmount, shipping, totalAud, totalUsd, status: paymentCaptured ? "Processing" : "Pending", paymentStatus: paymentCaptured ? "Paid" : "Pending", paymentMethod: paymentCaptured ? (input.admin ? "Manual payment" : "Mock card") : "Awaiting manual payment", createdAt, timeline: [{ stage: input.admin ? "Order created from a draft" : "Order created", at: createdAt, ...(placedBy ? { by: placedBy } : {}) }, ...(paymentCaptured ? [{ stage: "Payment received", at: createdAt, ...(placedBy ? { by: placedBy } : {}) }] : [])], craftStage: 0, source: input.admin ? "Draft order" : "Online Store", shipTo: { name: customerName, address: input.customer.address.trim(), ...(input.customer.phone?.trim() ? { phone: input.customer.phone.trim() } : {}) }, ...(input.admin?.note ? { notes: input.admin.note } : {}), ...(input.admin?.tags?.length ? { tags: input.admin.tags } : {}), discountCode: appliedDiscounts.map(item => item.label).join(", ") || undefined, discountAmount: discountAmount || undefined, discounts: appliedDiscounts, baseCurrency: "USD" };
      const invoice: Invoice | undefined = paymentCaptured ? { id: `invoice-${crypto.randomUUID()}`, number: `${settings.billing.prefix}2026-${String(invoiceNumber).padStart(4, "0")}`, orderId: order.id, customerId: customer.id, issuedAt: createdAt, dueAt: createdAt, lines: order.items.map((item, index) => ({ desc: `${products[index].product.name} · ${item.variant}`, hsn: item.hsnCode, qty: item.qty, rate: Math.round(item.lineTotal / item.qty), amount: item.lineTotal })), subtotal, cgst: settings.billing.splitGst ? Math.floor(gstAmount / 2) : gstAmount, sgst: settings.billing.splitGst ? gstAmount - Math.floor(gstAmount / 2) : 0, shipping, totalAud, totalUsd: order.totalUsd, status: "paid", stampDate: createdAt, method: order.paymentMethod, discountCode: order.discountCode, discountAmount: order.discountAmount, billingSnapshot: invoiceBillingSnapshot(settings), baseCurrency: "USD" } : undefined;
      put(db, "customers", customer); put(db, "orders", order); if (invoice) put(db, "invoices", invoice);
      // The pieces leave Available and become Committed. changeStock writes each product once, with every metal's
      // change in it: two lines of the same piece both carry the same starting record.
      changeStock(db, { event: "Order placed", actor: placedBy ?? CHECKOUT_ACTOR, orderId: order.id, orderCode: order.code }, products.map(item => ({ productId: item.product.id, metal: item.metal, available: -item.quantity, committed: item.quantity })));
      put(db, "craft", { id: order.id, orderId: order.id, stage: 0, dates: [createdAt], expectedDates: [createdAt, isoDaysAgo(-14), isoDaysAgo(-28), isoDaysAgo(-42)], blocked: false });
      recordDiscountUse(db, priced.applied);
      return { order, invoice };
    })();
  },
  markOrderPaid(id: string, options: { shopPayConfirmed?: boolean } = {}) {
    const db = database();
    return db.transaction(() => {
      const order = entityGet("orders", id);
      if (!order) throw new Error("Order not found");
      if (order.paymentStatus === "Refunded") throw new Error("A refunded order cannot be marked paid.");
      if (order.status === "Cancelled" && order.paymentStatus !== "Paid") throw new Error(`${order.code} is cancelled, so it cannot be marked as paid.`);
      // A Shop Pay order is paid only after Shopify has confirmed the payment (confirmShopPayOrderPaid below).
      if (order.shopPay && order.paymentStatus !== "Paid" && !options.shopPayConfirmed) throw new Error("Shopify has not confirmed this Shop Pay payment.");
      const existingInvoice = entityList("invoices").find(invoice => invoice.orderId === id);
      const paymentWasCaptured = order.paymentStatus === "Paid";
      if (paymentWasCaptured && existingInvoice && existingInvoice.status !== "due") return { order, invoice: existingInvoice };

      const settings = currentSettings();
      const paidAt = new Date().toISOString();
      const gstAmount = order.gstAmount;
      const paid: Order = paymentWasCaptured ? order : {
        ...order,
        paymentStatus: "Paid",
        paymentMethod: order.paymentMethod === "Awaiting manual payment" ? "Manual payment" : order.paymentMethod,
        status: order.status === "Pending" ? "Processing" : order.status,
        timeline: [...order.timeline, { stage: "Payment received", at: paidAt }],
        baseCurrency: "USD"
      };
      const snapshot = { ...invoiceBillingSnapshot(settings), gstRate: order.gstRate };
      let invoice = existingInvoice;
      const appliedSnapshot = invoice?.billingSnapshot ?? snapshot;
      const splitGst = appliedSnapshot.splitGst;
      if (!invoice) {
        const invoiceNumber = Math.max(0, ...entityList("invoices").map(item => Number(item.number.split("-").at(-1)) || 0)) + 1;
        const cgst = splitGst ? Math.floor(gstAmount / 2) : gstAmount;
        const sgst = splitGst ? gstAmount - cgst : 0;
        invoice = {
          id: `invoice-${crypto.randomUUID()}`,
          number: `${settings.billing.prefix}2026-${String(invoiceNumber).padStart(4, "0")}`,
          orderId: id,
          customerId: paid.customerId,
          issuedAt: paidAt,
          dueAt: paidAt,
          lines: paid.items.map(item => ({ desc: `${entityGet("products", item.productId)?.name ?? "GEMOIREJEWELSLLP fine jewellery"} · ${item.variant}`, hsn: item.hsnCode || settings.billing.ringHsn, qty: item.qty, rate: Math.round(item.lineTotal / item.qty), amount: item.lineTotal })),
          subtotal: paid.subtotal,
          cgst,
          sgst,
          shipping: paid.shipping,
          totalAud: paid.totalAud,
          totalUsd: paid.totalUsd,
          status: "paid",
          stampDate: paidAt,
          method: paid.paymentMethod,
          discountCode: paid.discountCode,
          discountAmount: paid.discountAmount,
          billingSnapshot: appliedSnapshot,
          baseCurrency: "USD"
        };
      } else if (invoice.status === "due") {
        invoice = {
          ...invoice,
          status: "paid",
          stampDate: paidAt,
          method: paid.paymentMethod,
          totalAud: paid.totalAud,
          totalUsd: paid.totalUsd,
          cgst: splitGst ? Math.floor(gstAmount / 2) : gstAmount,
          sgst: splitGst ? gstAmount - Math.floor(gstAmount / 2) : 0,
          discountCode: paid.discountCode,
          discountAmount: paid.discountAmount,
          billingSnapshot: appliedSnapshot,
          baseCurrency: "USD"
        };
      }

      const customer = entityGet("customers", paid.customerId);
      put(db, "orders", paid);
      if (!paymentWasCaptured && customer) put(db, "customers", { ...customer, totalSpent: customer.totalSpent + paid.totalUsd, baseCurrency: "USD" });
      if (invoice) put(db, "invoices", invoice);
      return { order: paid, invoice };
    })();
  },
  // Shipping takes the pieces out of Committed and On hand (fulfilOrder in src/lib/order-store.ts, which Admin →
  // Orders calls with the carrier and tracking number the admin typed). This older action ships with no tracking.
  markShipped(id: string, actor = "Admin") {
    const answer = fulfilOrder(database(), id, {}, actor);
    if (answer.status !== 200) throw new Error(answer.error);
    return answer.order;
  },
  // Admin → Orders (src/lib/order-store.ts, src/lib/draft-order-store.ts), with the database opened the same way as the rest.
  orders<T>(work: (db: Sqlite) => T): T { return work(database()); },
  // Cancelling releases the order's Committed pieces: back into Available, or out of On hand when they are not put
  // back. Payment is not touched here. A paid order is refunded afterwards with refundInvoice.
  cancelOrder(id: string, restock: boolean, actor = "Admin") {
    const db = database();
    return db.transaction(() => {
      const order = entityGet("orders", id);
      if (!order) throw new Error("Order not found");
      if (!isOpenOrder(order.status)) throw new Error(order.status === "Cancelled" ? `${order.code} is already cancelled.` : `${order.code} has ${order.status === "Delivered" ? "been delivered" : "shipped"} and cannot be cancelled. Record a piece that comes back as an adjustment with the reason "Returned by customer".`);
      const cancelled: Order = { ...order, status: "Cancelled", timeline: [...order.timeline, { stage: "Cancelled", at: new Date().toISOString() }] };
      const held = orderStock(db, order);
      put(db, "orders", cancelled);
      const event: InventoryEvent = restock ? "Order cancelled, pieces put back" : "Order cancelled, pieces not put back";
      changeStock(db, { event, actor, orderId: order.id, orderCode: order.code }, held.map(line => ({ productId: line.productId, metal: line.metal, available: restock ? line.quantity : 0, committed: -line.quantity })));
      return cancelled;
    })();
  },
  // Admin → Inventory and its history (src/lib/inventory-store.ts).
  listInventory(productId?: string) { return inventoryList(database(), productId); },
  adjustInventory(request: AdjustmentRequest & { productId?: unknown; metal?: unknown }, actor: string) { return adjustStock(database(), request, actor); },
  listInventoryHistory(filter: HistoryFilter, page?: { limit: number; offset: number }) { const db = database(); return { ...inventoryHistory(db, filter, page), products: inventoryHistoryProducts(db) }; },
  // Admin → Purchase orders (src/lib/purchase-order-store.ts), with the database opened the same way as the rest.
  purchasing<T>(work: (db: Sqlite) => T): T { return work(database()); },
  // Admin → Discounts (src/lib/discount-store.ts), with what the store needs to know about the built-in pages.
  discounts<T>(work: (db: Sqlite, membership: DiscountMembership) => T): T { return work(database(), discountMembership); },
  // Admin → Menus and the storefront's header and footer (src/lib/menu-store.ts).
  menus<T>(work: (db: Sqlite) => T): T { return work(database()); },
  // Admin → Blog posts and the journal (src/lib/blog-store.ts).
  blogPosts<T>(work: (db: Sqlite) => T): T { return work(database()); },
  // Admin → Metaobjects (src/lib/metaobject-store.ts).
  metaobjects<T>(work: (db: Sqlite) => T): T { return work(database()); },
  refundInvoice(id: string) { const invoice = entityGet("invoices", id); if (!invoice) throw new Error("Invoice not found"); if (invoice.status === "refunded") return { invoice, credit: invoice.creditNoteId ? entityGet("creditNotes", invoice.creditNoteId) : undefined, order: entityGet("orders", invoice.orderId) }; const order = entityGet("orders", invoice.orderId); if (!order) throw new Error("Order not found"); if (order.status !== "Cancelled") throw new Error("Only a cancelled order can be refunded."); const refundedAt = new Date().toISOString(); const credit: CreditNote = { id: `credit-${crypto.randomUUID()}`, number: `CN-GM-2026-${String(entityList("creditNotes").length + 1).padStart(4, "0")}`, invoiceId: invoice.id, orderId: invoice.orderId, amount: invoice.totalUsd, reason: "Refunded by demo administrator", createdAt: refundedAt, baseCurrency: "USD" }; const refunded: Invoice = { ...invoice, status: "refunded", stampDate: refundedAt, creditNoteId: credit.id }; const refundedOrder: Order = { ...order, status: "Cancelled", paymentStatus: "Refunded", timeline: [...order.timeline, { stage: "Refunded", at: refundedAt }] }; put(database(), "creditNotes", credit); put(database(), "invoices", refunded); put(database(), "orders", refundedOrder); return { invoice: refunded, credit, order: refundedOrder }; },
  resolveRedirect(source: string) { const rule = entityList("redirects").find(item => item.active && item.from === source); if (!rule) return undefined; const changed = { ...rule, hits: rule.hits + 1 }; put(database(), "redirects", changed); return changed; },
  getSiteImageOverrides: siteImageOverrides,
  setSiteImageOverride(key: string, value: SiteImageOverride | null) {
    const next = { ...siteImageOverrides() };
    if (value) next[key] = value; else delete next[key];
    setMeta("site-images", next);
    return next;
  },
  // name: the file's name as it came from the computer (Admin → Files shows it), kept for a file that already has one.
  saveMedia(media: { id: string; mime: string; bytes: Uint8Array; width: number; height: number; name?: string }) {
    const db = mediaDatabase();
    db.transaction(() => {
      pruneUnusedMedia(db);
      db.prepare("INSERT OR IGNORE INTO media_store (id,mime,bytes,size,width,height,created_at,name) VALUES (?,?,?,?,?,?,?,?)").run(media.id, media.mime, Buffer.from(media.bytes), media.bytes.byteLength, media.width, media.height, new Date().toISOString(), media.name || null);
      if (media.name) db.prepare("UPDATE media_store SET name=? WHERE id=? AND (name IS NULL OR name='')").run(media.name, media.id);
    })();
  },
  // Admin → Files (src/lib/file-store.ts), on the database with the media table and its columns made.
  files<T>(work: (db: Sqlite) => T): T { return work(mediaDatabase()); },
  getMedia(id: string) { return mediaDatabase().prepare("SELECT id,mime,bytes,size,width,height FROM media_store WHERE id=?").get(id) as StoredMedia | undefined; },
  getMediaInfo(id: string) { return mediaDatabase().prepare("SELECT id,mime,size,width,height FROM media_store WHERE id=?").get(id) as Omit<StoredMedia, "bytes"> | undefined; },
  // The history is emptied with the records, and the starting balances are written again from the fresh seed. Reset also deletes every stored video and every unfinished upload, files and records together.
  resetDemoData() { const db = mediaDatabase(); db.exec("DELETE FROM entity_store; DELETE FROM meta_store; DELETE FROM media_store; DELETE FROM media_folders;"); db.exec("DELETE FROM video_store; DELETE FROM video_upload_store;"); fs.rmSync(videoDirectory(), { recursive: true, force: true }); clearInventoryLog(db); seed(db); migrateStoredCurrencyToUsd(db); migrateProductJewelryTypes(db); startInventoryTracking(db); ensureMenus(db); ensureMetaobjects(db); synchronizeAllProductReviewSummaries(); },

  // ---- Site videos (Admin → Site videos) and stored video files (src/lib/video-store.ts) ----
  getSiteVideoSettings: siteVideoSettings,
  setSiteVideo(key: string, value: SiteVideoSetting | null) {
    const next = { ...siteVideoSettings() };
    if (value) next[key] = value; else delete next[key];
    setMeta("site-videos", next);
    return next;
  },
  getVideo(id: string) { return mediaDatabase().prepare("SELECT id,size,width,height,duration,created_at FROM video_store WHERE id=?").get(id) as StoredVideo | undefined; },
  // Keeps the first record of a file that was uploaded before.
  saveVideo(video: { id: string; size: number; width: number; height: number; duration: number | null }) {
    mediaDatabase().prepare("INSERT OR IGNORE INTO video_store (id,size,width,height,duration,created_at) VALUES (?,?,?,?,?,?)").run(video.id, video.size, video.width, video.height, video.duration, new Date().toISOString());
  },
  pruneUnusedVideos() { const db = mediaDatabase(); return db.transaction(() => pruneUnusedVideos(db))(); },
  startVideoUpload(id: string, size: number) { mediaDatabase().prepare("INSERT INTO video_upload_store (id,size,received,created_at) VALUES (?,?,0,?)").run(id, size, new Date().toISOString()); },
  getVideoUpload(id: string) { return mediaDatabase().prepare("SELECT id,size,received,created_at FROM video_upload_store WHERE id=?").get(id) as VideoUpload | undefined; },
  setVideoUploadReceived(id: string, received: number) { mediaDatabase().prepare("UPDATE video_upload_store SET received=? WHERE id=?").run(received, id); },
  deleteVideoUpload(id: string) { mediaDatabase().prepare("DELETE FROM video_upload_store WHERE id=?").run(id); },
  staleVideoUploads(before: string) { return (mediaDatabase().prepare("SELECT id FROM video_upload_store WHERE created_at < ?").all(before) as { id: string }[]).map(row => row.id); },

  // ---- Shop Pay ----
  // The piece as its product page opens: the metal in the address or its first metal, its own carat, and no
  // ring size yet. Only for the payment request the button starts with; a session prices the real choice.
  shopPayOpeningQuote(slug: string, metal?: Metal): ShopPayPriced | undefined {
    const product = entityList("products").find(candidate => candidate.slug === slug && candidate.status === "active");
    if (!product) return undefined;
    const offer = toStorefrontProduct(product);
    const chosen = metal && offer.metals.some(choice => choice.name === metal) ? metal : offer.metal;
    const price = productPrice(offer, chosen, product.carat);
    return { product, price, variant: [product.carat, chosen, product.setting].join(" · "), totals: shopPayTotals(price, currentSettings()) };
  },
  // The shopper's choice, checked and priced exactly as a bag line is: metal, diamond size, ring size,
  // engraving and stock. An error here carries the same message the checkout would show.
  priceShopPaySelection(selection: ShopPaySelection): ShopPayPriced {
    const [line] = selectStorefrontProducts([{ ...selection, quantity: 1 }]);
    return { product: line.product, price: line.price, variant: line.variant, totals: shopPayTotals(line.price, currentSettings()) };
  },
  getShopPaySession(id: string) { return shopPaySession(id); },
  saveShopPaySession(session: ShopPaySessionRecord) { put(database(), SHOP_PAY_SESSIONS, session); return session; },
  closeShopPaySession(id: string) {
    const db = database();
    db.transaction(() => { const session = shopPaySession(id); if (session && !session.closedAt) put(db, SHOP_PAY_SESSIONS, { ...session, closedAt: new Date().toISOString() }); })();
  },
  // Recorded before the submission is sent, as "unclear", and updated once Shopify answers.
  recordShopPayAttempt(id: string, attempt: ShopPayAttempt) {
    const db = database();
    db.transaction(() => {
      const session = shopPaySession(id);
      if (!session) return;
      put(db, SHOP_PAY_SESSIONS, { ...session, attempts: [...session.attempts.filter(item => item.key !== attempt.key), attempt] });
    })();
  },
  recordShopPayReceipt(id: string, receiptToken: string) {
    const db = database();
    db.transaction(() => {
      const session = shopPaySession(id);
      if (!session) return;
      if (!session.receiptTokens.includes(receiptToken)) put(db, SHOP_PAY_SESSIONS, { ...session, receiptTokens: [...session.receiptTokens, receiptToken] });
      const order = session.orderId ? entityGet("orders", session.orderId) : undefined;
      if (order?.shopPay && !order.shopPay.receiptTokens?.includes(receiptToken)) put(db, "orders", { ...order, shopPay: { ...order.shopPay, receiptTokens: [...order.shopPay.receiptTokens ?? [], receiptToken] } });
    })();
  },
  // The GEMOIRE order for a Shop Pay payment. It is created Pending when the customer clicks Pay now, before
  // anything is sent to Shopify, so a paid customer always has an order. A later attempt in the same session
  // (a declined card, then another) uses the same order. Its amounts come from the totals function the
  // normal checkout uses. Whatever settings.paymentEnabled says, it is never created Paid.
  placeShopPayOrder(id: string, contact: { name: string; email: string; address: string }) {
    const db = database();
    return db.transaction(() => {
      const ended = "This Shop Pay checkout has ended. Close the Shop Pay window and try again.";
      const session = shopPaySession(id);
      if (!session || session.closedAt) throw new Error(ended);
      if (session.orderId) {
        const existing = entityGet("orders", session.orderId);
        const product = existing && entityGet("products", existing.items[0]?.productId ?? "");
        if (!existing || !product || existing.paymentStatus !== "Pending" || existing.status === "Cancelled") throw new Error(ended);
        return { order: existing, product, created: false };
      }
      const settings = currentSettings();
      const [line] = selectStorefrontProducts([{ ...session.selection, quantity: 1 }]);
      const { subtotal, gstAmount, shipping, totalUsd } = shopPayTotals(line.price, settings);
      const createdAt = new Date().toISOString();
      const email = contact.email.trim().toLowerCase();
      if (!email) throw new Error("An email address is required to create your order.");
      const name = contact.name.trim() || "GEMOIREJEWELSLLP client";
      const existingCustomer = entityList("customers").find(customer => customer.email.toLowerCase() === email);
      const customer: Customer = existingCustomer ? { ...existingCustomer, name, address: contact.address.trim() || existingCustomer.address, orderCount: existingCustomer.orderCount + 1, baseCurrency: "USD" } : { id: `cust-${crypto.randomUUID()}`, name, email, tags: [], totalSpent: 0, orderCount: 1, notes: "", address: contact.address.trim() || "Address supplied at checkout", createdAt, vasStatus: "None", baseCurrency: "USD" };
      const orderNumber = Math.max(0, ...entityList("orders").map(order => Number(order.code.split("-").at(-1)) || 0)) + 1;
      const order: Order = { id: `order-${crypto.randomUUID()}`, code: `GM-2026-${String(orderNumber).padStart(4, "0")}`, customerId: customer.id, items: [{ productId: line.product.id, variant: line.variant, qty: 1, lineTotal: line.price, hsnCode: hsnForProduct(line.product, settings), metal: line.metal }], subtotal, gstRate: settings.billing.gstRate, gstAmount, shipping, totalAud: Math.round(totalUsd * STATIC_USD_RATES.AUD), totalUsd, status: "Pending", paymentStatus: "Pending", paymentMethod: SHOP_PAY_PAYMENT_METHOD, createdAt, timeline: [{ stage: "Order created", at: createdAt }, { stage: "Shop Pay payment started", at: createdAt }], craftStage: 0, baseCurrency: "USD", source: "Online Store", shipTo: { name, address: contact.address.trim() }, shopPay: { sourceIdentifier: id } };
      put(db, "customers", customer);
      put(db, "orders", order);
      // The piece leaves Available and becomes Committed, as for a checkout order.
      changeStock(db, { event: "Order placed", actor: CHECKOUT_ACTOR, orderId: order.id, orderCode: order.code }, [{ productId: line.product.id, metal: line.metal, available: -1, committed: 1 }]);
      put(db, "craft", { id: order.id, orderId: order.id, stage: 0, dates: [createdAt], expectedDates: [createdAt, isoDaysAgo(-14), isoDaysAgo(-28), isoDaysAgo(-42)], blocked: false });
      put(db, SHOP_PAY_SESSIONS, { ...session, orderId: order.id });
      return { order, product: line.product, created: true };
    })();
  },
  // Cancels a Shop Pay order whose payment did not happen: status Cancelled, a timeline entry, the stock and
  // the customer's order count put back, in one transaction. Never touches a paid order. Whether Shopify may
  // still be taking the payment is decided before this is called (src/lib/shop-pay-server.ts).
  cancelShopPayOrder(orderId: string) {
    const db = database();
    return db.transaction(() => {
      const order = entityGet("orders", orderId);
      if (!order?.shopPay || order.paymentStatus !== "Pending" || order.status === "Cancelled") return { cancelled: false };
      const at = new Date().toISOString();
      const held = orderStock(db, order);
      put(db, "orders", { ...order, status: "Cancelled", timeline: [...order.timeline, { stage: "Cancelled: the Shop Pay payment was not completed", at }] });
      changeStock(db, { event: "Order cancelled, pieces put back", actor: CHECKOUT_ACTOR, orderId: order.id, orderCode: order.code }, held.map(line => ({ productId: line.productId, metal: line.metal, available: line.quantity, committed: -line.quantity })));
      const customer = entityGet("customers", order.customerId);
      if (customer) put(db, "customers", { ...customer, orderCount: Math.max(0, customer.orderCount - 1) });
      return { cancelled: true };
    })();
  },
  // Marks a Shop Pay order paid once Shopify has confirmed the payment. The customer's name, email and delivery
  // address become the ones on Shopify's order when Shopify gave them (an email another customer already has
  // is left as it was). The invoice is created once, by markOrderPaid.
  confirmShopPayOrderPaid(orderId: string, contact?: { name?: string; email?: string; address?: string }) {
    const db = database();
    return db.transaction(() => {
      const order = entityGet("orders", orderId);
      if (!order?.shopPay) throw new Error("This is not a Shop Pay order.");
      const customer = entityGet("customers", order.customerId);
      if (contact && customer && order.paymentStatus !== "Paid") {
        const email = contact.email?.trim().toLowerCase();
        const emailFree = Boolean(email) && !entityList("customers").some(other => other.id !== customer.id && other.email.toLowerCase() === email);
        put(db, "customers", { ...customer, name: contact.name?.trim() || customer.name, address: contact.address?.trim() || customer.address, email: emailFree && email ? email : customer.email });
      }
      return adminRepository.markOrderPaid(orderId, { shopPayConfirmed: true });
    })();
  }
};

export type StorefrontProduct = {
  jewelryType: AdminProduct["jewelryType"];
  slug: string; name: string; collection: "Aaria" | "Kavya" | "Mira"; category: "engagement" | "wedding" | "fine-jewelry" | "loose-stones";
  setting: string; shape: string; carat: string; clarity: string; color: string;
  metal: Metal; metals: MetalChoice[];
  audPrice: number; usdPrice: number; rating: number; reviewCount: number; tag?: "New" | "Bestseller";
  image: string; imageAlt: string; images: AdminProduct["images"]; hoverImage?: string;
  description: string; details: string; igeCertNo: string; id: string; readyToShip: boolean;
  diamondSizes?: DiamondSizeChoice[];
  // The storefront is told which metals cannot be bought and the schema.org availability of the piece, never how many
  // there are. /api/catalog is public.
  soldOutMetals: Metal[]; availability: ProductAvailability;
  video?: { src: string };
};

export function toStorefrontProduct(product: AdminProduct): StorefrontProduct {
  const collection = product.collectionIds[0] === "kavya" ? "Kavya" : product.collectionIds[0] === "mira" ? "Mira" : "Aaria";
  const category = product.jewelryType === "loose-stone" ? "loose-stones" : product.setting === "Three-Stone" || product.setting === "Eternity" ? "wedding" : product.name.includes("Hoop") || product.name.includes("Pendant") ? "fine-jewelry" : "engagement";
  const availableImages = product.images.filter(item => item.src.trim()).slice(0, 8);
  const selectedPrimary = availableImages.find(item => item.isPrimary) ?? availableImages[0] ?? { src: imagePool[0], alt: `Placeholder product photography for ${product.name}`, isPrimary: true };
  const images = [selectedPrimary, ...availableImages.filter(item => item !== selectedPrimary)].map((item, index) => ({ ...item, isPrimary: index === 0 }));
  const metals = metalChoices(product);
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    collection,
    category,
    jewelryType: product.jewelryType,
    setting: product.setting,
    shape: product.shape,
    carat: product.carat,
    clarity: product.clarity,
    color: product.color,
    metal: metals[0].name,
    metals,
    audPrice: product.priceAud,
    usdPrice: product.priceUsd,
    rating: product.rating,
    reviewCount: product.reviewCount,
    tag: product.badges.includes("New") ? "New" : product.badges.includes("Bestseller") ? "Bestseller" : undefined,
    image: selectedPrimary.src,
    imageAlt: selectedPrimary.alt,
    images,
    hoverImage: product.hoverImage?.trim() || images[1]?.src,
    description: product.description,
    details: product.details ?? "",
    igeCertNo: product.igeCertNo,
    readyToShip: product.readyToShip,
    diamondSizes: diamondSizeChoices(product),
    soldOutMetals: soldOutMetals(product, metals.map(choice => choice.name)),
    availability: productAvailability(product, metals.map(choice => choice.name)),
    // Only an address that may be played reaches the page.
    video: product.video && !videoSrcProblem(product.video.src) ? { src: product.video.src } : undefined
  };
}
