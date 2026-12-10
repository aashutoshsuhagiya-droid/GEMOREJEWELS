import path from "node:path";
import type { NextConfig } from "next";

// The address search engines are told the site lives at: canonical links, the sitemap, robots.txt and the links
// people share (src/shared/site-config.ts). NEXT_PUBLIC_SITE_URL wins when it is set. Without it, a build on Vercel
// uses the project's production domain, which Vercel provides by itself: the custom domain once one is connected,
// otherwise the .vercel.app address. Only a build on this computer is left with the placeholder in site-config.ts.
const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim() || (vercelDomain ? `https://${vercelDomain}` : "");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SITE_URL: siteOrigin },
  // Keep production verification from overwriting a running development server.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  outputFileTracingRoot: path.resolve(__dirname),
  serverExternalPackages: ["better-sqlite3"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "cdn.builder.io" },
    ]
  }
};

export default nextConfig;
