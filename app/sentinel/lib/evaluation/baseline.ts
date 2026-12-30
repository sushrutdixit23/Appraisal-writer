// Amendment (l), written 30 December 2026 before any PROTOCOL-v2 report was read: the plain checks Sentinel has to beat. Each is worked out from the same
// statement year Sentinel judged, so the two are compared on the same figures. A baseline that cannot be worked out (a lender, a missing figure) is null,
// which counts as not flagged in a rate and is counted apart, so a reader can see how often it happened.

import { altmanZ, interestCover } from "../ratios";
import type { FinancialStatement } from "../types";

export type BaselineFlags = {
  /** Interest cover below one in the year read: operating profit does not cover finance costs. */
  icr: boolean | null;
  /** Altman Z'' (emerging-market version) in the distress zone, below 1.1. */
  altman: boolean | null;
  /** Either of the two. Null only when neither can be worked out. */
  either: boolean | null;
};

export const BASELINE_NAMES: Record<keyof BaselineFlags, string> = {
  icr: "Interest cover below 1",
  altman: "Altman Z'' below 1.1",
  either: "Either plain check",
};

/** The plain checks for one report. Lenders get none: interest cover and Altman's Z'' are not built for a balance sheet of loans. */
export function baselineFlags(cur: FinancialStatement | null, lender: boolean): BaselineFlags {
  if (!cur || lender || cur.period_type !== "FY") return { icr: null, altman: null, either: null };
  const ic = interestCover(cur);
  const z = altmanZ(cur);
  const icr = ic == null ? null : ic < 1;
  const altman = z == null ? null : z.zone === "distress";
  const either = icr == null && altman == null ? null : !!icr || !!altman;
  return { icr, altman, either };
}
