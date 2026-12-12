// Sentinel - what has been measured about each reader's accuracy by someone outside the project, shown beside its findings.
//
// Today the answer for every reader is "nobody has". The review pack (docs/scorecard/REVIEWER-GUIDE.md) and the scorer (npm run score:notes -- --marked)
// exist; when a reviewer returns a marked sheet, the result is entered here, with the reviewer's role and the date, and the product starts showing it.
// A number is shown only if it is in this file, so the product cannot claim an accuracy nobody measured.

import type { NoteKind } from "../autofill/notes";

export type OutsidePrecision = {
  /** Findings marked "right" over those marked at all (partly and wrong count against). */
  right: number;
  marked: number;
  /** 95% Wilson interval, as the scorer prints it. */
  low: number;
  high: number;
  reviewer_role: string;
  reviewed_on: string;
};

/** One entry per reader. null = no outside reviewer has marked this reader's output. Enter a result only from a marked sheet the scorer has read. */
export const OUTSIDE_PRECISION: Record<NoteKind, OutsidePrecision | null> = {
  ageing: null,
  ratios: null,
  caro: null,
  contingent: null,
  maturity: null,
  related_parties: null,
  disclosures: null,
};

export function precisionLine(kind: NoteKind, table: Record<NoteKind, OutsidePrecision | null> = OUTSIDE_PRECISION): string {
  const p = table[kind];
  if (!p) return "Accuracy: not yet measured by anyone outside the project.";
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return `Accuracy: ${pct(p.right / p.marked)} right (${p.right} of ${p.marked} marked; 95% interval ${pct(p.low)} to ${pct(p.high)}), marked by ${p.reviewer_role} on ${p.reviewed_on}.`;
}

/** True when no reader has been measured: the notes card then says so once, plainly, instead of repeating it per reader. */
export function nothingMeasured(table: Record<NoteKind, OutsidePrecision | null> = OUTSIDE_PRECISION): boolean {
  return Object.values(table).every((v) => v == null);
}
