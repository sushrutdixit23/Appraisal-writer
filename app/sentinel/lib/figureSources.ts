// Sentinel - where each figure of a period came from, as a reader can check it: the page, the line as printed and the
// figures printed on it, or how the figure was worked out and from which lines. The rows are what the statement route
// records in sentinel_field_sources (lib/audit.ts) when a file is imported; a figure saved before that table existed, or
// typed in, has none, and says so.

import { ALL_FIELDS, type NumericField } from "./fields";
import { sumBridges, type SumCheckId } from "./sumChecks";
import type { FinancialStatement } from "./types";

export type StoredSource = { statement_id: string; field: string; kind: string; detail: string | null };

export type SourceHow = "read" | "worked_out" | "ai" | "typed" | "none";

export type PrintedLine = { page: number | null; line: string; printed: string };

export type FigureSource = {
  field: NumericField;
  label: string;
  value: number;
  how: SourceHow;
  /** The lines the figure was read from, or the lines it was worked out from. */
  lines: PrintedLine[];
  /** How a worked-out figure was built, in words. */
  method: string | null;
  /** Whatever the stored detail says that is not a page and line (an AI model's note, a hand correction). */
  note: string | null;
};

export const HOW_LABEL: Record<SourceHow, string> = {
  read: "Read from the PDF",
  worked_out: "Worked out",
  ai: "Read by an AI model",
  typed: "Typed or corrected by hand",
  none: "No source on file",
};

/** "p.135 | Revenue from Operations (net) | 13,040.90  24,153.06", several joined by " ; ". */
export function parseLines(text: string): PrintedLine[] {
  const out: PrintedLine[] = [];
  for (const part of text.split(/\s;\s/)) {
    const m = part.trim().match(/^p\.(\d+)\s*\|\s*([^|]*?)\s*(?:\|\s*(.*))?$/);
    if (m) out.push({ page: Number(m[1]), line: m[2].trim(), printed: (m[3] ?? "").trim() });
  }
  return out;
}

/** One stored row, in a reader's terms. */
export function describeStored(kind: string, detail: string | null): Pick<FigureSource, "how" | "lines" | "method" | "note"> {
  const d = (detail ?? "").trim();
  if (kind === "rules") return { how: "read", lines: parseLines(d.replace(/^Read from\s*/i, "")), method: null, note: null };
  if (kind === "derived") {
    const body = d.replace(/^Worked out:\s*/i, "");
    const at = body.lastIndexOf(". From ");
    if (at < 0) return { how: "worked_out", lines: [], method: body || null, note: null };
    return { how: "worked_out", lines: parseLines(body.slice(at + 7)), method: body.slice(0, at), note: null };
  }
  if (kind === "ai") return { how: "ai", lines: [], method: null, note: d || null };
  return { how: "typed", lines: [], method: null, note: d || null };
}

/** Every figure the period has, in the order of the statements, with its source or "No source on file". */
export function figureSources(s: FinancialStatement, stored: StoredSource[]): FigureSource[] {
  const mine = new Map(stored.filter((r) => r.statement_id === s.id).map((r) => [r.field, r]));
  const out: FigureSource[] = [];
  for (const f of ALL_FIELDS) {
    const value = s[f.key as keyof FinancialStatement];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const row = mine.get(f.key);
    const d = row ? describeStored(row.kind, row.detail) : { how: "none" as const, lines: [], method: null, note: null };
    out.push({ field: f.key, label: f.label, value, ...d });
  }
  return out;
}

const BRIDGE_CHECK: Record<SumCheckId, string> = { income: "Total income", profit: "Profit before tax", tax: "Profit for the year", balance: "Balance sheet" };

/** The printed lines a sum needed that Sentinel keeps no field for (lib/autofill/derive.ts records them), in words. */
export function bridgeLines(s: FinancialStatement): { check: string; value: number; what: string; page: number | null }[] {
  return sumBridges(s.extraction_notes).map((b) => ({
    check: BRIDGE_CHECK[b.id] ?? b.id,
    value: b.value,
    what: b.what,
    page: Number((b.where.match(/p\.(\d+)/) ?? [])[1]) || null,
  }));
}

/** How many of the period's figures have a page and printed line, are worked out, or have no source: the line above the table. */
export function sourceCounts(rows: FigureSource[]): Record<SourceHow, number> {
  const c: Record<SourceHow, number> = { read: 0, worked_out: 0, ai: 0, typed: 0, none: 0 };
  for (const r of rows) c[r.how]++;
  return c;
}
