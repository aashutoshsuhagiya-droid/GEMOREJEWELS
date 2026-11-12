import { CjIcon, type CjIconName } from "@/components/cj/cj-icon";
import { CjSection } from "@/components/cj/cj-section";

const benefits: Array<{ icon: CjIconName; label: string }> = [
  { icon: "truck", label: "Worldwide express shipping" }, { icon: "ruler", label: "Free resizing" },
  { icon: "shield", label: "Lifetime ring warranty" }, { icon: "pencil", label: "Free customisation" },
];
export function ValueStrip() {
  return <CjSection data-cj-section="trust" aria-label="The GEMOIRE promise"><div className="value-strip">{benefits.map(benefit => <div className="value-item" key={benefit.icon}><span className="value-icon"><CjIcon name={benefit.icon}/></span><span>{benefit.label}</span></div>)}</div></CjSection>;
}