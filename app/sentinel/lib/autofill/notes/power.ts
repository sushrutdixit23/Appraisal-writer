// Sentinel autofill / notes - power generators and distributors. Their buyers are state distribution companies (DISCOMs) that often pay a year late. Profit then
// leans on late payment surcharge that is booked but not collected, and on regulatory assets: costs the regulator may let them recover through future tariffs.
//
// Rules (fixed in sentinel/sectors/sector-signs.md before running; starting assumptions). Applied when the report speaks of DISCOMs, a distribution company or a
// power purchase agreement, and never to a lender:
//   - pwr_receivable_days: trade receivables / revenue x 365. 180 or more medium, 365 or more high.
//   - pwr_lps_income: late payment surcharge income at least 10% of profit before tax (as a size): medium.
//   - pwr_regulatory_assets: regulatory deferral (regulatory asset) debit balances at least 25% of equity: medium.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { findRows, fmt, notesWindow, pageOfHit, sure, type YearFigures } from "./figures";

const GATE = /\bDISCOMs?\b|\bdistribution compan(?:y|ies)\b|\bpower purchase agreements?\b/i;
const LPS = /^(?:\(?[a-z0-9ivx]+[.)]\s*)?(?:late payment (?:surcharge|charges?)|delayed payment (?:surcharge|charges?)|surcharge on (?:late|delayed) payments?)\b/i;
const REG = /^(?:regulatory (?:deferral account )?(?:debit balances?|assets?)|regulatory deferral account balances?)\b/i;

export function powerFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !figs || !pages.some((p) => GATE.test(p.text))) return [];
  const out: NoteFinding[] = [];
  const rec = sure(figs.current, "trade_receivables"), rev = sure(figs.current, "revenue_from_operations");
  if (rec != null && rev != null && rev > 0) {
    const days = Math.round((rec / rev) * 365);
    if (days >= 180) out.push({ id: "pwr_receivable_days", severity: days >= 365 ? "high" : "medium", page: pageOfHit(figs.current.trade_receivables) ?? 0, title: `Customers take about ${days} days to pay`, detail: `Trade receivables ${fmt(rec)} against revenue ${fmt(rev)}. Distribution companies paying this late leave the generator funding them; check the ageing and any state payment scheme.` });
  }
  const w = notesWindow(pages, figs);
  const lps = findRows(pages, figs, LPS, { ...w, absolute: true }), pbt = sure(figs.current, "profit_before_tax");
  if (lps && pbt != null && pbt !== 0 && lps.current >= 0.1 * Math.abs(pbt)) {
    out.push({ id: "pwr_lps_income", severity: "medium", page: lps.page, title: `Late payment surcharge equals ${Math.round((lps.current / Math.abs(pbt)) * 100)}% of profit before tax`, detail: `Surcharge ${fmt(lps.current)} against profit before tax ${fmt(pbt)}. It is booked when charged, not when paid, and is often waived in settlements. Rows: ${lps.rows.join(" / ")}` });
  }
  const reg = findRows(pages, figs, REG, w), eq = sure(figs.current, "total_equity");
  if (reg && eq != null && eq > 0 && reg.current >= 0.25 * eq) {
    out.push({ id: "pwr_regulatory_assets", severity: "medium", page: reg.page, title: `Costs waiting for the regulator to allow equal ${Math.round((reg.current / eq) * 100)}% of equity`, detail: `Regulatory assets ${fmt(reg.current)} against equity ${fmt(eq)}. They turn into cash only if tariff orders allow them; a disallowance cuts equity directly. Rows: ${reg.rows.join(" / ")}` });
  }
  return out;
}
