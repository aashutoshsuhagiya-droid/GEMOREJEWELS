import { CjCarousel } from "@/components/cj/cj-carousel";
import { CjSection } from "@/components/cj/cj-section";
import { CjStars } from "@/components/cj/cj-icon";

export type StorefrontReview = { id: string; name: string; city: string; quote: string; rating: number };

export function Testimonials({ reviews }: { reviews: StorefrontReview[] }) {
  return <CjSection background="brand-dark" className="cj-reviews" data-cj-section="reviews" aria-labelledby="reviews-title">
    <div className="section-heading center"><p className="brand-headline">GEMOIRE, in your words</p><h2 className="cj-h2" id="reviews-title">Five-star stories, shared with love</h2></div>
    {reviews.length ? <CjCarousel label="Client reviews" perView={3}>{reviews.map(review => <article className="review-card" key={review.id} data-review-id={review.id}><CjStars rating={review.rating}/><blockquote>“{review.quote}”</blockquote><cite>{review.name}<span>{review.city}</span></cite></article>)}</CjCarousel> : <p className="text-center">Your story could be our next favourite. We look forward to hearing it.</p>}
  </CjSection>;
}