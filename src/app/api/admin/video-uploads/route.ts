import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { startVideoUpload } from "@/lib/video-store";

export const dynamic = "force-dynamic";

// Starts a video upload: { size } in bytes. Answers { uploadId, partBytes }. The parts follow with
// PUT /api/admin/video-uploads/<uploadId>?offset=<n>, then POST /api/admin/video-uploads/<uploadId>/complete.
export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { size?: unknown } | null;
  const result = await startVideoUpload(body?.size);
  return NextResponse.json(result.body, { status: result.status });
}
