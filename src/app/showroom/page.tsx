import { siteImage } from "@/lib/site-image-store";
import { ShowroomClient } from "./showroom-client";

// Rendered per request so a photo changed in Admin → Site images shows at once.
export const dynamic = "force-dynamic";

export default function ShowroomPage() {
  return <ShowroomClient image={siteImage("showroom.main")}/>;
}
