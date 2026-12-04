import { adminRepository } from "@/lib/admin-repository";
import { isMediaId } from "@/lib/site-images";
import { isVideoId } from "@/lib/site-videos";
import { serveVideo } from "@/lib/video-store";

export const dynamic = "force-dynamic";

// Serves an image or a video the admin uploaded. The id is a hash of the file, so an address never changes what it
// shows and browsers may keep it for good. A video (<24 hex>.mp4) is a file on disk, served by byte range.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (isVideoId(id)) return serveVideo(request, id);
  const media = isMediaId(id) ? adminRepository.getMedia(id) : undefined;
  if (!media) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(media.bytes), {
    headers: {
      "Content-Type": media.mime,
      "Content-Length": String(media.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
