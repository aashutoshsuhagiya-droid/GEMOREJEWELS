import { adminRepository } from "@/lib/admin-repository";
import { robotsText } from "@/lib/seo-rules";
import { siteUrl } from "@/shared/site-config";

export const dynamic = "force-dynamic";

// /robots.txt: the text saved under Admin → SEO → Sitemap & Robots, or the site's own when none is saved. The site's
// own keeps crawlers out of the admin, the bag, checkout, accounts and search (src/lib/seo-rules.ts).
export function GET() {
  return new Response(robotsText(adminRepository.getSeoSite().robotsTxt, siteUrl("/sitemap.xml")), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
