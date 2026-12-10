import { BlogPostsList } from "@/components/admin/blog/blog-posts-list";
import { blogListRows } from "@/lib/blog-admin";

export const dynamic = "force-dynamic";

// Admin → Blog posts: every post with its visibility (src/lib/blog-posts.ts).
export default function AdminBlogPage() {
  return <BlogPostsList rows={blogListRows()}/>;
}
