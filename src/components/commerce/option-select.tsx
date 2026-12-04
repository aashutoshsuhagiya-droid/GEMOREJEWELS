"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { TYPEAHEAD_RESET_MS, typeaheadMatch } from "@/lib/option-select";

// The dropdown for one product option: the diamond size and the ring size on the product page
// (src/components/commerce/product-detail.tsx). It is the ARIA "select-only combobox": focus stays on the
// button, the arrow keys move a highlight through the list, and Enter, Space or Tab choose the highlighted row.
//
// With a `placeholder` nothing has to be chosen: the button shows the placeholder, and the list starts
// with it as a row that clears the choice. Without one, `value` is always one of the options.

export type OptionSelectChoice<Value extends string> = { value: Value; label: string };

// The value type comes from `options` alone, so `onChange` receives one of the options and never a plain string.
type Shared<Value extends string> = {
  options: ReadonlyArray<OptionSelectChoice<Value>>;
  // The id of the visible label.
  labelledBy: string;
  // Marks the button as needing a choice, with the id of the message that says so.
  invalid?: boolean;
  describedBy?: string;
};
type WithPlaceholder<Value extends string> = { placeholder: string; value: NoInfer<Value> | undefined; onChange: (value: NoInfer<Value> | undefined) => void };
type AlwaysChosen<Value extends string> = { placeholder?: undefined; value: NoInfer<Value>; onChange: (value: NoInfer<Value>) => void };

// Keep these three in step with .option-select-option and .option-select-list in storefront.css.
const ROW_HEIGHT = 44;
const LIST_MAX_HEIGHT = 288; // six and a half rows, so a longer list shows that it scrolls
const LIST_GAP = 6;

export function OptionSelect<Value extends string>({ options, labelledBy, invalid, describedBy, placeholder, value, onChange }: Shared<Value> & (WithPlaceholder<Value> | AlwaysChosen<Value>)) {
  const rows: Array<{ value: Value | undefined; label: string }> = placeholder === undefined ? [...options] : [{ value: undefined, label: placeholder }, ...options];
  const selected = Math.max(0, rows.findIndex(row => row.value === value));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  // Where the list hangs: under the button, or above it when there is more room there.
  const [placement, setPlacement] = useState<{ up: boolean; maxHeight: number }>({ up: false, maxHeight: LIST_MAX_HEIGHT });
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // Set when the highlight moved by keyboard or the list just opened. A row the mouse is over is already in view.
  const revealActive = useRef(false);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();
  const rowId = (index: number) => `${id}-row-${index}`;

  function show(index: number) {
    const box = button.current?.getBoundingClientRect();
    if (box) {
      // The sticky header covers the top of the page, so the room above the button ends at its lower edge.
      const header = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
      const below = window.innerHeight - box.bottom - 2 * LIST_GAP;
      const above = box.top - Math.max(0, header) - 2 * LIST_GAP;
      const wanted = Math.min(LIST_MAX_HEIGHT, rows.length * ROW_HEIGHT + 2);
      const up = below < wanted && above > below;
      setPlacement({ up, maxHeight: Math.max(3 * ROW_HEIGHT, Math.min(LIST_MAX_HEIGHT, up ? above : below)) });
    }
    revealActive.current = true;
    setActive(index);
    setOpen(true);
  }

  function move(index: number) {
    revealActive.current = true;
    setActive(Math.max(0, Math.min(rows.length - 1, index)));
  }

  function choose(index: number) {
    setOpen(false);
    const next = rows[index]?.value;
    if (next !== value) (onChange as (value: Value | undefined) => void)(next);
  }

  function typeahead(key: string, from: number) {
    const now = Date.now();
    const text = now - typed.current.at > TYPEAHEAD_RESET_MS ? key : typed.current.text + key;
    typed.current = { text, at: now };
    return typeaheadMatch(rows.map(row => row.label), text, from);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.ctrlKey || event.metaKey) return;
    const { key } = event;
    const printable = key.length === 1 && key !== " ";
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") show(selected);
      else if (key === "Home") show(0);
      else if (key === "End") show(rows.length - 1);
      else if (printable && !event.altKey) show(typeahead(key, selected));
      else return;
      event.preventDefault();
      return;
    }
    // Tab chooses the highlighted row and then moves on, as it does in a native select.
    if (key === "Tab") { choose(active); return; }
    if (key === "Escape") setOpen(false);
    else if (key === "Enter" || key === " " || (key === "ArrowUp" && event.altKey)) choose(active);
    else if (key === "ArrowDown") move(active + 1);
    else if (key === "ArrowUp") move(active - 1);
    else if (key === "PageDown") move(active + 6);
    else if (key === "PageUp") move(active - 6);
    else if (key === "Home") move(0);
    else if (key === "End") move(rows.length - 1);
    else if (printable && !event.altKey) move(typeahead(key, active));
    else return;
    event.preventDefault();
  }

  // A press anywhere else closes the list. Touch browsers do not always blur a button on a tap elsewhere.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Scroll the list itself: scrollIntoView would also scroll the page.
  useLayoutEffect(() => {
    if (!open || !revealActive.current) return;
    revealActive.current = false;
    const box = list.current;
    const row = box?.children[active] as HTMLElement | undefined;
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [open, active]);

  const listStyle: CSSProperties = { maxHeight: placement.maxHeight };

  return <div className="option-select" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button
      type="button"
      ref={button}
      className="option-select-trigger"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={`${id}-list`}
      aria-labelledby={labelledBy}
      aria-activedescendant={open ? rowId(active) : undefined}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      onClick={() => { if (open) setOpen(false); else show(selected); }}
      onKeyDown={onKeyDown}
      // A button clicks on the Space key coming up, which would close the list Space has just opened.
      onKeyUp={event => { if (event.key === " ") event.preventDefault(); }}
    >
      <span className={`option-select-value${rows[selected].value === undefined ? " placeholder" : ""}`}>{rows[selected].label}</span>
      <svg className="option-select-chevron" aria-hidden="true" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 4.25 6 8.25l4-4"/></svg>
    </button>
    {/* Pressing a row must not take focus from the button, or the list would close before the click lands. */}
    <ul className={`option-select-list${placement.up ? " up" : ""}`} id={`${id}-list`} ref={list} role="listbox" aria-labelledby={labelledBy} tabIndex={-1} hidden={!open} style={listStyle} onMouseDown={event => event.preventDefault()}>
      {rows.map((row, index) => <li
        key={row.value ?? ""}
        id={rowId(index)}
        role="option"
        aria-selected={index === selected}
        className={`option-select-option${index === active ? " active" : ""}${row.value === undefined ? " placeholder" : ""}`}
        onPointerMove={() => { if (index !== active) setActive(index); }}
        onClick={() => { choose(index); button.current?.focus(); }}
      >
        <span>{row.label}</span>
        {index === selected && row.value !== undefined ? <svg className="option-select-check" aria-hidden="true" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m2 6.5 2.75 2.75L10 3.5"/></svg> : null}
      </li>)}
    </ul>
  </div>;
}
