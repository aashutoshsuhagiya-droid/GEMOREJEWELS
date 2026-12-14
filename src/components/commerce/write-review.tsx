"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { REVIEW_FIELDS, REVIEW_LIMITS, checkReviewSubmission, type ReviewErrors, type ReviewField } from "@/lib/client-reviews";

// The /reviews page's "Write a review" form. The rules are src/lib/client-reviews.ts, checked here first so a
// mistake is shown at once, and again by the route (src/app/api/storefront/reviews), which saves the review as
// "pending" for Admin → Reviews.

type Piece = { id: string; name: string };
type Form = { rating: number; name: string; city: string; email: string; productId: string; quote: string; website: string };

const EMPTY: Form = { rating: 0, name: "", city: "", email: "", productId: "", quote: "", website: "" };
const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
const SEND_FAILED = "Your review could not be sent. Check your connection and try again.";

export function WriteReview({ pieces }: { pieces: Piece[] }) {
  const id = useId();
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [notice, setNotice] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [hover, setHover] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const pieceIds = useMemo(() => new Set(pieces.map(piece => piece.id)), [pieces]);

  // Focus alone scrolls the note only just into view, under the sticky header; centre it instead.
  useEffect(() => {
    if (state !== "sent" || !doneRef.current) return;
    doneRef.current.focus({ preventScroll: true });
    doneRef.current.scrollIntoView({ block: "center" });
  }, [state]);

  const fieldId = (field: ReviewField) => `${id}-${field}`;
  const errorId = (field: ReviewField) => `${id}-${field}-error`;
  const invalid = (field: ReviewField) => errors[field] ? { "aria-invalid": true as const, "aria-describedby": errorId(field) } : {};

  function update<K extends keyof Form>(field: K, value: Form[K]) {
    setForm(current => ({ ...current, [field]: value }));
    if (field !== "website" && errors[field as ReviewField]) setErrors(current => { const next = { ...current }; delete next[field as ReviewField]; return next; });
  }

  function focusFirst(next: ReviewErrors) {
    const field = REVIEW_FIELDS.find(name => next[name]);
    if (field) formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    setNotice("");
    const check = checkReviewSubmission(form, pieceIds);
    if (check.errors) { setErrors(check.errors); focusFirst(check.errors); return; }
    setState("sending");
    try {
      const response = await fetch("/api/storefront/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const answer = await response.json().catch(() => ({})) as { error?: string; errors?: ReviewErrors };
      if (!response.ok) {
        if (answer.errors && Object.keys(answer.errors).length) { setErrors(answer.errors); focusFirst(answer.errors); }
        else setNotice(answer.error || SEND_FAILED);
        setState("idle");
        return;
      }
      setState("sent");
    } catch {
      setNotice(SEND_FAILED);
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <div className="review-form-done" ref={doneRef} tabIndex={-1} role="status">
        <p className="eyebrow">Thank you</p>
        <h3>Your review has been sent</h3>
        <p>It will appear on this page once our team has read it.</p>
        <button type="button" className="button button-outline button-small" onClick={() => { setForm(EMPTY); setErrors({}); setState("idle"); }}>Write another review</button>
      </div>
    );
  }

  const shown = hover || form.rating;
  return (
    <form ref={formRef} className="review-form" onSubmit={submit} noValidate aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="sr-only">Your review</h3>

      <fieldset className="review-form-rating" aria-describedby={errors.rating ? errorId("rating") : undefined}>
        <legend>Your rating</legend>
        <div className="review-star-row">
          <div className="review-star-picker" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map(value => (
              <label key={value} className={`review-star${shown >= value ? " is-on" : ""}`} onMouseEnter={() => setHover(value)}>
                <input
                  type="radio" name="rating" value={value} className="sr-only"
                  checked={form.rating === value} onChange={() => update("rating", value)}
                  data-field={value === (form.rating || 1) ? "rating" : undefined}
                  aria-invalid={errors.rating ? true : undefined}
                />
                <span aria-hidden="true">★</span>
                <span className="sr-only">{value} {value === 1 ? "star" : "stars"}</span>
              </label>
            ))}
          </div>
          <span className="review-star-words" aria-hidden="true">{RATING_WORDS[shown]}</span>
        </div>
        {errors.rating ? <p id={errorId("rating")} className="review-form-error">{errors.rating}</p> : null}
      </fieldset>

      <div className="review-form-row">
        <div className="review-field">
          <label htmlFor={fieldId("name")}>Your name</label>
          <input id={fieldId("name")} data-field="name" required autoComplete="name" maxLength={REVIEW_LIMITS.name} value={form.name} onChange={event => update("name", event.target.value)} {...invalid("name")}/>
          {errors.name ? <p id={errorId("name")} className="review-form-error">{errors.name}</p> : null}
        </div>
        <div className="review-field">
          <label htmlFor={fieldId("city")}>City <span className="review-form-optional">(optional)</span></label>
          <input id={fieldId("city")} data-field="city" autoComplete="address-level2" maxLength={REVIEW_LIMITS.city} value={form.city} onChange={event => update("city", event.target.value)} {...invalid("city")}/>
          {errors.city ? <p id={errorId("city")} className="review-form-error">{errors.city}</p> : null}
        </div>
      </div>

      <div className="review-form-row">
        <div className="review-field">
          <label htmlFor={fieldId("email")}>Email</label>
          <input
            id={fieldId("email")} data-field="email" type="email" inputMode="email" required autoComplete="email" maxLength={REVIEW_LIMITS.email}
            value={form.email} onChange={event => update("email", event.target.value)}
            aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? `${errorId("email")} ${id}-email-hint` : `${id}-email-hint`}
          />
          <p id={`${id}-email-hint`} className="review-form-hint">Only our team sees this. It never appears on the site.</p>
          {errors.email ? <p id={errorId("email")} className="review-form-error">{errors.email}</p> : null}
        </div>
        <div className="review-field">
          <label htmlFor={fieldId("productId")}>Which piece is it about? <span className="review-form-optional">(optional)</span></label>
          <select id={fieldId("productId")} data-field="productId" value={form.productId} onChange={event => update("productId", event.target.value)} {...invalid("productId")}>
            <option value="">My overall experience</option>
            {pieces.map(piece => <option key={piece.id} value={piece.id}>{piece.name}</option>)}
          </select>
          {errors.productId ? <p id={errorId("productId")} className="review-form-error">{errors.productId}</p> : null}
        </div>
      </div>

      <div className="review-field">
        <label htmlFor={fieldId("quote")}>Your review</label>
        <textarea
          id={fieldId("quote")} data-field="quote" required rows={6} maxLength={REVIEW_LIMITS.quoteMax}
          value={form.quote} onChange={event => update("quote", event.target.value)}
          aria-invalid={errors.quote ? true : undefined} aria-describedby={errors.quote ? `${errorId("quote")} ${id}-quote-hint` : `${id}-quote-hint`}
        />
        <p id={`${id}-quote-hint`} className="review-form-hint review-form-count">
          <span>At least {REVIEW_LIMITS.quoteMin} characters.</span>
          <span>{form.quote.length} / {REVIEW_LIMITS.quoteMax}</span>
        </p>
        {errors.quote ? <p id={errorId("quote")} className="review-form-error">{errors.quote}</p> : null}
      </div>

      {/* Left empty by people, who never see it; the route ignores a review that fills it. */}
      <div className="review-form-trap" aria-hidden="true">
        <label htmlFor={`${id}-website`}>Website</label>
        <input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={event => update("website", event.target.value)}/>
      </div>

      {notice ? <p className="review-form-notice" role="alert">{notice}</p> : null}
      <div className="review-form-actions">
        <button type="submit" className="button review-form-submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send review"}</button>
        <p className="review-form-hint">Your name and city appear with your review once it is published.</p>
      </div>
    </form>
  );
}
