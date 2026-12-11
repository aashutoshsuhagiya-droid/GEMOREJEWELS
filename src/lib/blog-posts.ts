import { BLOG_BODY_LIMIT, isSafeImageSrc, sanitizeBlogHtml, textExcerpt } from "./blog-content.ts";
import type { BlogPost } from "../shared/admin-types.ts";

// Admin → Blog posts: what a save accepts, when a post shows on the storefront, and the lists' helpers. The body's
// format is src/lib/blog-content.ts. The server side is src/lib/blog-store.ts, the screens src/components/admin/blog/.
// Pure, with no runtime imports apart from blog-content, so tests/domain.test.mjs can load it.

// Shopify's limits where it states one (a title of 255, a search listing title of 70 and description of 160), the
// site's own elsewhere.
export const BLOG_LIMITS = { title: 255, excerpt: 500, seoTitle: 70, seoDescription: 160, author: 80, blog: 60, tag: 40, tags: 20, handle: 120, alt: 200 } as const;
export const DEFAULT_BLOG = "News";

// Visible: shown on the storefront. Scheduled: visible, from a time still to come. Hidden: a draft.
export type BlogVisibility = "visible" | "scheduled" | "hidden";
export function blogVisibility(post: Pick<BlogPost, "status" | "publishDate">, now: number): BlogVisibility {
  if (post.status !== "published") return "hidden";
  const at = Date.parse(post.publishDate);
  return Number.isFinite(at) && at > now ? "scheduled" : "visible";
}
export const isPostLive = (post: Pick<BlogPost, "status" | "publishDate">, now: number) => blogVisibility(post, now) === "visible";
export const VISIBILITY_NAMES: Record<BlogVisibility, string> = { visible: "Visible", scheduled: "Scheduled", hidden: "Hidden" };

export function postHandle(title: string): string {
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, BLOG_LIMITS.handle).replace(/-+$/, "");
}
export const isPostHandle = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= BLOG_LIMITS.handle;

// Tags typed as "Gifts, Rings" or sent as a list: trimmed, one of each whatever its case, in the order given.
export function readTags(value: unknown): string[] {
  const raw = Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : typeof value === "string" ? value.split(",") : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of raw) {
    const tag = entry.replace(/\s+/g, " ").trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  return tags;
}

export type BlogErrors = Partial<Record<"title" | "body" | "excerpt" | "cover" | "coverAlt" | "category" | "author" | "tags" | "publishDate" | "slug" | "seoTitle" | "seoDescription", string>>;
export type BlogCheckContext = { id: string; stored?: BlogPost; now: string; takenHandles: ReadonlySet<string>; defaultAuthor: string };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const oneLine = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

export function checkBlogPost(value: unknown, context: BlogCheckContext): { post: BlogPost; errors?: undefined } | { errors: BlogErrors; post?: undefined } {
  const input = isRecord(value) ? value : {};
  const errors: BlogErrors = {};

  const title = oneLine(input.title);
  if (!title) errors.title = "Enter a title.";
  else if (title.length > BLOG_LIMITS.title) errors.title = `A title can be up to ${BLOG_LIMITS.title} characters.`;

  const body = sanitizeBlogHtml(typeof input.body === "string" ? input.body : "");
  if (body.length > BLOG_BODY_LIMIT) errors.body = `The content is ${body.length.toLocaleString("en-US")} characters of HTML, and at most ${BLOG_BODY_LIMIT.toLocaleString("en-US")} can be saved. Split it into two posts.`;

  const excerpt = oneLine(input.excerpt);
  if (excerpt.length > BLOG_LIMITS.excerpt) errors.excerpt = `An excerpt can be up to ${BLOG_LIMITS.excerpt} characters.`;

  const cover = typeof input.cover === "string" ? input.cover.trim() : "";
  if (cover && !isSafeImageSrc(cover)) errors.cover = "Upload an image, or use an address that starts with https://.";
  const coverAlt = oneLine(input.coverAlt);
  if (coverAlt.length > BLOG_LIMITS.alt) errors.coverAlt = `A description can be up to ${BLOG_LIMITS.alt} characters.`;

  const category = oneLine(input.category) || DEFAULT_BLOG;
  if (category.length > BLOG_LIMITS.blog) errors.category = `A blog's name can be up to ${BLOG_LIMITS.blog} characters.`;
  const author = oneLine(input.author) || context.defaultAuthor;
  if (author.length > BLOG_LIMITS.author) errors.author = `An author's name can be up to ${BLOG_LIMITS.author} characters.`;

  const tags = readTags(input.tags);
  if (tags.length > BLOG_LIMITS.tags) errors.tags = `A post can have up to ${BLOG_LIMITS.tags} tags.`;
  else if (tags.some(tag => tag.length > BLOG_LIMITS.tag)) errors.tags = `A tag can be up to ${BLOG_LIMITS.tag} characters.`;

  const status = input.status === "published" ? "published" : "draft";
  const dateInput = typeof input.publishDate === "string" && input.publishDate.trim() ? input.publishDate.trim() : context.now;
  const at = Date.parse(dateInput);
  if (!Number.isFinite(at) || !/^\d{4}-\d{2}-\d{2}/.test(dateInput)) errors.publishDate = "Choose a valid date and time.";

  const typedHandle = typeof input.slug === "string" ? input.slug.trim().toLowerCase() : "";
  const slug = typedHandle || postHandle(title);
  if (!slug) { if (!errors.title) errors.slug = "Enter a URL handle: lowercase letters, numbers and hyphens."; }
  else if (!isPostHandle(slug)) errors.slug = `A URL handle uses lowercase letters, numbers and single hyphens, up to ${BLOG_LIMITS.handle} characters.`;
  else if (context.takenHandles.has(slug)) errors.slug = `Another post already uses the handle "${slug}".`;

  const seoTitle = oneLine(input.seoTitle);
  if (seoTitle.length > BLOG_LIMITS.seoTitle) errors.seoTitle = `A page title can be up to ${BLOG_LIMITS.seoTitle} characters.`;
  const seoDescription = oneLine(input.seoDescription);
  if (seoDescription.length > BLOG_LIMITS.seoDescription) errors.seoDescription = `A meta description can be up to ${BLOG_LIMITS.seoDescription} characters.`;

  if (Object.keys(errors).length) return { errors };
  return {
    post: {
      id: context.id, title, slug, body, excerpt, cover, coverAlt, category, author, tags, status,
      publishDate: new Date(at).toISOString(), seoTitle, seoDescription,
      createdAt: context.stored?.createdAt ?? context.now, editedAt: context.now,
    },
  };
}

// What the storefront shows for a post's search listing and its list card: its own text where it has some.
export const postListingTitle = (post: Pick<BlogPost, "title" | "seoTitle">) => post.seoTitle?.trim() || post.title;
export const postListingDescription = (post: Pick<BlogPost, "excerpt" | "body" | "seoDescription">) => post.seoDescription?.trim() || post.excerpt.trim() || textExcerpt(post.body, 160);
export const postExcerpt = (post: Pick<BlogPost, "excerpt" | "body">) => post.excerpt.trim() || textExcerpt(post.body, 220);

// The blogs (Shopify's "Blog" choice): the ones the posts use, and News, which a new post starts in, as on Shopify.
export function blogNames(posts: ReadonlyArray<Pick<BlogPost, "category">>): string[] {
  return [...new Set([DEFAULT_BLOG, ...posts.map(post => post.category.trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}
