import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { createPost, listPosts } from "@/lib/blog-store";

export const dynamic = "force-dynamic";

// Admin → Blog posts. GET lists every post, newest first, each with its visibility. POST { value } creates one; its
// author is the signed-in admin's name unless one is given. A saved post changes through /api/admin/blog-posts/[id].
// The storefront, the SEO screen and the data export still read GET /api/admin/blog.

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ posts: adminRepository.blogPosts(db => listPosts(db)) });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { value?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send the post's details." }, { status: 400 });
  const outcome = adminRepository.blogPosts(db => createPost(db, body.value, session.name));
  if (outcome.status === 200) return NextResponse.json({ post: outcome.post });
  return NextResponse.json({ error: outcome.error, errors: outcome.errors }, { status: outcome.status });
}
