import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { finishVideoUpload } from "@/lib/video-store";

export const dynamic = "force-dynamic";

// Finishes a video upload: checks the whole file (an MP4 with H.264, within the limits), stores it under its hash and
// answers { src, width, height, duration, size }.
export async function POST(_request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { uploadId } = await params;
  const result = await finishVideoUpload(uploadId);
  return NextResponse.json(result.body, { status: result.status });
}
