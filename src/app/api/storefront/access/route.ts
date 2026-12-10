import { NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";
import { encodePrivateStorefrontAccess, privateStorefrontAccessCookie } from "@/lib/private-storefront-access";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { password?: string };
  const settings = adminRepository.getSettings();
  if (!settings.preferences.privateMode) return NextResponse.json({ ok: true });
  if (!settings.storefrontPassword || body.password !== settings.storefrontPassword) return NextResponse.json({ error: "That password is not correct." }, { status: 401 });
  const value = encodePrivateStorefrontAccess(settings.storefrontPassword);
  if (!value) return NextResponse.json({ error: "Private store access is not configured." }, { status: 503 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(privateStorefrontAccessCookie, value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
