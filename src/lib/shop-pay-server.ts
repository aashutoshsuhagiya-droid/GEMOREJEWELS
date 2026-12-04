import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { adminRepository, toStorefrontProduct, type ShopPayPriced } from "@/lib/admin-repository";
import { decodeStorefrontAccess, encodeStorefrontAccess, storefrontAccessCookie } from "@/lib/storefront-access";
import {
  INSURED_DELIVERY, SUBMITTED_BEFORE_CODES, ShopifyApiError, browserPaymentRequest, contactFromShopPay, createShopPaySession,
  isSourceIdentifier, newSourceIdentifier, parseShopPaySelection, paymentRequestInput, publicShopPaySettings, receiptByToken,
  receiptVerdict, receiptsBySource, sessionVerdict, shopPayIdempotencyKey, shopPaySettings, shopifyOrderContact, submitShopPaySession,
  webImage, type AdminTokenCache, type ShopPayQuote, type ShopPayReceipt, type ShopPaySessionRecord, type ShopPaySettings, type ShopPayStage
} from "@/lib/shop-pay";
import type { Metal } from "@/data/products";
import type { Order } from "@/shared/admin-types";

// The Shop Pay flow on the server, behind the five routes in src/app/api/shop-pay/*. Every amount is worked
// out here from the stored selection; nothing the browser sends is used as a price.

const adminTokenCache: AdminTokenCache = {};
const shopifyFetch = (input: string, init?: RequestInit) => fetch(input, init);

// The only place this flow writes to the log. It takes a message and the order's identifiers, never a token,
// a secret or the payment method.
function logShopPayProblem(message: string, detail: { sourceIdentifier?: string; orderCode?: string; state?: string } = {}) {
  console.error(`[shop-pay] ${message}`, detail);
}

const generalError = (message: string) => ({ errors: [{ type: "generalError", message }] });
const ENDED = "This Shop Pay checkout has ended. Close the Shop Pay window and try again.";

// ---- The product page -----------------------------------------------------------------------------------

// The public settings and the payment request the button opens with, or nothing when Shop Pay is off.
export function shopPayForProductPage(slug: string, metal?: Metal) {
  const settings = shopPaySettings(process.env);
  if (!settings) return undefined;
  const priced = adminRepository.shopPayOpeningQuote(slug, metal);
  if (!priced) return undefined;
  return { settings: publicShopPaySettings(settings), openingRequest: browserPaymentRequest(quoteFor(priced), "opening") };
}

function quoteFor({ product, variant, totals }: Pick<ShopPayPriced, "product" | "variant" | "totals">): ShopPayQuote {
  const offer = toStorefrontProduct(product);
  const image = webImage(offer.image);
  return {
    label: `${product.name} · ${variant}`,
    sku: product.sku,
    image: image ? { url: image, alt: offer.imageAlt || product.name } : undefined,
    price: totals.subtotal,
    gst: totals.gstAmount,
    shipping: totals.shipping,
  };
}

// The quote for an order that already exists: its own amounts, fixed when the customer first clicked Pay now.
const quoteForOrder = (order: Order, product: ShopPayPriced["product"]) =>
  quoteFor({ product, variant: order.items[0]?.variant ?? "", totals: { subtotal: order.subtotal, discountAmount: 0, taxableSubtotal: order.subtotal, gstAmount: order.gstAmount, shipping: order.shipping, totalUsd: order.totalUsd } });

// ---- The routes ------------------------------------------------------------------------------------------

type Outcome = { status?: number; body: Record<string, unknown>; orderAccess?: string };
export type ShopPayAction = "session" | "quote" | "submit" | "complete" | "cancel";

export async function handleShopPayRoute(action: ShopPayAction, request: NextRequest) {
  const settings = shopPaySettings(process.env);
  if (!settings) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the request as JSON." }, { status: 400 });
  const buyerIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
  let outcome: Outcome;
  try {
    outcome = action === "session" ? await startSession(settings, body, buyerIp)
      : action === "quote" ? quote(body)
      : action === "submit" ? await submit(settings, body, buyerIp)
      : action === "complete" ? await complete(settings, body)
      : await cancel(settings, body);
  } catch (error) {
    logShopPayProblem(`${action} failed: ${error instanceof Error ? error.message : "unknown error"}`, { sourceIdentifier: isSourceIdentifier(body.sourceIdentifier) ? body.sourceIdentifier : undefined });
    outcome = { status: 500, body: { ...generalError("Something went wrong with Shop Pay. Please try again."), error: "Something went wrong with Shop Pay." } };
  }
  const response = NextResponse.json(outcome.body, { status: outcome.status ?? 200 });
  if (outcome.orderAccess) {
    // The same cookie the normal checkout sets (src/app/api/checkout/route.ts), so /account lists the order.
    const existing = decodeStorefrontAccess(request.cookies.get(storefrontAccessCookie)?.value)?.orderIds ?? [];
    const access = encodeStorefrontAccess([...existing, outcome.orderAccess]);
    if (access) response.cookies.set(storefrontAccessCookie, access, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 90 });
  }
  return response;
}

const sessionFrom = (body: Record<string, unknown>) => isSourceIdentifier(body.sourceIdentifier) ? adminRepository.getShopPaySession(body.sourceIdentifier) : undefined;
const hasAddress = (value: unknown) => Boolean(value && typeof value === "object" && typeof (value as Record<string, unknown>).countryCode === "string");

// 1. The customer clicked the button: price the choice, then open a session with Shopify.
async function startSession(settings: ShopPaySettings, body: Record<string, unknown>, buyerIp?: string): Promise<Outcome> {
  const selection = parseShopPaySelection(body);
  if (!selection) return { status: 400, body: { error: "Choose the piece again and try once more." } };
  let priced: ShopPayPriced;
  try {
    priced = adminRepository.priceShopPaySelection(selection);
  } catch (error) {
    // Nothing is sent to Shopify for a choice that cannot be ordered.
    return { status: 400, body: { error: error instanceof Error ? error.message : "This piece cannot be ordered as chosen." } };
  }
  const sourceIdentifier = newSourceIdentifier();
  let session: { token: string; checkoutUrl: string; sourceIdentifier: string };
  try {
    session = await createShopPaySession(shopifyFetch, settings, sourceIdentifier, buyerIp);
  } catch (error) {
    logShopPayProblem(`session create failed: ${error instanceof Error ? error.message : "unknown error"}`, { sourceIdentifier });
    return { status: 502, body: { error: "Shop Pay is not available right now. Please add the piece to your bag instead." } };
  }
  adminRepository.saveShopPaySession({ id: sourceIdentifier, token: session.token, checkoutUrl: session.checkoutUrl, selection, createdAt: new Date().toISOString(), receiptTokens: [], attempts: [] });
  return { body: { token: session.token, checkoutUrl: session.checkoutUrl, sourceIdentifier, paymentRequest: browserPaymentRequest(quoteFor(priced), "opening") } };
}

// 2. An address or the delivery method changed: the whole payment request again, priced again.
function quote(body: Record<string, unknown>): Outcome {
  const session = sessionFrom(body);
  if (!session || session.closedAt) return { body: generalError(ENDED) };
  const stage: ShopPayStage = hasAddress(body.shippingAddress) || body.deliveryMethodCode === INSURED_DELIVERY.code ? "delivery" : "opening";
  try {
    const order = session.orderId ? adminRepository.get("orders", session.orderId) : undefined;
    const product = order && adminRepository.get("products", order.items[0]?.productId ?? "");
    // Once Pay now was clicked the order exists, and its amounts are the ones charged.
    const request = order && product ? browserPaymentRequest(quoteForOrder(order, product), stage) : browserPaymentRequest(quoteFor(adminRepository.priceShopPaySelection(session.selection)), stage);
    return { body: { paymentRequest: request } };
  } catch (error) {
    return { body: generalError(error instanceof Error ? error.message : "This piece can no longer be ordered as chosen.") };
  }
}

// 3. Pay now. The order is created (or reused) before anything is sent, then the payment is submitted.
// Errors go back to the window only when nothing was submitted or Shopify refused the submission: errors
// after Shopify accepted a payment do not cancel it (troubleshooting guide, "Errors after a successful
// payment submission").
async function submit(settings: ShopPaySettings, body: Record<string, unknown>, buyerIp?: string): Promise<Outcome> {
  const session = sessionFrom(body);
  if (!session || session.closedAt) return { body: generalError(ENDED) };
  const paymentMethod = typeof body.paymentMethod === "string" && body.paymentMethod.length > 0 && body.paymentMethod.length <= 20_000 ? body.paymentMethod : null;
  if (!paymentMethod) return { body: generalError("Shop Pay did not send a payment method. Please try again.") };
  const contact = contactFromShopPay(body.billingAddress, body.shippingAddress);
  if (!contact.email) return { body: generalError("Shop Pay did not share an email address, and the order needs one. Please add an email to your Shop Pay account and try again.") };
  if (!hasAddress(body.shippingAddress)) return { body: generalError("Choose a delivery address and try again.") };

  let placed: { order: Order; product: ShopPayPriced["product"] };
  try {
    placed = adminRepository.placeShopPayOrder(session.id, { name: contact.name, email: contact.email, address: contact.address });
  } catch (error) {
    return { body: generalError(error instanceof Error ? error.message : "This piece can no longer be ordered as chosen.") };
  }
  const { order } = placed;
  const input = { token: session.token, paymentRequest: paymentRequestInput(quoteForOrder(order, placed.product), paymentMethod), idempotencyKey: await shopPayIdempotencyKey(session.id, paymentMethod), orderName: order.code };
  const at = new Date().toISOString();
  // Recorded before the call: if this server stops before Shopify answers, cancel still knows a payment may be on its way.
  adminRepository.recordShopPayAttempt(session.id, { key: input.idempotencyKey, at, outcome: "unclear" });

  const started = Date.now();
  let result: Awaited<ReturnType<typeof submitShopPaySession>> | undefined;
  let refusal: string | undefined;
  // A submission whose answer never came is sent again with the same payload and key, which Shopify recognises.
  for (let attempt = 0; attempt < 2 && !result && !refusal; attempt += 1) {
    const left = 9_000 - (Date.now() - started);
    if (left < 1_500) break;
    try {
      result = await submitShopPaySession(shopifyFetch, settings, input, buyerIp, Math.min(5_000, left));
    } catch (error) {
      if (!(error instanceof ShopifyApiError) || !error.unclear) refusal = error instanceof Error ? error.message : "refused";
    }
  }

  const accepted = (receiptToken?: string): Outcome => {
    adminRepository.recordShopPayAttempt(session.id, { key: input.idempotencyKey, at, outcome: "accepted" });
    if (receiptToken) adminRepository.recordShopPayReceipt(session.id, receiptToken);
    return { body: { ok: true }, orderAccess: order.id };
  };
  const rejected = (message: string): Outcome => {
    adminRepository.recordShopPayAttempt(session.id, { key: input.idempotencyKey, at, outcome: "rejected" });
    return { body: generalError(message) };
  };

  if (result && "receipt" in result) return accepted(result.receipt.token);
  if (refusal) {
    logShopPayProblem(`submit refused: ${refusal}`, { sourceIdentifier: session.id, orderCode: order.code });
    return rejected("Shop Pay could not take this payment. Please try again.");
  }
  const codes = result && "userErrors" in result ? result.userErrors.map(error => error.code) : [];
  if (result && !codes.some(code => SUBMITTED_BEFORE_CODES.includes(code))) {
    logShopPayProblem(`submit rejected: ${codes.join(", ") || "no code"}`, { sourceIdentifier: session.id, orderCode: order.code });
    return rejected("Shop Pay could not take this payment. Please check the details or try another card.");
  }
  // Submitted before, or the answer never came: what Shopify has for this session decides.
  try {
    const receipts = await receiptsBySource(shopifyFetch, settings, adminTokenCache, session.id);
    const live = receipts.filter(receipt => receipt.processingStatus?.state !== "FAILED");
    if (live.length) return accepted(live[0].token);
    if (receipts.length && result) return rejected("This payment could not be completed. Please try another card.");
  } catch (error) {
    logShopPayProblem(`receipt lookup after submit failed: ${error instanceof Error ? error.message : "unknown error"}`, { sourceIdentifier: session.id, orderCode: order.code });
  }
  logShopPayProblem("submit result unclear", { sourceIdentifier: session.id, orderCode: order.code });
  return { body: generalError("We could not confirm the payment with Shop Pay. Please wait a moment, then check Account before you try again."), orderAccess: order.id };
}

// What Shopify knows about a session: its receipts by token, then all of them by source identifier.
async function sessionReceipts(settings: ShopPaySettings, session: ShopPaySessionRecord, expected: { sourceIdentifier: string; totalUsd: number }) {
  const receipts: ShopPayReceipt[] = [];
  for (const token of session.receiptTokens) {
    const receipt = await receiptByToken(shopifyFetch, settings, adminTokenCache, token);
    if (receipt) receipts.push(receipt);
  }
  if (sessionVerdict(receipts, expected) === "paid") return receipts;
  const bySource = await receiptsBySource(shopifyFetch, settings, adminTokenCache, session.id);
  return [...receipts, ...bySource.filter(receipt => !receipts.some(known => known.token && known.token === receipt.token))];
}

type Confirmation = { status: "paid"; order: Order; invoiceNumber?: string } | { status: "processing" | "failed" };

// Marks the order paid only when Shopify's own record says so (receiptVerdict in src/lib/shop-pay.ts).
async function confirmPayment(settings: ShopPaySettings, session: ShopPaySessionRecord): Promise<Confirmation> {
  const order = session.orderId ? adminRepository.get("orders", session.orderId) : undefined;
  if (!order) return { status: "failed" };
  if (order.paymentStatus === "Paid") return { status: "paid", order, invoiceNumber: adminRepository.listInvoices().find(invoice => invoice.orderId === order.id)?.number };
  const expected = { sourceIdentifier: session.id, totalUsd: order.totalUsd };
  let receipts: ShopPayReceipt[];
  try {
    receipts = await sessionReceipts(settings, session, expected);
  } catch (error) {
    logShopPayProblem(`receipt lookup failed: ${error instanceof Error ? error.message : "unknown error"}`, { sourceIdentifier: session.id, orderCode: order.code });
    return { status: "processing" };
  }
  const verdict = sessionVerdict(receipts, expected);
  if (verdict === "paid") {
    if (order.status === "Cancelled") {
      logShopPayProblem("Shopify completed a payment for an order that was cancelled; a person has to look at it", { sourceIdentifier: session.id, orderCode: order.code });
      return { status: "processing" };
    }
    const paidReceipt = receipts.find(receipt => receiptVerdict(receipt, expected) === "paid");
    let contact: Awaited<ReturnType<typeof shopifyOrderContact>> | undefined;
    try {
      contact = paidReceipt?.order?.id ? await shopifyOrderContact(shopifyFetch, settings, adminTokenCache, paidReceipt.order.id) : undefined;
    } catch {
      contact = undefined; // The details from the Shop Pay window stay on the order.
    }
    const paid = adminRepository.confirmShopPayOrderPaid(order.id, contact);
    return { status: "paid", order: paid.order, invoiceNumber: paid.invoice?.number };
  }
  if (verdict === "mismatch") {
    logShopPayProblem("Shopify completed a payment whose amount or currency differs from the order; a person has to look at it", { sourceIdentifier: session.id, orderCode: order.code, state: "COMPLETED" });
    return { status: "processing" };
  }
  if (verdict === "failed") return { status: "failed" };
  if (verdict === "none") return session.attempts.some(attempt => attempt.outcome !== "rejected") ? { status: "processing" } : { status: "failed" };
  return { status: "processing" };
}

// 4. The window says the payment is complete, or the button is asking again. Can be called any number of times.
async function complete(settings: ShopPaySettings, body: Record<string, unknown>): Promise<Outcome> {
  const session = sessionFrom(body);
  if (!session) return { status: 404, body: { error: "Unknown Shop Pay checkout." } };
  const result = await confirmPayment(settings, session);
  if (result.status === "paid") return { body: { status: "paid", orderCode: result.order.code, invoiceNumber: result.invoiceNumber }, orderAccess: result.order.id };
  return { body: { status: result.status } };
}

// 5. The window closed without a confirmed payment. The Pending order is cancelled and its stock put back,
// unless Shopify has, or may have, a payment for it.
async function cancel(settings: ShopPaySettings, body: Record<string, unknown>): Promise<Outcome> {
  const session = sessionFrom(body);
  if (!session) return { status: 404, body: { error: "Unknown Shop Pay checkout." } };
  adminRepository.closeShopPaySession(session.id);
  const order = session.orderId ? adminRepository.get("orders", session.orderId) : undefined;
  if (!order || order.paymentStatus !== "Pending" || order.status === "Cancelled") return { body: { cancelled: false } };
  const maybeSent = session.receiptTokens.length > 0 || session.attempts.some(attempt => attempt.outcome !== "rejected");
  if (maybeSent) {
    const expected = { sourceIdentifier: session.id, totalUsd: order.totalUsd };
    let verdict: ReturnType<typeof sessionVerdict>;
    try {
      verdict = sessionVerdict(await sessionReceipts(settings, session, expected), expected);
    } catch (error) {
      logShopPayProblem(`receipt lookup before cancel failed: ${error instanceof Error ? error.message : "unknown error"}`, { sourceIdentifier: session.id, orderCode: order.code });
      return { body: { cancelled: false, status: "processing" } };
    }
    // Only receipts that all FAILED let the order go. COMPLETED, PROCESSING, READY and ACTION_REQUIRED keep it,
    // and so does a submission whose answer never came while Shopify shows no receipt for it yet.
    if (verdict !== "failed") return { body: { cancelled: false, status: verdict === "paid" ? "paid" : "processing" } };
  }
  const result = adminRepository.cancelShopPayOrder(order.id);
  return { body: { cancelled: result.cancelled } };
}

// The admin's "mark paid" on a Shop Pay order runs the same check as complete instead of marking it paid
// blindly. This is also how a person settles an order whose customer closed the window too early.
export async function confirmShopPayOrderForAdmin(order: Order) {
  const settings = shopPaySettings(process.env);
  if (!settings) throw new Error("Shop Pay is not set up on this server, so this payment cannot be checked with Shopify.");
  const session = order.shopPay ? adminRepository.getShopPaySession(order.shopPay.sourceIdentifier) : undefined;
  if (!session) throw new Error("The Shop Pay checkout for this order was not found, so the payment cannot be checked with Shopify.");
  const result = await confirmPayment(settings, session);
  if (result.status === "paid") {
    const invoice = adminRepository.listInvoices().find(item => item.orderId === result.order.id);
    return { order: result.order, invoice };
  }
  if (result.status === "failed") throw new Error("Shopify reports that this Shop Pay payment did not go through, so the order stays unpaid.");
  throw new Error("Shopify has not confirmed this Shop Pay payment yet, so the order stays unpaid. Try again in a few minutes, or look the order up in the Shopify admin.");
}
