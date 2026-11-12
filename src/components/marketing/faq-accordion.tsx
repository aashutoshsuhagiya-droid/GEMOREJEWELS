import Link from "next/link";
import { adminRepository } from "@/lib/admin-repository";
import { CjAccordion } from "@/components/cj/cj-accordion";
import { CjSection } from "@/components/cj/cj-section";

export function FAQAccordion({ limit = 8 }: { limit?: number }) {
  const faqs = adminRepository.list("faqs").filter(faq => faq.published).sort((a, b) => a.position - b.position).slice(0, limit);
  return <CjSection data-cj-section="faqs" aria-labelledby="home-faq-title"><div className="cj-faq-grid">
    <div className="cj-faq-intro"><h2 className="cj-h2" id="home-faq-title">Your questions, answered</h2><p>From choosing a diamond to caring for it, we are here for every step of your story.</p><Link href="/faq">Explore all FAQs</Link></div>
    <CjAccordion items={faqs.map(faq => ({ id: faq.id, question: faq.question, answer: <p>{faq.answer}</p> }))}/>
  </div></CjSection>;
}