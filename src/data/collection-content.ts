// Long-form copy shown at the bottom of a collection page, under the product list and the page
// numbers: a description ("About Engagement Rings") and a list of frequently asked questions.
// Keyed by collection slug, the last part of /collections/<slug>.
// Rendered by src/components/commerce/collection-content.tsx.
//
// This is the only file to edit when the client supplies copy:
//   heading      Optional. The heading above the description. Leave it out for "About <page title>".
//   description  One string per paragraph. Leave it out and the page shows no description.
//   faqs         Question and answer pairs, shown in this order. Ten to twenty per collection is
//                what the client expects. Leave it out and the page shows no FAQ section.
// A collection that is not listed here shows neither section.
//
// Everything is plain text and is shown exactly as written. There is no HTML, no Markdown and no
// links: a tag or a "[label](url)" would appear on the page as typed (a domain test rejects
// both). Within one collection every question must be different.
//
// The questions are also published as FAQPage structured data (src/lib/seo.ts), so write questions
// about that collection. Do not paste the same question and answer into several collections, and
// do not repeat the general questions on /faq word for word.
//
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

export type CollectionFaq = {
  question: string;
  answer: string;
};

export type CollectionContent = {
  heading?: string;
  description?: string[];
  faqs?: CollectionFaq[];
};

export const collectionContent: Record<string, CollectionContent> = {
  // PLACEHOLDER copy, so the two sections can be reviewed on one page. It only restates what the
  // site already says (src/data/faqs.ts, the ring sizing guide, the product page). Replace all of
  // it with the client's copy for Engagement Rings.
  engagement: {
    description: [
      "Every GEMOIRE engagement ring begins with a lab-grown diamond: a real diamond with the same physical, chemical and optical qualities as a mined one, grown in a controlled setting, then cut and certified independently.",
      "Choose the shape that feels like you, from a classic round or oval to pear, marquise, cushion, radiant, Asscher, princess and emerald cuts, then pair it with platinum or 18ct yellow, white or rose gold. Solitaire, halo, bezel, three-stone, toi et moi and east-west settings are all made to order.",
      "Most rings are crafted in four to six weeks and arrive fully insured, with a lifetime manufacturing warranty. If you would like guidance, book a private showroom appointment and a specialist will help you compare designs in person.",
    ],
    faqs: [
      { question: "Are lab-grown diamond engagement rings made with real diamonds?", answer: "Yes. A lab-grown diamond is a real diamond with the same physical, chemical and optical qualities as a mined diamond. It is grown in a controlled setting, then cut and certified independently." },
      { question: "Do your engagement rings come with a diamond certificate?", answer: "Diamonds one carat and above arrive with IGI certification. Your certificate details are also kept in your secure order record." },
      { question: "How long does an engagement ring take to make?", answer: "Most made-to-order rings are crafted in four to six weeks. Ready-to-ship pieces leave our studio within ten business days." },
      { question: "Can I design my own engagement ring?", answer: "Absolutely. Choose your metal, diamond and setting, or begin a private design consultation for something singular." },
      { question: "Which diamond shape should I choose for an engagement ring?", answer: "Your shape should reflect how you live as much as how you look. Our setting quiz is a calm place to start, and our specialists can refine the details with you." },
      { question: "How do I find the right ring size for an engagement ring?", answer: "If you already own a ring that fits comfortably, measure its inner diameter and compare it with the chart in our ring sizing guide. If your measurement falls between two sizes, we recommend choosing the larger one." },
      { question: "What does the lifetime warranty on an engagement ring cover?", answer: "Our lifetime warranty covers manufacturing defects, and our complimentary care includes a lifetime resizing promise where the design allows." },
      { question: "Do you ship engagement rings worldwide?", answer: "Yes. Every order is fully insured from our studio to your door, with tracking shared as soon as it departs." },
      { question: "Do you offer moissanite engagement rings?", answer: "We offer a select made-to-order moissanite edit for clients who love its bright, lively fire. Speak with our team to compare it with lab-grown diamond." },
      { question: "Can I see engagement rings in person before I order?", answer: "Yes. Private appointments are available in Los Angeles, Houston, San Diego, Austin and San Francisco." },
    ],
  },
};
