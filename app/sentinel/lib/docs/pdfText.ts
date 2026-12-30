// Sentinel - small helpers for readers that work on a PDF's page text: one string with page numbers kept, Indian amounts,
// and the block of text that belongs to one numbered clause or table of a statutory form.

export type PagedText = { text: string; pageAt: (index: number) => number };

export function joinPages(pages: { num: number; text: string }[]): PagedText {
  const starts: { at: number; num: number }[] = [];
  let at = 0;
  const parts: string[] = [];
  for (const p of pages) {
    starts.push({ at, num: p.num });
    parts.push(p.text);
    at += p.text.length + 1;
  }
  const text = parts.join("\n");
  return {
    text,
    pageAt: (index: number) => {
      let num = starts[0]?.num ?? 1;
      for (const s of starts) if (s.at <= index) num = s.num;
      return num;
    },
  };
}

/** An amount as forms print it: 1,23,45,678.00, (12,000), -12,000, 12000. */
export const AMOUNT = /\(?-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\)?|\(?-?\d+(?:\.\d+)?\)?/g;

export function toAmount(raw: string): number | null {
  const neg = /^\(.*\)$/.test(raw.trim()) || /^-/.test(raw.trim());
  const n = Number(raw.replace(/[(),\s-]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Every amount on a line, in order; small whole numbers that are row or clause numbers at the start are skipped. */
export function amountsOn(line: string): number[] {
  const body = line.replace(/^\s*(\(?[a-z0-9]{1,4}\)?[.)]?\s+)+/i, "");
  return [...body.matchAll(AMOUNT)].map((m) => toAmount(m[0])).filter((v): v is number => v != null);
}

/** The text from a clause heading up to the next heading that starts a later clause, or `max` characters. */
export function block(text: string, start: RegExp, end: RegExp | null, max = 6000): { text: string; index: number } | null {
  const s = start.exec(text);
  if (!s) return null;
  const from = s.index;
  const rest = text.slice(from + s[0].length);
  const e = end ? end.exec(rest) : null;
  const to = e ? from + s[0].length + e.index : Math.min(text.length, from + s[0].length + max);
  return { text: text.slice(from, Math.min(to, from + max)), index: from };
}

/** dd/mm/yyyy, dd-mm-yyyy or dd.mm.yyyy as an ISO date. */
export function dmy(raw: string): string | null {
  const m = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
}

/** The financial year that ends on 31 March of `endYear`, as fact bounds. */
export const fyBounds = (endYear: number) => ({ period_start: `${endYear - 1}-04-01`, period_end: `${endYear}-03-31` });
