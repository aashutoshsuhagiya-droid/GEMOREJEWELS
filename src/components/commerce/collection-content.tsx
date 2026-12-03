import type { CollectionContent as Content } from "@/data/collection-content";

// The description and the FAQ list at the bottom of a collection page. A server component: both
// sections are in the HTML the server sends and need no JavaScript. The FAQ rows are native
// <details>, like the site's other accordions.
export function CollectionContent({ title, content }: { title: string; content: Content | undefined }) {
  const description = content?.description ?? [];
  const faqs = content?.faqs ?? [];
  return <>
    {description.length > 0 && <section className="collection-about" aria-labelledby="collection-about-heading">
      <div className="shell">
        <h2 id="collection-about-heading">{content?.heading ?? `About ${title}`}</h2>
        <div className="collection-about-copy">{description.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
      </div>
    </section>}
    {faqs.length > 0 && <section className="collection-faq" aria-labelledby="collection-faq-heading">
      <div className="shell">
        <h2 id="collection-faq-heading">Frequently Asked Questions</h2>
        <div className="faq-list">{faqs.map((faq, index) => <details className="faq-row" key={index}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}</div>
      </div>
    </section>}
  </>;
}
