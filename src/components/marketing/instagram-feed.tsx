import { adminRepository } from "@/lib/admin-repository";
import { CjCarousel } from "@/components/cj/cj-carousel";
import { CjIconCard } from "@/components/cj/cj-icon-card";
import { CjSection } from "@/components/cj/cj-section";

export function InstagramFeed() {
  const settings = adminRepository.getSettings();
  const handle = (settings.instagramHandle || "@GEMOIREJEWELSLLP").replace(/^@/, "");
  const href = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
  const products = new Map(adminRepository.listProducts().map(product => [product.id, product]));
  const items = adminRepository.list("instagram").filter(item => !item.underReview).sort((a, b) => a.position - b.position).slice(0, 12);
  return <CjSection data-cj-section="instagram" aria-labelledby="instagram-title">
    <div className="section-heading center"><h2 className="cj-h2" id="instagram-title">Instagram</h2><p className="lede">Little moments. Lasting sparkle. Follow <a href={href} target="_blank" rel="noopener noreferrer">@{handle}</a>.</p></div>
    {items.length ? <CjCarousel label="Instagram photos">{items.map((item, index) => <CjIconCard key={item.id} image={item.src} title={`Visit @${handle} on Instagram`} alt={products.get(item.productId || "")?.name || `Jewelry from the GEMOIRE community, photo ${index + 1}`} href={href} external withContent={false} aspect="square"/>)}</CjCarousel> : <p className="text-center">A new collection of moments is on its way.</p>}
  </CjSection>;
}