// Sentinel autofill - unbilled revenue that the statements do not print on a line of their own. Pure.
//
// Some IT-services companies (Infosys) spread unbilled revenue over several note lines (financial and other assets, current and non-current) and give
// the total only in a sentence of the credit-risk note: "unbilled revenue amounting to ₹13,706 crore and ₹11,988 crore as at March 31, 2026 and
// March 31, 2025, respectively". Sentinel's receivables ratios for this sector are set on billed PLUS unbilled (config.ts, technology), the way
// TCS, Wipro, HCLTech and Tech Mahindra print them, so the total is read from that sentence and added to the billed receivables.

import type { PdfPage } from "../extraction";
import { sectionOf } from "./notes/ratios";

export type UnbilledRead = { end_date: string; value: number; page: number; text: string };

const MONTHS: Record<string, string> = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" };
const AMT = String.raw`(?:₹|\x60|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*crores?`;
const DATE = String.raw`([a-z]+)\s+(\d{1,2}),?\s+(\d{4})`;
const SENTENCE = new RegExp(String.raw`unbilled revenues?\s+(?:amounting\s+to|of)\s+${AMT}\s+and\s+${AMT}\s+as\s+(?:at|of)\s+${DATE}\s+and\s+${DATE}`, "gi");

const iso = (month: string, day: string, year: string) => {
  const m = MONTHS[month.toLowerCase()];
  return m ? `${year}-${m}-${day.padStart(2, "0")}` : null;
};
const num = (s: string) => Number(s.replace(/,/g, ""));

/** Unbilled revenue totals for each date the sentence names, from the pages of the given basis only (taken from the section titles, as the ratio
 * table's basis is). A page whose section is unknown is used only when the report has no section titles at all. Figures are in crore. */
export function readUnbilledTotals(pages: PdfPage[], basis: "standalone" | "consolidated"): UnbilledRead[] {
  const sorted = [...pages].sort((a, b) => a.num - b.num);
  const titled = sorted.some((p) => sectionOf(p.text) != null);
  const out: UnbilledRead[] = [];
  let section: "standalone" | "consolidated" | null = null;
  for (const page of sorted) {
    section = sectionOf(page.text) ?? section;
    if (titled ? section !== basis : false) continue;
    const flat = page.text.replace(/\s+/g, " ");
    for (const m of flat.matchAll(SENTENCE)) {
      const d1 = iso(m[3], m[4], m[5]), d2 = iso(m[6], m[7], m[8]);
      if (!d1 || !d2) continue;
      for (const [d, v] of [[d1, num(m[1])], [d2, num(m[2])]] as [string, number][]) {
        if (Number.isFinite(v) && v > 0 && !out.some((x) => x.end_date === d)) out.push({ end_date: d, value: v, page: page.num, text: m[0].slice(0, 200) });
      }
    }
  }
  return out;
}
