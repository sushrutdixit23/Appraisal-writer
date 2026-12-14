// Sentinel - the figures as analysts keep them: one row per company, period and line, in a plain table that Excel (pivot tables), SQL and Power BI
// all read without help. Built from the same stored statements and the same ratio code as the screens, so a number in the file is the number on the page.
//
// Two tables, and two more for the analyst's own terms when they have entered any:
//   facts      one row per period and line: the reported statement lines, then the ratios computed from them. `kind` says which, and a computed row names
//              its formula, so nobody has to guess how a ratio was made. A line the filing did not give is a blank, never a zero.
//   findings   one row per finding the readers made from the annual report: the page, the printed words, the severity. Never rewritten into a verdict.
//   covenants  one row per covenant per annual statement it was tested on: the limit, the figure, the headroom and the status (covenants.ts).
//   facilities one row per version of each facility's terms as entered (facilities.ts). Limits are in rupees, as entered, and the unit column says so.
//
// Amounts stay in the unit the company reports in (named in the `unit` column), not in whatever the screen was set to: a data file that changes unit
// with a button is a data file that cannot be joined to anything. Ratios that are shares are fractions (0.15, not 15%); format them in the tool.
//
// What this does not do: restate, normalise across companies, or fill a gap. It is the record, tidy.

import { parseChecks } from "./autofill/annualChecks";
import { NOTE_LABEL, parseNotes } from "./autofill/notes";
import { covenantHistory, isAmountMetric, METRIC_INFO, type CovenantRow } from "./covenants";
import { computeRatios, findPriorYear } from "./engine";
import { KIND_LABEL, type FacilityRow } from "./facilities";
import { FIELD_SECTIONS } from "./fields";
import { categoryFor, type FindingCategory } from "./memoParts";
import type { FinancialStatement, Workspace } from "./types";

export type TidyFact = {
  company: string;
  basis: string;
  period_label: string;
  period_end_date: string;
  period_type: string;
  statement: string;
  item_key: string;
  item: string;
  value: number | null;
  unit: string;
  kind: "reported" | "computed";
  note: string;
};

export type TidyFinding = {
  company: string;
  basis: string;
  period_label: string;
  source: "annual report notes" | "auditor's report";
  reader: string;
  severity: "high" | "medium" | "info";
  title: string;
  detail: string;
  page: number | null;
  /** One of the fixed categories the memo and the credit pack group findings by (memoParts.ts). */
  category: FindingCategory;
  /** A stable id: the same finding in the same filing gets the same id in every export, so two downloads can be joined or compared. */
  finding_id: string;
};

/** FNV-1a, 32 bits, as eight hex digits: short, stable and the same in every engine. Not a security hash. */
function stableId(parts: (string | number | null)[]): string {
  let h = 0x811c9dc5;
  for (const ch of parts.map((p) => (p == null ? "" : String(p))).join("|")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `F${h.toString(16).padStart(8, "0")}`;
}

type RatioMeta = { label: string; unit: "fraction" | "x" | "days" | "score"; formula: string };

/** How each computed ratio is named and made. A ratio missing here is still exported, under its id, with no formula text, so a new ratio is never silently dropped. */
export const RATIO_META: Record<string, RatioMeta> = {
  ebitda_margin: { label: "EBITDA margin", unit: "fraction", formula: "EBITDA / revenue from operations" },
  pat_margin: { label: "PAT margin", unit: "fraction", formula: "Profit after tax / revenue from operations" },
  ebit_margin: { label: "EBIT margin", unit: "fraction", formula: "(Profit before tax + finance costs) / revenue from operations" },
  gross_margin: { label: "Gross margin", unit: "fraction", formula: "(Revenue - cost of goods sold) / revenue; only where the filing prints cost of goods" },
  yoy_revenue_growth: { label: "Revenue growth on the year before", unit: "fraction", formula: "Revenue / prior-year revenue - 1" },
  yoy_pat_growth: { label: "PAT growth on the year before", unit: "fraction", formula: "PAT / prior-year PAT - 1" },
  exceptional_item_pct_of_pbt: { label: "Exceptional items as a share of PBT", unit: "fraction", formula: "Exceptional items / profit before tax" },
  current_ratio: { label: "Current ratio", unit: "x", formula: "Current assets / current liabilities" },
  quick_ratio: { label: "Quick ratio", unit: "x", formula: "(Current assets - inventory) / current liabilities" },
  cash_ratio: { label: "Cash ratio", unit: "x", formula: "Cash and equivalents / current liabilities" },
  debt_to_equity: { label: "Debt to equity", unit: "x", formula: "Total debt / total equity" },
  net_debt_to_equity: { label: "Net debt to equity", unit: "x", formula: "(Total debt - cash) / total equity" },
  debt_to_assets: { label: "Debt to assets", unit: "fraction", formula: "Total debt / total assets" },
  working_capital_to_revenue: { label: "Working capital to revenue", unit: "fraction", formula: "(Current assets - current liabilities) / revenue; full years only" },
  inventory_days: { label: "Inventory days", unit: "days", formula: "(Inventory / total expenses) x days in period" },
  receivable_days: { label: "Receivable days", unit: "days", formula: "(Trade receivables / revenue) x days in period" },
  payable_days: { label: "Payable days", unit: "days", formula: "(Trade payables / total expenses) x days in period" },
  cash_conversion_cycle: { label: "Cash conversion cycle", unit: "days", formula: "Inventory days + receivable days - payable days" },
  roe: { label: "Return on equity", unit: "fraction", formula: "PAT / average equity (closing when no prior year); full years only" },
  roce: { label: "Return on capital employed", unit: "fraction", formula: "EBIT / average (total assets - current liabilities); full years only" },
  interest_cover: { label: "Interest cover", unit: "x", formula: "EBIT / finance costs" },
  net_debt_to_ebitda: { label: "Net debt to EBITDA", unit: "x", formula: "(Total debt - cash) / EBITDA; full years only" },
  cfo_to_ebitda: { label: "Cash from operations to EBITDA", unit: "x", formula: "Cash from operations / EBITDA" },
  cfo_to_pat: { label: "Cash from operations to PAT", unit: "x", formula: "Cash from operations / profit after tax" },
  fcf_margin: { label: "Free cash flow margin", unit: "fraction", formula: "(Cash from operations - capex) / revenue; full years only" },
  fcf_conversion: { label: "Free cash flow to PAT", unit: "x", formula: "(Cash from operations - capex) / profit after tax" },
  capex_intensity: { label: "Capex intensity", unit: "fraction", formula: "Capex / revenue; full years only" },
  effective_tax_rate: { label: "Effective tax rate", unit: "fraction", formula: "Tax expense / profit before tax" },
  asset_turnover: { label: "Asset turnover", unit: "x", formula: "Revenue / average total assets; full years only" },
  altman_z: { label: "Altman Z-double-prime score", unit: "score", formula: "Altman's non-manufacturer model; a screen, not a verdict" },
  accrual_ratio: { label: "Accruals ratio", unit: "fraction", formula: "(Profit after tax - cash from operations) / average total assets; full years only. Positive means profit ran ahead of cash" },
  beneish_m: { label: "Beneish M score", unit: "score", formula: "Beneish's eight-variable model; a screen, not a verdict" },
  piotroski_f: { label: "Piotroski F-score", unit: "score", formula: "Count of nine signals that point the right way; a screen, not a verdict" },
};

const SECTION_TITLE: Record<string, string> = { income: "Income statement", balance: "Balance sheet", cashflow: "Cash flow" };

const byDate = (a: FinancialStatement, b: FinancialStatement) => a.period_end_date.localeCompare(b.period_end_date) || a.basis.localeCompare(b.basis);

/** Every period this company has on file, every basis, oldest first. */
export function buildTidyFacts(workspace: Workspace, statements: FinancialStatement[], unitLabel: string): TidyFact[] {
  const own = statements.filter((s) => s.workspace_id === workspace.id).sort(byDate);
  const out: TidyFact[] = [];
  for (const s of own) {
    const head = { company: workspace.company_name, basis: s.basis, period_label: s.period_label, period_end_date: s.period_end_date, period_type: s.period_type };
    for (const section of FIELD_SECTIONS) {
      for (const f of section.fields) {
        const raw = s[f.key];
        out.push({ ...head, statement: SECTION_TITLE[section.id] ?? section.id, item_key: f.key, item: f.label, value: raw == null || Number.isNaN(Number(raw)) ? null : Number(raw), unit: f.key === "shares_outstanding" ? "count" : unitLabel, kind: "reported", note: f.hint ?? "" });
      }
    }
    let ratios: Record<string, number | null> = {};
    try { ratios = computeRatios(s, findPriorYear(s, statements), workspace.sector); } catch { ratios = {}; }
    for (const [id, v] of Object.entries(ratios)) {
      const meta = RATIO_META[id];
      out.push({ ...head, statement: "Ratio", item_key: id, item: meta?.label ?? id, value: v == null || !Number.isFinite(v) ? null : v, unit: meta?.unit ?? "", kind: "computed", note: meta?.formula ?? "" });
    }
  }
  return out;
}

/** The readers' findings for every year that has them, as printed: the page and the words, with the severity the reader gave. */
export function buildTidyFindings(workspace: Workspace, statements: FinancialStatement[]): TidyFinding[] {
  const own = statements.filter((s) => s.workspace_id === workspace.id).sort(byDate);
  const out: TidyFinding[] = [];
  for (const s of own) {
    const head = { company: workspace.company_name, basis: s.basis, period_label: s.period_label };
    const notes = parseNotes(s.annual_report_notes);
    for (const f of notes?.findings ?? []) out.push({ ...head, source: "annual report notes", reader: NOTE_LABEL[f.note], severity: f.severity, title: f.title, detail: f.detail, page: f.page, category: categoryFor("notes", f.note), finding_id: stableId([workspace.id, s.basis, s.period_label, "notes", f.note, f.title, f.page]) });
    const checks = parseChecks(s.annual_report_checks);
    for (const f of checks?.findings ?? []) out.push({ ...head, source: "auditor's report", reader: "Auditor's report", severity: f.severity, title: f.title, detail: f.detail, page: f.page, category: categoryFor("auditor"), finding_id: stableId([workspace.id, s.basis, s.period_label, "auditor", f.title, f.page]) });
  }
  return out;
}

export type TidyCovenant = {
  company: string;
  covenant: string;
  metric: string;
  comparator: string;
  limit_value: number | null;
  period_label: string | null;
  value: number | null;
  headroom: number | null;
  status: string;
  unit: string;
  note: string;
};

export type TidyFacility = {
  company: string;
  facility: string;
  lender: string | null;
  kind: string;
  sanctioned_limit: number;
  effective_from: string;
  review_due_date: string | null;
  margin_stock: number | null;
  margin_receivables: number | null;
  deduct_creditors: string;
  unit: string;
  notes: string | null;
};

/** Each covenant tested on every annual statement on file, by the same code as the Covenants page. A net worth limit is an amount in the company's unit. */
export function buildTidyCovenants(workspace: Workspace, statements: FinancialStatement[], covenants: CovenantRow[], unitLabel: string, today: string): TidyCovenant[] {
  return covenants.flatMap((c) => covenantHistory({ ...c, workspace_id: workspace.id }, statements, workspace, today).map((r) => ({
    company: workspace.company_name, covenant: c.name, metric: METRIC_INFO[c.metric].label, comparator: c.comparator === "max" ? "at most" : "at least", limit_value: c.limit_value,
    period_label: r.period_label, value: r.value == null || !Number.isFinite(r.value) ? null : r.value, headroom: r.headroom == null || !Number.isFinite(r.headroom) ? null : r.headroom,
    status: r.status, unit: isAmountMetric(c.metric) ? unitLabel : "multiple", note: r.reason ?? "",
  })));
}

/** The facility terms as entered, every version, oldest first. */
export function buildTidyFacilities(workspace: Workspace, facilities: FacilityRow[]): TidyFacility[] {
  return [...facilities].sort((a, b) => a.name.localeCompare(b.name) || a.effective_from.localeCompare(b.effective_from)).map((f) => ({
    company: workspace.company_name, facility: f.name, lender: f.lender, kind: KIND_LABEL[f.kind], sanctioned_limit: f.sanctioned_limit, effective_from: f.effective_from,
    review_due_date: f.review_due_date, margin_stock: f.margin_stock, margin_receivables: f.margin_receivables, deduct_creditors: f.deduct_creditors ? "yes" : "no", unit: "Rs", notes: f.notes,
  }));
}

// ---- Text formats ----------------------------------------------------------------------------------------------------

/** A text cell that a spreadsheet could read as a formula (starts with = + - @ or a tab or carriage return) is prefixed so it stays text. */
const defuse = (t: string): string => (/^[=+\-@\t\r]/.test(t) ? `'${t}` : t);
const csvCell = (v: string | number | null): string => {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  const t = defuse(v);
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export const FACT_COLUMNS = ["company", "basis", "period_label", "period_end_date", "period_type", "statement", "item_key", "item", "value", "unit", "kind", "note"] as const;
// New columns go at the end, so a sheet or a script that reads columns by position keeps working.
export const FINDING_COLUMNS = ["company", "basis", "period_label", "source", "reader", "severity", "title", "detail", "page", "category", "finding_id"] as const;
export const COVENANT_TEST_COLUMNS = ["company", "covenant", "metric", "comparator", "limit_value", "period_label", "value", "headroom", "status", "unit", "note"] as const;
export const FACILITY_TERM_COLUMNS = ["company", "facility", "lender", "kind", "sanctioned_limit", "effective_from", "review_due_date", "margin_stock", "margin_receivables", "deduct_creditors", "unit", "notes"] as const;

export function toCsv<T extends Record<string, string | number | null>>(rows: T[], columns: readonly (keyof T & string)[]): string {
  return [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
}

const sqlText = (v: string | null) => (v == null ? "NULL" : `'${v.replace(/'/g, "''")}'`);
const sqlNum = (v: number | null) => (v == null || !Number.isFinite(v) ? "NULL" : String(v));

function inserts(table: string, columns: readonly string[], rows: (string | number | null)[][], chunk = 200): string {
  const lines: string[] = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const values = rows.slice(i, i + chunk).map((r) => `  (${r.map((c) => (typeof c === "number" ? sqlNum(c) : sqlText(c))).join(", ")})`);
    lines.push(`INSERT INTO ${table} (${columns.join(", ")}) VALUES\n${values.join(",\n")};`);
  }
  return lines.join("\n\n");
}

/** A plain-SQL script (CREATE TABLE and INSERT, no vendor syntax beyond column types every engine has) plus a few starter queries as comments. */
export function toSql(facts: TidyFact[], findings: TidyFinding[], terms: { covenants?: TidyCovenant[]; facilities?: TidyFacility[] } = {}): string {
  const head = `-- Sentinel data for one company: reported statement lines, the ratios computed from them, and what the annual report readers found.
-- Amounts are in the unit named in the unit column. Ratios that are shares are fractions (0.15 means 15%). A blank is NULL, never zero.
-- Written for any SQL engine: standard types, no vendor functions. Quotes inside text are doubled.
`;
  const create = `
CREATE TABLE IF NOT EXISTS sentinel_facts (
  company TEXT NOT NULL,
  basis TEXT NOT NULL,
  period_label TEXT NOT NULL,
  period_end_date DATE NOT NULL,
  period_type TEXT NOT NULL,
  statement TEXT NOT NULL,
  item_key TEXT NOT NULL,
  item TEXT NOT NULL,
  value DOUBLE PRECISION,
  unit TEXT,
  kind TEXT NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS sentinel_findings (
  company TEXT NOT NULL,
  basis TEXT NOT NULL,
  period_label TEXT NOT NULL,
  source TEXT NOT NULL,
  reader TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT,
  page INTEGER,
  category TEXT NOT NULL,
  finding_id TEXT NOT NULL
);
`;
  const covenants = terms.covenants ?? [], facilities = terms.facilities ?? [];
  const createTerms = `${covenants.length ? `
CREATE TABLE IF NOT EXISTS sentinel_covenants (
  company TEXT NOT NULL,
  covenant TEXT NOT NULL,
  metric TEXT NOT NULL,
  comparator TEXT NOT NULL,
  limit_value DOUBLE PRECISION,
  period_label TEXT,
  value DOUBLE PRECISION,
  headroom DOUBLE PRECISION,
  status TEXT NOT NULL,
  unit TEXT,
  note TEXT
);
` : ""}${facilities.length ? `
CREATE TABLE IF NOT EXISTS sentinel_facilities (
  company TEXT NOT NULL,
  facility TEXT NOT NULL,
  lender TEXT,
  kind TEXT NOT NULL,
  sanctioned_limit DOUBLE PRECISION NOT NULL,
  effective_from DATE NOT NULL,
  review_due_date DATE,
  margin_stock DOUBLE PRECISION,
  margin_receivables DOUBLE PRECISION,
  deduct_creditors TEXT NOT NULL,
  unit TEXT,
  notes TEXT
);
` : ""}`;
  const factRows = facts.map((f) => FACT_COLUMNS.map((c) => f[c]));
  const findingRows = findings.map((f) => FINDING_COLUMNS.map((c) => f[c]));
  const examples = `
-- Starter queries
-- Revenue and PAT by year:
--   SELECT period_label, item_key, value FROM sentinel_facts
--   WHERE basis = 'consolidated' AND period_type = 'FY' AND item_key IN ('revenue_from_operations', 'profit_after_tax')
--   ORDER BY period_end_date, item_key;
-- Ratios that moved most between the last two years need a self-join on item_key and the earlier period_end_date.
-- High-severity findings with their pages:
--   SELECT period_label, reader, title, page FROM sentinel_findings WHERE severity = 'high' ORDER BY period_label, page;${covenants.length ? `
-- Covenants breached or tight, by year:
--   SELECT period_label, covenant, value, limit_value, status FROM sentinel_covenants WHERE status IN ('breach', 'tight') ORDER BY period_label;` : ""}
`;
  const termRows = [
    covenants.length ? inserts("sentinel_covenants", COVENANT_TEST_COLUMNS, covenants.map((r) => COVENANT_TEST_COLUMNS.map((c) => r[c]))) : "",
    facilities.length ? inserts("sentinel_facilities", FACILITY_TERM_COLUMNS, facilities.map((r) => FACILITY_TERM_COLUMNS.map((c) => r[c]))) : "",
  ].filter(Boolean);
  return [head, create + createTerms, facts.length ? inserts("sentinel_facts", FACT_COLUMNS, factRows) : "-- No statement rows.", findings.length ? inserts("sentinel_findings", FINDING_COLUMNS, findingRows) : "-- No findings on file.", ...termRows, examples].join("\n");
}
