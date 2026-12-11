// URL handles: the last part of /products/<handle>, /collections/<handle> and /blog/<handle>.
// As in Shopify, a hyphen stays where it is typed, even at the end, so words can be joined while typing.
// The handle is tidied when the field is left and again when it is saved.

const MARKS = /[\u0300-\u036f]/g;

export const HANDLE_MAX = 255;

/** What a handle field shows while typing: lower case, accents dropped, and any other character a handle can't hold becomes a hyphen. */
export function handleWhileTyping(text: string): string {
  return text.normalize("NFKD").replace(MARKS, "").toLowerCase().replace(/[^a-z0-9-]/g, "-");
}

/** The handle that is saved: each run of other characters and hyphens becomes one hyphen, with none at either end. */
export function tidyHandle(text: string, max = HANDLE_MAX): string {
  return text.normalize("NFKD").replace(MARKS, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "");
}

export const isHandle = (text: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text);

type HandleInput = { value: string; selectionStart: number | null; setSelectionRange(start: number, end: number): void };

/** onChange for a handle field. Puts the typed handle in the field and keeps the caret where it was, so typing in the middle doesn't jump to the end. */
export function typedHandle(input: HandleInput): string {
  const next = handleWhileTyping(input.value);
  if (next !== input.value) {
    const caret = Math.min(input.selectionStart ?? next.length, next.length);
    input.value = next;
    input.setSelectionRange(caret, caret);
  }
  return next;
}
