import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { MISSING_POST, deletePost, getPost, updatePost } from "@/lib/blog-store";

export const dynamic = "force-dynamic";

// One blog post. GET reads it with its visibility.
// POST { action, seenEditedAt?, value?, redirect? } with action one of:
//   save    { value, seenEditedAt, redirect }   change it; redirect: leave the old address pointing at a new handle
//   delete                                      delete it
// seenEditedAt is the editedAt the page was opened with (null for a post saved before posts had one). When it is out
// of date the answer is 409 with the stored post, and nothing changes. Required for save, optional for delete.

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const post = adminRepository.blogPosts(db => getPost(db, id));
  if (!post) return NextResponse.json({ error: MISSING_POST }, { status: 404 });
  return NextResponse.json({ post });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the post." }, { status: 400 });
  try {
    const outcome = adminRepository.blogPosts(db => body.action === "save"
      ? updatePost(db, id, body.value, body.seenEditedAt, body.redirect === true, session.name)
      : body.action === "delete" ? deletePost(db, id, body.seenEditedAt) : null);
    if (!outcome) return NextResponse.json({ error: "Choose save or delete." }, { status: 400 });
    if (outcome.status === 200) return NextResponse.json(outcome);
    return NextResponse.json({ error: outcome.error, errors: outcome.errors, post: outcome.post }, { status: outcome.status });
  } catch (error) {
    // A redirect for a changed handle that can't be made (it would loop, say) stops the whole save.
    return NextResponse.json({ error: error instanceof Error ? error.message : "The post could not be saved." }, { status: 400 });
  }
}
