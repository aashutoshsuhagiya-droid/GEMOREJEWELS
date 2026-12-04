import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { VIDEO_PART_BYTES } from "@/lib/video-info";
import { receiveVideoPart } from "@/lib/video-store";

export const dynamic = "force-dynamic";

// One part of a video upload: the raw bytes, at ?offset=<n>. What the file is comes from its bytes, never from the
// Content-Type header or a file name.
export async function PUT(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { uploadId } = await params;
  if (Number(request.headers.get("content-length")) > VIDEO_PART_BYTES) return NextResponse.json({ error: "That part is too large." }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer().catch(() => new ArrayBuffer(0)));
  const result = await receiveVideoPart(uploadId, new URL(request.url).searchParams.get("offset"), bytes);
  return NextResponse.json(result.body, { status: result.status });
}
