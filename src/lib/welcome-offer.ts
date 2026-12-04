// The welcome offer: a scratch card popup that shows one discount code to a visitor who leaves an email.
// Admin → Welcome offer sets it up. The popup is src/components/marketing/welcome-offer.tsx.
//
// These are the rules, shared by the server, the popup, the bag and the admin screen.
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

import type { Discount, WelcomeOfferSettings } from "@/shared/admin-types";

// ── Settings ──

export const WELCOME_HEADING_MAX = 60;
export const WELCOME_TEXT_MAX = 140;
export const WELCOME_DELAY_RANGE = { min: 5, max: 600 } as const;
export const WELCOME_SHOW_AGAIN_RANGE = { min: 1, max: 90 } as const;

export const WELCOME_OFFER_DEFAULTS: WelcomeOfferSettings = {
  enabled: false,
  discountId: "",
  heading: "A little something for your first piece",
  text: "Scratch the card to reveal your welcome offer.",
  delaySeconds: 40,
  exitIntent: true,
  askPhone: true,
  showAgainDays: 5,
};

// The source written on a subscriber who signed up through the popup.
export const WELCOME_SOURCE = "Welcome offer";

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function cleanText(value: unknown, current: string, fallback: string, max: number) {
  if (typeof value !== "string") return current;
  // Plain text on one line: the popup renders it as text, never as HTML.
  const text = value.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return text || fallback;
}

function cleanNumber(value: unknown, current: number, range: { min: number; max: number }) {
  if (typeof value !== "number" || !Number.isFinite(value)) return current;
  return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

// What is saved: anything missing or of the wrong type keeps the current value, texts are cut to their limits,
// and the two numbers are whole and inside their ranges.
export function normalizeWelcomeOffer(input: unknown, current: WelcomeOfferSettings = WELCOME_OFFER_DEFAULTS): WelcomeOfferSettings {
  const value = isRecord(input) ? input : {};
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : current.enabled,
    discountId: typeof value.discountId === "string" ? value.discountId.trim() : current.discountId,
    heading: cleanText(value.heading, current.heading, WELCOME_OFFER_DEFAULTS.heading, WELCOME_HEADING_MAX),
    text: cleanText(value.text, current.text, WELCOME_OFFER_DEFAULTS.text, WELCOME_TEXT_MAX),
    delaySeconds: cleanNumber(value.delaySeconds, current.delaySeconds, WELCOME_DELAY_RANGE),
    exitIntent: typeof value.exitIntent === "boolean" ? value.exitIntent : current.exitIntent,
    askPhone: typeof value.askPhone === "boolean" ? value.askPhone : current.askPhone,
    showAgainDays: cleanNumber(value.showAgainDays, current.showAgainDays, WELCOME_SHOW_AGAIN_RANGE),
  };
}

// ── Is the chosen code one that checkout would accept? ──

type DiscountChecks = Pick<Discount, "status" | "expiresAt" | "usageCount" | "usageCap">;

// The same three checks, in the same order, as discountForSelections in src/lib/admin-repository.ts. An expiry date
// is read as the start of that day in UTC, exactly as checkout reads it, so the popup never offers a code that
// checkout would refuse.
export function discountProblem(discount: DiscountChecks, now: number = Date.now()): "inactive" | "expired" | "used-up" | null {
  if (discount.status !== "active") return "inactive";
  if (new Date(discount.expiresAt).getTime() < now) return "expired";
  if (discount.usageCount >= discount.usageCap) return "used-up";
  return null;
}

export const discountIsUsable = (discount: DiscountChecks, now: number = Date.now()) => discountProblem(discount, now) === null;

export type WelcomeOfferState = { discount: Discount | null; live: boolean; problem: string | null };

// live: the popup shows on the storefront. problem: one sentence for the admin when it is switched on but not showing.
export function welcomeOfferState(settings: WelcomeOfferSettings, discounts: readonly Discount[], now: number = Date.now()): WelcomeOfferState {
  const discount = settings.discountId ? discounts.find(item => item.id === settings.discountId) ?? null : null;
  const reason = discount ? discountProblem(discount, now) : null;
  const live = settings.enabled && Boolean(discount) && reason === null;
  let problem: string | null = null;
  if (settings.enabled && !live) {
    if (!settings.discountId) problem = "No discount code is chosen.";
    else if (!discount) problem = "The chosen discount code no longer exists.";
    else if (reason === "inactive") problem = `${discount.code} is not active.`;
    else if (reason === "expired") problem = `${discount.code} expired on ${discount.expiresAt}.`;
    else problem = `${discount.code} has reached its usage limit (${discount.usageCount} of ${discount.usageCap}).`;
  }
  return { discount, live, problem };
}

// ── The words for the offer ──

export type WelcomeOfferPrize = Pick<Discount, "type" | "value">;

// "10% off", "$50.00 off" or "Free shipping". A fixed value is in USD; formatMoney turns it into the shopper's currency.
export function offerText(offer: WelcomeOfferPrize, formatMoney: (usd: number) => string) {
  if (offer.type === "shipping") return "Free shipping";
  return offer.type === "percentage" ? `${offer.value}% off` : `${formatMoney(offer.value)} off`;
}

// What the storefront layout hands the popup. It never holds the code or the discount's id: the props of a client
// component are written into the page's HTML.
export type WelcomeOfferConfig = Pick<WelcomeOfferSettings, "heading" | "text" | "delaySeconds" | "exitIntent" | "askPhone" | "showAgainDays"> & { offer: WelcomeOfferPrize };

export function welcomeOfferConfig(settings: WelcomeOfferSettings, offer: WelcomeOfferPrize): WelcomeOfferConfig {
  return { heading: settings.heading, text: settings.text, offer: { type: offer.type, value: offer.value }, delaySeconds: settings.delaySeconds, exitIntent: settings.exitIntent, askPhone: settings.askPhone, showAgainDays: settings.showAgainDays };
}

// ── Email and phone ──

// The test /api/storefront/newsletter uses, plus the longest address a mailbox can have.
export function isValidEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// "+" and 8 to 15 digits, the first not 0.
export const isValidPhone = (phone: unknown): phone is string => typeof phone === "string" && /^\+[1-9]\d{7,14}$/.test(phone);

export const WELCOME_DIAL_CODES: ReadonlyArray<{ code: string; country: string }> = [
  { code: "+91", country: "India" },
  { code: "+1", country: "United States and Canada" },
  { code: "+44", country: "United Kingdom" },
  { code: "+61", country: "Australia" },
  { code: "+971", country: "United Arab Emirates" },
  { code: "+65", country: "Singapore" },
  { code: "+64", country: "New Zealand" },
  { code: "+49", country: "Germany" },
  { code: "+33", country: "France" },
  { code: "+974", country: "Qatar" },
  { code: "+966", country: "Saudi Arabia" },
];

const TIME_ZONE_DIAL_CODES: Record<string, string> = {
  "Asia/Kolkata": "+91", "Asia/Calcutta": "+91", "Europe/London": "+44", "Asia/Dubai": "+971", "Asia/Singapore": "+65",
  "Pacific/Auckland": "+64", "Europe/Berlin": "+49", "Europe/Paris": "+33", "Asia/Qatar": "+974", "Asia/Riyadh": "+966",
};

// The country code the phone step opens on. From the browser's time zone, not the shopper's currency: the currency
// list has no INR.
export function dialCodeForTimeZone(timeZone: string) {
  if (typeof timeZone !== "string") return "+1";
  if (timeZone.startsWith("Australia/")) return "+61";
  return Object.hasOwn(TIME_ZONE_DIAL_CODES, timeZone) ? TIME_ZONE_DIAL_CODES[timeZone] : "+1";
}

// The number as it is saved, or undefined when what was typed cannot be a phone number. A number typed with its own
// "+" is used as it is. Otherwise one leading 0 is dropped and the chosen country code goes in front.
export function normalizePhone(dialCode: string, typed: string): string | undefined {
  const compact = String(typed ?? "").replace(/[\s\-.()]/g, "");
  if (!compact) return undefined;
  const phone = compact.startsWith("+") ? compact : `${dialCode}${compact.replace(/^0/, "")}`;
  return isValidPhone(phone) ? phone : undefined;
}

// ── What the browser remembers ──

export const WELCOME_STORAGE_KEY = "gemoire-welcome-offer";       // localStorage: one WelcomeVisitor
export const WELCOME_FIRST_SEEN_KEY = "gemoire-welcome-first-seen"; // sessionStorage: when this tab opened its first page
export const WELCOME_EVENT = "gemoire-welcome-offer";              // fired on window after every write

export type WelcomeStep = "scratch" | "email" | "phone" | "code";
export type WelcomeStatus = "new" | "minimized" | "dismissed" | "claimed" | "used";

// No email and no phone number is ever kept in the browser.
export type WelcomeVisitor = {
  v: 1;
  status: WelcomeStatus;   // new: never opened. minimized: the tag shows. dismissed: hidden for a while.
                           // claimed: the email step succeeded and the bag applies code. used: the code is spent.
  step: WelcomeStep;
  scratched: boolean;
  dismissedAt?: number;    // ms, set when the tag's × is pressed
  subscriberId?: string;   // lets the phone step add to the right record
  code?: string;           // set when the email step succeeds
};

const STATUSES: readonly WelcomeStatus[] = ["new", "minimized", "dismissed", "claimed", "used"];
const STEPS: readonly WelcomeStep[] = ["scratch", "email", "phone", "code"];

export const newWelcomeVisitor = (): WelcomeVisitor => ({ v: 1, status: "new", step: "scratch", scratched: false });

// Anything unreadable is a visitor who has never seen the popup.
export function parseVisitor(raw: string | null | undefined): WelcomeVisitor {
  if (!raw) return newWelcomeVisitor();
  let stored: unknown;
  try { stored = JSON.parse(raw); } catch { return newWelcomeVisitor(); }
  if (!isRecord(stored) || stored.v !== 1) return newWelcomeVisitor();
  if (!STATUSES.includes(stored.status as WelcomeStatus) || !STEPS.includes(stored.step as WelcomeStep)) return newWelcomeVisitor();
  const visitor: WelcomeVisitor = { v: 1, status: stored.status as WelcomeStatus, step: stored.step as WelcomeStep, scratched: stored.scratched === true };
  if (typeof stored.dismissedAt === "number" && Number.isFinite(stored.dismissedAt)) visitor.dismissedAt = stored.dismissedAt;
  if (typeof stored.subscriberId === "string" && stored.subscriberId) visitor.subscriberId = stored.subscriberId;
  if (typeof stored.code === "string" && stored.code) visitor.code = stored.code;
  // A claim without its code cannot be applied by the bag, so it is not a claim.
  if (visitor.status === "claimed" && !visitor.code) return newWelcomeVisitor();
  return visitor;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// May the popup open by itself? Only for a visitor who has never seen it, or who hid it at least showAgainDays ago.
export function shouldAutoOpen(visitor: WelcomeVisitor, now: number, showAgainDays: number) {
  if (visitor.status === "new") return true;
  if (visitor.status !== "dismissed") return false;
  return now - (visitor.dismissedAt ?? 0) >= showAgainDays * DAY_MS;
}

// ── Where it shows ──

// Neither the popup nor its tag shows here, or anywhere under these paths. The root layout wraps the admin too.
export const WELCOME_HIDDEN_PATHS: readonly string[] = ["/admin", "/login", "/cart", "/checkout", "/invoice", "/account"];

export function welcomeOfferAllowedOn(pathname: string | null | undefined) {
  if (!pathname) return false;
  return !WELCOME_HIDDEN_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`));
}

// The popup never opens in the first seconds of a visit, even when the visitor looks like leaving.
export const WELCOME_EARLIEST_OPEN_MS = 5000;

// ── The scratch card ──

export const SCRATCH_UNLOCK_SHARE = 0.4;   // the share of the cover that has to be rubbed away
export const SCRATCH_LINE_WIDTH = 48;      // px, the width of the line a finger or the mouse erases
