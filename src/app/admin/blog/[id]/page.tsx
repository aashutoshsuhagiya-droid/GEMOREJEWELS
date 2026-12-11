import { notFound } from "next/navigation";
import { BlogPostEditor } from "@/components/admin/blog/blog-post-editor";
import { getAdminSession } from "@/lib/admin-auth";
import { blogEditorData } from "@/lib/blog-admin";

export const dynamic = "force-dynamic";

// /admin/blog/<id>: a saved post.
export default async function BlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getAdminSession();
  const data = blogEditorData(id, session?.name ?? "GEMOIRE");
  if (!data) notFound();
  // The key makes a fresh editor when the browser moves from one post to another.
  return <BlogPostEditor key={id} data={data}/>;
}
