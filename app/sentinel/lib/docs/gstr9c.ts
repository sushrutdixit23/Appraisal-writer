// Sentinel - GSTR-9C, the reconciliation statement a GST registrant with turnover above Rs 5 crore files with its annual return:
// the turnover in its audited financial statements set against the turnover it declared in GSTR-9, line by line, with what is
// left unreconciled; then the same for taxable turnover, tax paid and input tax credit. It is filed per GSTIN, so the turnover
// is the State's share of the company's. Read from the filed PDF's text by the printed row names (the letters were renumbered in
// 2021, so they are not relied on). Not yet tried on a real borrower's file. See docs/doctypes/gstr9c.md.

import { checkGstin } from "./gstin";
import { amountsOn, fyBounds, joinPages, type PagedText } from "./pdfText";
import { DocReadError, type DocFinding, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";

export const GSTR9C_VERSION = 1;
export const GSTR9C_METRICS = ["g9c_turnover_afs", "g9c_turnover_adjusted", "g9c_turnover_gstr9", "g9c_turnover_unreconciled", "g9c_taxable_unreconciled", "g9c_tax_unreconciled", "g9c_itc_unreconciled"];

/** A share of audited turnover left unreconciled above these is a finding: a starting assumption (docs/performance/THRESHOLDS.md). */
export const G9C_UNRECONCILED = { medium: 0.01, high: 0.05 };

const GSTIN_RE = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;

export function sniffGstr9c(file: RawFile): number {
  if (file.kind !== "pdf" && file.kind !== "text") return 0;
  const t = (file.pages ?? [{ num: 1, text: file.text ?? "" }]).slice(0, 6).map((p) => p.text).join("\n");
  return /GSTR-?\s?9C/i.test(t) && /Reconciliation/i.test(t) && /audited/i.test(t) ? 0.95 : 0;
}

type Row = { value: number; page: number; line: string };

/** The last amount on the first line that matches, from `from` on. Amounts only; a row with none is left unread. */
function row(p: PagedText, re: RegExp, from = 0): Row | null {
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  r.lastIndex = from;
  for (let m = r.exec(p.text); m; m = r.exec(p.text)) {
    const end = p.text.indexOf("\n", m.index);
    const line = p.text.slice(m.index, end < 0 ? undefined : end);
    const nums = amountsOn(line.slice(m[0].length));
    if (nums.length) return { value: nums.at(-1)!, page: p.pageAt(m.index), line: line.trim().slice(0, 160) };
  }
  return null;
}

const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function readGstr9c(file: RawFile): DocRead {
  const p = joinPages(file.pages ?? [{ num: 1, text: file.text ?? "" }]);
  if (!/GSTR-?\s?9C/i.test(p.text)) throw new DocReadError("This does not look like a GSTR-9C: the form name was not found.");
  const g = p.text.match(GSTIN_RE)?.[0];
  if (!g || !checkGstin(g).check_ok) throw new DocReadError("This looks like a GSTR-9C, but a valid GSTIN could not be read from it.");
  const fy = p.text.match(/Financial\s+Year\s*:?\s*(20\d\d)\s*-\s*(\d{2,4})/i);
  if (!fy) throw new DocReadError("This looks like a GSTR-9C, but its financial year could not be read.");
  const fyEnd = Number(fy[1]) + 1;
  const label = `FY${String(fyEnd % 100).padStart(2, "0")}`;
  const { period_start, period_end } = fyBounds(fyEnd);

  const t5 = p.text.search(/Reconciliation\s+of\s+(Gross\s+)?turnover/i);
  const t7 = p.text.search(/Reconciliation\s+of\s+taxable\s+turnover/i);
  const t9 = p.text.search(/Reconciliation\s+of\s+rate\s+wise\s+liability|Reconciliation\s+of\s+tax\s+paid/i);
  const t12 = p.text.search(/Reconciliation\s+of\s+(Net\s+)?Input\s+Tax\s+Credit/i);
  const afs = row(p, /Turnover\s*\(including\s+exports\)\s*as\s+per\s+audited\s+financial\s+statements/i, Math.max(0, t5));
  const adjusted = row(p, /Annual\s+turnover\s+after\s+adjustments(\s+as\s+above)?/i, Math.max(0, t5));
  const gstr9 = row(p, /Turnover\s+as\s+declared\s+in\s+Annual\s+Return\s*\(?\s*GSTR-?\s?9\s*\)?/i, Math.max(0, t5));
  const unrec = row(p, /Un-?\s?Reconciled\s+turnover/i, Math.max(0, t5));
  const taxable = t7 >= 0 ? row(p, /Unreconciled\s+taxable\s+turnover/i, t7) : null;
  const tax = t9 >= 0 ? row(p, /Unreconciled\s+(payment\s+of\s+)?(amount|tax)/i, t9) : null;
  const itc = t12 >= 0 ? row(p, /Un-?\s?reconciled\s+ITC/i, t12) : null;

  const facts: PeriodFact[] = [];
  const put = (metric: string, r: Row | null, what: string) => {
    if (!r) return;
    facts.push({ period_start, period_end, grain: "year", metric, dimension_type: "gstin", dimension_key: g, value: r.value, unit: "INR", source_ref: `p.${r.page}, ${what}: "${r.line}"`, confidence: "medium" });
  };
  put("g9c_turnover_afs", afs, "Table 5, turnover per audited financial statements");
  put("g9c_turnover_adjusted", adjusted, "Table 5, annual turnover after adjustments");
  put("g9c_turnover_gstr9", gstr9, "Table 5, turnover declared in GSTR-9");
  // Unreconciled turnover: as printed, or worked out from the two lines it is the difference of.
  const gap = unrec ?? (adjusted && gstr9 ? { value: gstr9.value - adjusted.value, page: gstr9.page, line: "worked out: turnover in GSTR-9 less turnover after adjustments" } : null);
  put("g9c_turnover_unreconciled", gap, "Table 5, unreconciled turnover");
  put("g9c_taxable_unreconciled", taxable, "Table 7, unreconciled taxable turnover");
  put("g9c_tax_unreconciled", tax, "Table 9, unreconciled tax");
  put("g9c_itc_unreconciled", itc, "Table 12, unreconciled ITC");

  const findings: DocFinding[] = [];
  const note = `starting assumption: unreconciled turnover above ${pct(G9C_UNRECONCILED.medium)} of audited turnover medium, above ${pct(G9C_UNRECONCILED.high)} high`;
  if (!afs || !gap) {
    findings.push({ id: `g9c.turnover.${g}`, state: "not_read", severity: "info", title: `${label}, ${g}: turnover reconciliation not read`, detail: `${afs ? "" : "The audited turnover line was not found. "}${gap ? "" : "Neither the unreconciled turnover nor the two lines it comes from were found."}`.trim(), source_ref: null });
  } else {
    const share = afs.value > 0 ? Math.abs(gap.value) / afs.value : 0;
    const level = share > G9C_UNRECONCILED.high ? "high" : share > G9C_UNRECONCILED.medium ? "medium" : null;
    findings.push(level
      ? { id: `g9c.turnover.${g}`, state: "finding", severity: level, title: `${label}, ${g}: ${rs(Math.abs(gap.value))} of turnover is left unreconciled (${pct(share)} of audited turnover)`, detail: `Audited turnover ${rs(afs.value)}${gstr9 ? `, declared in GSTR-9 ${rs(gstr9.value)}` : ""}. The registrant's reasons are in Table 6 of the same form; read them before relying on either figure.`, source_ref: `p.${gap.page}, Table 5`, threshold_note: note }
      : { id: `g9c.turnover.${g}`, state: "clean", severity: "info", title: `${label}, ${g}: audited turnover and the annual return agree within ${pct(G9C_UNRECONCILED.medium)}`, detail: `Audited turnover ${rs(afs.value)}; unreconciled ${rs(gap.value)}.`, source_ref: `p.${gap.page}, Table 5`, threshold_note: note });
  }
  if (tax) {
    findings.push(Math.abs(tax.value) >= 1
      ? { id: `g9c.tax.${g}`, state: "finding", severity: "medium", title: `${label}, ${g}: tax of ${rs(Math.abs(tax.value))} is left unreconciled`, detail: "Table 9 shows tax payable on the audited figures that was not paid in the year's returns, or the other way round. Additional tax found here is paid through DRC-03.", source_ref: `p.${tax.page}, Table 9` }
      : { id: `g9c.tax.${g}`, state: "clean", severity: "info", title: `${label}, ${g}: tax paid agrees with the audited figures`, detail: "Table 9 leaves nothing unreconciled.", source_ref: `p.${tax.page}, Table 9` });
  }
  if (itc && afs) {
    const share = afs.value > 0 ? Math.abs(itc.value) / afs.value : 0;
    findings.push(share > G9C_UNRECONCILED.medium
      ? { id: `g9c.itc.${g}`, state: "finding", severity: share > G9C_UNRECONCILED.high ? "high" : "medium", title: `${label}, ${g}: input tax credit of ${rs(Math.abs(itc.value))} is left unreconciled`, detail: "Credit claimed in the returns that the audited books do not support can be reversed with interest.", source_ref: `p.${itc.page}, Table 12`, threshold_note: note.replace("turnover above", "ITC above") }
      : { id: `g9c.itc.${g}`, state: "clean", severity: "info", title: `${label}, ${g}: input tax credit agrees with the audited books`, detail: `Unreconciled ITC ${rs(itc.value)}.`, source_ref: `p.${itc.page}, Table 12` });
  }

  const notRead = [!afs && "Table 5 audited turnover", !gstr9 && "Table 5 turnover in GSTR-9", !taxable && "Table 7", !tax && "Table 9", !itc && "Table 12"].filter((x): x is string => !!x);
  return {
    doc_type: "gstr9c", reader_version: GSTR9C_VERSION, period_start, period_end, facts, findings,
    coverage: { periods: [label], not_read: notRead },
    notes: ["Read from the PDF's text by the printed row names. The reader has not yet been tried on a real borrower's file; check each figure against its page."],
    summary: { gstin: g, year: label, turnover_afs: afs?.value ?? null, unreconciled: gap?.value ?? null, file: file.filename },
  };
}

export const gstr9cType: DocType = {
  id: "gstr9c",
  label: "GSTR-9C reconciliation statement (filed PDF)",
  version: GSTR9C_VERSION,
  accepts: ["pdf", "text"],
  sniff: sniffGstr9c,
  read: (file) => readGstr9c(file),
  checks: [],
  exportMap: [{ table: "FactAnnual", metrics: GSTR9C_METRICS }],
};
