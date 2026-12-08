import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { isJewelryType } from "@/lib/jewelry-type";
import { diamondSizeError } from "@/lib/diamond-sizes";
import { metalError } from "@/lib/product-options";
import { orderWriteError } from "@/lib/inventory";
import { discountIsUsable, normalizeWelcomeOffer } from "@/lib/welcome-offer";
import type { EntityName, RedirectRule } from "@/shared/admin-types";

const entities = new Set<EntityName>([
  "products", "orders", "customers", "invoices", "creditNotes", "collections", "discounts", "subscribers",
  "instagram", "seoPages", "redirects", "faqs", "reviews", "blog", "bookings", "craft", "quizQuestions",
  "quizOutcomes",
]);

type AdminBody = { action?: string; id?: string; value?: Record<string, unknown>; restock?: unknown };
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// What Admin → Welcome offer and the storefront preview read. Only a signed-in admin gets here, and the answer still
// leaves the code out: the screen shows it from the Discounts list.
function welcomeOfferAnswer() {
  const { settings, discount, live, problem } = adminRepository.getWelcomeOffer();
  return {
    settings, live, problem,
    offer: discount ? { type: discount.type, value: discount.value } : null,
    // True where sqliteDatabasePath() falls back to the temp folder, so sign-ups can be lost on a restart.
    storageIsTemporary: process.env.VERCEL === "1" && !process.env.GEMOIRE_DATA_DIR?.trim(),
  };
}

function mutationError(resource: EntityName, value: Record<string, unknown>) {
  if (typeof value.id !== "string" || !value.id.trim()) return "Every record requires a stable id.";

  const requiredStrings: Partial<Record<EntityName, string[]>> = {
    products: ["slug", "name", "sku", "description", "status"],
    orders: ["code", "customerId", "status", "paymentStatus", "createdAt"],
    customers: ["name", "email"],
    invoices: ["number", "orderId", "customerId", "status"],
    collections: ["name", "slug"],
    discounts: ["code", "type", "scope", "expiresAt", "status"],
    subscribers: ["email", "addedAt"],
    seoPages: ["slug", "title", "canonical", "jsonLdType", "status"],
    redirects: ["from", "to"],
    faqs: ["question", "answer"],
    reviews: ["productId", "customerName", "quote", "status"],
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
  }
  if (resource === "discounts" && (typeof value.usageCap !== "number" || value.usageCap < 1)) return "Discount usage cap must be at least 1.";
  if (resource === "seoPages" && !String(value.slug).startsWith("/")) return "SEO page slugs must start with /.";
  return null;
}

function normalizeRedirect(value: Record<string, unknown>): RedirectRule {
  const cleanPath = (raw: unknown) => String(raw ?? "").trim().replace(/\/{2,}/g, "/");
  const from = cleanPath(value.from);
  const to = cleanPath(value.to);
  const type = Number(value.type);

  if (!from.startsWith("/") || from === "/" || from.includes("..") || /[\\?#\u0000-\u001f\u007f]/.test(from)) {
    throw new Error("Redirect sources must be internal paths such as /old-page.");
  }
  if (!to.startsWith("/") || to.includes("..") || /[\\?#\u0000-\u001f\u007f]/.test(to)) {
    throw new Error("Redirect destinations must be safe internal paths.");
  }
  if (from === to) throw new Error("A redirect cannot point to itself.");
  if (type !== 301 && type !== 302) throw new Error("Redirect type must be 301 or 302.");

  const id = String(value.id);
  const existing = adminRepository.list("redirects");
  const active = typeof value.active === "boolean" ? value.active : true;
  if (existing.some(rule => rule.id !== id && rule.from === from)) throw new Error("A redirect already uses that source path.");
  if (active) {
    const visited = new Set<string>();
    let cursor = to;
    while (!visited.has(cursor)) {
      if (cursor === from) throw new Error("That redirect would create a loop.");
      visited.add(cursor);
      const next = existing.find(rule => rule.id !== id && rule.active && rule.from === cursor);
      if (!next) break;
      cursor = next.to;
    }
  }

  return {
    id,
    from,
    to,
    type,
    hits: typeof value.hits === "number" && value.hits >= 0 ? Math.floor(value.hits) : 0,
    active,
  };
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
    if (body.action === "mark-paid" && body.id) return NextResponse.json(adminRepository.markOrderPaid(body.id));
    if (body.action === "mark-shipped" && body.id) return NextResponse.json(adminRepository.markShipped(body.id, session.email));
    // Cancel order: the pieces go back into stock unless the admin unticked the box.
    if (body.action === "cancel" && body.id) return NextResponse.json(adminRepository.cancelOrder(body.id, body.restock !== false, session.email));
    if (body.action === "refund" && body.id) return NextResponse.json(adminRepository.refundInvoice(body.id));
    if (body.action === "reset" && session.role === "Admin") {
      adminRepository.resetDemoData();
      return NextResponse.json({ ok: true });
    }
    if (resource === "settings" && isRecord(body.value)) return NextResponse.json(adminRepository.updateSettings(body.value));
    if (resource === "seo-site" && isRecord(body.value)) return NextResponse.json(adminRepository.updateSeoSite(body.value));
    if (entities.has(resource as EntityName) && isRecord(body.value)) {
      const entity = resource as EntityName;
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
      }
      const value = entity === "redirects" ? normalizeRedirect(body.value) : body.value;
      return NextResponse.json(adminRepository.upsert(entity, value as never, session.email));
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
  if (!id || !entities.has(resource as EntityName)) return NextResponse.json({ error: "Invalid delete" }, { status: 400 });
  // A refused delete (a product with pieces still to come on a purchase order) answers with its reason.
  try {
    adminRepository.remove(resource as EntityName, id, session.email);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The record could not be deleted." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
