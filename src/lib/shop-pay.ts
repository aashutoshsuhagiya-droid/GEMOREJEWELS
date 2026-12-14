// "Buy with Shop" on the product page: Shopify's Shop Pay Wallet ("Shop Pay on any platform").
// Docs: https://shopify.dev/docs/api/commerce-components/pay
//
// This file holds what needs no server and no database: the settings check, the payment request in the
// browser's shape and in the mutation's shape, the idempotency key, the verdict on a receipt, and the calls
// to Shopify's Storefront and Admin APIs, each of which takes `fetch` as an argument. The flow that uses them
// is in src/lib/shop-pay-server.ts, the button in src/components/commerce/shop-pay-button.tsx.
//
// No runtime imports: tests/domain.test.mjs imports this file directly.

type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export const SHOP_PAY_SDK_URL = "https://cdn.shopify.com/shopifycloud/shop-js/shop-pay-payment-request.js";
export const DEFAULT_SHOPIFY_API_VERSION = "2026-10";
export const SHOP_PAY_CURRENCY = "USD";
export const SHOP_PAY_LOCALE = "en";
export const SHOP_PAY_PAYMENT_METHOD = "Shop Pay";
// The one way a piece is delivered. A delivery method needs either this label or delivery dates, and the
// site has no delivery dates to trust.
export const INSURED_DELIVERY = { code: "insured", label: "Insured delivery", deliveryExpectationLabel: "Made to order" } as const;

// ---------------------------------------------------------------------------------------------------------
// Settings

export type ShopPaySettings = {
  shopId: number;
  clientId: string;
  storeDomain: string;
  apiVersion: string;
  storefront: { kind: "private" | "public"; token: string };
  admin: { kind: "token"; token: string } | { kind: "client"; clientId: string; clientSecret: string };
  debug: boolean;
  sdkUrl: string;
  storefrontEndpoint: string;
  adminEndpoint: string;
  adminTokenEndpoint: string;
};

// What the browser may know. Both ids are public: Shopify's script needs them.
export type ShopPayPublicSettings = { shopId: number; clientId: string; debug: boolean; sdkUrl: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHOP_ID = /^[1-9]\d{0,15}$/;
const STORE_DOMAIN = /^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/i;
const API_VERSION = /^\d{4}-(?:01|04|07|10)$/;
// A token or a secret: printable characters, no spaces.
const SECRET = /^[\x21-\x7e]{8,512}$/;

const isDeployed = (env: Env) => env.VERCEL === "1";

// The same rule as sqliteDatabasePath in src/lib/sqlite-storage.ts: on Vercel without GEMOIRE_DATA_DIR the
// database is a file in the temp folder. Every server instance has its own copy and a redeploy deletes it,
// so a payment must never be taken into it.
export const usesTemporaryDatabase = (env: Env) => isDeployed(env) && !env.GEMOIRE_DATA_DIR?.trim();

const secret = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed && SECRET.test(trimmed) ? trimmed : undefined;
};

// An http(s) origin or address, for the two settings that only tests use.
function testAddress(value: string | undefined, part: "origin" | "href") {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" ? url[part] : null;
  } catch {
    return null;
  }
}

// Shop Pay is on only when every setting is present and well formed and the database is durable. Anything
// missing turns it off, so the product page is then exactly as it was. The two test-only settings are
// ignored on a deployed site, so a wrong value there can never send the tokens anywhere but Shopify.
export function shopPaySettings(env: Env = process.env): ShopPaySettings | null {
  if (usesTemporaryDatabase(env)) return null;
  const shopId = env.SHOP_PAY_SHOP_ID?.trim();
  const clientId = env.SHOP_PAY_CLIENT_ID?.trim();
  const storeDomain = env.SHOPIFY_STORE_DOMAIN?.trim().toLowerCase();
  if (!shopId || !SHOP_ID.test(shopId) || !Number.isSafeInteger(Number(shopId))) return null;
  if (!clientId || !UUID.test(clientId)) return null;
  if (!storeDomain || !STORE_DOMAIN.test(storeDomain)) return null;

  const privateToken = secret(env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN);
  const publicToken = secret(env.SHOPIFY_STOREFRONT_PUBLIC_TOKEN);
  const storefront = privateToken ? { kind: "private" as const, token: privateToken } : publicToken ? { kind: "public" as const, token: publicToken } : null;
  if (!storefront) return null;

  const adminToken = secret(env.SHOPIFY_ADMIN_TOKEN);
  const appClientId = secret(env.SHOPIFY_APP_CLIENT_ID);
  const appClientSecret = secret(env.SHOPIFY_APP_CLIENT_SECRET);
  const admin = adminToken ? { kind: "token" as const, token: adminToken } : appClientId && appClientSecret ? { kind: "client" as const, clientId: appClientId, clientSecret: appClientSecret } : null;
  if (!admin) return null;

  const apiVersion = env.SHOPIFY_API_VERSION?.trim() || DEFAULT_SHOPIFY_API_VERSION;
  if (!API_VERSION.test(apiVersion)) return null;

  const deployed = isDeployed(env);
  const apiOrigin = deployed ? undefined : testAddress(env.SHOP_PAY_API_ORIGIN, "origin");
  const sdkUrl = deployed ? undefined : testAddress(env.SHOP_PAY_SDK_URL, "href");
  // A test setting that is set but not an http(s) address turns Shop Pay off rather than falling back to Shopify.
  if (apiOrigin === null || sdkUrl === null) return null;
  const origin = apiOrigin ?? `https://${storeDomain}`;

  return {
    shopId: Number(shopId),
    clientId,
    storeDomain,
    apiVersion,
    storefront,
    admin,
    debug: !deployed && env.SHOP_PAY_DEBUG?.trim() === "1",
    sdkUrl: sdkUrl ?? SHOP_PAY_SDK_URL,
    storefrontEndpoint: `${origin}/api/${apiVersion}/graphql.json`,
    adminEndpoint: `${origin}/admin/api/${apiVersion}/graphql.json`,
    adminTokenEndpoint: `${origin}/admin/oauth/access_token`,
  };
}

export const publicShopPaySettings = (settings: ShopPaySettings): ShopPayPublicSettings =>
  ({ shopId: settings.shopId, clientId: settings.clientId, debug: settings.debug, sdkUrl: settings.sdkUrl });

// ---------------------------------------------------------------------------------------------------------
// The selection, the quote and the payment request

// What the shopper chose on the product page. Quantity is always one.
export type ShopPaySelection = { slug: string; metal?: string; carat?: string; ringSize?: string; engraving?: string };

const optionalText = (value: unknown, max: number) => typeof value === "string" && value.length <= max ? value : undefined;

// The selection from a request body, or null. Only strings of a sane length pass. The server prices it again.
export function parseShopPaySelection(value: unknown): ShopPaySelection | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  const slug = optionalText(body.slug, 200);
  if (!slug) return null;
  return { slug, metal: optionalText(body.metal, 60), carat: optionalText(body.carat, 20), ringSize: optionalText(body.ringSize, 10), engraving: optionalText(body.engraving, 200) };
}

// One piece, priced on the server: its price, the GST on it, and what delivery costs once there is an address.
// The three amounts come from orderTotals in src/lib/admin-repository.ts, the function the normal checkout uses.
export type ShopPayQuote = { label: string; sku: string; image?: { url: string; alt: string }; price: number; gst: number; shipping: number };

// "opening": no address yet, so no delivery method and no shipping in the total.
// "delivery": the address is known; the one delivery method is offered and selected.
export type ShopPayStage = "opening" | "delivery";

type Money = { amount: number; currencyCode: typeof SHOP_PAY_CURRENCY };
type MoneyInput = { amount: string; currencyCode: typeof SHOP_PAY_CURRENCY };
const cents = (amount: number) => Math.round(amount * 100);
const money = (amount: number): Money => ({ amount: cents(amount) / 100, currencyCode: SHOP_PAY_CURRENCY });
// The mutation's MoneyInput.amount is a Decimal, sent as a string with two decimals.
const moneyInput = (amount: number): MoneyInput => ({ amount: (cents(amount) / 100).toFixed(2), currencyCode: SHOP_PAY_CURRENCY });

// Only a web address goes to Shopify. A picture the admin uploaded is a data: URL.
export const webImage = (src: string | undefined) => src && /^https?:\/\//i.test(src.trim()) ? src.trim() : undefined;

export const quoteTotal = (quote: ShopPayQuote, stage: ShopPayStage) => quote.price + quote.gst + (stage === "delivery" ? quote.shipping : 0);

// The payment request in the shape the browser's script takes (ShopPayPaymentRequest).
export function browserPaymentRequest(quote: ShopPayQuote, stage: ShopPayStage) {
  const delivery = stage === "delivery";
  const price = money(quote.price);
  return {
    lineItems: [{ label: quote.label, quantity: 1, sku: quote.sku, requiresShipping: true, ...(quote.image ? { image: quote.image } : {}), originalItemPrice: price, finalItemPrice: price, originalLinePrice: price, finalLinePrice: price }],
    discountCodes: [] as string[],
    deliveryMethods: delivery ? [{ code: INSURED_DELIVERY.code, label: INSURED_DELIVERY.label, amount: money(quote.shipping), deliveryExpectationLabel: INSURED_DELIVERY.deliveryExpectationLabel }] : [],
    shippingLines: delivery ? [{ code: INSURED_DELIVERY.code, label: INSURED_DELIVERY.label, amount: money(quote.shipping) }] : [],
    ...(delivery ? { totalShippingPrice: { originalTotal: money(quote.shipping), finalTotal: money(quote.shipping) } } : {}),
    supportedDeliveryMethodTypes: ["SHIPPING"],
    subtotal: price,
    totalTax: money(quote.gst),
    total: money(quoteTotal(quote, stage)),
    presentmentCurrency: SHOP_PAY_CURRENCY,
    locale: SHOP_PAY_LOCALE,
  };
}

// The fields ShopPayPaymentRequestInput has, less the deprecated deliveryMethods. Anything else in it makes
// the submit mutation fail, so the input is built here from the quote and never from the browser's object.
export const PAYMENT_REQUEST_INPUT_FIELDS = ["discountCodes", "discounts", "lineItems", "locale", "paymentMethod", "presentmentCurrency", "selectedDeliveryMethodType", "shippingLines", "subtotal", "total", "totalShippingPrice", "totalTax"] as const;
export const LINE_ITEM_INPUT_FIELDS = ["finalItemPrice", "finalLinePrice", "image", "itemDiscounts", "label", "lineDiscounts", "originalItemPrice", "originalLinePrice", "quantity", "requiresShipping", "sku"] as const;

// The payment request in the shape the submit mutation takes (ShopPayPaymentRequestInput), always with the
// delivery: an order is only ever submitted with an address.
export function paymentRequestInput(quote: ShopPayQuote, paymentMethod: string) {
  const price = moneyInput(quote.price);
  const shipping = moneyInput(quote.shipping);
  return {
    discountCodes: [] as string[],
    discounts: [] as Array<{ label: string; amount: MoneyInput }>,
    lineItems: [{ label: quote.label, quantity: 1, sku: quote.sku, requiresShipping: true, ...(quote.image ? { image: quote.image } : {}), originalItemPrice: price, finalItemPrice: price, originalLinePrice: price, finalLinePrice: price }],
    locale: SHOP_PAY_LOCALE,
    paymentMethod,
    presentmentCurrency: SHOP_PAY_CURRENCY,
    selectedDeliveryMethodType: "SHIPPING",
    shippingLines: [{ code: INSURED_DELIVERY.code, label: INSURED_DELIVERY.label, amount: shipping }],
    subtotal: price,
    total: moneyInput(quoteTotal(quote, "delivery")),
    totalShippingPrice: { originalTotal: shipping, finalTotal: shipping },
    totalTax: moneyInput(quote.gst),
  };
}

// The same attempt (session and one-time payment token) always gets the same key, so a retry is recognised;
// another card gets another token and so another key.
export async function shopPayIdempotencyKey(sourceIdentifier: string, paymentMethod: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${sourceIdentifier}\n${paymentMethod}`));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

// One Shop Pay checkout, kept on the server from the click on the button until the order is settled.
// "accepted": Shopify returned a receipt. "rejected": Shopify refused the submission, so nothing was charged.
// "unclear": the answer never came (a timeout, a 5xx), so the payment may or may not be on its way.
export type ShopPayAttempt = { key: string; at: string; outcome: "accepted" | "rejected" | "unclear" };
export type ShopPaySessionRecord = {
  id: string; // the source identifier
  token: string; // Shopify's session token, needed to submit
  checkoutUrl: string;
  selection: ShopPaySelection;
  createdAt: string;
  orderId?: string;
  receiptTokens: string[];
  attempts: ShopPayAttempt[];
  closedAt?: string;
};

// A source identifier that cannot be guessed. Shopify needs it unique across all orders.
export const newSourceIdentifier = () => `gm-sp-${crypto.randomUUID()}`;
export const isSourceIdentifier = (value: unknown): value is string => typeof value === "string" && /^gm-sp-[0-9a-f-]{36}$/.test(value);

// ---------------------------------------------------------------------------------------------------------
// Receipts

export type ShopPayReceipt = {
  token?: string;
  sourceIdentifier?: string;
  processingStatus?: { state?: string; errorCode?: string | null } | null;
  paymentRequest?: { total?: { amount?: string | number; currencyCode?: string } | null } | null;
  order?: { id?: string; transactions?: Array<{ kind?: string; status?: string }> | null } | null;
};

export type ShopPayVerdict = "paid" | "processing" | "failed" | "mismatch";

// Paid only when Shopify says the receipt is COMPLETED, it is this session's, its total and currency are the
// order's, and Shopify's order has a successful payment transaction (the docs ask for that last check: the
// order appears a moment after the receipt completes). A completed receipt with another amount is "mismatch":
// neither paid nor cancelled, for a person to look at.
export function receiptVerdict(receipt: ShopPayReceipt, expected: { sourceIdentifier: string; totalUsd: number }): ShopPayVerdict {
  const state = receipt.processingStatus?.state;
  if (state === "FAILED") return "failed";
  if (state !== "COMPLETED") return "processing";
  const total = receipt.paymentRequest?.total;
  const amount = Number(total?.amount);
  if (receipt.sourceIdentifier !== expected.sourceIdentifier || total?.currencyCode !== SHOP_PAY_CURRENCY || !Number.isFinite(amount) || cents(amount) !== cents(expected.totalUsd)) return "mismatch";
  const settled = receipt.order?.transactions?.some(transaction => transaction.status === "SUCCESS" && (transaction.kind === "AUTHORIZATION" || transaction.kind === "SALE" || transaction.kind === "CAPTURE"));
  return settled ? "paid" : "processing";
}

// Several receipts of one session (a declined card, then another): paid if any is, and failed only if all are.
// "none" when Shopify has no receipt for the session at all.
export function sessionVerdict(receipts: ShopPayReceipt[], expected: { sourceIdentifier: string; totalUsd: number }): ShopPayVerdict | "none" {
  if (!receipts.length) return "none";
  const verdicts = receipts.map(receipt => receiptVerdict(receipt, expected));
  for (const verdict of ["paid", "mismatch", "processing"] as const) if (verdicts.includes(verdict)) return verdict;
  return "failed";
}

// ---------------------------------------------------------------------------------------------------------
// Calls to Shopify. Error messages never carry a token, a secret or the payment method.

export class ShopifyApiError extends Error {
  // True when the request may have reached Shopify and its result is not known (a timeout, a 5xx).
  unclear: boolean;
  constructor(message: string, unclear: boolean) {
    super(message);
    this.name = "ShopifyApiError";
    this.unclear = unclear;
  }
}

type GraphqlError = { message?: string };
type UserError = { field?: string[] | string | null; code?: string | null; message?: string | null };

async function graphql<T>(fetchFn: Fetch, url: string, headers: Record<string, string>, query: string, variables: Record<string, unknown>, timeoutMs: number): Promise<T> {
  let response: Response;
  try {
    response = await fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ShopifyApiError(timedOut ? "Shopify did not answer in time." : "Shopify could not be reached.", true);
  }
  const body = await response.json().catch(() => null) as { data?: T; errors?: GraphqlError[] } | null;
  if (!response.ok) throw new ShopifyApiError(`Shopify answered HTTP ${response.status}.`, response.status >= 500);
  if (!body) throw new ShopifyApiError("Shopify's answer could not be read.", true);
  // A GraphQL answer can be HTTP 200 and still carry errors.
  if (Array.isArray(body.errors) && body.errors.length) throw new ShopifyApiError(`Shopify refused the request: ${safeText(body.errors[0]?.message ?? "unknown error")}`, false);
  if (!body.data) throw new ShopifyApiError("Shopify's answer had no data.", true);
  return body.data;
}

// A message from Shopify, short, and with anything that looks like a token (a long run with digits in it)
// masked: it may end up in a log. Error codes such as IDEMPOTENCY_KEY_ALREADY_USED have no digits and stay.
const safeText = (value: unknown) => String(value ?? "").replace(/(?=[A-Za-z_+/=-]*\d)[A-Za-z0-9_+/=-]{24,}/g, "[masked]").slice(0, 200);
const userErrorText = (errors: UserError[]) => errors.map(error => `${safeText(error.code ?? "ERROR")}: ${safeText(error.message)}`).join("; ");

function storefrontHeaders(settings: ShopPaySettings, buyerIp?: string): Record<string, string> {
  if (settings.storefront.kind === "public") return { "X-Shopify-Storefront-Access-Token": settings.storefront.token };
  return { "Shopify-Storefront-Private-Token": settings.storefront.token, ...(buyerIp ? { "Shopify-Storefront-Buyer-IP": buyerIp } : {}) };
}

const SESSION_CREATE = `mutation shopPayPaymentRequestSessionCreate($sourceIdentifier: String!) {
  shopPayPaymentRequestSessionCreate(sourceIdentifier: $sourceIdentifier) {
    shopPayPaymentRequestSession { token sourceIdentifier checkoutUrl }
    userErrors { field code message }
  }
}`;

export async function createShopPaySession(fetchFn: Fetch, settings: ShopPaySettings, sourceIdentifier: string, buyerIp?: string) {
  type Data = { shopPayPaymentRequestSessionCreate?: { shopPayPaymentRequestSession?: { token?: string; sourceIdentifier?: string; checkoutUrl?: string } | null; userErrors?: UserError[] } | null };
  const data = await graphql<Data>(fetchFn, settings.storefrontEndpoint, storefrontHeaders(settings, buyerIp), SESSION_CREATE, { sourceIdentifier }, 8000);
  const result = data.shopPayPaymentRequestSessionCreate;
  if (result?.userErrors?.length) throw new ShopifyApiError(`Shopify refused the session: ${userErrorText(result.userErrors)}`, false);
  const session = result?.shopPayPaymentRequestSession;
  if (!session?.token || !session.checkoutUrl || session.sourceIdentifier !== sourceIdentifier) throw new ShopifyApiError("Shopify's session answer was incomplete.", false);
  return { token: session.token, checkoutUrl: session.checkoutUrl, sourceIdentifier };
}

const SESSION_SUBMIT = `mutation shopPayPaymentRequestSessionSubmit($token: String!, $paymentRequest: ShopPayPaymentRequestInput!, $idempotencyKey: String!, $orderName: String) {
  shopPayPaymentRequestSessionSubmit(token: $token, paymentRequest: $paymentRequest, idempotencyKey: $idempotencyKey, orderName: $orderName) {
    paymentRequestReceipt { token processingStatusType }
    userErrors { field code message }
  }
}`;

// These two do not mean the payment failed: an earlier submission of the same session can still be
// processing or complete (troubleshooting guide, "Errors after a successful payment submission").
export const SUBMITTED_BEFORE_CODES = ["IDEMPOTENCY_KEY_ALREADY_USED", "PAYMENT_REQUEST_SESSION_ALREADY_SUBMITTED"];

export type SubmitResult = { receipt: { token: string; processingStatusType?: string } } | { userErrors: Array<{ code: string; message: string }> };

export async function submitShopPaySession(fetchFn: Fetch, settings: ShopPaySettings, input: { token: string; paymentRequest: ReturnType<typeof paymentRequestInput>; idempotencyKey: string; orderName: string }, buyerIp: string | undefined, timeoutMs: number): Promise<SubmitResult> {
  type Data = { shopPayPaymentRequestSessionSubmit?: { paymentRequestReceipt?: { token?: string; processingStatusType?: string } | null; userErrors?: UserError[] } | null };
  const data = await graphql<Data>(fetchFn, settings.storefrontEndpoint, storefrontHeaders(settings, buyerIp), SESSION_SUBMIT, input, timeoutMs);
  const result = data.shopPayPaymentRequestSessionSubmit;
  if (result?.userErrors?.length) return { userErrors: result.userErrors.map(error => ({ code: String(error.code ?? ""), message: String(error.message ?? "") })) };
  const receipt = result?.paymentRequestReceipt;
  if (!receipt?.token) throw new ShopifyApiError("Shopify's submit answer had no receipt.", true);
  return { receipt: { token: receipt.token, processingStatusType: receipt.processingStatusType } };
}

// Admin API access: a fixed token, or an app's client credentials exchanged for a token that lasts 24 hours.
// The caller keeps the cache, so one token serves every request until a minute before it expires.
export type AdminTokenCache = { token?: string; expiresAt?: number };

export async function adminAccessToken(fetchFn: Fetch, settings: ShopPaySettings, cache: AdminTokenCache, now = Date.now()) {
  if (settings.admin.kind === "token") return settings.admin.token;
  if (cache.token && cache.expiresAt && now < cache.expiresAt - 60_000) return cache.token;
  let response: Response;
  try {
    response = await fetchFn(settings.adminTokenEndpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: settings.admin.clientId, client_secret: settings.admin.clientSecret }).toString(), signal: AbortSignal.timeout(5000), cache: "no-store" });
  } catch {
    throw new ShopifyApiError("Shopify's token endpoint could not be reached.", true);
  }
  const body = await response.json().catch(() => null) as { access_token?: string; expires_in?: number; error?: string } | null;
  if (!response.ok || !body?.access_token) throw new ShopifyApiError(`Shopify refused the app's credentials (HTTP ${response.status}${body?.error ? `, ${safeText(body.error).slice(0, 60)}` : ""}).`, false);
  cache.token = body.access_token;
  cache.expiresAt = now + (Number(body.expires_in) || 86399) * 1000;
  return cache.token;
}

const RECEIPT_FIELDS = "token sourceIdentifier processingStatus { state errorCode } paymentRequest { total { amount currencyCode } } order { id transactions(first: 10) { kind status } }";
const RECEIPT_BY_TOKEN = `query shopPayPaymentRequestReceipt($token: String!) { shopPayPaymentRequestReceipt(token: $token) { ${RECEIPT_FIELDS} } }`;
const RECEIPTS_BY_SOURCE = `query shopPayPaymentRequestReceipts($query: String!) { shopPayPaymentRequestReceipts(first: 10, query: $query) { nodes { ${RECEIPT_FIELDS} } } }`;

export async function receiptByToken(fetchFn: Fetch, settings: ShopPaySettings, cache: AdminTokenCache, receiptToken: string) {
  const token = await adminAccessToken(fetchFn, settings, cache);
  const data = await graphql<{ shopPayPaymentRequestReceipt?: ShopPayReceipt | null }>(fetchFn, settings.adminEndpoint, { "X-Shopify-Access-Token": token }, RECEIPT_BY_TOKEN, { token: receiptToken }, 5000);
  return data.shopPayPaymentRequestReceipt ?? null;
}

export async function receiptsBySource(fetchFn: Fetch, settings: ShopPaySettings, cache: AdminTokenCache, sourceIdentifier: string) {
  if (!isSourceIdentifier(sourceIdentifier)) throw new ShopifyApiError("Not a source identifier of this site.", false);
  const token = await adminAccessToken(fetchFn, settings, cache);
  const data = await graphql<{ shopPayPaymentRequestReceipts?: { nodes?: ShopPayReceipt[] } | null }>(fetchFn, settings.adminEndpoint, { "X-Shopify-Access-Token": token }, RECEIPTS_BY_SOURCE, { query: `source_identifier:'${sourceIdentifier}'` }, 5000);
  return data.shopPayPaymentRequestReceipts?.nodes ?? [];
}

// The customer's details on Shopify's order. Asked for separately, because these fields need protected
// customer data access: if the app does not have it, the payment is still confirmed and the details the
// Shop Pay window sent at payment stay on the order.
const ORDER_CONTACT = "query shopPayOrderContact($id: ID!) { order(id: $id) { email shippingAddress { name address1 address2 city province zip country } } }";

export type ShopifyOrderContact = { email?: string; name?: string; address?: string };

export async function shopifyOrderContact(fetchFn: Fetch, settings: ShopPaySettings, cache: AdminTokenCache, orderId: string): Promise<ShopifyOrderContact> {
  const token = await adminAccessToken(fetchFn, settings, cache);
  type Address = { name?: string | null; address1?: string | null; address2?: string | null; city?: string | null; province?: string | null; zip?: string | null; country?: string | null };
  const data = await graphql<{ order?: { email?: string | null; shippingAddress?: Address | null } | null }>(fetchFn, settings.adminEndpoint, { "X-Shopify-Access-Token": token }, ORDER_CONTACT, { id: orderId }, 5000);
  const address = data.order?.shippingAddress;
  const line = address ? [address.address1, address.address2, address.city, address.province, address.zip, address.country].map(part => part?.trim()).filter(Boolean).join(", ") : "";
  return { email: data.order?.email?.trim() || undefined, name: address?.name?.trim() || undefined, address: line || undefined };
}

// ---------------------------------------------------------------------------------------------------------
// The customer's details as the Shop Pay window sends them (ShopPayContactField)

export type ShopPayContact = { name: string; email?: string; address: string };

const field = (value: unknown, max = 200) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function contactFromShopPay(billing: unknown, shipping: unknown): ShopPayContact {
  const bill = billing && typeof billing === "object" ? billing as Record<string, unknown> : {};
  const ship = shipping && typeof shipping === "object" ? shipping as Record<string, unknown> : {};
  const email = field(bill.email, 254).toLowerCase();
  const name = [field(ship.firstName) || field(bill.firstName), field(ship.lastName) || field(bill.lastName)].filter(Boolean).join(" ");
  const address = [ship.address1, ship.address2, ship.city, ship.provinceCode, ship.postalCode, ship.countryCode].map(part => field(part)).filter(Boolean).join(", ");
  return { name, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined, address };
}
