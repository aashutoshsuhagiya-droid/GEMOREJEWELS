// Client reviews: the /reviews page (src/app/reviews/page.tsx), its "Write a review" form
// (src/components/commerce/write-review.tsx) and the route that takes a review (src/app/api/storefront/reviews).
// A review sent from the form is saved as "pending" and shows nowhere on the site until it is published in
// Admin → Reviews.
//
// Pure, with no runtime imports, so the form, the server and tests/client-reviews.test.mjs share the same rules.

import type { Review } from "@/shared/admin-types";

export const REVIEWS_PATH = "/reviews";
export const REVIEWS_PER_PAGE = 12;
export const REVIEW_LIMITS = { name: 60, city: 60, email: 254, quoteMin: 20, quoteMax: 1000 } as const;
// Reviews waiting in Admin → Reviews. Past this the form is refused, so a flood of sent reviews can't fill the database.
export const PENDING_REVIEW_CAP = 500;

export type ReviewSort = "newest" | "highest" | "lowest";
export const REVIEW_SORTS: ReadonlyArray<{ value: ReviewSort; label: string }> = [
  { value: "newest", label: "Newest" },
  { value: "highest", label: "Highest rated" },
  { value: "lowest", label: "Lowest rated" },
];
export const RATINGS = [5, 4, 3, 2, 1] as const;
export type Rating = (typeof RATINGS)[number];

export type ReviewQuery = { rating: Rating | null; sort: ReviewSort; page: number };
type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
export const isRating = (value: unknown): value is Rating => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;

// The page's address is its state: ?rating=5&sort=lowest&page=2. Anything else is read as the default.
export function readReviewQuery(params: Params): ReviewQuery {
  const rating = first(params.rating);
  const sort = first(params.sort);
  const page = first(params.page);
  return {
    rating: /^[1-5]$/.test(rating) ? Number(rating) as Rating : null,
    sort: REVIEW_SORTS.some(option => option.value === sort) ? sort as ReviewSort : "newest",
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

// Default values are left out, so the plain page is plain /reviews.
export function reviewsHref(query: ReviewQuery, hash = ""): string {
  const search = new URLSearchParams();
  if (query.rating) search.set("rating", String(query.rating));
  if (query.sort !== "newest") search.set("sort", query.sort);
  if (query.page > 1) search.set("page", String(query.page));
  const text = search.toString();
  return `${REVIEWS_PATH}${text ? `?${text}` : ""}${hash}`;
}

export type ReviewSummary = { count: number; average: number; byRating: Record<Rating, number> };

export function summarizeReviews(reviews: ReadonlyArray<Pick<Review, "rating">>): ReviewSummary {
  const byRating: Record<Rating, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let total = 0;
  let count = 0;
  for (const review of reviews) {
    if (!isRating(review.rating)) continue;
    byRating[review.rating] += 1;
    total += review.rating;
    count += 1;
  }
  return { count, average: count ? Math.round(total / count * 10) / 10 : 0, byRating };
}

type Listable = Pick<Review, "id" | "rating" | "createdAt">;
const newestFirst = (a: Listable, b: Listable) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

// One page of the list. A page past the end shows the last page, so an old link still lands on reviews.
export function pageOfReviews<T extends Listable>(reviews: readonly T[], query: ReviewQuery, perPage = REVIEWS_PER_PAGE) {
  const matching = query.rating ? reviews.filter(review => review.rating === query.rating) : [...reviews];
  matching.sort(query.sort === "highest" ? (a, b) => b.rating - a.rating || newestFirst(a, b)
    : query.sort === "lowest" ? (a, b) => a.rating - b.rating || newestFirst(a, b)
    : newestFirst);
  const pageCount = Math.max(1, Math.ceil(matching.length / perPage));
  const page = Math.min(query.page, pageCount);
  return { items: matching.slice((page - 1) * perPage, page * perPage), total: matching.length, page, pageCount, from: matching.length ? (page - 1) * perPage + 1 : 0 };
}

// ── The "Write a review" form ──

export type ReviewSubmission = { rating: Rating; name: string; city: string; email: string; productId: string; quote: string };
export type ReviewField = keyof ReviewSubmission;
export type ReviewErrors = Partial<Record<ReviewField, string>>;
// The order the form shows its fields, so the first error can take the focus.
export const REVIEW_FIELDS: readonly ReviewField[] = ["rating", "name", "city", "email", "productId", "quote"];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Control characters are dropped; a review keeps its line breaks, at most one empty line in a row.
const oneLine = (value: unknown) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
const paragraphs = (value: unknown) => typeof value === "string"
  ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim()
  : "";

// pieces: the ids of the products a review may be about (the active ones). An empty productId is a review of the
// whole experience.
export function checkReviewSubmission(value: unknown, pieces: ReadonlySet<string>): { review: ReviewSubmission; errors?: undefined } | { errors: ReviewErrors; review?: undefined } {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const errors: ReviewErrors = {};
  const rating = typeof input.rating === "string" && /^[1-5]$/.test(input.rating) ? Number(input.rating) : input.rating;
  const name = oneLine(input.name);
  const city = oneLine(input.city);
  const email = oneLine(input.email).toLowerCase();
  const productId = oneLine(input.productId);
  const quote = paragraphs(input.quote);

  if (!isRating(rating)) errors.rating = "Choose a star rating.";
  if (!name) errors.name = "Enter your name.";
  else if (name.length > REVIEW_LIMITS.name) errors.name = `Your name can be up to ${REVIEW_LIMITS.name} characters.`;
  if (city.length > REVIEW_LIMITS.city) errors.city = `A city can be up to ${REVIEW_LIMITS.city} characters.`;
  if (!email) errors.email = "Enter your email address.";
  else if (email.length > REVIEW_LIMITS.email || !EMAIL.test(email)) errors.email = "Enter a valid email address.";
  if (productId && !pieces.has(productId)) errors.productId = "Choose a piece from the list.";
  if (!quote) errors.quote = "Write your review.";
  else if (quote.length < REVIEW_LIMITS.quoteMin) errors.quote = `Tell us a little more: at least ${REVIEW_LIMITS.quoteMin} characters.`;
  else if (quote.length > REVIEW_LIMITS.quoteMax) errors.quote = `A review can be up to ${REVIEW_LIMITS.quoteMax} characters.`;

  if (Object.keys(errors).length) return { errors };
  return { review: { rating: rating as Rating, name, city, email, productId, quote } };
}
