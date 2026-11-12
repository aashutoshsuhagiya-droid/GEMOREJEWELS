import Link from "next/link";
import type { Metadata } from "next";
import { metadataForPath } from "@/lib/seo";
import { CjButton } from "@/components/cj/cj-button";

export function generateMetadata(): Metadata { return metadataForPath("/404", "Lost in the carat?", "Find a place to begin with GEMOIREJEWELSLLP."); }
export default function NotFound() {
  return <main className="not-found"><div className="shell"><p className="brand-headline">A small detour</p><h1>Lost in the carat?</h1><p className="lede">The page you are looking for has moved, but your forever piece is still waiting to be found.</p><CjButton href="/">Back to home</CjButton><form action="/collections/all"><input name="q" type="search" placeholder="Search jewelry and settings" aria-label="Search jewelry" required/><button type="submit">Search</button></form><p className="body-s"><Link href="/collections/engagement">Engagement rings</Link> · <Link href="/collections/wedding">Wedding rings</Link> · <Link href="/collections/fine-jewelry">Fine jewelry</Link></p></div></main>;
}