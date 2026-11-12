"use client";

import { useState, type FormEvent } from "react";
import { CjButton } from "@/components/cj/cj-button";
import { CjSection } from "@/components/cj/cj-section";

export function NewsletterBand() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const response = await fetch("/api/storefront/subscribers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Subscription could not be saved.");
      setSubscribed(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Subscription could not be saved.");
    } finally { setSaving(false); }
  }
  return <CjSection background="warm" data-cj-section="newsletter" aria-labelledby="newsletter-title"><div className="cj-newsletter-content">
    <h2 className="cj-h2" id="newsletter-title">Stay in the loop</h2><p>New designs, thoughtful stories and a little inspiration, delivered to your inbox.</p><p>Subscribe for a chance to win a ₹5,000 voucher.</p>
    {subscribed ? <div className="cj-confirmation" role="status"><strong>You&apos;re in. Welcome to GEMOIRE.</strong><p>Thank you for joining our community. Good luck with the draw.</p></div> : <form className="newsletter-form" onSubmit={subscribe}><div className="email-row"><input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="Your email address" aria-label="Email address"/><CjButton type="submit" disabled={saving}>{saving ? "Joining…" : "Join"}</CjButton></div><label className="check-row"><input required type="checkbox"/>I agree to receive news and offers from GEMOIREJEWELSLLP.</label>{error ? <p className="promo-message" role="alert">{error}</p> : null}</form>}
  </div></CjSection>;
}