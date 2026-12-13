// Sentinel - the annual report (and quarterly results PDF) as a registered report type. Reading is the existing
// rule-based statement reader (lib/autofill); this adapter only lets the registry recognise the file and turn what
// was read into dated facts. Annual reports are saved through Import files, where they become statements, so the
// documents route sends the person there instead of saving a second copy.

import { autofillFromPdfPages } from "../autofill/pdf";
import { croreFactor } from "../units";
import { periodStartFor } from "./statementFacts";
import type { DocRead, DocType, PeriodFact, RawFile } from "./types";

const STATEMENT_WORDS = [/balance\s+sheet/i, /statement\s+of\s+profit\s+and\s+loss/i, /cash\s+flows?/i, /independent\s+auditor/i, /revenue\s+from\s+operations/i];
const FIELDS = ["revenue_from_operations", "profit_after_tax", "ebitda", "finance_costs", "inventory", "trade_payables", "trade_receivables", "cost_of_goods_sold"] as const;

export function sniffAnnualReport(file: RawFile): number {
  if (file.kind !== "pdf" || !file.pages?.length) return 0;
  const sample = file.pages.slice(0, 400).map((p) => p.text).join("\n");
  const hits = STATEMENT_WORDS.filter((re) => re.test(sample)).length;
  return hits >= 3 ? 0.6 + 0.05 * (hits - 3) : hits * 0.1;
}

export function readAnnualReport(file: RawFile, fyStartMonth: number): DocRead {
  const result = autofillFromPdfPages(file.pages ?? [], { fyStartMonth, sourceFile: file.filename });
  const factor = croreFactor(result.unit.unit);
  const facts: PeriodFact[] = [];
  for (const p of result.periods) {
    if (!p.period_end_date) continue;
    const year = p.period_type === "FY";
    for (const f of FIELDS) {
      const hit = p.fields[f as keyof typeof p.fields];
      if (!hit || typeof hit.value !== "number") continue;
      facts.push({
        period_start: periodStartFor(p.period_end_date, year ? 12 : 3),
        period_end: p.period_end_date,
        grain: year ? "year" : "quarter",
        metric: f,
        dimension_type: "total",
        dimension_key: "",
        value: Math.round(hit.value * factor * 1e7 * 100) / 100,
        unit: "INR",
        source_ref: hit.source,
        confidence: hit.confidence,
      });
    }
  }
  const ends = facts.map((f) => f.period_end).sort();
  return {
    doc_type: "annual_report",
    reader_version: 1,
    period_start: facts.length ? facts.map((f) => f.period_start).sort()[0] : null,
    period_end: ends.length ? ends[ends.length - 1] : null,
    facts,
    findings: [],
    coverage: { periods: [...new Set(result.periods.map((p) => p.period_label ?? p.key))], not_read: [] },
    notes: result.notes,
    summary: { unit: result.unit.unit, pages_used: result.pages_used.length },
  };
}

export const annualReportType: DocType = {
  id: "annual_report",
  label: "Annual report or quarterly results (PDF)",
  version: 1,
  accepts: ["pdf"],
  sniff: sniffAnnualReport,
  read: (file, ctx) => readAnnualReport(file, ctx.fyStartMonth),
  checks: [],
  exportMap: [
    { table: "FactAnnual", metrics: [...FIELDS] },
    { table: "FactQuarterly", metrics: ["revenue_from_operations", "profit_after_tax", "ebitda", "finance_costs"] },
  ],
  importVia: "Import files",
};
