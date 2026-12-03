import { NextResponse } from "next/server";
import { adminPasswordMatches, adminSessionCookie, encodeSession } from "@/lib/admin-auth";
import { adminPassword, sessionSecret, usesDemoPassword } from "@/lib/auth-config";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { email?: string; password?: string; role?: "Admin" | "Staff" };
  // On Vercel the demo key and password are refused (src/lib/auth-config.ts), so sign-in stays off until both are set.
  if (!sessionSecret() || !adminPassword()) return NextResponse.json({ error: "Admin sign-in is not set up on this server yet. Set GEMOIRE_SESSION_SECRET and GEMOIRE_ADMIN_PASSWORD." }, { status: 503 });
  if (!body.email || !adminPasswordMatches(body.password)) return NextResponse.json({ error: usesDemoPassword() ? "Use any email and the demo password demo123." : "That email and password do not match." }, { status: 401 });
  const name = body.email.split("@")[0].replace(/[._-]/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
  const response = NextResponse.json({ session: { email: body.email, name, role: body.role ?? "Admin" } });
  response.cookies.set(adminSessionCookie, encodeSession({ email: body.email, name, role: body.role ?? "Admin" }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
  return response;
}
