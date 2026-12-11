import Link from "next/link";
import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { metadataForPath } from "@/lib/seo";
import { StorefrontStructuredData } from "@/components/seo/storefront-structured-data";
import { renderBlogHtml } from "@/lib/blog-content";
import { isPostLive, postListingDescription, postListingTitle } from "@/lib/blog-posts";

export const dynamic = "force-dynamic";

type BlogRouteProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
};

// A post shows once it is visible and its visibility date has come (Admin → Blog posts). A signed-in admin can open
// a hidden or scheduled one with ?preview=1, marked as a preview and kept out of search engines.
async function getVisiblePost(slug: string, previewRequested: boolean) {
  const post = adminRepository.list("blog").find(item => item.slug === slug);
  if (!post) return null;
  if (isPostLive(post, Date.now())) return { post, isPreview: false };
  if (!previewRequested || !(await getAdminSession())) return null;
  return { post, isPreview: true };
}

export async function generateMetadata({ params, searchParams }: BlogRouteProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const visible = await getVisiblePost(slug, query.preview === "1");
  const metadata = metadataForPath(
    `/blog/${slug}`,
    visible ? postListingTitle(visible.post) : "The GEMOIRE journal",
    visible ? postListingDescription(visible.post) : "Notes from the GEMOIREJEWELSLLP atelier.",
    // A shared link shows the post's cover.
    visible?.post.cover || undefined,
  );
  return visible?.isPreview ? { ...metadata, robots: { index: false, follow: false } } : metadata;
}

export default async function BlogPostPage({ params, searchParams }: BlogRouteProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const visible = await getVisiblePost(slug, query.preview === "1");
  if (!visible) {
    // No story here. Before answering 404, follow a saved redirect: the one a story left behind when its slug
    // changed or it was deleted, or one from Admin → SEO → Redirects. The catch-all route never sees /blog/….
    const rule = adminRepository.resolveRedirect(`/blog/${slug}`);
    if (rule?.type === 301) permanentRedirect(rule.to);
    if (rule?.type === 302) redirect(rule.to);
    notFound();
  }

  const { post, isPreview } = visible;
  const date = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(post.publishDate));
  const tags = post.tags ?? [];

  return (
    <main>
      <article>
        <section className="page-top">
          <div className="shell max-w-4xl">
            <p className="breadcrumb"><Link href="/blog">Journal</Link> / {post.category}</p>
            <p className="eyebrow">{post.category} · {date}</p>
            {isPreview ? <p className="mb-3 inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{post.status === "published" ? "Scheduled preview" : "Draft preview"}</p> : null}
            <h1>{post.title}</h1>
            {post.excerpt ? <p className="lede">{post.excerpt}</p> : null}
            {post.author ? <p className="blog-byline">{`By ${post.author}`}</p> : null}
          </div>
        </section>
        <section className="section pt-0">
          <div className="shell max-w-4xl">
            {post.cover ? <img src={post.cover} alt={post.coverAlt ?? ""} className="aspect-video w-full rounded-md object-cover" /> : null}
            {/* The body passed sanitizeBlogHtml when it was saved, and passes it again here (src/lib/blog-content.ts). */}
            <div className="blog-content mx-auto mt-10 max-w-3xl" dangerouslySetInnerHTML={{ __html: renderBlogHtml(post.body) }} />
            {tags.length ? <ul className="blog-tags mx-auto mt-8 max-w-3xl" aria-label="Tags">{tags.map(tag => <li key={tag}>{tag}</li>)}</ul> : null}
            <Link href="/blog" className="mt-10 inline-block text-sm text-cullen-forest underline">Back to the journal</Link>
          </div>
        </section>
      </article>
      <StorefrontStructuredData pathname={`/blog/${slug}`} />
    </main>
  );
}
