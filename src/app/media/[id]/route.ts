import { adminRepository } from "@/lib/admin-repository";
import { isMediaId } from "@/lib/site-images";

export const dynamic = "force-dynamic";

// Serves an image the admin uploaded. The id is a hash of the file, so an address never changes what it shows and
// browsers may keep it for good.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
