import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { getPost, listPosts, type BlogRow } from "@/lib/blog-store";
import { blogNames, readTags } from "@/lib/blog-posts";
import { SITE_ORIGIN } from "@/shared/site-config";

// What the Blog posts screens are handed by their server pages.

export type BlogEditorData = {
  post: BlogRow | null;
  blogs: string[];          // Shopify's "Blog": the blogs the posts use
  tags: string[];           // every tag a post uses, for suggestions
  takenHandles: string[];
  defaultAuthor: string;    // the signed-in admin's name
  siteHost: string;         // for the search listing preview
};

function editorData(post: BlogRow | null, defaultAuthor: string): BlogEditorData {
  return adminRepository.blogPosts(db => {
    const posts = listPosts(db);
    let siteHost = "gemoirejewels.com";
    try { const host = new URL(SITE_ORIGIN).hostname; if (!host.endsWith(".example")) siteHost = host; } catch { /* keep the default */ }
    return {
      post,
      blogs: blogNames(posts),
      tags: readTags(posts.flatMap(entry => entry.tags ?? [])).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })),
      takenHandles: posts.filter(entry => entry.id !== post?.id).map(entry => entry.slug),
      defaultAuthor,
      siteHost,
    };
  });
}

export const newBlogEditorData = (defaultAuthor: string) => editorData(null, defaultAuthor);
export function blogEditorData(id: string, defaultAuthor: string): BlogEditorData | undefined {
  const post = adminRepository.blogPosts(db => getPost(db, id));
  return post ? editorData(post, defaultAuthor) : undefined;
}
export const blogListRows = () => adminRepository.blogPosts(db => listPosts(db));
