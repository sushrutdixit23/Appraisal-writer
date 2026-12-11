// Sentinel - which words on a filing's page a finding is about. Used by the evidence view to highlight, on the page itself, the figures the finding quotes.
//
// It is deliberately plain: take the figures out of the finding's title and detail, find the text on the page that holds the same figure as a whole number
// (4,970 does not match 14,970 or 4,9701), and mark those. A finding with no figure in it, or whose figures are not on the page (a different page layout, or the
// wrong file opened), highlights nothing and says so. The view never claims a match it did not find.

/** Figures worth looking for: numbers with a comma or a decimal point, or three or more digits. Years (19xx, 20xx) and bare page numbers are left out. */
export function figuresIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const raw = m[0].replace(/,$/, "");
    const digits = raw.replace(/\D/g, "");
    if (/^(19|20)\d{2}$/.test(raw)) continue;
    if (!(raw.includes(",") || raw.includes(".") || digits.length >= 3)) continue;
    if (!out.includes(raw)) out.push(raw);
  }
  return out.slice(0, 8);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Indexes of the items whose text contains one of the figures as a whole number. */
export function matchItems(items: { str: string }[], figures: string[]): number[] {
  if (figures.length === 0) return [];
  const res = figures.map((f) => new RegExp(`(^|[^\\d,.])${escape(f)}(?![\\d]|[.,]\\d)`));
  const hits: number[] = [];
  items.forEach((it, i) => { if (res.some((re) => re.test(it.str))) hits.push(i); });
  return hits;
}
