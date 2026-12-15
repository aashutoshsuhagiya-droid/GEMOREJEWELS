import Image from "next/image";
import Link from "next/link";
import { Reveal } from "./reveal";
import { siteImage } from "@/lib/site-image-store";
import { imageNeedsUnoptimized } from "@/lib/site-images";

export function Hero() {
  const image = siteImage("home.hero");
  return <section className="hero campaign-hero">{image.src ? <Image className="campaign-hero-image" src={image.src} alt={image.alt} fill sizes="100vw" priority unoptimized={imageNeedsUnoptimized(image.src)}/> : null}<div className="campaign-hero-shade"/><div className="shell campaign-hero-inner"><div className="campaign-hero-copy"><Reveal><p className="eyebrow eyebrow-light">The forever edit</p></Reveal><Reveal delay={.08}><h1>Fine Jewelry,<br/>Made to Be Yours.</h1></Reveal><Reveal delay={.16}><p>Discover beautifully crafted lab-grown diamond jewelry, designed for life’s special moments and everything in between.</p></Reveal><Reveal delay={.24}><div className="hero-actions"><Link href="/collections/fine-jewelry" className="button button-white">Shop all jewelry</Link></div></Reveal><Reveal delay={.32}><div className="campaign-hero-benefits"><span>IGI-certified diamonds</span><span>Complimentary lifetime care</span><span>Worldwide delivery</span></div></Reveal></div></div><div className="hero-scroll-indicator" aria-hidden="true"><span>Scroll</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 10l5 5 5-5"/></svg></div></section>;
}
