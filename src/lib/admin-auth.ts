import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminPassword, sessionSecret } from "@/lib/auth-config";

export type AdminRole = "Admin" | "Staff";
export type AdminSession = { email: string; name: string; role: AdminRole };
const cookieName = "gemoire_admin_session";

// Null when this deployment has no signing key (src/lib/auth-config.ts): then no session verifies.
function sign(value: string) { const secret = sessionSecret(); return secret ? createHmac("sha256", secret).update(`admin.${value}`).digest("base64url") : null; }
export function encodeSession(session: AdminSession) { const payload = Buffer.from(JSON.stringify(session)).toString("base64url"); const signature = sign(payload); if (!signature) throw new Error("GEMOIRE_SESSION_SECRET is not set."); return `${payload}.${signature}`; }
// Compares digests, so the time taken does not depend on how much of the password was right.
export function adminPasswordMatches(supplied: unknown) {
  const expected = adminPassword();
  if (!expected || typeof supplied !== "string") return false;
  const digest = (value: string) => createHmac("sha256", "gemoire-admin-password").update(value).digest();
  return timingSafeEqual(digest(supplied), digest(expected));
}
export function decodeSession(value?: string): AdminSession | null {
  try {
    if (!value) return null;
    const [payload, supplied] = value.split(".");
    if (!payload || !supplied) return null;
    const expected = sign(payload);
    if (!expected) return null;
    const actualBytes = Buffer.from(supplied); const expectedBytes = Buffer.from(expected);
    if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<AdminSession>;
    if (typeof parsed.email !== "string" || typeof parsed.name !== "string" || (parsed.role !== "Admin" && parsed.role !== "Staff")) return null;
    return parsed as AdminSession;
  } catch { return null; }
}
export async function getAdminSession() { return decodeSession((await cookies()).get(cookieName)?.value); }
export async function requireAdmin() { const session = await getAdminSession(); if (!session) redirect("/login?next=/admin"); return session; }
export const adminSessionCookie = cookieName;
