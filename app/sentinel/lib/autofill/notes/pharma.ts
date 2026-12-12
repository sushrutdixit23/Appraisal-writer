// Sentinel autofill / notes - pharmaceutical exporters. For a generic maker selling to the US, one US FDA warning letter or import alert can stop the sales from a
// plant for years. And development spending capitalised as intangible assets can hide losses until the product fails.
//
// Rules (fixed in sentinel/sectors/sector-signs.md before running; starting assumptions). Applied when the report speaks of the USFDA, ANDAs or DMFs, and never to
// a lender:
//   - pharma_fda_action: a warning letter, import alert or Official Action Indicated (OAI) status mentioned, not in a sentence that says there was none: medium.
//   - pharma_capitalised_dev: intangible assets under development at least 20% of equity: medium.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { findRows, fmt, notesWindow, sure, type YearFigures } from "./figures";

const GATE = /\bUS\s?FDA\b|\bANDAs?\b|\bDMFs?\b|\bdrug master files?\b/i;
const ACTION = /\bwarning letters?\b|\bimport alerts?\b|\bofficial action indicated\b|\(OAI\)|\bOAI status\b/i;
const NONE = /\bno (?:warning letters?|import alerts?|observations?)\b|\b(?:has|have|had) not (?:received|been issued)\b|\bnil\b|\bwithout any\b|\bnot been (?:issued|placed)\b|\bclosed\b|\blifted\b/i;
const IAUD = /^intangible assets? under development\b/i;

export function pharmaFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !pages.some((p) => GATE.test(p.text))) return [];
  const out: NoteFinding[] = [];
  outer: for (const p of pages) {
    const flat = p.text.replace(/\s+/g, " ");
    for (const s of flat.split(/(?<=\.)\s+/)) {
      if (ACTION.test(s) && !NONE.test(s)) {
        out.push({ id: "pharma_fda_action", severity: "medium", page: p.num, title: "The report mentions a US FDA warning letter, import alert or OAI status", detail: `"${s.trim().slice(0, 280)}" Ask which plants are affected, their share of US sales, and the remediation timeline.` });
        break outer;
      }
    }
  }
  if (figs) {
    const iaud = findRows(pages, figs, IAUD, notesWindow(pages, figs)), eq = sure(figs.current, "total_equity");
    if (iaud && eq != null && eq > 0 && iaud.current >= 0.2 * eq) {
      out.push({ id: "pharma_capitalised_dev", severity: "medium", page: iaud.page, title: `Capitalised development spending equals ${Math.round((iaud.current / eq) * 100)}% of equity`, detail: `Intangible assets under development ${fmt(iaud.current)} against equity ${fmt(eq)}. If the products are not approved it is written off; ask for the pipeline and filing status. Rows: ${iaud.rows.join(" / ")}` });
    }
  }
  return out;
}
