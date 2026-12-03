// The key that signs the admin and order-access cookies, and the admin sign-in password.
//
// The demo key and the demo password are written in this repository, so they only work where the
// site is not public: `next dev` and a local `next start`. On Vercel (VERCEL=1, production and
// preview deployments alike) the site uses its own values from the environment:
//   GEMOIRE_SESSION_SECRET  at least 32 random characters; signs the admin and order-access cookies
//   GEMOIRE_ADMIN_PASSWORD  the password for signing in to /admin
// If either is missing there, admin sign-in is refused and no cookie verifies: a missing setting
// locks the admin instead of opening it.
//
// No runtime imports: tests/domain.test.mjs imports this file directly.

type Env = Record<string, string | undefined>;

const DEMO_SESSION_SECRET = "gemoire-local-demo-session-secret";
const DEMO_ADMIN_PASSWORD = "demo123";
export const MIN_SESSION_SECRET_LENGTH = 32;

const isDeployed = (env: Env) => env.VERCEL === "1";

// The cookie signing key, or null when this deployment has none it may use.
export function sessionSecret(env: Env = process.env): string | null {
  const configured = env.GEMOIRE_SESSION_SECRET?.trim();
  if (isDeployed(env)) return configured && configured.length >= MIN_SESSION_SECRET_LENGTH ? configured : null;
  return configured || DEMO_SESSION_SECRET;
}

// The admin password, or null when this deployment has none it may use.
export function adminPassword(env: Env = process.env): string | null {
  const configured = env.GEMOIRE_ADMIN_PASSWORD;
  if (configured) return configured;
  return isDeployed(env) ? null : DEMO_ADMIN_PASSWORD;
}

// True where the demo password is the one in use, so the sign-in error may name it.
export const usesDemoPassword = (env: Env = process.env) => !isDeployed(env) && !env.GEMOIRE_ADMIN_PASSWORD;
