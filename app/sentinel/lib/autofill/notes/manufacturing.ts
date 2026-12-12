// Sentinel autofill / notes - manufacturers with heavy capital spending. The classic failure is a plant that is never finished: borrowed money sits in capital
// work in progress for years, the interest on it is capitalised so profit and loss never sees it, and the project produces nothing to repay the loan.
//
// Rules (fixed in sentinel/sectors/sector-signs.md before running; starting assumptions). Applied when the profit and loss has a cost of materials consumed line,
// and never to a lender:
//   - mfg_cwip: capital work in progress / (property, plant and equipment + capital work in progress). 40% or more medium, 60% or more high; only when the work in
//     progress is at least 10% of equity.
//   - mfg_cwip_ageing: the part of capital work in progress older than 3 years, from the ageing table, 25% or more of the total: medium.
//   - mfg_interest_capitalised: interest capitalised at least a quarter of (capitalised + finance costs in profit and loss): medium.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { capitalisedInterest, findRows, fmt, notesWindow, rowsOn, statementPage, sure, type YearFigures } from "./figures";

const MATERIALS = /^(?:\(?[a-z0-9ivx]+[.)]\s*)?cost of (?:raw )?materials? consumed\b/i;
const CWIP = /^capital work[\s-]*in[\s-]*progress\b/i;
const PPE = /^(?:property,? plant (?:and|&) equipment|tangible (?:fixed )?assets)\b/i;
const AGEING_ROW = /^projects? (?:in|under) progress\b/i;

export function isManufacturer(pages: PdfPage[], figs: YearFigures): boolean {
  const pl = statementPage(pages, figs, ["profit_before_tax", "total_income", "revenue_from_operations"]);
  return !!pl && rowsOn(pl, MATERIALS).length > 0;
}

export function manufacturingFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !figs || !isManufacturer(pages, figs)) return [];
  const out: NoteFinding[] = [];
  const eq = sure(figs.current, "total_equity");
  const bs = statementPage(pages, figs, ["total_equity", "total_assets"]);
  const onBs = bs ? { from: bs.num, to: bs.num } : notesWindow(pages, figs);
  const cwip = findRows(pages, figs, CWIP, onBs), ppe = findRows(pages, figs, PPE, onBs);
  if (cwip && ppe && cwip.current > 0 && eq != null && eq > 0 && cwip.current >= 0.1 * eq) {
    const share = cwip.current / (cwip.current + Math.max(ppe.current, 0));
    if (share >= 0.4) out.push({ id: "mfg_cwip", severity: share >= 0.6 ? "high" : "medium", page: cwip.page, title: `${Math.round(share * 100)}% of the plant is still unfinished work`, detail: `Capital work in progress ${fmt(cwip.current)} against property, plant and equipment ${fmt(ppe.current)}; equity ${fmt(eq)}. Until it is finished it earns nothing; ask for the completion date, cost to finish and how it is funded.` });
  }
  const w = notesWindow(pages, figs);
  for (const p of pages) {
    if (w.from != null && (p.num < w.from || p.num > (w.to ?? Infinity))) continue;
    if (!/ageing|aging/i.test(p.text) || !/capital work[\s-]*in[\s-]*progress|\bCWIP\b/i.test(p.text)) continue;
    const row = rowsOn(p, AGEING_ROW).find((r) => r.cells.length >= 5);
    if (!row) continue;
    const c = row.cells.map((x) => x.value);
    const total = c[c.length - 1], old = c[c.length - 2];
    if (total > 0 && old / total >= 0.25) out.push({ id: "mfg_cwip_ageing", severity: "medium", page: p.num, title: `${Math.round((old / total) * 100)}% of the unfinished work has been in progress for over 3 years`, detail: `${fmt(old)} of ${fmt(total)} is older than three years. Work this old is often stalled; check whether it should be written down. Row: ${row.text.slice(0, 140)}` });
    break;
  }
  const cap = capitalisedInterest(pages, figs), fin = sure(figs.current, "finance_costs");
  if (cap && fin != null) {
    const share = cap.amount / (cap.amount + Math.max(fin, 0));
    if (share >= 0.25) out.push({ id: "mfg_interest_capitalised", severity: "medium", page: cap.page, title: `${Math.round(share * 100)}% of the year's interest was added to unfinished assets`, detail: `Interest capitalised ${fmt(cap.amount)} against finance costs in profit and loss ${fmt(fin)}. Interest cover on reported profit understates the real burden. As printed: ${cap.source}` });
  }
  return out;
}
