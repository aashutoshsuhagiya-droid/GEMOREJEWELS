import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { isInventoryEvent } from "@/lib/inventory";

export const dynamic = "force-dynamic";

const PAGE_SIZES = [10, 25, 50];

// The inventory history, newest first, a page at a time: ?productId=&metal=&event=&from=&to=&page=&pageSize=.
// from and to are moments in time (the screen sends the start and the end of a day in the browser's time zone).
// ?all=1 returns every entry the filters leave, for the CSV export. There is only GET: an entry is written with the
// stock change it records and is never edited or deleted.
export async function GET(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const moment = (name: string) => {
    const value = query.get(name);
    if (!value) return undefined;
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : new Date(time).toISOString();
  };
  const from = moment("from");
  const to = moment("to");
  if (from === null || to === null) return NextResponse.json({ error: "The dates could not be read." }, { status: 400 });
  const event = query.get("event");
  if (event && !isInventoryEvent(event)) return NextResponse.json({ error: "That is not one of the things the history records." }, { status: 400 });
  const filter = { productId: query.get("productId") || undefined, metal: query.get("metal") || undefined, event: event && isInventoryEvent(event) ? event : undefined, from, to };

  if (query.get("all") === "1") return NextResponse.json(adminRepository.listInventoryHistory(filter));

  const pageSize = PAGE_SIZES.includes(Number(query.get("pageSize"))) ? Number(query.get("pageSize")) : 50;
  const page = Math.max(1, Math.floor(Number(query.get("page")) || 1));
  return NextResponse.json({ ...adminRepository.listInventoryHistory(filter, { limit: pageSize, offset: (page - 1) * pageSize }), page, pageSize });
}
