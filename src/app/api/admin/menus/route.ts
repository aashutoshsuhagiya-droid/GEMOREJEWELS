import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { createMenu, listMenus, menuPlacement } from "@/lib/menu-store";

export const dynamic = "force-dynamic";

// Admin → Menus. GET lists every menu by name, each with the places it shows in, and the placement (the data export
// reads it too). POST { value, place? } creates one; place is "header", "footer" or "none". A saved menu changes
// through /api/admin/menus/[id]. The rules are in src/lib/menus.ts.

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(adminRepository.menus(db => ({ menus: listMenus(db), placement: menuPlacement(db) })));
}

export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { value?: unknown; place?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send the menu's details." }, { status: 400 });
  const outcome = adminRepository.menus(db => createMenu(db, body.value, body.place));
  if (outcome.status === 200) return NextResponse.json({ menu: outcome.menu });
  return NextResponse.json({ error: outcome.error, errors: outcome.errors }, { status: outcome.status });
}
