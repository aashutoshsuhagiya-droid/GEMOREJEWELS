"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useDialogFocus } from "@/components/admin/use-dialog-focus";
import { useCurrency } from "@/components/commerce/currency-store";
import { copyWithSelection } from "@/components/commerce/share-product";
import { imageNeedsUnoptimized } from "@/lib/site-images";
import {
  SCRATCH_LINE_WIDTH, SCRATCH_UNLOCK_SHARE, WELCOME_DIAL_CODES, WELCOME_EARLIEST_OPEN_MS, WELCOME_EVENT, dialCodeForTimeZone, isValidEmail,
  newWelcomeVisitor, normalizePhone, offerText, shouldAutoOpen, welcomeOfferAllowedOn, welcomeOfferConfig,
  type WelcomeOfferConfig, type WelcomeOfferPrize, type WelcomeVisitor,
} from "@/lib/welcome-offer";
import type { WelcomeOfferSettings } from "@/shared/admin-types";
import { readWelcomeVisitor, welcomeFirstSeen, writeWelcomeVisitor } from "./welcome-offer-storage";

// The welcome offer: a scratch card that reveals the offer, then an email step, an optional phone step, and the code.
// Closing it before the email step leaves a small tag at the bottom left that opens it again.
//
// config is null while the offer is not live. It never holds the code: the server gives the code only in answer to a
// valid email (src/app/api/storefront/welcome-offer/route.ts). The rules are in src/lib/welcome-offer.ts.

const PREVIEW_CODE = "PREVIEW";

// Something else has the visitor's attention: another panel is open, they are typing, or the tab is in the background.
function pageIsBusy() {
  if (document.visibilityState !== "visible") return true;
  if (document.querySelector('.cart-drawer.open, .mobile-menu.open, .filters.mobile-open, [role="dialog"][aria-modal="true"]:not([aria-hidden="true"])')) return true;
  const focused = document.activeElement;
  return focused instanceof HTMLElement && (focused.matches("input, textarea, select") || focused.isContentEditable);
}

export function WelcomeOffer({ config, picture }: { config: WelcomeOfferConfig | null; picture: string }) {
  const pathname = usePathname();
  const { formatMoney } = useCurrency();
  const headingId = useId();
  // Nothing is rendered until an effect has read the browser's storage, so the server and the first client render agree.
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState<WelcomeOfferConfig | null>(null);
  const [visitor, setVisitor] = useState<WelcomeVisitor>(newWelcomeVisitor);
  const [open, setOpen] = useState(false);
  // True once the popup may open, by itself or from its tag, on a screen that shows its picture: the picture is then
  // fetched ahead, so the panel does not open with an empty left half.
  const [fetchPicture, setFetchPicture] = useState(false);
  // The offer the server answered the email step with. It is the one the code gives, even if the admin changed the
  // chosen code after this page was loaded.
  const [claimedOffer, setClaimedOffer] = useState<WelcomeOfferPrize | null>(null);
  const isPreview = useRef(false);
  const openedFromTag = useRef(false);
  const wasOpen = useRef(false);
  const focusClaim = useRef(false);
  const lastPath = useRef(pathname);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const claimRef = useRef<HTMLButtonElement>(null);
  const tagRef = useRef<HTMLButtonElement>(null);

  const active = preview ?? config;
  const allowed = welcomeOfferAllowedOn(pathname);
  const showDialog = ready && allowed && open && Boolean(active);
  const step = visitor.step;

  // In a preview nothing is read from or written to the browser's storage.
  const save = (next: WelcomeVisitor) => {
    setVisitor(next);
    if (!isPreview.current) writeWelcomeVisitor(next);
  };
  const close = () => setOpen(false);

  // Start: read what the browser remembers, or, for an admin who opened /?welcome-offer=preview, the saved settings.
  useEffect(() => {
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      setVisitor(readWelcomeVisitor());
      welcomeFirstSeen();
      setReady(true);
    };
    if (new URLSearchParams(window.location.search).get("welcome-offer") !== "preview") {
      start();
      return () => { cancelled = true; };
    }
    fetch("/api/admin/welcome-offer", { credentials: "same-origin" })
      .then(response => response.ok ? response.json() as Promise<{ settings?: WelcomeOfferSettings; offer?: WelcomeOfferPrize | null }> : null)
      .then(answer => {
        if (cancelled) return;
        if (!answer?.settings || !answer.offer) { start(); return; }
        isPreview.current = true;
        setPreview(welcomeOfferConfig(answer.settings, answer.offer));
        setVisitor({ ...newWelcomeVisitor(), status: "minimized" });
        setOpen(true);
        setReady(true);
      })
      .catch(start);
    return () => { cancelled = true; };
  }, []);

  // Another tab, or checkout on this page, changed what is remembered.
  useEffect(() => {
    if (!ready) return;
    const sync = () => { if (!isPreview.current) setVisitor(readWelcomeVisitor()); };
    window.addEventListener(WELCOME_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(WELCOME_EVENT, sync); window.removeEventListener("storage", sync); };
  }, [ready]);

  // Opening by itself: after the delay, or sooner when the visitor looks like leaving.
  const mayAutoOpen = ready && allowed && !open && !preview && Boolean(config) && (visitor.status === "new" || visitor.status === "dismissed");
  useEffect(() => {
    if (!mayAutoOpen || !config) return;
    if (!shouldAutoOpen(readWelcomeVisitor(), Date.now(), config.showAgainDays)) return;
    const firstSeen = welcomeFirstSeen();
    let leaving = false;
    const attempt = () => {
      const now = Date.now();
      const stored = readWelcomeVisitor();
      if (!shouldAutoOpen(stored, now, config.showAgainDays)) return;
      const waited = now - firstSeen;
      if (waited < config.delaySeconds * 1000 && !(leaving && waited >= WELCOME_EARLIEST_OPEN_MS)) return;
      if (pageIsBusy()) return; // look again a second later
      // "minimized" from the moment it opens, so a reload shows the tag and not the popup again.
      const next: WelcomeVisitor = { ...stored, status: "minimized", step: stored.status === "dismissed" ? "scratch" : stored.step };
      delete next.dismissedAt;
      openedFromTag.current = false;
      writeWelcomeVisitor(next);
      setVisitor(next);
      setOpen(true);
    };
    const onLeaving = () => {
      if (Date.now() - firstSeen < WELCOME_EARLIEST_OPEN_MS) return;
      leaving = true;
      attempt();
    };
    const timer = window.setInterval(attempt, 1000);
    let stopWatching = () => {};
    if (config.exitIntent) {
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
        // The mouse left through the top of the page, towards the tabs and the address bar.
        const onMouseLeave = (event: MouseEvent) => { if (event.clientY <= 0) onLeaving(); };
        document.documentElement.addEventListener("mouseleave", onMouseLeave);
        stopWatching = () => document.documentElement.removeEventListener("mouseleave", onMouseLeave);
      } else {
        // A touch screen: a fast scroll back up the page.
        let lastY = window.scrollY;
        const scrollTimer = window.setInterval(() => {
          const y = window.scrollY;
          if (lastY - y > 500) onLeaving();
          lastY = y;
        }, 200);
        stopWatching = () => window.clearInterval(scrollTimer);
      }
    }
    return () => { window.clearInterval(timer); stopWatching(); };
  }, [mayAutoOpen, config]);

  const showAgainDays = active?.showAgainDays;
  const mayOpen = ready && allowed && showAgainDays !== undefined && !open && !preview && (visitor.status === "minimized" || shouldAutoOpen(visitor, Date.now(), showAgainDays));
  useEffect(() => {
    if (mayOpen && window.matchMedia("(min-width: 768px)").matches) setFetchPicture(true);
  }, [mayOpen]);

  // Going to another page closes the popup. Before the email step the tag stays behind.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    setOpen(false);
  }, [pathname]);

  useDialogFocus(panelRef, close, showDialog);

  // The page behind does not scroll while the popup is open.
  useEffect(() => {
    if (!showDialog) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [showDialog]);

  // A new step starts at its heading, for screen readers and the keyboard.
  useEffect(() => { if (showDialog) headingRef.current?.focus(); }, [showDialog, step]);

  // The card was just revealed: the button that replaces "Or reveal it for me" takes the focus that button had.
  useEffect(() => {
    if (!visitor.scratched || !focusClaim.current) return;
    focusClaim.current = false;
    claimRef.current?.focus();
  }, [visitor.scratched]);

  // Closed again after it was opened from the tag: focus goes back to the tag.
  useEffect(() => {
    if (wasOpen.current && !showDialog && openedFromTag.current) tagRef.current?.focus();
    wasOpen.current = showDialog;
  }, [showDialog]);

  if (!ready || !allowed || !active) return null;

  const shownOffer = claimedOffer ?? active.offer;
  const offer = offerText(shownOffer, formatMoney);

  // The same sizes in both places, so the browser picks the same file for the popup as it fetched ahead.
  const pictureSizes = "(max-width: 767px) 1px, 390px";

  if (!showDialog) {
    const pictureAhead = fetchPicture && picture ? <div className="welcome-offer-ahead" aria-hidden="true"><Image src={picture} alt="" fill sizes={pictureSizes} loading="eager" unoptimized={imageNeedsUnoptimized(picture)} /></div> : null;
    if (visitor.status !== "minimized") return pictureAhead;
    return <>{pictureAhead}<aside className="welcome-offer-tag" aria-label="Welcome offer">
      <button ref={tagRef} type="button" className="welcome-offer-tag-open" onClick={() => { openedFromTag.current = true; setOpen(true); }}>Your welcome offer</button>
      <button type="button" className="welcome-offer-tag-hide" aria-label="Hide the welcome offer" onClick={() => save({ ...visitor, status: "dismissed", dismissedAt: Date.now() })}><span aria-hidden="true">&times;</span></button>
    </aside></>;
  }

  const heading = (text: string) => <h2 key={step} ref={headingRef} id={headingId} tabIndex={-1} data-autofocus>{text}</h2>;

  return <>
    <div className="welcome-offer-backdrop" onClick={close} aria-hidden="true" />
    <div ref={panelRef} className="welcome-offer" role="dialog" aria-modal="true" aria-labelledby={headingId} data-step={step}>
      <button type="button" className="welcome-offer-close" aria-label="Close" onClick={close}><span aria-hidden="true">&times;</span></button>
      <div className="welcome-offer-picture">{picture ? <Image src={picture} alt="" fill sizes={pictureSizes} unoptimized={imageNeedsUnoptimized(picture)} /> : null}</div>
      <div className="welcome-offer-body">
        {step === "scratch" ? <>
          <p className="eyebrow">A thoughtful welcome</p>
          {heading(active.heading)}
          <p className="welcome-offer-text">{active.text}</p>
          <ScratchCard offer={offer} revealed={visitor.scratched} onReveal={() => { focusClaim.current = true; save({ ...visitor, scratched: true }); }} />
          {visitor.scratched ? <button ref={claimRef} type="button" className="button welcome-offer-action" onClick={() => save({ ...visitor, step: "email" })}>Claim my offer</button> : null}
        </> : null}
        {step === "email" ? <>
          <p className="eyebrow">Your welcome offer</p>
          {heading(`${offer} is yours`)}
          <p className="welcome-offer-text">Enter your email to see your code.</p>
          <EmailStep preview={Boolean(preview)} onClaimed={claim => {
            if (claim.offer) setClaimedOffer(claim.offer);
            save({ ...visitor, status: "claimed", step: active.askPhone ? "phone" : "code", code: claim.code, subscriberId: claim.subscriberId });
          }} />
        </> : null}
        {step === "phone" ? <>
          <p className="eyebrow">One more thing</p>
          {heading("Add your phone number?")}
          <p className="welcome-offer-text">Optional. We will use it for order updates and the occasional offer.</p>
          <PhoneStep preview={Boolean(preview)} subscriberId={visitor.subscriberId} onDone={() => save({ ...visitor, step: "code" })} />
        </> : null}
        {step === "code" ? <>
          <p className="eyebrow">Welcome offer unlocked</p>
          {heading(`${offer} on your order`)}
          <p className="welcome-offer-text">It is applied in your bag automatically on this device.</p>
          <CodeStep code={visitor.code ?? ""} onDone={close} />
        </> : null}
      </div>
    </div>
  </>;
}

// ── Step 1: the card ──

// A canvas painted gold covers the offer. Dragging over it rubs the cover away, and at SCRATCH_UNLOCK_SHARE the card
// is revealed. "Or reveal it for me" does the same for keyboards, screen readers and anyone who would rather not.
function ScratchCard({ offer, revealed, onReveal }: { offer: string; revealed: boolean; onReveal: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cover, setCover] = useState<"on" | "fading" | "off">(revealed ? "off" : "on");
  const last = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const done = useRef(revealed);

  useEffect(() => () => { window.cancelAnimationFrame(frame.current); clearTimeout(fadeTimer.current); }, []);

  // Paint the cover once the fonts are in, because a canvas draws text in whatever font is loaded at that moment.
  // Until then the canvas shows the same gold as a CSS background, so the offer is never visible early.
  useEffect(() => {
    if (cover !== "on") return;
    let cancelled = false;
    const paint = () => {
      const canvas = canvasRef.current;
      if (cancelled || !canvas || canvas.dataset.painted) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(rect.width * ratio);
      canvas.height = Math.round(rect.height * ratio);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      const { width, height } = canvas;
      const gold = context.createLinearGradient(0, 0, width, height);
      gold.addColorStop(0, "#E2CFA9");
      gold.addColorStop(.55, "#C5A880");
      gold.addColorStop(1, "#B08F60");
      context.fillStyle = gold;
      context.fillRect(0, 0, width, height);
      const band = context.createLinearGradient(width * .2, 0, width * .75, height);
      band.addColorStop(0, "rgba(255, 255, 255, 0)");
      band.addColorStop(.5, "rgba(255, 255, 255, .3)");
      band.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = band;
      context.fillRect(0, 0, width, height);
      // A canvas does not read CSS variables, so the colour and the font come from the element's computed style.
      const style = window.getComputedStyle(canvas);
      const letters = [..."SCRATCH HERE"];
      const gap = 3.4 * ratio;
      context.fillStyle = style.color;
      context.font = `500 ${12 * ratio}px ${style.fontFamily}`;
      context.textBaseline = "middle";
      const widths = letters.map(letter => context.measureText(letter).width);
      let x = (width - widths.reduce((sum, value) => sum + value, 0) - gap * (letters.length - 1)) / 2;
      letters.forEach((letter, index) => { context.fillText(letter, x, height / 2); x += widths[index] + gap; });
      canvas.dataset.painted = "true";
    };
    if (document.fonts?.ready) void document.fonts.ready.then(paint, paint); else paint();
    return () => { cancelled = true; };
  }, [cover]);

  // Revealed somewhere else, in another tab for instance.
  useEffect(() => {
    if (!revealed) return;
    done.current = true;
    setCover(current => current === "on" ? "off" : current);
  }, [revealed]);

  function reveal() {
    if (done.current) return;
    done.current = true;
    last.current = null;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setCover(still ? "off" : "fading");
    if (!still) fadeTimer.current = setTimeout(() => setCover("off"), 200);
    onReveal();
  }

  // The share of the cover that is rubbed away, read from every fourth pixel in each direction.
  function measure() {
    frame.current = 0;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || done.current || !canvas.dataset.painted) return;
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    let cleared = 0;
    let total = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        total += 1;
        if (data[(y * width + x) * 4 + 3] === 0) cleared += 1;
      }
    }
    const share = total ? cleared / total : 0;
    canvas.dataset.cleared = share.toFixed(3);
    if (share >= SCRATCH_UNLOCK_SHARE) reveal();
  }

  function erase(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || done.current || !canvas.dataset.painted) return;
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    const point = { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
    const from = last.current ?? point;
    context.globalCompositeOperation = "destination-out";
    context.lineWidth = SCRATCH_LINE_WIDTH * scale;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    if (from === point) {
      context.arc(point.x, point.y, SCRATCH_LINE_WIDTH * scale / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(from.x, from.y);
      context.lineTo(point.x, point.y);
      context.stroke();
    }
    last.current = point;
    if (!frame.current) frame.current = window.requestAnimationFrame(measure);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ }
    last.current = null;
    erase(event);
  }
  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (last.current) erase(event);
  }
  function onPointerEnd() {
    last.current = null;
  }

  return <>
    <div className="welcome-offer-card" data-long={offer.length > 12 || undefined}>
      <div className="welcome-offer-prize" aria-hidden={!revealed}>
        <strong>{offer}</strong>
        <span>your welcome offer</span>
      </div>
      {cover === "off" ? null : <canvas ref={canvasRef} className={`welcome-offer-cover${cover === "fading" ? " fading" : ""}`} aria-hidden="true" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} />}
    </div>
    <p className="sr-only" role="status">{revealed ? `Your welcome offer is ${offer}.` : ""}</p>
    {revealed ? null : <button type="button" className="welcome-offer-link" onClick={reveal}>Or reveal it for me</button>}
  </>;
}

// ── Step 2: the email ──

type Claim = { code: string; subscriberId?: string; offer?: WelcomeOfferPrize };

function EmailStep({ preview, onClaimed }: { preview: boolean; onClaimed: (claim: Claim) => void }) {
  const fieldId = useId();
  const errorId = useId();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    if (!value) { setError("Enter your email address."); return; }
    if (!isValidEmail(value.toLowerCase())) { setError("Enter a valid email address."); return; }
    setError("");
    if (preview) { onClaimed({ code: PREVIEW_CODE }); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/storefront/welcome-offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: value }) });
      const result = await response.json().catch(() => ({})) as { error?: string; code?: string; subscriberId?: string; type?: WelcomeOfferPrize["type"]; value?: number; selected?: boolean };
      if (!response.ok || typeof result.code !== "string" || !result.code) { setError(result.error || "We could not show your code. Please try again."); return; }
      onClaimed({ code: result.code, subscriberId: result.subscriberId, offer: result.type && typeof result.value === "number" ? { type: result.type, value: result.value, ...(result.selected === true ? { selected: true } : {}) } : undefined });
    } catch {
      setError("We could not reach the shop. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="welcome-offer-form" onSubmit={event => void submit(event)} noValidate>
    <label className="sr-only" htmlFor={fieldId}>Email address</label>
    <input id={fieldId} className="welcome-offer-field" type="email" inputMode="email" autoComplete="email" placeholder="Your email address" value={email} onChange={event => setEmail(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} />
    {error ? <p className="welcome-offer-error" id={errorId} role="alert">{error}</p> : null}
    <button className="button" disabled={busy}>{busy ? "One moment…" : "Show my code"}</button>
    <p className="welcome-offer-consent">By continuing you agree to receive emails from GEMOIRE. You can unsubscribe at any time.</p>
    <a className="welcome-offer-link" href="/privacy-policy" target="_blank" rel="noopener">Privacy policy</a>
  </form>;
}

// ── Step 3: the phone number, which can be skipped ──

function browserDialCode() {
  try { return dialCodeForTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""); } catch { return dialCodeForTimeZone(""); }
}

function PhoneStep({ preview, subscriberId, onDone }: { preview: boolean; subscriberId?: string; onDone: () => void }) {
  const dialId = useId();
  const fieldId = useId();
  const errorId = useId();
  const [dialCode, setDialCode] = useState(browserDialCode);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const phone = normalizePhone(dialCode, typed);
    if (!phone) { setError("Enter a valid phone number."); return; }
    setError("");
    if (preview || !subscriberId) { onDone(); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/storefront/welcome-offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscriberId, phone }) });
      if (response.status === 400) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        setError(result.error || "Enter a valid phone number.");
        return;
      }
      if (!response.ok && response.status !== 404) { setError("We could not save your number. Try again, or choose \"No, thanks\"."); return; }
      // 404: the sign-up is no longer on record. The code is still theirs, so the visitor goes on to it.
      onDone();
    } catch {
      setError("We could not save your number. Try again, or choose \"No, thanks\".");
    } finally {
      setBusy(false);
    }
  }

  return <form className="welcome-offer-form" onSubmit={event => void submit(event)} noValidate>
    <div className="welcome-offer-phone">
      <label className="sr-only" htmlFor={dialId}>Country code</label>
      <select id={dialId} className="welcome-offer-field welcome-offer-dial" value={dialCode} onChange={event => setDialCode(event.target.value)} autoComplete="tel-country-code">
        {WELCOME_DIAL_CODES.map(item => <option value={item.code} key={item.code}>{item.code} {item.country}</option>)}
      </select>
      <label className="sr-only" htmlFor={fieldId}>Phone number</label>
      <input id={fieldId} className="welcome-offer-field" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="Phone number" value={typed} onChange={event => setTyped(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} />
    </div>
    {error ? <p className="welcome-offer-error" id={errorId} role="alert">{error}</p> : null}
    <button className="button" disabled={busy}>{busy ? "One moment…" : "Save my number"}</button>
    <button type="button" className="welcome-offer-link" onClick={onDone}>No, thanks</button>
  </form>;
}

// ── Step 4: the code ──

function CodeStep({ code, onDone }: { code: string; onDone: () => void }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyRef = useRef<HTMLButtonElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let copied = false;
    try { await navigator.clipboard.writeText(code); copied = true; } catch { copied = copyWithSelection(code); copyRef.current?.focus(); }
    setCopyState(copied ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState("idle"), 2500);
  }

  return <div className="welcome-offer-form">
    <div className="welcome-offer-code">
      <span className="sr-only">Your code: </span>
      <strong>{code}</strong>
      <button ref={copyRef} type="button" onClick={() => void copy()}>{copyState === "copied" ? "Copied" : "Copy"}</button>
    </div>
    <p className="sr-only" role="status">{copyState === "copied" ? "Code copied." : copyState === "failed" ? "The code could not be copied. Select it and copy it yourself." : ""}</p>
    {copyState === "failed" ? <p className="welcome-offer-error">Could not copy. Press and hold the code to copy it.</p> : null}
    <button type="button" className="button" onClick={onDone}>Start shopping</button>
  </div>;
}
