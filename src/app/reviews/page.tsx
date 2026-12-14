import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { WriteReview } from "@/components/commerce/write-review";
import { adminRepository } from "@/lib/admin-repository";
import { RATINGS, REVIEW_SORTS, pageOfReviews, readReviewQuery, reviewsHref, summarizeReviews, type ReviewQuery } from "@/lib/client-reviews";
import { metadataForPath } from "@/lib/seo";
import { imageNeedsUnoptimized } from "@/lib/site-images";
import "./reviews.css";

// Every published client review (Admin → Reviews), with the rating summary, a filter by stars, sorting and pages.
// The address holds the view (?rating=5&sort=lowest&page=2, src/lib/client-reviews.ts), so it works without
// JavaScript and a filtered list can be shared. Reviews sent from the form below wait in Admin → Reviews until they
// are published.

export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata {
  return metadataForPath("/reviews", "Client reviews", "Read what Gemoire clients say about their rings, their jewellery and the care behind them, and share your own experience.");
}

const dateFormat = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (iso: string) => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date); };
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("");
const starsLabel = (rating: number) => `${rating} out of 5 stars`;

function Stars({ rating, className = "" }: { rating: number; className?: string }) {
  return (
    <span className={`review-stars ${className}`} role="img" aria-label={starsLabel(rating)}>
      <span className="review-stars-track" aria-hidden="true">★★★★★</span>
      <span className="review-stars-fill" aria-hidden="true" style={{ width: `${Math.max(0, Math.min(5, rating)) / 5 * 100}%` }}>★★★★★</span>
    </span>
  );
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = readReviewQuery(await searchParams);
  const products = adminRepository.listProducts();
  const liveProducts = new Map(products.filter(product => product.status === "active").map(product => [product.id, product]));
  const published = adminRepository.list("reviews").filter(review => review.status === "published");
  const summary = summarizeReviews(published);
  const list = pageOfReviews(published, query);
  const pieces = [...liveProducts.values()].map(product => ({ id: product.id, name: product.name })).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const href = (patch: Partial<ReviewQuery>) => reviewsHref({ ...query, page: 1, ...patch }, "#reviews-list");
  const largest = Math.max(1, ...RATINGS.map(rating => summary.byRating[rating]));
  const to = list.from ? list.from + list.items.length - 1 : 0;

  return (
    <main>
      <section className="page-top">
        <div className="shell">
          <p className="breadcrumb">Home / Client reviews</p>
          <p className="eyebrow">Client stories</p>
          <h1>What our clients say</h1>
          <p className="lede">Honest words from the people who wear our pieces: about the jewellery, the service and everything in between.</p>
        </div>
      </section>

      <section className="section reviews-page">
        <div className="shell reviews-layout">
          <aside className="reviews-summary" aria-labelledby="reviews-summary-title">
            <h2 id="reviews-summary-title" className="sr-only">Rating summary</h2>
            <div className="reviews-score">
              {summary.count ? (
                <>
                  <p className="reviews-average"><span className="reviews-average-number">{summary.average.toFixed(1)}</span><span className="reviews-average-of">out of 5</span></p>
                  <Stars rating={summary.average} className="review-stars--large"/>
                  <p className="reviews-based">Based on {summary.count} {summary.count === 1 ? "review" : "reviews"}</p>
                </>
              ) : <p className="reviews-based">No reviews yet. Yours could be the first.</p>}
            </div>
            <ul className="reviews-bars" aria-label="Filter by star rating">
              {RATINGS.map(rating => {
                const count = summary.byRating[rating];
                const active = query.rating === rating;
                const content = (
                  <>
                    <span className="reviews-bar-label">{rating} <span aria-hidden="true">★</span><span className="sr-only">{rating === 1 ? "star" : "stars"}</span></span>
                    <span className="reviews-bar-track" aria-hidden="true"><span className="reviews-bar-fill" style={{ width: `${count / largest * 100}%` }}/></span>
                    <span className="reviews-bar-count">{count}<span className="sr-only"> {count === 1 ? "review" : "reviews"}</span></span>
                  </>
                );
                return (
                  <li key={rating}>
                    {count ? <Link href={active ? href({ rating: null }) : href({ rating })} className={`reviews-bar${active ? " is-active" : ""}`} aria-current={active ? "true" : undefined}>{content}</Link>
                      : <span className="reviews-bar is-empty">{content}</span>}
                  </li>
                );
              })}
            </ul>
            <a href="#write-review" className="button reviews-write-link">Write a review</a>
          </aside>

          <div className="reviews-main" id="reviews-list">
            <div className="reviews-toolbar">
              <p className="reviews-showing" role="status">
                {list.total
                  ? <>Showing {list.from}–{to} of {list.total} {query.rating ? `${query.rating}-star ` : ""}{list.total === 1 ? "review" : "reviews"}</>
                  : query.rating ? `No ${query.rating}-star reviews yet.` : "No reviews yet."}
                {query.rating ? <> · <Link href={href({ rating: null })} className="reviews-clear">Show all reviews</Link></> : null}
              </p>
              <nav className="reviews-sort" aria-label="Sort reviews">
                <span className="reviews-sort-label">Sort</span>
                {REVIEW_SORTS.map(option => (
                  <Link key={option.value} href={href({ sort: option.value })} className={query.sort === option.value ? "is-active" : undefined} aria-current={query.sort === option.value ? "true" : undefined}>{option.label}</Link>
                ))}
              </nav>
            </div>

            {list.items.length ? (
              <ol className="reviews-list">
                {list.items.map(review => {
                  const piece = review.productId ? liveProducts.get(review.productId) : undefined;
                  const image = piece ? piece.images.find(item => item.isPrimary)?.src ?? piece.images[0]?.src : undefined;
                  return (
                    <li key={review.id}>
                      <article className="client-review" aria-label={`Review by ${review.customerName}`}>
                        <div className="client-review-top">
                          <Stars rating={review.rating}/>
                          <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
                        </div>
                        <blockquote className="client-review-quote"><p>{review.quote}</p></blockquote>
                        <div className="client-review-by">
                          <span className="client-review-avatar" aria-hidden="true">{initialsOf(review.customerName)}</span>
                          <span className="client-review-who"><strong>{review.customerName}</strong>{review.city ? <span>{review.city}</span> : null}</span>
                        </div>
                        {piece ? (
                          <Link href={`/products/${piece.slug}`} className="client-review-piece">
                            {image ? <Image src={image} alt="" width={56} height={56} sizes="56px" unoptimized={imageNeedsUnoptimized(image)}/> : null}
                            <span><span className="client-review-piece-label">Reviewed</span><span className="client-review-piece-name">{piece.name}</span></span>
                          </Link>
                        ) : null}
                        {review.reply?.trim() ? (
                          <div className="client-review-reply">
                            <p className="client-review-reply-title">Reply from Gemoire</p>
                            <p>{review.reply}</p>
                          </div>
                        ) : null}
                      </article>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="reviews-empty">
                <p>{query.rating ? `No one has left a ${query.rating}-star review yet.` : "Client reviews will appear here soon."}</p>
                <a href="#write-review" className="button button-outline button-small">Write a review</a>
              </div>
            )}

            {list.pageCount > 1 ? (
              <nav className="reviews-pages" aria-label="Review pages">
                {list.page > 1 ? <Link href={href({ page: list.page - 1 })} rel="prev">‹ Previous</Link> : <span aria-hidden="true" className="is-disabled">‹ Previous</span>}
                <span className="reviews-page-numbers">
                  {Array.from({ length: list.pageCount }, (_, index) => index + 1).map(number => (
                    number === list.page
                      ? <span key={number} aria-current="page" className="is-active">{number}</span>
                      : <Link key={number} href={href({ page: number })} aria-label={`Page ${number}`}>{number}</Link>
                  ))}
                </span>
                {list.page < list.pageCount ? <Link href={href({ page: list.page + 1 })} rel="next">Next ›</Link> : <span aria-hidden="true" className="is-disabled">Next ›</span>}
              </nav>
            ) : null}
          </div>
        </div>
      </section>

      <section id="write-review" className="section section-oatmeal reviews-write">
        <div className="shell reviews-write-layout">
          <div className="reviews-write-intro">
            <p className="eyebrow">Share your experience</p>
            <h2>Write a review</h2>
            <p className="lede">Tell us about your piece, or about working with us. Our team reads every review before it appears on this page.</p>
          </div>
          <WriteReview pieces={pieces}/>
        </div>
      </section>
    </main>
  );
}
