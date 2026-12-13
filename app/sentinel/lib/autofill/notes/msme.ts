// Sentinel autofill / notes - what the company owes small suppliers. The MSMED Act, 2006 gives a micro or small supplier 45 days at most; after that the buyer owes
// interest at three times the bank rate, and Schedule III makes every company print, each year, the principal and the interest due and still unpaid. Interest only
// arises on a late payment, so any interest left unpaid at the year end says the company paid small suppliers late and has not settled for it. Healthy companies
// usually print nil.
//
// Rule (fixed before any report was run): interest due or accrued and remaining unpaid at the end of the year, above nil: medium. Read from the page alone; this
// year's column is the one under the later of the first two years printed above the table.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { fmt } from "./figures";
import { parseRow } from "./numeric";

export type MsmeRead = { page: number; principal: number | null; principal_prior: number | null; interest: number | null; interest_prior: number | null; text: string[] };

const SECTION = /micro(?:,)? (?:and|&) small enterprises|MSMED Act|Micro, Small and Medium Enterprises Development Act/i;
const PRINCIPAL = /principal amount\b[^.]{0,80}(?:unpaid|remaining|due)/i;
const INTEREST = /interest\b[^.]{0,60}(?:due|accrued)[^.]{0,80}(?:unpaid|remaining|on above|thereon)|^interest due on (?:the )?above/i;

export function readMsme(pages: PdfPage[]): MsmeRead[] {
  const out: MsmeRead[] = [];
  for (const p of pages) {
    if (!SECTION.test(p.text)) continue;
    const lines = p.text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      // The principal row is the anchor; the label may run over the lines just before the figures.
      const ctx = lines.slice(Math.max(0, i - 3), i + 1).join(" ").replace(/\s+/g, " ");
      const row = parseRow(lines[i]);
      if (!row || row.cells.length < 2 || !PRINCIPAL.test(ctx)) continue;
      const head = lines.slice(Math.max(0, i - 18), i).join(" ");
      const years = [...head.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
      // The column years are two years one apart; an Act's year ("Development Act, 2006") before them is skipped.
      const distinct = years.filter((y, k) => years.indexOf(y) === k);
      const at = distinct.findIndex((y, k) => k + 1 < distinct.length && Math.abs(y - distinct[k + 1]) === 1);
      if (at < 0) continue;
      const curFirst = distinct[at] > distinct[at + 1];
      const pick = (r: NonNullable<ReturnType<typeof parseRow>>) => { const [a, b] = r.cells.slice(-2).map((c) => c.value); return curFirst ? [a, b] : [b, a]; };
      const [pc, pp] = pick(row);
      let interest: number | null = null, interestPrior: number | null = null;
      const text = [row.text];
      for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
        const r = parseRow(lines[j]);
        const lab = lines.slice(Math.max(i + 1, j - 2), j + 1).join(" ");
        if (r && r.cells.length >= 2 && INTEREST.test(lab) && !PRINCIPAL.test(lines[j])) { [interest, interestPrior] = pick(r); text.push(r.text); break; }
      }
      out.push({ page: p.num, principal: pc, principal_prior: pp, interest, interest_prior: interestPrior, text });
      break;
    }
  }
  return out;
}

export function msmeFindings(reads: MsmeRead[]): NoteFinding[] {
  const hit = reads.find((r) => r.interest != null && r.interest > 0);
  if (!hit) return [];
  return [{
    id: "msme_interest", severity: "medium", page: hit.page,
    title: `Interest of ${fmt(hit.interest!)} is due and unpaid to micro and small suppliers: they were paid late`,
    detail: `MSMED Act disclosure p.${hit.page}: principal unpaid ${fmt(hit.principal ?? 0)} (last year ${fmt(hit.principal_prior ?? 0)}); interest ${fmt(hit.interest!)} (last year ${fmt(hit.interest_prior ?? 0)}). Interest arises only on payment past 45 days. Rows: ${hit.text.join(" / ")}`,
  }];
}
