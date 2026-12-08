import type { CollectionContent as Content } from "@/data/collection-content";
import { richTextBlocks } from "@/lib/safe-rich-text";

// The description and the FAQ list at the bottom of a collection page. A server component: both
// sections are in the HTML the server sends and need no JavaScript. The FAQ rows are native
// <details>, like the site's other accordions.
//
// `about` is the Description written in Admin → Collections: limited rich text (bold, italic, links
// and headings), made safe before it is shown. When a collection has one, it replaces the paragraphs
// from src/data/collection-content.ts, and an empty one shows no section. The FAQs always come from that file.
export function CollectionContent({ title, content, about }: { title: string; content: Content | undefined; about?: string }) {
  const description = about === undefined ? content?.description ?? [] : [];
  const blocks = about === undefined ? [] : richTextBlocks(about);
  const faqs = content?.faqs ?? [];
  return <>
    {(description.length > 0 || blocks.length > 0) && <section className="collection-about" aria-labelledby="collection-about-heading">
      <div className="shell">
        <h2 id="collection-about-heading">{content?.heading ?? `About ${title}`}</h2>
        <div className="collection-about-copy">
          {description.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          {blocks.map((block, index) => block.kind === "heading" ? <h3 key={index} dangerouslySetInnerHTML={{ __html: block.html }}/> : <p key={index} dangerouslySetInnerHTML={{ __html: block.html }}/>)}
        </div>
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
