// Sentinel autofill / notes - infrastructure and EPC contractors. A contractor books revenue as work progresses, before it bills and long before it is paid. Losses
// hide in three places: work booked but not billed (contract assets), money the client is disputing (claims, arbitration awards) or holding back (retention), and
// bank guarantees given on the contractor's behalf, which become debt the day a client invokes them.
//
// Rules (fixed in sentinel/sectors/sector-signs.md before any contractor's report was read; starting assumptions). Applied only when the report has contract
// assets, unbilled revenue or amounts due from customers for contract work and speaks of construction, EPC or contract revenue; never to a lender:
//   - epc_contract_assets: contract assets / revenue. 0.5 or more medium, 1.0 or more high.
//   - epc_claims: claims and arbitration awards receivable plus retention money, against equity. 25% or more medium, 50% or more high.
//   - epc_guarantees: bank guarantees given (contingent liabilities) against equity. 1x or more medium, 2x or more high.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { findRows, fmt, notesWindow, sure, type YearFigures } from "./figures";

const GATE_ASSET = /\bcontract assets?\b|\bunbilled (?:revenue|work[\s-]*in[\s-]*progress)\b|amounts? due from customers? for contract work/i;
const GATE_KIND = /\bconstruction\b|\bEPC\b|\bengineering,? procurement and construction\b|\bcontract revenue\b/i;
const CONTRACT_ASSETS = /^(?![^\n]*\b(?:reclassified|transferred)\b)(?:contract assets?|work[\s-]*in[\s-]*progress \(contract assets?\)|unbilled revenue|unbilled work[\s-]*in[\s-]*progress|amounts? due from customers for contract work)/i;
const CLAIMS = /^(?:claims? (?:receivable|recoverable|awarded)|claims?\s*\/\s*arbitration awards?|arbitration (?:awards?|claims?)(?: receivable)?|amounts? (?:receivable )?under arbitration|retention (?:money|monies|receivables?))\b/i;
const GUARANTEES = /^(?:bank guarantees?|guarantees? (?:given|issued) by (?:the )?banks?|performance (?:bank )?guarantees?)\b/i;

export function isContractor(pages: PdfPage[]): boolean {
  return pages.some((p) => GATE_ASSET.test(p.text)) && pages.some((p) => GATE_KIND.test(p.text));
}

/** Contract assets (work booked but not billed) as a share of the year's revenue, both from the same report and so free of any unit. Null when the report is not
 * a contractor's, or the row or the revenue was not read. */
export function contractAssetsShare(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): { share: number; page: number } | null {
  if (lender || !figs || !isContractor(pages)) return null;
  const rev = sure(figs.current, "revenue_from_operations");
  const ca = findRows(pages, figs, CONTRACT_ASSETS, notesWindow(pages, figs));
  return ca && rev != null && rev > 0 ? { share: Math.round((ca.current / rev) * 10000) / 10000, page: ca.page } : null;
}

export function epcFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !figs || !isContractor(pages)) return [];
  const out: NoteFinding[] = [];
  const w = notesWindow(pages, figs);
  const rev = sure(figs.current, "revenue_from_operations"), eq = sure(figs.current, "total_equity");
  const ca = findRows(pages, figs, CONTRACT_ASSETS, w);
  if (ca && rev != null && rev > 0) {
    const x = Math.round((ca.current / rev) * 100) / 100;
    const sev = x >= 1 ? "high" : x >= 0.5 ? "medium" : null;
    if (sev) out.push({ id: "epc_contract_assets", severity: sev, page: ca.page, title: `Work booked but not billed equals ${Math.round(x * 100)}% of a year's revenue`, detail: `Contract assets ${fmt(ca.current)} (last year ${fmt(ca.prior ?? 0)}) against revenue ${fmt(rev)}. Revenue is running ahead of what clients have agreed to pay; ask for the ageing and the certified-but-unbilled split. Rows: ${ca.rows.join(" / ")}` });
  }
  const cl = findRows(pages, figs, CLAIMS, { ...w, absolute: true });
  if (cl && eq != null && eq > 0 && cl.current >= 0.25 * eq) {
    out.push({ id: "epc_claims", severity: cl.current >= 0.5 * eq ? "high" : "medium", page: cl.page, title: `Claims, awards and retention held by clients equal ${Math.round((cl.current / eq) * 100)}% of equity`, detail: `${fmt(cl.current)} against equity ${fmt(eq)}. These are disputed or held back; recovery depends on arbitration and the client. Rows: ${cl.rows.join(" / ")}` });
  }
  const bg = findRows(pages, figs, GUARANTEES, { ...w, absolute: true });
  if (bg && eq != null && eq > 0 && bg.current >= eq) {
    out.push({ id: "epc_guarantees", severity: bg.current >= 2 * eq ? "high" : "medium", page: bg.page, title: `Bank guarantees given are ${Math.round((bg.current / eq) * 10) / 10} times equity`, detail: `${fmt(bg.current)} against equity ${fmt(eq)}. An invoked guarantee becomes debt at once; count them in the bank's total exposure. Rows: ${bg.rows.join(" / ")}` });
  }
  return out;
}
