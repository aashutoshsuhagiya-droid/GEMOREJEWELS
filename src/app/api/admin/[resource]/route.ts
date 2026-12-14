import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { isJewelryType } from "@/lib/jewelry-type";
import { diamondSizeError } from "@/lib/diamond-sizes";
import { metalError } from "@/lib/product-options";
import { orderWriteError } from "@/lib/inventory";
import { discountIsUsable, normalizeWelcomeOffer, welcomePrize } from "@/lib/welcome-offer";
import { readSeoInput } from "@/lib/collection-rules";
import { normalizeRedirect } from "@/lib/redirect-rules";
import { readSeoSiteExtras } from "@/lib/seo-rules";
import { cleanProductMetaobjects } from "@/lib/metaobjects";
import { listDefinitions, listEntries } from "@/lib/metaobject-store";
import type { EntityName } from "@/shared/admin-types";
import { tidyHandle } from "@/lib/url-handle";
import { productVideoError } from "@/lib/site-videos";
import { confirmShopPayOrderForAdmin } from "@/lib/shop-pay-server";

const entities = new Set<EntityName>([
  "products", "orders", "customers", "invoices", "creditNotes", "collections", "discounts", "subscribers",
  "instagram", "seoPages", "redirects", "faqs", "reviews", "blog", "bookings", "craft", "quizQuestions",
  "quizOutcomes",
]);

// builtIn, seo and redirect belong to a collection save, ids to the header menu order (see the collection rules in
// src/lib/admin-repository.ts), and restock to cancelling an order.
type AdminBody = { action?: string; id?: string; value?: Record<string, unknown>; restock?: unknown; builtIn?: unknown; create?: unknown; seo?: unknown; redirect?: unknown; ids?: unknown };
const DISCOUNTS_ELSEWHERE = "Discounts are saved through Admin → Discounts.";
// A post's body must pass sanitizeBlogHtml (src/lib/blog-content.ts), so posts are saved through their own routes.
const POSTS_ELSEWHERE = "Blog posts are saved through Admin → Blog posts.";
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// What Admin → Welcome offer and the storefront preview read. Only a signed-in admin gets here, and the answer still
// leaves the code out: the screen shows it from the Discounts list.
function welcomeOfferAnswer() {
  const { settings, discount, live, problem } = adminRepository.getWelcomeOffer();
  return {
    settings, live, problem,
    offer: discount ? welcomePrize(discount) : null,
    // True where sqliteDatabasePath() falls back to the temp folder, so sign-ups can be lost on a restart.
    storageIsTemporary: process.env.VERCEL === "1" && !process.env.GEMOIRE_DATA_DIR?.trim(),
  };
}

const HANDLE_ENTITIES = new Set<EntityName>(["products", "collections", "blog"]);

function mutationError(resource: EntityName, value: Record<string, unknown>) {
  if (typeof value.id !== "string" || !value.id.trim()) return "Every record requires a stable id.";

  const requiredStrings: Partial<Record<EntityName, string[]>> = {
    products: ["slug", "name", "sku", "description", "status"],
    orders: ["code", "customerId", "status", "paymentStatus", "createdAt"],
    customers: ["name", "email"],
    invoices: ["number", "orderId", "customerId", "status"],
    collections: ["name", "slug"],
    subscribers: ["email", "addedAt"],
    seoPages: ["slug", "title", "canonical", "jsonLdType", "status"],
    redirects: ["from", "to"],
    faqs: ["question", "answer"],
    // productId may be "": a review sent from the /reviews page about the whole experience, not one piece.
    reviews: ["customerName", "quote", "status"],
    blog: ["title", "slug", "body", "status"],
    bookings: ["name", "email", "city", "date", "status"],
    craft: ["orderId"],
    quizQuestions: ["question"],
  };

  for (const field of requiredStrings[resource] ?? []) {
    if (typeof value[field] !== "string" || !String(value[field]).trim()) return `${field} is required.`;
  }

  if (resource === "products") {
    if (value.jewelryType !== undefined && !isJewelryType(value.jewelryType)) return "Choose a valid jewelry type.";
    if (!Array.isArray(value.images) || !value.images.length) return "Products require at least one image.";
    if (!Array.isArray(value.collectionIds) || !value.collectionIds.length) return "Products require at least one collection.";
    if (typeof value.priceUsd !== "number" || value.priceUsd <= 0) return "Products require a positive USD price.";
    const sizeError = diamondSizeError(value);
    if (sizeError) return sizeError;
    const metalsError = metalError(value);
    if (metalsError) return metalsError;
    // A product's video: an address that may be played, and an upload address has to be a stored video.
    const videoError = productVideoError(value.video, id => Boolean(adminRepository.getVideo(id)));
    if (videoError) return videoError;
  }
  if (resource === "seoPages" && !String(value.slug).startsWith("/")) return "SEO page slugs must start with /.";
  if (resource === "reviews") {
    if (typeof value.productId !== "string") return "productId is required.";
    if (!["published", "hidden", "pending"].includes(String(value.status))) return "Choose a review status.";
  }
  return null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ resource: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { resource } = await params;
  if (resource === "settings") {
    if (session.role !== "Admin") return NextResponse.json({ error: "Admin role required" }, { status: 403 });
    return NextResponse.json(adminRepository.getSettings());
  }
  if (resource === "storefront-config") {
    const { quizPublished, instagramHandle } = adminRepository.getSettings();
    return NextResponse.json({ quizPublished, instagramHandle });
  }
  if (resource === "welcome-offer") return NextResponse.json(welcomeOfferAnswer());
  if (resource === "seo-site") return NextResponse.json(adminRepository.getSeoSite());
  if (resource === "seo-analytics") return NextResponse.json(adminRepository.getSeoAnalytics());
  if (!entities.has(resource as EntityName)) return NextResponse.json({ error: "Unknown resource" }, { status: 404 });
  return NextResponse.json(adminRepository.list(resource as EntityName));
}

export async function POST(request: Request, { params }: { params: Promise<{ resource: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { resource } = await params;
  // Discounts have their own routes (src/app/api/admin/discounts), which check every rule.
  if (resource === "discounts") return NextResponse.json({ error: DISCOUNTS_ELSEWHERE }, { status: 400 });
  if (resource === "blog") return NextResponse.json({ error: POSTS_ELSEWHERE }, { status: 400 });
  const body = await request.json().catch(() => ({})) as AdminBody;

  try {
    if (resource === "storefront-config" && isRecord(body.value)) {
      const current = adminRepository.getSettings();
      const patch = {
        quizPublished: typeof body.value.quizPublished === "boolean" ? body.value.quizPublished : current.quizPublished,
        instagramHandle: typeof body.value.instagramHandle === "string" ? body.value.instagramHandle : current.instagramHandle,
      };
      return NextResponse.json(adminRepository.updateSettings(patch));
    }
    if (resource === "welcome-offer") {
      if (!isRecord(body.value)) return NextResponse.json({ error: "Invalid admin mutation" }, { status: 400 });
      const welcomeOffer = normalizeWelcomeOffer(body.value, adminRepository.getSettings().welcomeOffer);
      const discount = welcomeOffer.discountId ? adminRepository.get("discounts", welcomeOffer.discountId) : undefined;
      if (welcomeOffer.enabled && !(discount && discountIsUsable(discount))) {
        return NextResponse.json({ error: "Choose an active discount code before switching the offer on." }, { status: 400 });
      }
      adminRepository.updateSettings({ welcomeOffer });
      return NextResponse.json(welcomeOfferAnswer());
    }
    if ((resource === "settings" || body.action === "reset") && session.role !== "Admin") {
      return NextResponse.json({ error: "Admin role required" }, { status: 403 });
    }
    if (resource === "collections" && body.action === "menu-order") {
      if (!Array.isArray(body.ids) || body.ids.some(id => typeof id !== "string")) return NextResponse.json({ error: "Invalid admin mutation" }, { status: 400 });
      return NextResponse.json(adminRepository.setCollectionMenuOrder(body.ids as string[]));
    }
    if (resource === "settings" && body.action === "create-crawler-signature") {
      return NextResponse.json(adminRepository.createCrawlerSignature());
    }
    if (body.action === "mark-paid" && body.id) {
      // A Shop Pay order is paid only when Shopify says so: the same check as /api/shop-pay/complete.
      const order = adminRepository.get("orders", body.id);
      if (order?.shopPay && order.paymentStatus !== "Paid") return NextResponse.json(await confirmShopPayOrderForAdmin(order));
      return NextResponse.json(adminRepository.markOrderPaid(body.id));
    }
    if (body.action === "mark-shipped" && body.id) return NextResponse.json(adminRepository.markShipped(body.id, session.email));
    // Cancel order: the pieces go back into stock unless the admin unticked the box.
    if (body.action === "cancel" && body.id) return NextResponse.json(adminRepository.cancelOrder(body.id, body.restock !== false, session.email));
    if (body.action === "refund" && body.id) return NextResponse.json(adminRepository.refundInvoice(body.id));
    if (body.action === "reset" && session.role === "Admin") {
      adminRepository.resetDemoData();
      return NextResponse.json({ ok: true });
    }
    if (resource === "settings" && isRecord(body.value)) return NextResponse.json(adminRepository.updateSettings(body.value));
    if (resource === "seo-site" && isRecord(body.value)) {
      // robots.txt and the Google codes are checked, and stored in the form the storefront writes them out in.
      const extras = readSeoSiteExtras(body.value);
      if ("error" in extras) return NextResponse.json({ error: extras.error }, { status: 400 });
      return NextResponse.json(adminRepository.updateSeoSite({ ...body.value, ...extras.values }));
    }
    if (entities.has(resource as EntityName) && isRecord(body.value)) {
      const entity = resource as EntityName;
      // A handle typed as "gold-" or "Gold  Ring" is saved as "gold" and "gold-ring", the address the storefront can serve.
      if (HANDLE_ENTITIES.has(entity) && typeof body.value.slug === "string") body.value.slug = tidyHandle(body.value.slug);
      const error = mutationError(entity, body.value);
      if (error) return NextResponse.json({ error }, { status: 400 });
      if (entity === "orders") {
        const existing = adminRepository.get("orders", String(body.value.id));
        if (!existing) return NextResponse.json({ error: "Orders are created through checkout." }, { status: 400 });
        if (body.value.paymentStatus !== existing.paymentStatus) {
          return NextResponse.json({ error: "Use the payment or refund action so linked invoices and customer spend remain consistent." }, { status: 400 });
        }
        // A whole order cannot move stock: its status and its pieces change only through the order actions.
        const stockError = orderWriteError(existing, body.value);
        if (stockError) return NextResponse.json({ error: stockError }, { status: 400 });
        // An edit in the admin never drops the link to the order's Shop Pay payment.
        if (existing.shopPay) body.value = { ...body.value, shopPay: existing.shopPay };
      }
      // A collection is checked in full by the collection rules in the repository, with its products and its search listing.
      if (entity === "collections") {
        return NextResponse.json(adminRepository.upsert("collections", body.value as never, { builtIn: body.builtIn === true, create: body.create === true, seo: readSeoInput(body.seo), redirect: body.redirect === true }));
      }
      // A product keeps only entries of Admin → Metaobjects that exist, each under its own definition.
      const value = entity === "redirects" ? normalizeRedirect(body.value, adminRepository.list("redirects"))
        : entity === "products" ? { ...body.value, metaobjects: adminRepository.metaobjects(db => cleanProductMetaobjects(body.value?.metaobjects, listDefinitions(db), listEntries(db))) }
        : body.value;
      // actor: who the inventory history names for a new product's opening stock.
      return NextResponse.json(adminRepository.upsert(entity, value as never, { actor: session.email }));
    }
    return NextResponse.json({ error: "Invalid admin mutation" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Admin mutation failed" }, { status: 400 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ resource: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { resource } = await params;
  const { id } = await request.json().catch(() => ({})) as { id?: string };
  if (resource === "orders") return NextResponse.json({ error: "Orders cannot be deleted" }, { status: 405 });
  if (resource === "discounts") return NextResponse.json({ error: DISCOUNTS_ELSEWHERE }, { status: 400 });
  if (resource === "blog") return NextResponse.json({ error: POSTS_ELSEWHERE }, { status: 400 });
  if (!id || !entities.has(resource as EntityName)) return NextResponse.json({ error: "Invalid delete" }, { status: 400 });
  // A refused delete answers with its reason: a collection that is a built-in page's record or that a discount names,
  // or a product with pieces still to come on a purchase order or that a discount names.
  try {
    adminRepository.remove(resource as EntityName, id, session.email);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The record could not be deleted." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
