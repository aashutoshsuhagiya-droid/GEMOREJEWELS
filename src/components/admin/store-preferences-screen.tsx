"use client";

import { useState, type ReactNode } from "react";
import type { StorePreferences, StoreSettings } from "@/shared/admin-types";
import { IMAGE_ACCEPT, uploadImage } from "./image-upload";
import { useAdminToast } from "./toast";

const SOCIAL_IMAGE_SIZE = { width: 1200, height: 628 };

type Props = {
  settings: StoreSettings;
  saving: boolean;
  savedAt: string | null;
  onChange: (next: StoreSettings) => void;
  onSave: (next: StoreSettings) => Promise<StoreSettings | null>;
};

function domainIsSafe(value: string) {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);
}

function InfoIcon() {
  return <span aria-hidden="true" className="ml-1 inline-grid h-4 w-4 place-items-center rounded-full border border-[#737373] text-[10px] font-semibold text-[#737373]">i</span>;
}

function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`!min-h-0 relative h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${checked ? "bg-[#232323]" : "bg-[#d8d8d8]"}`}><span className={`block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-5" : "translate-x-0"}`} /></button>;
}

function PreferenceRow({ title, description, checked, onChange }: { title: string; description: ReactNode; checked: boolean; onChange: (value: boolean) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e7e4e1] px-4 py-3.5 last:border-b-0"><div className="min-w-0 flex-1"><p className="text-sm font-medium text-[#232323]">{title} <InfoIcon /></p><p className="mt-0.5 text-xs leading-5 text-[#6d6a67]">{description}</p></div><Toggle checked={checked} label={title} onChange={onChange} /></div>;
}

function SocialCard({ settings, onChange }: { settings: StoreSettings; onChange: (next: StoreSettings) => void }) {
  const preferences = settings.preferences;
  return <div className="overflow-hidden rounded-xl border border-[#e7e4e1] bg-white shadow-[0_5px_20px_rgba(35,35,35,0.05)]"><div className="grid gap-0 lg:grid-cols-[1fr_1fr]"><div className="border-b border-[#e7e4e1] lg:border-b-0 lg:border-r"><div className="relative flex h-[190px] items-center justify-center bg-[#f1f1f1] bg-cover bg-center p-5 text-center" style={preferences.socialSharingImage ? { backgroundImage: `url(${preferences.socialSharingImage})` } : undefined}><div className="rounded-lg bg-white/90 px-4 py-3"><div className="text-xs font-medium text-[#232323]">{preferences.socialSharingImage ? "Social sharing image" : "Add image"}</div><div className="mt-2 text-xs text-[#6d6a67]">Recommended: 1200 x 628 px</div></div></div><div className="p-4"><p className="text-[10px] font-medium uppercase tracking-[.08em] text-[#77736f]">GEMOIREJEWELS.COM</p><p className="mt-1 text-base font-semibold text-[#232323]">gemoirejewels.com</p><p className="mt-1 text-xs text-[#6d6a67]">{settings.storeName}</p></div></div><div className="grid gap-4 p-4"><label className="block text-xs font-medium text-[#232323]">Home page title<input maxLength={70} value={preferences.homePageTitle} onChange={event => onChange({ ...settings, preferences: { ...preferences, homePageTitle: event.target.value } })} className="mt-1.5 h-11 w-full rounded-lg border border-[#cfcac5] px-3 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15" /><span className="mt-1 block text-[11px] font-normal text-[#77736f]">{preferences.homePageTitle.length} of 70 characters used</span></label><label className="block text-xs font-medium text-[#232323]">Meta description<textarea maxLength={320} value={preferences.metaDescription} onChange={event => onChange({ ...settings, preferences: { ...preferences, metaDescription: event.target.value } })} className="mt-1.5 min-h-[88px] w-full resize-y rounded-lg border border-[#cfcac5] p-3 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15" /><span className="mt-1 block text-[11px] font-normal text-[#77736f]">{preferences.metaDescription.length} of 320 characters used</span></label></div></div></div>;
}

export function StorePreferencesScreen({ settings, saving, savedAt, onChange, onSave }: Props) {
  const { notify } = useAdminToast();
  const [domain, setDomain] = useState("");
  const [uploading, setUploading] = useState(false);
  const [creatingSignature, setCreatingSignature] = useState(false);
  const [lastSignature, setLastSignature] = useState<string | null>(null);
  const preferences = settings.preferences;

  const save = (patch: Partial<StorePreferences>) => onSave({ ...settings, preferences: { ...preferences, ...patch } });
  const toggle = (key: "privateMode" | "restrictB2B" | "automaticHreflang", value: boolean) => { void save({ [key]: value }); };

  async function uploadSocialImage(file: File | undefined) {
    if (!file || uploading) return;
    setUploading(true);
    try {
      const uploaded = await uploadImage(file, SOCIAL_IMAGE_SIZE);
      await save({ socialSharingImage: uploaded.src });
      notify("Social sharing image saved.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The image could not be uploaded.", "error");
    } finally { setUploading(false); }
  }

  async function addDomain() {
    const value = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (!domainIsSafe(value)) { notify("Enter a domain such as example.com.", "error"); return; }
    if (preferences.trustedDomains.includes(value)) { notify("That domain is already trusted.", "error"); return; }
    const saved = await save({ trustedDomains: [...preferences.trustedDomains, value] });
    if (saved) setDomain("");
  }

  async function removeDomain(value: string) {
    await save({ trustedDomains: preferences.trustedDomains.filter(domainName => domainName !== value) });
  }

  async function createSignature() {
    if (creatingSignature) return;
    setCreatingSignature(true);
    try {
      const response = await fetch("/api/admin/settings", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create-crawler-signature" }) });
      const next = await response.json() as StoreSettings & { error?: string };
      if (!response.ok) throw new Error(next.error || "The crawler signature could not be created.");
      setLastSignature(next.preferences.crawlerSignatures[0]?.token ?? null);
      onChange(next);
      notify("Crawler signature created.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The crawler signature could not be created.", "error");
    } finally { setCreatingSignature(false); }
  }

  return <section className="mx-auto max-w-[900px] pb-8 pt-5 md:pt-8"><div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">Online Store</p><h1 className="mt-1 text-3xl font-semibold tracking-[-.03em] text-[#232323]">Preferences</h1><p className="mt-1 text-sm text-[#6d6a67]">Manage how customers access your store and how it appears when shared or searched.</p></div><button type="button" onClick={() => void onSave(settings)} disabled={saving} className="!min-h-0 rounded-lg bg-[#232323] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#111] disabled:opacity-50">{saving ? "Saving..." : savedAt ? `Saved at ${savedAt}` : "Save preferences"}</button></div>

    <div className="space-y-8"><section><h2 className="mb-3 text-sm font-semibold text-[#232323]">Store access</h2><div className="rounded-xl border border-[#e7e4e1] bg-white shadow-[0_5px_20px_rgba(35,35,35,0.05)]"><PreferenceRow title="Private mode" description={<>Displays a <span className="underline underline-offset-2">landing page</span> that requires a password to enter your store.</>} checked={preferences.privateMode} onChange={value => toggle("privateMode", value)} />{preferences.privateMode ? <div className="border-b border-[#e7e4e1] px-4 pb-4"><label className="block max-w-md text-xs font-medium text-[#232323]">Store password<input type="password" value={settings.storefrontPassword ?? ""} onChange={event => onChange({ ...settings, storefrontPassword: event.target.value })} placeholder="Set a password for private mode" className="mt-1.5 h-11 w-full rounded-lg border border-[#cfcac5] px-3 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15" /><span className="mt-1 block text-[11px] font-normal text-[#77736f]">Save this setting before sharing the private store link.</span></label></div> : null}<PreferenceRow title="Restrict access to B2B customers only" description={<>B2B customers will need to log in and verify their account to access your store. <span className="underline underline-offset-2">Manage companies</span></>} checked={preferences.restrictB2B} onChange={value => toggle("restrictB2B", value)} /></div></section>

      <section><h2 className="mb-3 text-sm font-semibold text-[#232323]">Social sharing image and SEO <InfoIcon /></h2><SocialCard settings={settings} onChange={onChange} /><div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7e4e1] bg-white px-4 py-3.5 shadow-[0_5px_20px_rgba(35,35,35,0.05)]"><div><p className="text-sm font-medium text-[#232323]">Social sharing image</p><p className="mt-0.5 text-xs text-[#6d6a67]">Upload the image shown when your home page is shared on social networks.</p></div><label className={`!min-h-0 inline-flex cursor-pointer items-center rounded-lg border border-[#cfcac5] px-3 py-2 text-xs font-medium text-[#232323] hover:bg-[#faf8f5] ${uploading ? "pointer-events-none opacity-50" : ""}`}>{uploading ? "Uploading..." : preferences.socialSharingImage ? "Replace image" : "Add image"}<input type="file" accept={IMAGE_ACCEPT} disabled={uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void uploadSocialImage(file); }} className="sr-only" /></label></div><div className="mt-3 overflow-hidden rounded-xl border border-[#e7e4e1] bg-white shadow-[0_5px_20px_rgba(35,35,35,0.05)]"><PreferenceRow title="Automatic hreflang tags" description={<>Search engines receive language links for the store's available English versions.</>} checked={preferences.automaticHreflang} onChange={value => toggle("automaticHreflang", value)} /></div></section>

      <section><div className="rounded-xl border border-[#e7e4e1] bg-white p-8 text-center shadow-[0_5px_20px_rgba(35,35,35,0.05)]"><h2 className="text-base font-semibold text-[#232323]">Manage crawler access</h2><p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#6d6a67]">Create signatures that allow trusted tools to crawl your store.</p><button type="button" onClick={() => void createSignature()} disabled={creatingSignature} className="!min-h-0 mt-4 rounded-full bg-[#232323] px-4 py-2 text-xs font-medium text-white disabled:opacity-50">{creatingSignature ? "Creating..." : "Create signature"}</button>{lastSignature ? <div className="mx-auto mt-4 max-w-lg rounded-lg bg-[#f7f5f2] p-3 text-left"><p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#737373]">New crawler signature</p><code className="mt-1 block break-all text-xs text-[#232323]">{lastSignature}</code></div> : null}{preferences.crawlerSignatures.length > 1 ? <p className="mt-3 text-[11px] text-[#737373]">{preferences.crawlerSignatures.length} signatures active</p> : null}</div></section>

      <section><h2 className="mb-3 text-sm font-semibold text-[#232323]">Trusted domains <InfoIcon /></h2><p className="mb-3 text-xs leading-5 text-[#6d6a67]">When a link to another site could be risky, customers see a confirmation page first. Trusted domains skip this check.</p><div className="rounded-xl border border-[#e7e4e1] bg-white p-3 shadow-[0_5px_20px_rgba(35,35,35,0.05)]"><div className="flex gap-2"><input value={domain} onChange={event => setDomain(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void addDomain(); } }} placeholder="example.com" className="h-11 min-w-0 flex-1 rounded-lg border border-[#cfcac5] px-3 text-sm outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15" /><button type="button" onClick={() => void addDomain()} className="!min-h-0 rounded-lg border border-[#cfcac5] px-4 text-xs font-medium text-[#232323] hover:bg-[#faf8f5]">Add</button></div>{preferences.trustedDomains.length ? <div className="mt-3 flex flex-wrap gap-2">{preferences.trustedDomains.map(value => <span key={value} className="inline-flex items-center gap-2 rounded-full bg-[#f1f1f1] px-3 py-1.5 text-xs text-[#232323]">{value}<button type="button" aria-label={`Remove ${value}`} onClick={() => void removeDomain(value)} className="!min-h-0 text-sm leading-none text-[#737373] hover:text-[#b42318]">x</button></span>)}</div> : null}<p className="mt-3 text-[11px] leading-5 text-[#6d6a67]">Your store's domains and their subdomains are always trusted, along with Shopify and some well-known sites.</p></div></section>
    </div>
  </section>;
}
