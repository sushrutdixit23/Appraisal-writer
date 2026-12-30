// Sentinel - the list of report types Sentinel can read, and how a file is matched to one. Adding a type is one
// line here plus its reader file (see docs/doctypes/README.md).

import { annualReportType } from "./annualReport";
import { bankStatementType } from "./bankStatement";
import { gstr1Type } from "./gstr1";
import { gstr3bType } from "./gstr3b";
import { gstr9cType } from "./gstr9c";
import { stockStatementType } from "./stockStatement";
import { storeMisType } from "./storeMis";
import { taxAuditType } from "./taxAudit";
import type { DocType, RawFile } from "./types";

export const DOC_TYPES: DocType[] = [annualReportType, gstr3bType, stockStatementType, bankStatementType, gstr1Type, storeMisType, taxAuditType, gstr9cType];

export const docTypeById = (id: string, types: DocType[] = DOC_TYPES): DocType | undefined => types.find((t) => t.id === id);

export type Detection =
  | { status: "matched"; type: DocType; score: number; others: { id: string; score: number }[] }
  | { status: "ambiguous"; candidates: { id: string; label: string; score: number }[] }
  | { status: "unknown" };

/** Every registered type scores the file; the highest wins. Two within 0.05 of each other ask the person which it
 * is, rather than guessing. A file every type scores below 0.3 is not recognised. */
export function detectDocType(file: RawFile, types: DocType[] = DOC_TYPES): Detection {
  const scored = types
    .filter((t) => t.accepts.includes(file.kind))
    .map((t) => ({ type: t, score: Math.max(0, Math.min(1, t.sniff(file))) }))
    .sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < 0.3) return { status: "unknown" };
  const [best, second] = scored;
  if (second && second.score >= 0.3 && best.score - second.score < 0.05) {
    return { status: "ambiguous", candidates: scored.filter((s) => best.score - s.score < 0.05).map((s) => ({ id: s.type.id, label: s.type.label, score: s.score })) };
  }
  return { status: "matched", type: best.type, score: best.score, others: scored.slice(1).map((s) => ({ id: s.type.id, score: s.score })) };
}

/** Which types accept a kind of file, for the "what can I upload" list. */
export const acceptedKinds = (types: DocType[] = DOC_TYPES) => [...new Set(types.flatMap((t) => t.accepts))];
