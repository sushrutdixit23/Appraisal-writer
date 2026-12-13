// Sentinel autofill / notes - software and IT services companies. They need almost no stock or plant, so large advances to suppliers, vendors or publishers are
// unusual; in several frauds (Brightcom among them) such advances were how cash left the company.
//
// Rule (fixed in sentinel/sectors/sector-signs.md before running; a starting assumption). Applied when the report speaks of software or IT services, inventory is
// under 5% of revenue, and the company is not a lender:
//   - it_vendor_advances: advances to suppliers, vendors, publishers or service providers against revenue. 15% or more medium, 30% or more high.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { findRows, fmt, notesWindow, sure, type YearFigures } from "./figures";

const GATE = /\bsoftware\b|\bIT services\b|\b(?:digital|technology) services\b/i;
const ADVANCES = /^(?:\(?[a-z0-9ivx]+[.)]\s*)?(?:advances? (?:paid )?(?:to|for) (?:suppliers?|vendors?|publishers?|service providers?|creditors)|(?:supplier|vendor|publisher) advances?|advances? to (?:trade )?(?:suppliers?|vendors?))\b/i;

export function itFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !figs || !pages.some((p) => GATE.test(p.text))) return [];
  const rev = sure(figs.current, "revenue_from_operations");
  if (rev == null || rev <= 0) return [];
  const inv = sure(figs.current, "inventory") ?? 0;
  if (inv >= 0.05 * rev) return [];
  const adv = findRows(pages, figs, ADVANCES, { ...notesWindow(pages, figs), absolute: true });
  if (!adv || adv.current < 0.15 * rev) return [];
  const share = Math.round((adv.current / rev) * 100);
  return [{ id: "it_vendor_advances", severity: share >= 30 ? "high" : "medium", page: adv.page, title: `Advances paid to suppliers and vendors equal ${share}% of revenue`, detail: `${fmt(adv.current)} (last year ${fmt(adv.prior ?? 0)}) against revenue ${fmt(rev)}. A services business needs little paid in advance; ask who the vendors are, whether any are related, and what was delivered. Rows: ${adv.rows.join(" / ")}` }];
}
