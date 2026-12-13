// Sentinel - GSTR-3B reader. One return is one GSTIN for one month. It reads the portal's JSON (sup_details, itc_elg,
// intr_ltfee) and the filed-return PDF (table 3.1 rows (a) to (e), table 4 net ITC, table 5.1 interest and late fee).
// Rule-based: every figure keeps its table and row, a row the reader cannot find stays blank, and turnover is worked out only
// when row (a) was read. Cross-month checks (missing months, how many months paid a late fee, several PANs) live in
// lib/performance/monthly.ts, because they need every return on file, not one.

import { checkGstin } from "./gstin";
import { monthBounds } from "./facts";
import { DocReadError, type Confidence, type DocFinding, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";

export const GSTR3B_VERSION = 1;

/** Taxable value and taxes of one row of table 3.1, in rupees. */
type Row = { txval: number | null; iamt: number | null; camt: number | null; samt: number | null; csamt: number | null; ref: string; confidence: Confidence };

export type Gstr3bReturn = {
  gstin: string;
  year: number;
  month: number; // 1-12
  legal_name: string | null;
  rows: Partial<Record<"a" | "b" | "c" | "d" | "e", Row>>;
  itc_net: { total: number | null; ref: string } | null;
  interest: number | null;
  late_fee: number | null;
  fee_ref: string | null;
  source: "json" | "pdf";
};

const ROW_METRIC = { a: "gst_taxable_outward", b: "gst_zero_rated", c: "gst_nil_exempt", d: "gst_inward_reverse_charge", e: "gst_non_gst" } as const;

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(/,/g, "")))) return Number(v.replace(/,/g, ""));
  return null;
};

// ---- JSON ------------------------------------------------------------------------------------------------------------

type JsonRow = { txval?: unknown; iamt?: unknown; camt?: unknown; samt?: unknown; csamt?: unknown };
type Json3b = { gstin?: unknown; ret_period?: unknown; sup_details?: Record<string, JsonRow>; itc_elg?: { itc_net?: JsonRow }; intr_ltfee?: { intr_details?: JsonRow; ltfee_details?: JsonRow } };
const JSON_ROW = { a: "osup_det", b: "osup_zero", c: "osup_nil_exmp", d: "isup_rev", e: "osup_nongst" } as const;

const isJson3b = (j: unknown): j is Json3b => !!j && typeof j === "object" && typeof (j as Json3b).gstin === "string" && typeof (j as Json3b).ret_period === "string" && typeof (j as Json3b).sup_details === "object";

const taxSum = (r: JsonRow | undefined): number | null => {
  if (!r) return null;
  const parts = [r.iamt, r.camt, r.samt, r.csamt].map(num);
  return parts.every((p) => p == null) ? null : parts.reduce<number>((a, b) => a + (b ?? 0), 0);
};

export function fromJson(j: Json3b): Gstr3bReturn | null {
  const rp = String(j.ret_period);
  if (!/^(0[1-9]|1[0-2])20\d\d$/.test(rp)) return null;
  const rows: Gstr3bReturn["rows"] = {};
  for (const k of ["a", "b", "c", "d", "e"] as const) {
    const r = j.sup_details?.[JSON_ROW[k]];
    if (!r || typeof r !== "object") continue;
    rows[k] = { txval: num(r.txval), iamt: num(r.iamt), camt: num(r.camt), samt: num(r.samt), csamt: num(r.csamt), ref: `JSON sup_details.${JSON_ROW[k]} (table 3.1 (${k}))`, confidence: "high" };
  }
  const net = j.itc_elg?.itc_net;
  return {
    gstin: String(j.gstin).toUpperCase(),
    month: Number(rp.slice(0, 2)),
    year: Number(rp.slice(2)),
    legal_name: null,
    rows,
    itc_net: net ? { total: taxSum(net), ref: "JSON itc_elg.itc_net (table 4 C)" } : null,
    interest: taxSum(j.intr_ltfee?.intr_details),
    late_fee: taxSum(j.intr_ltfee?.ltfee_details),
    fee_ref: j.intr_ltfee ? "JSON intr_ltfee (table 5.1)" : null,
    source: "json",
  };
}

// ---- PDF -------------------------------------------------------------------------------------------------------------

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const AMOUNT = /^-?\d{1,3}(?:,\d{2,3})*(?:\.\d+)?$|^-?\d+(?:\.\d+)?$/;
const GSTIN_RE = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z][A-Z][0-9A-Z])\b/;

// Each row's label as printed, loose about spacing and line breaks. The next row's label ends the row.
const PDF_ROWS: { k: "a" | "b" | "c" | "d" | "e"; re: RegExp }[] = [
  { k: "a", re: /\(a\)\s*Outward\s+taxable\s+supplies\s*\(\s*other\s+than\s+zero\s+rated,?\s*nil\s+rated\s+and\s+exempted\s*\)/i },
  { k: "b", re: /\(b\)\s*Outward\s+taxable\s+supplies\s*\(\s*zero\s+rated\s*\)/i },
  { k: "c", re: /\(c\)\s*Other\s+outward\s+supplies\s*\(\s*nil\s+rated,?\s*exempted\s*\)/i },
  { k: "d", re: /\(d\)\s*Inward\s+supplies\s*\(\s*liable\s+to\s+reverse\s+charge\s*\)/i },
  { k: "e", re: /\(e\)\s*Non-?\s*GST\s+outward\s+supplies/i },
];

/** Amount and dash tokens straight after a label, up to the next label or 8 tokens. */
function tokensAfter(text: string, from: number): string[] {
  const out: string[] = [];
  for (const t of text.slice(from, from + 400).split(/\s+/)) {
    if (!t) continue;
    if (t === "-" || AMOUNT.test(t)) out.push(t);
    else if (out.length) break; // the first word after the numbers ends the row
    if (out.length === 5) break;
  }
  return out;
}

const amt = (t: string | undefined): number | null => (t == null || t === "-" ? null : num(t));

export function fromPdfText(pages: { num: number; text: string }[]): Gstr3bReturn | null {
  const text = pages.map((p) => p.text).join("\n");
  if (!/GSTR-?\s?3B/i.test(text)) return null;
  const g = text.match(GSTIN_RE);
  const y = text.match(/Year\s*(20\d\d)\s*-\s*(\d{2,4})/i);
  const m = text.match(/(?:Period|Month)\s*[:\-]?\s*(January|February|March|April|May|June|July|August|September|October|November|December)/i);
  if (!g || !y || !m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  const year = month >= 4 ? Number(y[1]) : Number(y[1]) + 1; // GST years run April to March
  const pageOf = (idx: number) => {
    let at = 0;
    for (const p of pages) {
      at += p.text.length + 1;
      if (idx < at) return p.num;
    }
    return pages[pages.length - 1]?.num ?? 1;
  };
  const rows: Gstr3bReturn["rows"] = {};
  for (const { k, re } of PDF_ROWS) {
    const hit = re.exec(text);
    if (!hit) continue;
    const toks = tokensAfter(text, hit.index + hit[0].length);
    if (!toks.length) continue;
    const five = toks.length === 5;
    rows[k] = {
      txval: amt(toks[0]),
      iamt: five ? amt(toks[1]) : null,
      camt: five ? amt(toks[2]) : null,
      samt: five ? amt(toks[3]) : null,
      csamt: five ? amt(toks[4]) : null,
      ref: `p.${pageOf(hit.index)}, table 3.1 (${k})`,
      confidence: five ? "high" : "medium",
    };
  }
  const net = /\(C\)\s*Net\s+ITC\s+Available\s*\(\s*A\s*\)\s*-\s*\(\s*B\s*\)/i.exec(text);
  const netToks = net ? tokensAfter(text, net.index + net[0].length) : [];
  const fee = /5\.1\s*Interest\s+and\s+Late\s+fee/i.exec(text);
  const after = fee ? text.slice(fee.index, fee.index + 1200) : "";
  const intr = /\bInterest\b(?!\s+and)/i.exec(after.slice(30));
  const late = /\bLate\s+fee\b/i.exec(after.slice(30));
  const sumOf = (toks: string[]) => (toks.some((t) => t !== "-") ? toks.reduce((s, t) => s + (amt(t) ?? 0), 0) : null);
  const name = text.match(/Legal\s+name\s+of\s+the\s+registered\s+person\s*[:\-]?\s*([^\n]{2,120})/i);
  return {
    gstin: g[1],
    year,
    month,
    legal_name: name ? name[1].trim() : null,
    rows,
    itc_net: net ? { total: sumOf(netToks.slice(0, 4)), ref: `p.${pageOf(net.index)}, table 4 (C)` } : null,
    interest: intr ? sumOf(tokensAfter(after, 30 + intr.index + intr[0].length).slice(0, 4)) : null,
    late_fee: late ? sumOf(tokensAfter(after, 30 + late.index + late[0].length).slice(0, 4)) : null,
    fee_ref: fee ? `p.${pageOf(fee.index)}, table 5.1` : null,
    source: "pdf",
  };
}

// ---- facts and findings ----------------------------------------------------------------------------------------------

export function returnToRead(r: Gstr3bReturn, filename: string): DocRead {
  const { period_start, period_end } = monthBounds(r.year, r.month);
  const check = checkGstin(r.gstin);
  const facts: PeriodFact[] = [];
  const fact = (metric: string, value: number | null, source_ref: string, confidence: Confidence): PeriodFact => ({ period_start, period_end, grain: "month", metric, dimension_type: "gstin", dimension_key: check.gstin, value, unit: "INR", source_ref, confidence });
  const notRead: string[] = [];
  for (const k of ["a", "b", "c", "d", "e"] as const) {
    const row = r.rows[k];
    if (!row) { notRead.push(`table 3.1 (${k})`); continue; }
    facts.push(fact(ROW_METRIC[k], row.txval, row.ref, row.confidence));
    if (k === "a" || k === "b") {
      const tax = [row.iamt, row.camt, row.samt, row.csamt];
      if (tax.some((t) => t != null)) facts.push(fact(`${ROW_METRIC[k]}_tax`, tax.reduce<number>((s, t) => s + (t ?? 0), 0), row.ref, row.confidence));
    }
  }
  const a = r.rows.a?.txval;
  if (a != null) {
    const missing = (["b", "c", "e"] as const).filter((k) => r.rows[k]?.txval == null && !r.rows[k]);
    const turnover = a + (["b", "c", "e"] as const).reduce((s, k) => s + (r.rows[k]?.txval ?? 0), 0);
    facts.push(fact("gst_turnover", Math.round(turnover * 100) / 100, `table 3.1 (a)+(b)+(c)+(e)${missing.length ? `; rows ${missing.map((k) => `(${k})`).join(", ")} not found, counted as nil` : ""}`, missing.length ? "medium" : r.rows.a!.confidence));
  }
  if (r.itc_net && r.itc_net.total != null) facts.push(fact("gst_itc_net", r.itc_net.total, r.itc_net.ref, "high"));
  if (r.fee_ref) {
    facts.push(fact("gst_interest", r.interest, r.fee_ref, r.source === "json" ? "high" : "medium"));
    facts.push(fact("gst_late_fee", r.late_fee, r.fee_ref, r.source === "json" ? "high" : "medium"));
  } else notRead.push("table 5.1");

  const label = new Date(Date.UTC(r.year, r.month - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const findings: DocFinding[] = [];
  if (!check.check_ok) {
    findings.push({ id: "gstr3b.gstin_check", state: "finding", severity: "medium", title: `GSTIN ${check.gstin} fails its check digit`, detail: "A GSTIN whose last character does not match the other fourteen was almost always misread or mistyped. Check it against the registration certificate before relying on this return.", source_ref: r.source === "pdf" ? "return header" : "JSON gstin" });
  }
  const fees = (r.interest ?? 0) + (r.late_fee ?? 0);
  if (r.fee_ref) {
    findings.push(
      fees > 0
        ? { id: "gstr3b.interest_late_fee", state: "finding", severity: "medium", title: `${label}: interest or late fee of Rs ${fees.toLocaleString("en-IN")}`, detail: `Interest Rs ${(r.interest ?? 0).toLocaleString("en-IN")}, late fee Rs ${(r.late_fee ?? 0).toLocaleString("en-IN")}. A return filed or paid late is an early warning sign of delay in paying dues (RBI early warning item 13).`, source_ref: r.fee_ref, threshold_note: "starting assumption: any month" }
        : { id: "gstr3b.interest_late_fee", state: "clean", severity: "info", title: `${label}: no interest or late fee`, detail: "Table 5.1 shows nothing paid.", source_ref: r.fee_ref },
    );
  }
  if (a == null) findings.push({ id: "gstr3b.turnover", state: "not_read", severity: "info", title: `${label}: taxable outward supplies not read`, detail: "Table 3.1 row (a) was not found, so turnover for this month is left blank, not zero.", source_ref: null });

  return {
    doc_type: "gstr3b",
    reader_version: GSTR3B_VERSION,
    period_start,
    period_end,
    facts,
    findings,
    coverage: { periods: [period_start.slice(0, 7)], not_read: notRead },
    notes: r.source === "pdf" ? ["Read from the PDF's text; amounts where a column was blank are kept as blanks."] : [],
    summary: { gstin: check.gstin, state: check.state, pan: check.pan, month: period_start.slice(0, 7), legal_name: r.legal_name, source: r.source, file: filename },
  };
}

function parseJson(file: RawFile): Gstr3bReturn[] {
  try {
    const j = JSON.parse(file.text ?? file.buffer.toString("utf8")) as unknown;
    const list = Array.isArray(j) ? j : [j];
    return list.filter(isJson3b).map(fromJson).filter((r): r is Gstr3bReturn => r !== null);
  } catch {
    return [];
  }
}

export function sniffGstr3b(file: RawFile): number {
  if (file.kind === "json") {
    const t = file.text ?? "";
    return /"ret_period"/.test(t) && /"sup_details"/.test(t) ? 0.95 : 0;
  }
  if (file.kind === "pdf") {
    const t = (file.pages ?? []).slice(0, 6).map((p) => p.text).join("\n");
    return /GSTR-?\s?3B/i.test(t) && /3\.1/.test(t) && /Outward\s+taxable\s+supplies/i.test(t) ? 0.9 : 0;
  }
  return 0;
}

export function readGstr3b(file: RawFile): DocRead {
  const returns = file.kind === "json" ? parseJson(file) : file.kind === "pdf" ? [fromPdfText(file.pages ?? [])].filter((r): r is Gstr3bReturn => r !== null) : [];
  if (!returns.length) throw new DocReadError("This looks like a GSTR-3B but its GSTIN, year or month could not be read.");
  if (returns.length === 1) return returnToRead(returns[0], file.filename);
  // A JSON array of several returns: one read covering them all.
  const reads = returns.map((r) => returnToRead(r, file.filename));
  const starts = reads.map((r) => r.period_start!).sort();
  const ends = reads.map((r) => r.period_end!).sort();
  return {
    doc_type: "gstr3b",
    reader_version: GSTR3B_VERSION,
    period_start: starts[0],
    period_end: ends[ends.length - 1],
    facts: reads.flatMap((r) => r.facts),
    findings: reads.flatMap((r) => r.findings.map((f) => ({ ...f, id: `${f.id}.${r.period_start!.slice(0, 7)}.${r.summary.gstin}` }))),
    coverage: { periods: [...new Set(reads.flatMap((r) => r.coverage.periods))].sort(), not_read: [...new Set(reads.flatMap((r) => r.coverage.not_read))] },
    notes: [`${returns.length} returns in one file.`],
    summary: { gstin: [...new Set(reads.map((r) => String(r.summary.gstin)))].join(", "), returns: returns.length, source: "json", file: file.filename },
  };
}

export const GSTR3B_METRICS = ["gst_turnover", "gst_taxable_outward", "gst_taxable_outward_tax", "gst_zero_rated", "gst_zero_rated_tax", "gst_nil_exempt", "gst_inward_reverse_charge", "gst_non_gst", "gst_itc_net", "gst_interest", "gst_late_fee"];

export const gstr3bType: DocType = {
  id: "gstr3b",
  label: "GSTR-3B monthly return (portal JSON or filed PDF)",
  version: GSTR3B_VERSION,
  accepts: ["json", "pdf"],
  sniff: sniffGstr3b,
  read: (file) => readGstr3b(file),
  checks: [],
  exportMap: [
    { table: "FactMonthly", metrics: GSTR3B_METRICS },
    { table: "FactByState", metrics: ["gst_turnover"] },
  ],
};
