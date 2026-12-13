// Sentinel autofill / notes - two lender checks that nbfc.ts does not make. nbfc.ts reads the printed capital adequacy, gross and net NPA (or Stage 3) ratios and the
// moratorium, standstill and unhedged-borrowing text. From the two NPA ratios the provision cover follows by arithmetic, and the borrowings note shows how much of
// the funding is commercial paper that must be rolled over every few months.
//
// Rules (fixed in sentinel/sectors/sector-signs.md before running; starting assumptions). Lender reports only:
//   - nbfc_provision_cover: with gross ratio g and net ratio n (as fractions), provisions / gross NPA = (g - n) / (g x (1 - n)). Applied when g is 3% or more.
//     A provision coverage ratio the company prints is used instead when found. Under 40% medium, under 25% high.
//   - nbfc_cp_share: commercial paper rows against total borrowings. 15% or more medium, 25% or more high.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { findRows, fmt, notesWindow, sentence, type YearFigures } from "./figures";
import type { LenderFigure } from "./nbfc";

const PCR = /provision coverage ratio(?:\s*\(PCR\))?(?:\s*(?:of|at|stood at|was|is|:))?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%/i;
const CP = /^(?:\(?[a-z0-9ivx]+[.)]\s*)?commercial papers?\b/i;

export function nbfcCoverFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lenderFigures: LenderFigure[], lender: boolean): NoteFinding[] {
  if (!lender) return [];
  const out: NoteFinding[] = [];
  const printed = sentence(pages, PCR);
  const g = lenderFigures.find((f) => f.id === "gnpa"), n = lenderFigures.find((f) => f.id === "nnpa");
  let cover: number | null = null, page = 0, how = "";
  if (printed) { cover = Number(PCR.exec(printed.text)?.[1]); page = printed.page; how = `As printed: "${printed.text}"`; }
  else if (g && n && g.current >= 3 && n.current >= 0 && n.current < g.current) {
    const gf = g.current / 100, nf = n.current / 100;
    cover = Math.round(((gf - nf) / (gf * (1 - nf))) * 1000) / 10;
    page = g.page;
    how = `Worked out from gross ${g.current}% and net ${n.current}%: provisions / gross bad loans = (g - n) / (g x (1 - n)).`;
  }
  if (cover != null && Number.isFinite(cover) && cover < 40) {
    out.push({ id: "nbfc_provision_cover", severity: cover < 25 ? "high" : "medium", page, title: `Only about ${cover}% of bad loans are provided for`, detail: `${how} The rest sits in the books at full value; a lower recovery hits capital directly.` });
  }
  if (figs) {
    const cp = findRows(pages, figs, CP, notesWindow(pages, figs));
    const debt = figs.current.total_debt?.value ?? null;
    if (cp && debt != null && debt > 0 && cp.current / debt >= 0.15) {
      const share = Math.round((cp.current / debt) * 100);
      out.push({ id: "nbfc_cp_share", severity: share >= 25 ? "high" : "medium", page: cp.page, title: `Commercial paper is ${share}% of borrowings`, detail: `Commercial paper ${fmt(cp.current)} against borrowings ${fmt(debt)}. It must be rolled over every few months while the loans it funds run for years; a market freeze (as in 2018) stops it. Rows: ${cp.rows.join(" / ")}` });
    }
  }
  return out;
}
