import Link from "next/link";
import type { Metadata } from "next";
import { adminRepository } from "@/lib/admin-repository";
import { CjAccordion } from "@/components/cj/cj-accordion";
import { jsonLdForPath, metadataForPath, serializeJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata { return metadataForPath("/faq", "Diamond FAQs", "Clear answers for every considered diamond decision."); }

export default function FAQPage() {
  const faqs = adminRepository.list("faqs").filter(faq => faq.published).sort((a, b) => a.position - b.position);
  const structuredData = jsonLdForPath("/faq");
  return <main className="shell faq-page"><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / Frequently asked questions</nav><div className="section-heading center"><p className="brand-headline">A little clarity</p><h1>Your questions, answered</h1><p className="lede">Everything you need to know before you choose a diamond, visit a showroom or begin your own design.</p><p className="body-s">{faqs.length} frequently asked questions</p></div><CjAccordion items={faqs.map(faq => ({ id: faq.id, question: faq.question, answer: <p>{faq.answer}</p> }))}/><p className="faq-contact">Still wondering? <Link href="/showroom">Speak with a GEMOIRE specialist.</Link></p>{structuredData ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}/> : null}</main>;
}