import Link from "next/link";
import { adminRepository } from "@/lib/admin-repository";
import { Logo } from "./logo";
import { CjIcon } from "@/components/cj/cj-icon";
import { CjPaymentIcons } from "@/components/cj/cj-payment-icons";

const groups = [
  { title: "Quick Links", links: [["Engagement rings", "/collections/engagement"], ["Wedding rings", "/collections/wedding"], ["Fine jewelry", "/collections/fine-jewelry"], ["Ready-to-Ship", "/collections/ready-to-ship"], ["Custom design", "/custom-design"], ["Gifts", "/gifts"]] },
  { title: "About Us", links: [["Our promise", "/our-promise"], ["The GEMOIRE difference", "/our-difference"], ["Our makers", "/our-makers"], ["The journal", "/blog"], ["Find your setting", "/custom-design#find-your-setting"]] },
  { title: "Client Care", links: [["Shipping & returns", "/faq"], ["Lifetime warranty", "/our-difference"], ["Ring sizing", "/faq"], ["Frequently asked questions", "/faq"], ["Your account", "/account"], ["Book an appointment", "/showroom"]] },
];

export function Footer() {
  const settings = adminRepository.getSettings();
  const instagram = `https://www.instagram.com/${encodeURIComponent((settings.instagramHandle || "@GEMOIREJEWELSLLP").replace(/^@/, ""))}/`;
  return <footer className="footer"><div className="shell">
    <div className="footer-brand"><Logo/><div className="socials"><a href={instagram} target="_blank" rel="noopener noreferrer" aria-label="GEMOIRE on Instagram (opens in a new tab)"><CjIcon name="instagram" size={18}/></a><a href="mailto:hello@gemoirejewels.com" aria-label="Email GEMOIRE"><CjIcon name="mail" size={18}/></a></div></div>
    <div className="footer-grid">
      {groups.map(group => <div key={group.title}><h2>{group.title}</h2><nav className="footer-links" aria-label={group.title}>{group.links.map(([label, href]) => <Link href={href} key={label}>{label}</Link>)}</nav></div>)}
      <div><h2>Contact Us</h2><div className="footer-links"><a href="mailto:hello@gemoirejewels.com">hello@gemoirejewels.com</a><span>Private consultations by appointment</span><Link href="/showroom">Speak with a jewelry specialist</Link></div><div className="footer-service-areas"><h3>Service Areas</h3><nav className="footer-links" aria-label="Showroom cities">{settings.cities.map(city => <Link href={`/showroom?${new URLSearchParams({ city })}`} key={city}>{city}</Link>)}</nav></div></div>
    </div>
    <div className="footer-payments"><CjPaymentIcons/><p>All payments are 256-bit SSL secure and encrypted.</p></div>
    <div className="footer-bottom"><span>© 2026 GEMOIREJEWELSLLP</span><nav aria-label="Legal"><Link href="/policies/terms">T&amp;C</Link><Link href="/policies/privacy">Privacy</Link></nav><span>AUD / USD</span></div>
  </div></footer>;
}