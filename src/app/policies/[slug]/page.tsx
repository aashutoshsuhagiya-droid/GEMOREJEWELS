import Link from "next/link";
import { notFound } from "next/navigation";
import { metadataForPath } from "@/lib/seo";

const policies = {
  terms: { title: "Terms & conditions", sections: [
    ["Your order", "Review your selected jewelry, metal, carat weight, delivery information and order total before submitting. Product availability and the final quote are confirmed during checkout. Your order confirmation records whether payment has been received or is awaiting confirmation."],
    ["Custom designs & delivery", "Crafting and delivery timings depend on the design and availability. A specialist will confirm the details for your piece. Contact us before ordering if you have a particular date in mind."],
    ["Care, returns & warranty", "Contact our client care team for the return, resizing and warranty terms that apply to your particular design. Keep your order reference and certification details with your purchase records."],
    ["Client care", "For questions about an order, appointment or these terms, write to hello@gemoirejewels.com."],
  ] },
  privacy: { title: "Privacy", sections: [
    ["The details you share", "When you place an order or request an appointment, you provide contact and delivery details so we can help with your purchase or visit. Joining our newsletter shares your email address and your consent to receive news and offers."],
    ["Your browser & account", "Cookies support secure sessions and access to order records associated with your browser. Your account page shows the orders available to your session."],
    ["Keeping in touch", "Contact hello@gemoirejewels.com to ask about your information, correct your details or stop receiving marketing messages."],
    ["Links to other services", "Social links open services that have their own privacy policies. Review those policies before sharing information with them."],
  ] },
};
type PolicyKey = keyof typeof policies;
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; return metadataForPath(`/policies/${slug}`, policies[slug as PolicyKey]?.title || "Client care", "GEMOIREJEWELSLLP client care information."); }
export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!Object.hasOwn(policies, slug)) notFound();
  const policy = policies[slug as PolicyKey];
  return <main className="shell faq-page"><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / {policy.title}</nav><h1>{policy.title}</h1><div className="journal-body">{policy.sections.map(([title, body]) => <section key={title}><h2 className="cj-h3">{title}</h2><p>{body}</p></section>)}</div></main>;
}
