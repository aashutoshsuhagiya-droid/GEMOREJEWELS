// Typing on a closed or open product option dropdown (src/components/commerce/option-select.tsx) moves to
// the row that starts with what was typed, the way a native select does: "1" then "2" finds ring size 12.
//
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

// Keys typed within this long of each other are read as one word.
export const TYPEAHEAD_RESET_MS = 700;

// The row to move to after `typed`, or `from` (the current row) when nothing matches.
export function typeaheadMatch(labels: readonly string[], typed: string, from: number): number {
  const text = typed.toLowerCase();
  if (!text || !labels.length) return from;
  const find = (prefix: string, start: number) => {
    for (let step = 0; step < labels.length; step += 1) {
      const index = (((start + step) % labels.length) + labels.length) % labels.length;
      if (labels[index].toLowerCase().startsWith(prefix)) return index;
    }
    return -1;
  };
  // One key looks past the current row, so pressing it again steps through the rows that start with it.
  // A longer word may still be the current row.
  const exact = find(text, text.length === 1 ? from + 1 : from);
  if (exact >= 0) return exact;
  // The same key held or repeated ("22") with no row spelt that way steps on to the next row for that key.
  if ([...text].every(character => character === text[0])) {
    const next = find(text[0], from + 1);
    if (next >= 0) return next;
  }
  return from;
}
