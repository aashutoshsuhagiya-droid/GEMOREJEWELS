import Link from "next/link";
import type { Metadata } from "next";
import { adminRepository } from "@/lib/admin-repository";
import { metadataForPath } from "@/lib/seo";
import { StorefrontStructuredData } from "@/components/seo/storefront-structured-data";
import { CjImage } from "@/components/cj/cj-image";
import { CjSection } from "@/components/cj/cj-section";
import { CjIcon } from "@/components/cj/cj-icon";

export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata { return metadataForPath("/blog", "The GEMOIRE journal", "Stories, diamond guidance and notes from the GEMOIRE atelier."); }
export default function BlogPage() {
  const posts = adminRepository.list("blog").filter(post => post.status === "published").sort((a, b) => b.publishDate.localeCompare(a.publishDate));
  return <main><section className="page-top"><div className="shell"><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / Journal</nav><p className="brand-headline">The GEMOIRE journal</p><h1>Considered notes for meaningful beginnings</h1><p className="lede">Stories from the atelier, clear diamond guidance and the details that make a piece yours.</p></div></section><CjSection>{posts.length ? <div className="journal-grid">{posts.map(post => <article key={post.id}><Link href={`/blog/${post.slug}`} className="journal-image"><CjImage src={post.cover} alt={post.title} sizes="(max-width: 719px) 100vw, (max-width: 1023px) 50vw, 33vw"/></Link><div className="journal-copy"><p className="brand-headline">{post.category}</p><h2>{post.title}</h2><p className="body-m text-cullen-muted">{post.excerpt}</p><Link href={`/blog/${post.slug}`}>Read the story <CjIcon name="arrow" size={18}/></Link></div></article>)}</div> : <div className="empty-state"><h2>No stories yet</h2><p>New notes from the atelier will appear here soon.</p></div>}</CjSection><StorefrontStructuredData pathname="/blog"/></main>;
}