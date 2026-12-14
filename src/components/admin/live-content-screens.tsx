"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminProduct, Booking, Review } from "@/shared/admin-types";
import { useAdminToast } from "./toast";

async function read<T>(resource: string): Promise<T[]> {
  const response = await fetch(`/api/admin/${resource}`, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`Unable to load ${resource}.`);
  return response.json() as Promise<T[]>;
}

async function write<T>(resource: string, value: T) {
  const response = await fetch(`/api/admin/${resource}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value }) });
  if (!response.ok) throw new Error((await response.json() as { error?: string }).error || "Save failed.");
  return response.json() as Promise<T>;
}

export function ConnectedBookingsScreen() {
  const { notify } = useAdminToast();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"All" | Booking["status"]>("All");
  const load = useCallback(async () => { try { setLoading(true); setBookings(await read<Booking>("bookings")); } catch (error) { notify(error instanceof Error ? error.message : "Bookings could not load.", "error"); } finally { setLoading(false); } }, [notify]);
  useEffect(() => { void load(); }, [load]);
  const visible = useMemo(() => bookings.filter(item => filter === "All" || item.status === filter).sort((a, b) => a.date.localeCompare(b.date)), [bookings, filter]);
  async function update(item: Booking, status: Booking["status"]) { const next = { ...item, status }; try { await write("bookings", next); setBookings(current => current.map(value => value.id === item.id ? next : value)); notify(status === "Confirmed" ? `${item.name}'s appointment is confirmed.` : `${item.name}'s booking was updated.`); } catch (error) { notify(error instanceof Error ? error.message : "Booking could not be updated.", "error"); } }
  return <main className="mx-auto max-w-[1280px] p-5 md:p-7"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">GEMOIRE extras</p><h1 className="mt-1 font-serif text-3xl text-[#253e2b]">Showroom bookings</h1><p className="mt-1 text-sm text-[#737373]">Appointment requests placed on the storefront arrive here.</p><div className="mt-5 flex flex-wrap gap-2">{(["All", "New", "Confirmed", "No-show"] as const).map(value => <button key={value} onClick={() => setFilter(value)} className={`rounded-full px-3 py-2 text-xs ${filter === value ? "bg-[#236339] text-white" : "border border-[#d4d0cc] bg-white text-[#5f5a55]"}`}>{value} {value === "All" ? bookings.length : bookings.filter(item => item.status === value).length}</button>)}<button onClick={() => void load()} className="ml-auto rounded-full border border-[#d4d0cc] bg-white px-3 py-2 text-xs">Refresh</button></div><section className="mt-5 overflow-hidden rounded-md border border-[#e3e0dc] bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[#faf6ef] text-[10px] uppercase tracking-[.12em] text-[#737373]"><tr><th className="p-4">Client</th><th className="p-4">City</th><th className="p-4">Requested slot</th><th className="p-4">Status</th><th className="p-4"/></tr></thead><tbody>{loading ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="border-t"><td colSpan={5} className="p-4"><div className="h-5 animate-pulse rounded bg-[#f4efe9]"/></td></tr>) : visible.map(item => <tr key={item.id} className="border-t border-[#eeeae5]"><td className="p-4"><strong className="block text-[#253e2b]">{item.name}</strong><small className="text-[#737373]">{item.email}</small></td><td className="p-4 text-sm">{item.city}</td><td className="p-4"><span className="block">{new Date(`${item.date}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</span><small className="text-[#737373]">{item.preferredTime}</small></td><td className="p-4"><span className={`rounded-full px-2 py-1 text-[10px] ${item.status === "Confirmed" ? "bg-[#eaf5ee] text-[#236339]" : item.status === "No-show" ? "bg-red-50 text-red-700" : "bg-[#f8f1df] text-[#80631c]"}`}>{item.status}</span></td><td className="p-4 text-right">{item.status === "New" ? <button onClick={() => void update(item, "Confirmed")} className="rounded-full bg-[#236339] px-3 py-1.5 text-xs text-white">Confirm</button> : <button onClick={() => void update(item, item.status === "No-show" ? "Confirmed" : "No-show")} className="text-xs text-[#236339] underline">{item.status === "No-show" ? "Restore" : "Mark no-show"}</button>}</td></tr>)}</tbody></table></div>{!loading && !visible.length ? <p className="p-12 text-center text-sm text-[#737373]">No bookings match this view.</p> : null}</section></main>;
}

// Admin → Reviews. Reviews sent from the storefront's /reviews page arrive "Awaiting approval" and show nowhere until
// they are published here. Published reviews show on /reviews, the homepage and their piece's page.
export type ReviewStatusFilter = "all" | Review["status"];
export const REVIEW_STATUS_FILTERS: ReadonlyArray<{ value: ReviewStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending", label: "Awaiting approval" },
  { value: "published", label: "Published" },
  { value: "hidden", label: "Hidden" },
];
const reviewDate = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric" });
const pill = (on: boolean) => `rounded-full px-3 py-2 text-xs ${on ? "bg-[#236339] text-white" : "border border-[#d4d0cc] bg-white"}`;

export function ConnectedReviewsScreen({ initialStatus = "all" }: { initialStatus?: ReviewStatusFilter }) {
  const { notify } = useAdminToast();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [status, setStatus] = useState<ReviewStatusFilter>(initialStatus);
  const [rating, setRating] = useState("All");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => { try { setLoading(true); const [nextReviews, nextProducts] = await Promise.all([read<Review>("reviews"), read<AdminProduct>("products")]); setReviews(nextReviews); setProducts(nextProducts); } catch (error) { notify(error instanceof Error ? error.message : "Reviews could not load.", "error"); } finally { setLoading(false); } }, [notify]);
  useEffect(() => { void load(); }, [load]);
  const names = useMemo(() => new Map(products.map(product => [product.id, product.name])), [products]);
  const counts = useMemo(() => {
    const result: Record<ReviewStatusFilter, number> = { all: reviews.length, pending: 0, published: 0, hidden: 0 };
    for (const review of reviews) result[review.status] += 1;
    return result;
  }, [reviews]);
  // Waiting reviews first, then the newest.
  const visible = useMemo(() => reviews
    .filter(review => (status === "all" || review.status === status) && (rating === "All" || String(review.rating) === rating))
    .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.createdAt.localeCompare(a.createdAt)), [rating, reviews, status]);

  async function save(review: Review, message: string) {
    setBusy(review.id);
    try { await write("reviews", review); setReviews(current => current.map(item => item.id === review.id ? review : item)); notify(message); }
    catch (error) { notify(error instanceof Error ? error.message : "Review could not be saved.", "error"); }
    finally { setBusy(""); }
  }
  async function remove(review: Review) {
    if (!window.confirm(`Delete ${review.customerName}'s review? This can't be undone.`)) return;
    setBusy(review.id);
    try {
      const response = await fetch("/api/admin/reviews", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: review.id }) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({})) as { error?: string }).error || "Review could not be deleted.");
      setReviews(current => current.filter(item => item.id !== review.id));
      notify("Review deleted.");
    } catch (error) { notify(error instanceof Error ? error.message : "Review could not be deleted.", "error"); }
    finally { setBusy(""); }
  }
  const editReply = (id: string, reply: string) => setReviews(current => current.map(item => item.id === id ? { ...item, reply } : item));
  const pieceName = (review: Review) => review.productId ? names.get(review.productId) ?? "A piece no longer in the catalogue" : "Overall experience";
  const emptyText = status === "pending" ? "No reviews are waiting for approval." : rating === "All" ? "No reviews here yet." : "No reviews match this rating.";

  return <main className="mx-auto max-w-[1120px] p-5 md:p-7">
    <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">Content</p>
    <h1 className="mt-1 font-serif text-3xl text-[#253e2b]">Reviews</h1>
    <p className="mt-1 text-sm text-[#737373]">Reviews sent from the storefront&apos;s <a href="/reviews" target="_blank" rel="noopener" className="text-[#236339] underline">Client reviews</a> page wait here until you publish them. Published reviews show on that page, the homepage and their piece&apos;s page.</p>
    <div role="group" aria-label="Filter reviews by status" className="mt-5 flex flex-wrap gap-2">{REVIEW_STATUS_FILTERS.map(option => <button type="button" key={option.value} aria-pressed={status === option.value} onClick={() => setStatus(option.value)} className={pill(status === option.value)}>{option.label} <span className="opacity-70">{counts[option.value]}</span></button>)}</div>
    <div role="group" aria-label="Filter reviews by rating" className="mt-2 flex flex-wrap gap-2">{["All", "5", "4", "3", "2", "1"].map(value => <button type="button" key={value} aria-pressed={rating === value} onClick={() => setRating(value)} className={pill(rating === value)}>{value === "All" ? "All ratings" : `${value} ${value === "1" ? "star" : "stars"}`}</button>)}</div>
    <div className="mt-5 grid gap-4">
      {loading ? Array.from({ length: 4 }, (_, index) => <div key={index} className="h-40 animate-pulse rounded-md border bg-[#f4efe9]"/>) : visible.map(review => {
        const working = busy === review.id;
        return <article className={`rounded-md border bg-white p-5 ${review.status === "pending" ? "border-[#e6c98f]" : "border-[#e3e0dc]"}`} key={review.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[#c9a962]" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}<span className="text-[#d4d0cc]">{"★".repeat(Math.max(0, 5 - review.rating))}</span></p>
                {review.status === "pending" ? <span className="rounded-full bg-[#fdf3dd] px-2 py-0.5 text-[11px] font-medium text-[#8a5a00]">Awaiting approval</span> : review.status === "hidden" ? <span className="rounded-full bg-[#f1efec] px-2 py-0.5 text-[11px] font-medium text-[#5f5a55]">Hidden</span> : <span className="rounded-full bg-[#e7f3ea] px-2 py-0.5 text-[11px] font-medium text-[#236339]">Published</span>}
              </div>
              <h2 className="mt-1 text-lg font-medium text-[#253e2b]">{review.customerName}{review.city ? <span className="font-normal text-[#737373]"> · {review.city}</span> : null}</h2>
              <p className="mt-2 whitespace-pre-line break-words text-sm italic text-[#5f5a55]">“{review.quote}”</p>
              <p className="mt-2 text-[11px] uppercase tracking-[.1em] text-[#737373]">{pieceName(review)}</p>
              <p className="mt-1 text-xs text-[#737373]">{review.source === "reviews-page" ? "Sent from the reviews page" : "Added"} on {reviewDate.format(new Date(review.createdAt))}{review.email ? <> · <a href={`mailto:${review.email}`} className="text-[#236339] underline">{review.email}</a></> : null}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {review.status === "published"
                ? <button type="button" disabled={working} onClick={() => void save({ ...review, status: "hidden" }, "Review hidden from the site.")} className="rounded-full bg-red-50 px-3 py-2 text-xs text-red-700 disabled:opacity-50">Hide</button>
                : <button type="button" disabled={working} onClick={() => void save({ ...review, status: "published" }, "Review published on the site.")} className="rounded-full bg-[#236339] px-3 py-2 text-xs text-white disabled:opacity-50">Publish</button>}
              {review.status === "pending" ? <button type="button" disabled={working} onClick={() => void save({ ...review, status: "hidden" }, "Review declined. It stays hidden from the site.")} className="rounded-full border border-[#d4d0cc] px-3 py-2 text-xs disabled:opacity-50">Decline</button> : null}
              <button type="button" disabled={working} onClick={() => void remove(review)} className="rounded-full px-3 py-2 text-xs text-red-700 underline disabled:opacity-50">Delete</button>
            </div>
          </div>
          <label className="mt-4 block text-xs font-medium text-[#5f5a55]">Store reply<textarea value={review.reply ?? ""} onChange={event => editReply(review.id, event.target.value)} placeholder="Write a thoughtful response…" className="mt-2 min-h-20 w-full rounded-md border border-[#d4d0cc] p-3 text-sm"/></label>
          <button type="button" disabled={working} onClick={() => void save(reviews.find(item => item.id === review.id) ?? review, "Reply saved.")} className="mt-3 rounded-full bg-[#236339] px-4 py-2 text-xs text-white disabled:opacity-50">Save reply</button>
        </article>;
      })}
      {!loading && !visible.length ? <p className="rounded-md border border-dashed border-[#d4d0cc] p-12 text-center text-sm text-[#737373]">{emptyText}</p> : null}
    </div>
  </main>;
}
