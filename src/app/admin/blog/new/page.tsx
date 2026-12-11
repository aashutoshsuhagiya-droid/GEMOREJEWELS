import { BlogPostEditor } from "@/components/admin/blog/blog-post-editor";
import { getAdminSession } from "@/lib/admin-auth";
import { newBlogEditorData } from "@/lib/blog-admin";

export const dynamic = "force-dynamic";

// Admin → Blog posts → Add blog post. The author starts as the signed-in admin's name.
export default async function NewBlogPostPage() {
  const session = await getAdminSession();
  return <BlogPostEditor key="new" data={newBlogEditorData(session?.name ?? "GEMOIRE")}/>;
}
