// The store's FAQ list, in the order shown. Admin → FAQs starts from it (seed and replaceSeedFaqsOnce in
// src/lib/admin-repository.ts), and the homepage "Your questions, answered" section and /faq show what is published
// there. After that the owner edits the FAQs in the admin; a later change to this file only reaches a new database.
// Answers are plain text: they also go into the /faq page's FAQPage structured data for search engines.
export const faqs = [
  {
    id: "faq-lab-grown-real",
    question: "Are lab-grown diamonds real diamonds?",
    answer: "Yes. Lab-grown diamonds are real diamonds with the same chemical, physical and optical properties as mined diamonds. The main difference is how they are made."
  },
  {
    id: "faq-lab-grown-vs-natural",
    question: "What is the difference between lab-grown and natural diamonds?",
    answer: "The main difference is their origin. Natural diamonds form deep within the Earth, while lab-grown diamonds are created in controlled laboratory environments."
  },
  {
    id: "faq-lab-grown-look",
    question: "Do lab-grown diamonds look like natural diamonds?",
    answer: "Yes. Both have the same brilliance, sparkle and physical properties. Their origin can be identified through specialized testing and grading reports."
  },
  {
    id: "faq-engagement-rings",
    question: "Are lab-grown diamonds a good choice for engagement rings?",
    answer: "Absolutely. They offer the beauty and durability of diamonds, with more flexibility in choosing the carat size and quality within your budget."
  },
  {
    id: "faq-customize",
    question: "Can I customize my jewelry at Gemoire?",
    answer: "Yes. Selected designs offer options for diamond size, metal type, metal color and other details. Available options may vary by product."
  },
  {
    id: "faq-metals",
    question: "What metals are available at Gemoire?",
    answer: "Depending on the design, you can choose from 10K, 14K and 18K gold, Silver (925), and Platinum (950). Available metal colors and options are listed on each product page."
  },
  {
    id: "faq-certificate",
    question: "Will my jewelry come with a certificate?",
    answer: "Yes. Gemoire includes an Authentic Jewelry Certificate with its jewelry. Independent diamond grading reports, where available, may vary by product."
  },
  {
    id: "faq-delivery-time",
    question: "How long will it take to receive my order?",
    answer: "Delivery time depends on the product and whether it is ready to ship or made to order. Please check the estimated delivery details on the product page or contact our team before ordering."
  },
  {
    id: "faq-care",
    question: "How should I care for my diamond jewelry?",
    answer: "Clean your jewelry gently with mild soap, warm water and a soft brush. Avoid harsh chemicals and store each piece separately when not in use."
  },
  {
    id: "faq-returns",
    question: "Can I return or exchange my jewelry?",
    answer: "Return and exchange eligibility depends on the product and its condition. Please check our Returns & Exchanges policy for complete details before placing your order."
  }
] as const;

// The FAQs every database was seeded with before 2026-12-15, as ids faq-1 to faq-8 in this order. replaceSeedFaqsOnce
// removes the ones still exactly like this, so a FAQ the owner edited or added stays.
const placeholderAnswer = "Our client care team will guide you through every detail with clear, considered advice.";
export const previousSeedFaqs = [
  { question: "How long will my ring take to craft?", answer: "Most made-to-order rings are crafted in four to six weeks. Ready-to-ship pieces leave our studio within ten business days." },
  { question: "Do you ship worldwide?", answer: placeholderAnswer },
  { question: "What is a lab-grown diamond?", answer: placeholderAnswer },
  { question: "Which diamond shape is right for me?", answer: placeholderAnswer },
  { question: "Is there a lifetime warranty?", answer: placeholderAnswer },
  { question: "Do you offer moissanite?", answer: placeholderAnswer },
  { question: "Where are your showrooms?", answer: placeholderAnswer },
  { question: "Will my diamond come with certification?", answer: placeholderAnswer }
] as const;
