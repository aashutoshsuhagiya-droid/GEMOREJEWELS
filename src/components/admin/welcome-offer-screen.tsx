"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { Discount, Subscriber, WelcomeOfferSettings } from "@/shared/admin-types";
import {
  WELCOME_DELAY_RANGE, WELCOME_HEADING_MAX, WELCOME_OFFER_DEFAULTS, WELCOME_SHOW_AGAIN_RANGE, WELCOME_SOURCE, WELCOME_TEXT_MAX,
  canBeWelcomeOffer, discountIsUsable, offerText, welcomePrize, type WelcomeOfferPrize,
} from "@/lib/welcome-offer";
import { discountEndDay, discountValueLines } from "@/lib/discounts";
import { useAdminToast } from "./toast";

// Admin → Welcome offer: the scratch card popup on the storefront (src/components/marketing/welcome-offer.tsx).
// It is switched on and off here, given one of the codes from Admin → Discounts, and previewed.

type Answer = { settings: WelcomeOfferSettings; live: boolean; problem: string | null; offer: WelcomeOfferPrize | null; storageIsTemporary: boolean };

const fieldBox = "rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15";
const field = `w-full ${fieldBox}`;
const card = "rounded-md border border-[#e3e0dc] bg-white p-5";
const primaryButton = "inline-flex items-center justify-center rounded-full bg-[#236339] px-5 text-xs font-medium text-white transition hover:bg-[#1b5730] disabled:cursor-not-allowed disabled:opacity-45";
const secondaryButton = "inline-flex items-center justify-center rounded-full border border-[#d4d0cc] bg-white px-5 text-xs font-medium text-[#253e2b] transition hover:bg-[#faf6ef] disabled:cursor-not-allowed disabled:opacity-45";

const usd = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
// "WELCOME10 · 10% off entire order · ends 2027-12-31 · 3 of 100 used"
const discountLabel = (discount: Discount) => {
  const end = discountEndDay(discount.endsAt);
  return [discount.code, discountValueLines(discount)[0], end ? `ends ${end}` : "no end date", discount.usageLimit === null ? `${discount.used} used` : `${discount.used} of ${discount.usageLimit} used`].filter(Boolean).join(" · ");
};

async function readJson<T>(path: string, fallback: string): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin" });
  if (!response.ok) throw new Error(fallback);
  return response.json() as Promise<T>;
}

function Switch({ checked, onChange, children }: { checked: boolean; onChange: (next: boolean) => void; children: ReactNode }) {
  return <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex items-center gap-3 rounded-md text-left text-sm text-[#253e2b]">
    <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-[#236339]" : "bg-[#d4d0cc]"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} /></span>
    <span>{children}</span>
  </button>;
}

function NumberField({ label, after, value, range, onChange }: { label: string; after: string; value: number; range: { min: number; max: number }; onChange: (next: number) => void }) {
  const id = useId();
  return <div className="flex flex-wrap items-center gap-2 text-sm text-[#253e2b]">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="number" inputMode="numeric" min={range.min} max={range.max} step={1} value={Number.isFinite(value) ? value : ""} onChange={event => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))} className={`${fieldBox} w-24`} />
    <span>{after}</span>
    <span className="text-xs text-[#737373]">({range.min} to {range.max})</span>
  </div>;
}

export function WelcomeOfferScreen() {
  const { notify } = useAdminToast();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [draft, setDraft] = useState<WelcomeOfferSettings>(WELCOME_OFFER_DEFAULTS);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const headingId = useId();
  const textId = useId();
  const discountId = useId();

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const [nextAnswer, nextDiscounts, nextSubscribers] = await Promise.all([
        readJson<Answer>("/api/admin/welcome-offer", "The welcome offer could not load."),
        readJson<Discount[]>("/api/admin/discounts", "Discounts could not load."),
        readJson<Subscriber[]>("/api/admin/subscribers", "Subscribers could not load."),
      ]);
      setAnswer(nextAnswer);
      setDraft(nextAnswer.settings);
      setDiscounts(nextDiscounts.sort((a, b) => a.code.localeCompare(b.code)));
      setSubscribers(nextSubscribers);
    } catch (error) {
      setFailed(true);
      notify(error instanceof Error ? error.message : "The welcome offer could not load.", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);
  useEffect(() => { void load(); }, [load]);

  const set = <K extends keyof WelcomeOfferSettings>(key: K, value: WelcomeOfferSettings[K]) => setDraft(current => ({ ...current, [key]: value }));
  const saved = answer?.settings;
  const dirty = Boolean(saved) && JSON.stringify(saved) !== JSON.stringify(draft);

  // The codes checkout would accept today, plus the saved one if it has stopped working, so the list shows what is saved.
  // Only a code for everyone, off the order, off products or free shipping can be the welcome offer.
  const choices = useMemo(() => discounts.filter(discount => (canBeWelcomeOffer(discount) && discountIsUsable(discount)) || discount.id === draft.discountId), [discounts, draft.discountId]);
  const chosen = discounts.find(discount => discount.id === draft.discountId);
  const chosenUsable = chosen ? discountIsUsable(chosen) : false;
  const numbersValid = Number.isFinite(draft.delaySeconds) && Number.isFinite(draft.showAgainDays);

  const signUps = useMemo(() => subscribers.filter(subscriber => subscriber.source === WELCOME_SOURCE), [subscribers]);
  const withPhone = signUps.filter(subscriber => subscriber.phone).length;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!numbersValid) { notify("Enter the two numbers under Timing before saving.", "error"); return; }
    if (draft.enabled && !chosenUsable) { notify("Choose an active discount code before switching the offer on.", "error"); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/welcome-offer", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value: draft }) });
      const result = await response.json().catch(() => ({})) as Partial<Answer> & { error?: string };
      if (!response.ok || !result.settings) throw new Error(result.error || "The welcome offer could not be saved.");
      setAnswer(result as Answer);
      setDraft(result.settings);
      notify(result.live ? "Saved. The welcome offer is live on the storefront." : "Saved.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The welcome offer could not be saved.", "error");
    } finally {
      setSaving(false);
    }
  }

  const previewBlocked = !saved?.discountId || !answer?.offer ? "Choose a discount code and save first." : dirty ? "Save your changes first." : "";
  const statusLine = !saved ? null
    : dirty ? <p className="mt-2 text-sm text-[#737373]">Not saved yet.</p>
    : answer?.live ? <p className="mt-2 text-sm text-[#236339]">Live on the storefront.</p>
    : saved.enabled ? <p className="mt-2 text-sm text-red-700">Not showing: {answer?.problem}</p>
    : <p className="mt-2 text-sm text-[#737373]">Switched off.</p>;

  return <main className="mx-auto max-w-[1320px] p-5 md:p-7">
    <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">Marketing</p>
    <h1 className="mt-1 font-serif text-3xl text-[#253e2b]">Welcome offer</h1>
    <p className="mt-1 max-w-2xl text-sm text-[#737373]">A scratch card popup for new visitors. They reveal the offer, leave an email, and get one of your discount codes, which then applies itself in their bag.</p>

    {answer?.storageIsTemporary ? <p className="mt-5 rounded-md border border-[#ecd9a6] bg-[#fdf7e6] p-4 text-sm text-[#6b5210]" role="note">This server keeps its database in temporary storage. Sign-ups collected here can be lost when the site restarts or is redeployed. Export the list from Newsletter often, or move the database to permanent storage (README, &quot;SQLite storage and Vercel&quot;).</p> : null}

    {loading ? <div className="mt-6 grid gap-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-md bg-[#f4efe9]" />)}</div>
    : failed || !saved ? <div className="mt-6 rounded-md border border-dashed border-[#d4d0cc] bg-white px-5 py-12 text-center"><p className="text-sm text-[#737373]">The welcome offer could not load.</p><button type="button" onClick={() => void load()} className={`${secondaryButton} mt-4`}>Try again</button></div>
    : <form onSubmit={event => void save(event)} className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 gap-5">
        <section className={card} aria-labelledby="welcome-status">
          <h2 id="welcome-status" className="font-serif text-2xl text-[#253e2b]">Status</h2>
          <div className="mt-3"><Switch checked={draft.enabled} onChange={next => set("enabled", next)}>Show the welcome offer on the storefront</Switch></div>
          {statusLine}
        </section>

        <section className={card} aria-labelledby="welcome-code">
          <h2 id="welcome-code" className="font-serif text-2xl text-[#253e2b]">Discount code</h2>
          <label htmlFor={discountId} className="mt-3 block text-xs font-medium">The code every sign-up receives</label>
          <select id={discountId} value={draft.discountId} onChange={event => set("discountId", event.target.value)} className={`${field} mt-1`}>
            <option value="">Choose a code</option>
            {draft.discountId && !chosen ? <option value={draft.discountId}>A code that no longer exists</option> : null}
            {choices.map(discount => <option value={discount.id} key={discount.id}>{discountLabel(discount)}{discountIsUsable(discount) ? "" : " · cannot be used now"}</option>)}
          </select>
          {chosen ? <p className="mt-2 text-sm text-[#253e2b]">Shoppers will see: <strong className="font-medium">{offerText(welcomePrize(chosen), usd)}</strong>{welcomePrize(chosen).type === "fixed" ? <span className="text-[#737373]"> (shown in the shopper&apos;s currency)</span> : null}</p> : null}
          {!choices.length ? <p className="mt-2 text-sm text-[#737373]">There is no active code yet.</p> : null}
          <p className="mt-2 text-sm"><Link href="/admin/discounts" className="text-[#236339] underline">Create a code in Discounts</Link></p>
          <p className="mt-3 rounded-md bg-[#faf6ef] p-3 text-xs leading-5 text-[#5f5a55]">Everyone who signs up gets this code. Give it a usage cap high enough for the whole campaign: when the cap is reached the popup stops showing.</p>
        </section>

        <section className={card} aria-labelledby="welcome-words">
          <h2 id="welcome-words" className="font-serif text-2xl text-[#253e2b]">Words</h2>
          <p className="mt-1 text-xs text-[#737373]">The two lines on the first step, above the scratch card.</p>
          <label htmlFor={headingId} className="mt-3 flex items-baseline justify-between text-xs font-medium"><span>Heading</span><span className="font-normal text-[#737373]">{draft.heading.length} / {WELCOME_HEADING_MAX}</span></label>
          <input id={headingId} value={draft.heading} maxLength={WELCOME_HEADING_MAX} onChange={event => set("heading", event.target.value)} placeholder={WELCOME_OFFER_DEFAULTS.heading} className={`${field} mt-1`} />
          <label htmlFor={textId} className="mt-4 flex items-baseline justify-between text-xs font-medium"><span>Text</span><span className="font-normal text-[#737373]">{draft.text.length} / {WELCOME_TEXT_MAX}</span></label>
          <textarea id={textId} value={draft.text} maxLength={WELCOME_TEXT_MAX} rows={2} onChange={event => set("text", event.target.value)} placeholder={WELCOME_OFFER_DEFAULTS.text} className={`${field} mt-1`} />
          <p className="mt-2 text-xs text-[#737373]">Left empty, each goes back to its original wording.</p>
        </section>

        <section className={card} aria-labelledby="welcome-timing">
          <h2 id="welcome-timing" className="font-serif text-2xl text-[#253e2b]">Timing</h2>
          <div className="mt-3 grid gap-4">
            <NumberField label="Open after" after="seconds on the site" value={draft.delaySeconds} range={WELCOME_DELAY_RANGE} onChange={next => set("delaySeconds", next)} />
            <Switch checked={draft.exitIntent} onChange={next => set("exitIntent", next)}>Also open when the visitor is about to leave</Switch>
            <NumberField label="After a visitor hides it, wait" after="days" value={draft.showAgainDays} range={WELCOME_SHOW_AGAIN_RANGE} onChange={next => set("showAgainDays", next)} />
          </div>
          <p className="mt-3 text-xs leading-5 text-[#737373]">The time counts across pages. The popup never opens on the bag, checkout, sign-in or admin pages, and it waits while a visitor is typing or has the bag open.</p>
        </section>

        <section className={card} aria-labelledby="welcome-phone">
          <h2 id="welcome-phone" className="font-serif text-2xl text-[#253e2b]">Phone number</h2>
          <div className="mt-3"><Switch checked={draft.askPhone} onChange={next => set("askPhone", next)}>Ask for a phone number after the email (the visitor can skip it)</Switch></div>
        </section>

        <section className={card} aria-labelledby="welcome-picture">
          <h2 id="welcome-picture" className="font-serif text-2xl text-[#253e2b]">Picture</h2>
          <p className="mt-2 text-sm text-[#5f5a55]">The picture on the left of the popup is under Site images → Welcome offer popup. Upload 1000 × 1200 px. <Link href="/admin/site-images" className="text-[#236339] underline">Open Site images</Link></p>
        </section>
      </div>

      <aside className="grid h-fit gap-5 xl:sticky xl:top-5">
        <section className={card}>
          <div className="flex flex-wrap items-center gap-2">
            <button disabled={saving || !dirty} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
            <button type="button" disabled={Boolean(previewBlocked)} onClick={() => window.open("/?welcome-offer=preview", "_blank", "noopener")} className={secondaryButton}>Preview on the storefront</button>
          </div>
          {previewBlocked ? <p className="mt-2 text-xs text-[#737373]">Preview: {previewBlocked}</p> : <p className="mt-2 text-xs text-[#737373]">The preview opens in a new tab, saves nothing and works while the offer is switched off.</p>}
        </section>

        <section className={card} aria-labelledby="welcome-numbers">
          <h2 id="welcome-numbers" className="font-serif text-2xl text-[#253e2b]">Numbers</h2>
          <p className="mt-2 text-sm text-[#253e2b]">Sign-ups from this popup: <strong className="font-medium">{signUps.length}</strong> ({withPhone} with a phone number)</p>
          {chosen ? <p className="mt-1 text-sm text-[#253e2b]">Orders that used {chosen.code}: <strong className="font-medium">{chosen.usageLimit === null ? chosen.used : `${chosen.used} of ${chosen.usageLimit}`}</strong></p> : null}
          <p className="mt-2 text-sm"><Link href="/admin/newsletter" className="text-[#236339] underline">See the sign-ups in Newsletter</Link></p>
        </section>
      </aside>
    </form>}
  </main>;
}
