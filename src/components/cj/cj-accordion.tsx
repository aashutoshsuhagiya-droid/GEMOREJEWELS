"use client";

import { useId, useState, type ReactNode } from "react";

export type CjAccordionItem = { id: string; question: string; answer: ReactNode };

export function CjAccordion({ items, defaultOpen, className = "" }: { items: CjAccordionItem[]; defaultOpen?: string; className?: string }) {
  const [open, setOpen] = useState<string | undefined>(defaultOpen);
  const prefix = useId();
  return <div className={`cj-accordion ${className}`}>{items.map(item => {
    const expanded = open === item.id;
    const panelId = `${prefix}-${item.id}`;
    return <div className={`cj-accordion-row${expanded ? " is-open" : ""}`} key={item.id}>
      <h3><button className="cj-accordion-trigger" type="button" id={`${panelId}-trigger`} aria-expanded={expanded} aria-controls={panelId} onClick={() => setOpen(expanded ? undefined : item.id)}>
        <span>{item.question}</span><svg className="cj-accordion-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 12h16"/><path className="cj-accordion-plus" d="M12 4v16"/></svg>
      </button></h3>
      <div className="cj-accordion-panel" id={panelId} role="region" aria-labelledby={`${panelId}-trigger`} aria-hidden={!expanded} inert={!expanded}><div><div className="cj-accordion-answer">{item.answer}</div></div></div>
    </div>;
  })}</div>;
}
