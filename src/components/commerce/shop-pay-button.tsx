"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ShopPayPublicSettings, ShopPaySelection } from "@/lib/shop-pay";

// "Buy with Shop" under the Add to cart row. The button is Shopify's own, drawn by its script
// (https://shopify.dev/docs/api/commerce-components/pay/javascript-sdk); this component loads the script,
// renders the button into a slot, and answers the Shop Pay session's events through /api/shop-pay/*.
// The server prices everything: this component only says what was chosen.

type ShopPayError = { type: "generalError"; message: string };
type Update = { updatedPaymentRequest?: unknown; errors?: ShopPayError[] };
type ShopPayEvent = Event & Record<string, unknown>;
type ShopPaySession = {
  addEventListener(type: string, listener: (event: ShopPayEvent) => void): void;
  removeEventListener?(type: string, listener: (event: ShopPayEvent) => void): void;
  completeSessionRequest(response: Record<string, unknown>): void;
  completeShippingAddressChange(update: Update): void;
  completeDeliveryMethodChange(update: Update): void;
  completeDeliveryMethodTypeChange(update: Update): void;
  completePickupLocationChange(update: Update): void;
  completePickupLocationFilterChange(update: Update): void;
  completeDiscountCodeChange(update: Update): void;
  completePaymentConfirmationRequest(update?: Update): void;
  close(): void;
  paymentRequest?: { paymentMethod?: string };
};
type PaymentRequestApi = {
  configure(options: Record<string, unknown>): void;
  build(request: unknown): unknown;
  createButton(options: { buyWith?: boolean }): { render(selector: string): void };
  createSession(options: { paymentRequest: unknown }): ShopPaySession;
  Buttons: { disable(): void; enable(): void };
};
declare global {
  interface Window { ShopPay?: { PaymentRequest?: PaymentRequestApi } }
}

// The script is loaded once and configured once per page load, whichever product page comes first.
let loading: Promise<PaymentRequestApi> | undefined;
let configured = false;

function loadShopPay(src: string) {
  const ready = window.ShopPay?.PaymentRequest;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<PaymentRequestApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => { const api = window.ShopPay?.PaymentRequest; if (api) resolve(api); else reject(new Error("Shop Pay did not start.")); };
    script.onerror = () => { script.remove(); loading = undefined; reject(new Error("Shop Pay could not be loaded.")); };
    // Shopify's docs ask for the script in the page's <head>.
    document.head.appendChild(script);
  });
  return loading;
}

// Every request to the server has 12 seconds, so an event is always answered inside Shop Pay's 15.
async function post(path: string, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(12_000) });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  return { ok: response.ok, data };
}

// Each event may be answered once: a second answer is an error and a missing one hangs the window.
function once<T extends unknown[]>(answer: (...args: T) => void) {
  let answered = false;
  return (...args: T) => {
    if (answered) return;
    answered = true;
    try { answer(...args); } catch { /* the window was closed in the meantime */ }
  };
}

const errorsFrom = (data: Record<string, unknown>, fallback: string): ShopPayError[] => {
  const errors = Array.isArray(data.errors) ? data.errors.filter((error): error is ShopPayError => Boolean(error && typeof error === "object" && typeof (error as ShopPayError).message === "string")).slice(0, 2) : [];
  return errors.length ? errors.map(error => ({ type: "generalError", message: error.message })) : [{ type: "generalError", message: typeof data.error === "string" ? data.error : fallback }];
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export type ShopPayButtonProps = {
  settings: ShopPayPublicSettings;
  openingRequest: unknown;
  selection: ShopPaySelection;
  // Why the piece cannot be bought yet (no ring size, an engraving that cannot be made), or null.
  blockedReason: string | null;
};

export function ShopPayButton({ settings, openingRequest, selection, blockedReason }: ShopPayButtonProps) {
  // React's ids contain characters a CSS selector cannot take, and Shopify's render() takes a selector.
  const slotId = `shop-pay-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const slot = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "gone">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const api = useRef<PaymentRequestApi | null>(null);
  const selectionRef = useRef(selection);
  const blockedRef = useRef(blockedReason);
  // Once a payment is being confirmed the button stays off: the customer is never offered to pay twice.
  const confirming = useRef(false);

  useEffect(() => { selectionRef.current = selection; }, [selection]);
  useEffect(() => { blockedRef.current = blockedReason; }, [blockedReason]);

  // Off while the choice cannot be ordered, and while a payment is being confirmed.
  useEffect(() => {
    if (state !== "ready" || !api.current) return;
    if (blockedReason || confirming.current) api.current.Buttons.disable(); else api.current.Buttons.enable();
  }, [blockedReason, state]);

  useEffect(() => {
    let alive = true;
    let session: ShopPaySession | null = null;
    const listeners: Array<[string, (event: ShopPayEvent) => void]> = [];
    let removalWatch: MutationObserver | null = null;
    let resizeWatch: ResizeObserver | null = null;
    // The checkout in progress: one per click on the button.
    let checkout: { sourceIdentifier?: string; shippingAddress?: unknown; deliveryMethodCode?: string; request?: unknown; paid?: boolean } = {};

    const say = (text: string | null) => { if (alive) setMessage(text); };
    const listen = (target: ShopPaySession, type: string, listener: (event: ShopPayEvent) => void) => { target.addEventListener(type, listener); listeners.push([type, listener]); };

    async function confirmPayment(sourceIdentifier: string) {
      confirming.current = true;
      api.current?.Buttons.disable();
      say("Confirming your payment…");
      const deadline = Date.now() + 30_000;
      while (alive) {
        try {
          const { data } = await post("/api/shop-pay/complete", { sourceIdentifier });
          if (data.status === "paid") { window.location.assign("/account"); return; }
          if (data.status === "failed") {
            confirming.current = false;
            if (!blockedRef.current) api.current?.Buttons.enable();
            say("Shopify reports that the payment did not go through. You can try again.");
            return;
          }
        } catch { /* asked again below */ }
        if (Date.now() + 2_000 > deadline) break;
        await sleep(2_000);
      }
      say("Your payment is being confirmed. The order will appear under Account as soon as Shopify confirms it.");
    }

    function attach(shopPay: PaymentRequestApi, target: ShopPaySession) {
      const build = (request: unknown) => shopPay.build(request);
      const generalError = (text: string): Update => ({ errors: [{ type: "generalError", message: text }] });

      listen(target, "sessionrequested", async () => {
        checkout = {};
        say(null);
        try {
          const { ok, data } = await post("/api/shop-pay/session", selectionRef.current);
          if (!ok || typeof data.token !== "string") throw new Error(typeof data.error === "string" ? data.error : "Shop Pay is not available right now. Please add the piece to your bag instead.");
          checkout.sourceIdentifier = String(data.sourceIdentifier);
          checkout.request = build(data.paymentRequest);
          once(target.completeSessionRequest.bind(target))({ token: data.token, checkoutUrl: data.checkoutUrl, sourceIdentifier: data.sourceIdentifier, updatedPaymentRequest: checkout.request });
        } catch (error) {
          const text = error instanceof Error && error.name !== "TimeoutError" ? error.message : "Shop Pay is not available right now. Please add the piece to your bag instead.";
          say(text);
          // The docs do not say how a session request ends with an error; if this is refused, the session is closed.
          try { target.completeSessionRequest(generalError(text)); } catch { try { target.close(); } catch { /* already closed */ } }
        }
      });

      const requote = (complete: (update: Update) => void) => async () => {
        const answer = once(complete);
        try {
          const { data } = await post("/api/shop-pay/quote", { sourceIdentifier: checkout.sourceIdentifier, shippingAddress: checkout.shippingAddress, deliveryMethodCode: checkout.deliveryMethodCode });
          if (data.paymentRequest) { checkout.request = build(data.paymentRequest); answer({ updatedPaymentRequest: checkout.request }); }
          else answer({ errors: errorsFrom(data, "We could not update the delivery. Please try again.") });
        } catch {
          answer(generalError("We could not update the delivery. Please try again."));
        }
      };
      listen(target, "shippingaddresschanged", event => { checkout.shippingAddress = event.shippingAddress; void requote(update => target.completeShippingAddressChange(update))(); });
      listen(target, "deliverymethodchanged", event => {
        const method = event.deliveryMethod as { code?: unknown } | null | undefined;
        checkout.deliveryMethodCode = typeof method?.code === "string" ? method.code : undefined;
        void requote(update => target.completeDeliveryMethodChange(update))();
      });
      // Pickup and discount codes are off, so these should not come. If one does, it is answered with the
      // current request at once, so the window never waits 15 seconds for nothing.
      const unchanged = (complete: (update: Update) => void) => () => once(complete)(checkout.request ? { updatedPaymentRequest: checkout.request } : generalError("Please try again."));
      listen(target, "deliverymethodtypechanged", unchanged(update => target.completeDeliveryMethodTypeChange(update)));
      listen(target, "pickuplocationchanged", unchanged(update => target.completePickupLocationChange(update)));
      listen(target, "pickuplocationfilterchanged", unchanged(update => target.completePickupLocationFilterChange(update)));
      listen(target, "discountcodechanged", unchanged(update => target.completeDiscountCodeChange(update)));

      listen(target, "paymentconfirmationrequested", async event => {
        const answer = once((update?: Update) => update ? target.completePaymentConfirmationRequest(update) : target.completePaymentConfirmationRequest());
        try {
          const { data } = await post("/api/shop-pay/submit", { sourceIdentifier: checkout.sourceIdentifier, paymentMethod: target.paymentRequest?.paymentMethod, deliveryMethodCode: checkout.deliveryMethodCode, shippingAddress: checkout.shippingAddress, billingAddress: event.billingAddress });
          // Shopify accepted the payment: confirm without errors.
          if (data.ok === true) answer(); else answer({ errors: errorsFrom(data, "Shop Pay could not take this payment. Please try again.") });
        } catch {
          answer(generalError("We could not confirm your payment in time. Please wait a moment, then check Account before you try again."));
        }
      });

      listen(target, "paymentcomplete", () => {
        checkout.paid = true;
        try { target.close(); } catch { /* already closed */ }
        if (checkout.sourceIdentifier) void confirmPayment(checkout.sourceIdentifier);
      });

      // A failed card: the window stays open so the customer can try another. The session is not closed.
      listen(target, "paymentattemptfailed", () => undefined);

      listen(target, "windowclosed", event => {
        const status = (event.processingStatus as { status?: string } | undefined)?.status;
        const sourceIdentifier = checkout.sourceIdentifier;
        if (checkout.paid || status === "completed" || !sourceIdentifier) return;
        // Shopify could not tell in time: the payment may still have gone through.
        if (status === "unknown") { void confirmPayment(sourceIdentifier); return; }
        // failed, abandoned, or no payment check at all. The server asks Shopify before it cancels anything.
        checkout = {};
        void post("/api/shop-pay/cancel", { sourceIdentifier }).catch(() => undefined);
      });
    }

    loadShopPay(settings.sdkUrl).then(shopPay => {
      if (!alive || !slot.current) return;
      api.current = shopPay;
      if (!configured) {
        shopPay.configure({ shopId: settings.shopId, clientId: settings.clientId, debug: settings.debug, discountCodeField: false, locale: "en" });
        configured = true;
      }
      // As wide as the Add to cart row. The docs do not say whether the width takes a percentage, so it is
      // measured and set in pixels; 193px is the least the "Buy with" button takes.
      const element = slot.current;
      const fit = () => element.style.setProperty("--shop-pay-button-width", `${Math.max(193, Math.floor(element.clientWidth))}px`);
      fit();
      resizeWatch = new ResizeObserver(fit);
      resizeWatch.observe(element);
      // Shopify removes the button when Shop Pay is not available for the shop: then no gap is left.
      removalWatch = new MutationObserver(() => { if (!element.querySelector("shop-pay-payment-request-button")) { setState("gone"); removalWatch?.disconnect(); } });
      shopPay.createButton({ buyWith: true }).render(`#${slotId}`);
      if (!element.querySelector("shop-pay-payment-request-button")) { setState("gone"); return; }
      removalWatch.observe(element, { childList: true, subtree: true });
      session = shopPay.createSession({ paymentRequest: shopPay.build(openingRequest) });
      attach(shopPay, session);
      setState("ready");
    }).catch(() => { if (alive) setState("gone"); });

    return () => {
      alive = false;
      removalWatch?.disconnect();
      resizeWatch?.disconnect();
      if (session) {
        for (const [type, listener] of listeners) session.removeEventListener?.(type, listener);
        try { session.close(); } catch { /* nothing open */ }
      }
    };
    // Loaded and rendered once per product page; the selection is read through a ref when the button is clicked.
  }, []);

  const status = blockedReason ?? message;
  return <div className="shop-pay" data-state={state}>
    <div className="shop-pay-slot" id={slotId} ref={slot}/>
    <p className="shop-pay-status" role="status">{status ?? ""}</p>
  </div>;
}
