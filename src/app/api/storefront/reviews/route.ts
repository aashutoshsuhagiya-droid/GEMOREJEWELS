import { NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";
import { PENDING_REVIEW_CAP, checkReviewSubmission } from "@/lib/client-reviews";
import type { Review } from "@/shared/admin-types";

// The /reviews page's "Write a review" form. Every field is checked again here (src/lib/client-reviews.ts), and the
// review is saved as "pending": it shows nowhere until it is published in Admin → Reviews.

// At most three reviews from one address in ten minutes. Counted in this server's memory, so it is a brake on a
// script, not a guarantee; the pending cap below bounds what can pile up.
const WINDOW_MS = 10 * 60_000;
const PER_WINDOW = 3;
const recent = new Map<string, number[]>();

function takeSlot(key: string, now: number) {
  for (const [address, times] of recent) if (times.every(time => now - time >= WINDOW_MS)) recent.delete(address);
  const times = (recent.get(key) ?? []).filter(time => now - time < WINDOW_MS);
  if (times.length >= PER_WINDOW) return false;
  recent.set(key, [...times, now]);
  return true;
}

const clientAddress = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "unknown";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  // The form's hidden "website" field. A person never sees it; a bot that fills every field gets a reply that looks
  // like success, and nothing is saved.
  if (body && typeof body.website === "string" && body.website.trim()) return NextResponse.json({ ok: true }, { status: 201 });

  const pieces = new Set(adminRepository.listProducts().filter(product => product.status === "active").map(product => product.id));
  const check = checkReviewSubmission(body, pieces);
  if (check.errors) return NextResponse.json({ error: Object.values(check.errors)[0], errors: check.errors }, { status: 400 });

  if (adminRepository.list("reviews").filter(review => review.status === "pending").length >= PENDING_REVIEW_CAP) {
    return NextResponse.json({ error: "We can't take new reviews just now. Please try again later." }, { status: 503 });
  }
  if (!takeSlot(clientAddress(request), Date.now())) {
    return NextResponse.json({ error: "You've sent a few reviews just now. Please try again in a few minutes." }, { status: 429 });
  }

  const { rating, name, city, email, productId, quote } = check.review;
  const review: Review = {
    id: `review-${crypto.randomUUID()}`, productId, customerName: name, city, rating, quote,
    status: "pending", createdAt: new Date().toISOString(), email, source: "reviews-page",
  };
  adminRepository.upsert("reviews", review);
  return NextResponse.json({ ok: true }, { status: 201 });
}
