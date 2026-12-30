// Sentinel - the tax audit report: Form 3CA or 3CB (the auditor's report) with Form 3CD (the statement of particulars under
// section 44AB), as the income tax portal prints it to PDF. It reads the parts a lender uses: the year and PAN, the turnover
// and margins of clause 40, statutory dues and interest not paid by the return's due date (clause 26, section 43B), employees'
// PF and ESI contributions paid late (clause 20(b)), interest on late payments to micro and small suppliers (clause 22), and
// whether the auditor's report carries observations or qualifications. The layout is taken from the form as notified; it has
// not yet been tried on a real borrower's file, so every finding says what it was read from. See docs/doctypes/tax_audit_3cd.md.

import { amountsOn, block, dmy, fyBounds, joinPages, type PagedText } from "./pdfText";
import { DocReadError, type DocFinding, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";

export const TAX_AUDIT_VERSION = 1;
export const TAX_AUDIT_METRICS = [
  "tar_turnover", "tar_turnover_prior", "tar_gross_profit_pct", "tar_net_profit_pct", "tar_stock_pct",
  "tar_43b_unpaid", "tar_43b_unpaid_bank_interest", "tar_43b_unpaid_msme", "tar_pf_esi_late", "tar_msme_interest",
];

const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/;

export function sniffTaxAudit(file: RawFile): number {
  if (file.kind !== "pdf" && file.kind !== "text") return 0;
  const t = (file.pages ?? [{ num: 1, text: file.text ?? "" }]).slice(0, 8).map((p) => p.text).join("\n");
  const form = /FORM\s+NO\.?\s*3CD/i.test(t);
  const sec = /section\s*44AB/i.test(t);
  return form && sec ? 0.95 : form ? 0.6 : 0;
}

type Clause40 = { turnover: number | null; turnover_prior: number | null; gp: number | null; np: number | null; stock: number | null; page: number } | null;

function readYear(t: string): number | null {
  const from = t.match(/Previous\s+year\s+from\s*:?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\s*to\s*:?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})/i);
  const end = from ? dmy(from[2]) : null;
  if (end) return Number(end.slice(0, 4)) + (Number(end.slice(5, 7)) > 3 ? 1 : 0);
  const ay = t.match(/Assessment\s+year\s*:?\s*(20\d\d)\s*-\s*(\d{2,4})/i);
  return ay ? Number(ay[1]) : null; // assessment year 2026-27 is the year ending March 2026
}

function clause40(p: PagedText): Clause40 {
  const b = block(p.text, /\b40\s*[.)]?\s*Details\s+regarding\s+turnover/i, /\n\s*41\s*[.)]?\s/);
  if (!b) return null;
  const line = (re: RegExp) => b.text.split("\n").find((l) => re.test(l));
  const nums = (re: RegExp) => { const l = line(re); return l ? amountsOn(l.replace(re, " ")) : []; };
  const t = nums(/Total\s+turnover(\s+of\s+the\s+assessee)?/i);
  const pick = (re: RegExp) => nums(re)[0] ?? null;
  return {
    turnover: t[0] ?? null, turnover_prior: t[1] ?? null,
    gp: pick(/Gross\s+profit\s*\/\s*Turnover/i), np: pick(/Net\s+profit\s*\/\s*Turnover/i), stock: pick(/Stock[\s-]*in[\s-]*trade\s*\/\s*Turnover/i),
    page: p.pageAt(b.index),
  };
}

type Due = { section: string; nature: string; amount: number; kind: "bank_interest" | "msme" | "statutory" };

/** Clause 26 (i)(B)(b): sums under section 43B incurred in the year and not paid by the due date of the return. */
function unpaid43b(p: PagedText): { items: Due[]; page: number } | null {
  const c26 = block(p.text, /\b26\s*[.)]?\s*In\s+respect\s+of\s+any\s+sum\s+referred\s+to/i, /\n\s*27\s*[.)]?\s/, 12000);
  if (!c26) return null;
  const notPaid = c26.text.search(/not\s+paid\s+on\s+or\s+before\s+the\s+aforesaid\s+date/i);
  const items: Due[] = [];
  if (notPaid >= 0) {
    for (const l of c26.text.slice(notPaid).split("\n").slice(1)) {
      if (/^\s*(\(ii\)|State\s+whether|27\s*[.)]?\s)/i.test(l)) break;
      const m = l.match(/43B\s*\(\s*([a-h]{1,2})\s*\)/i);
      if (!m) continue;
      const amount = amountsOn(l.slice(m.index! + m[0].length)).at(-1);
      if (amount == null || amount === 0) continue;
      const letter = m[1].toLowerCase();
      const kind = letter === "d" || letter === "e" || letter === "da" ? "bank_interest" : letter === "h" ? "msme" : "statutory";
      items.push({ section: `43B(${letter})`, nature: l.slice(m.index! + m[0].length).replace(/[\d,.()\s]+$/, "").trim().slice(0, 120), amount, kind });
    }
  }
  return { items, page: p.pageAt(c26.index) };
}

type Late = { fund: string; received: number; due: string; paid: string; days: number };

/** Clause 20(b): employees' contributions to PF, ESI and other funds, with the due date and the date actually paid. */
function lateContributions(p: PagedText): { items: Late[]; rows: number; page: number } | null {
  const b = block(p.text, /\(b\)\s*Details\s+of\s+contributions\s+received\s+from\s+employees/i, /\n\s*21\s*[.)]?\s|\n\s*\(a\)\s*Please\s+furnish/i, 8000);
  if (!b) return null;
  const items: Late[] = [];
  let rows = 0;
  for (const l of b.text.split("\n")) {
    const dates = [...l.matchAll(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/g)].map((m) => dmy(m[0]));
    if (dates.length < 2 || !dates[0] || !dates.at(-1)) continue;
    rows++;
    const due = dates[0]!, paid = dates.at(-1)!;
    const days = Math.round((Date.parse(`${paid}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
    const received = amountsOn(l.split(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/)[0])[0] ?? 0;
    if (days > 0) items.push({ fund: l.split(/\d/)[0].trim().slice(0, 60) || "Fund", received, due, paid, days });
  }
  return { items, rows, page: p.pageAt(b.index) };
}

/** Clause 22: interest under section 23 of the MSMED Act, 2006, not allowable: the borrower paid its micro and small suppliers late. */
function msmeInterest(p: PagedText): { amount: number; page: number } | null {
  const b = block(p.text, /\b22\s*[.)]?\s*Amount\s+of\s+interest\s+inadmissible\s+under\s+section\s+23\s+of\s+the\s+Micro/i, /\n\s*23\s*[.)]?\s/, 1500);
  if (!b) return null;
  const after = b.text.replace(/^[\s\S]*?Development\s+Act,?\s*2006\.?/i, "");
  const a = amountsOn(after)[0];
  return { amount: a ?? 0, page: p.pageAt(b.index) };
}

/** Form 3CA or 3CB: whether the auditor reports observations or qualifications. */
function observations(p: PagedText): { said: string | null; page: number } | null {
  const m = /subject\s+to\s+the\s+following\s+observations\s*\/?\s*(comments,?\s*)?(discrepancies,?\s*)?(inconsistencies)?[^:]*:\s*([\s\S]{0,600})/i.exec(p.text);
  if (!m) return null;
  const body = m[4].split(/\n\s*\n|\n\s*(Place|Date|For\s+[A-Z])/)[0].replace(/\s+/g, " ").trim();
  const none = !body || /^(nil|none|no\s+(such\s+)?(observations|qualifications)|not\s+applicable|-|na)\b\.?/i.test(body);
  return { said: none ? null : body.slice(0, 400), page: p.pageAt(m.index) };
}

/** A percentage as printed (24.50) kept as a fraction (0.245), rounded so 14.8 does not become 0.14800000000000002. */
const frac = (v: number | null) => (v == null ? null : Math.round(v * 1e4) / 1e6);
const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;

export function readTaxAudit(file: RawFile): DocRead {
  const pages = file.pages ?? [{ num: 1, text: file.text ?? "" }];
  const p = joinPages(pages);
  if (!/FORM\s+NO\.?\s*3CD/i.test(p.text)) throw new DocReadError("This does not look like a tax audit report: Form No. 3CD was not found.");
  const fyEnd = readYear(p.text);
  if (!fyEnd) throw new DocReadError("This looks like a tax audit report, but its previous year (or assessment year) could not be read.");
  const pan = p.text.match(PAN_RE)?.[0] ?? null;
  const name = p.text.match(/Name\s+of\s+the\s+assessee\s*:?\s*([^\n]{2,90})/i)?.[1].trim() ?? null;
  const { period_start, period_end } = fyBounds(fyEnd);
  const facts: PeriodFact[] = [];
  const put = (metric: string, value: number | null, ref: string, unit = "INR") => {
    if (value == null) return;
    facts.push({ period_start, period_end, grain: "year", metric, dimension_type: "total", dimension_key: "", value, unit, source_ref: ref, confidence: "medium" });
  };
  const findings: DocFinding[] = [];
  const notRead: string[] = [];
  const label = `FY${String(fyEnd % 100).padStart(2, "0")}`;

  const c40 = clause40(p);
  if (c40) {
    put("tar_turnover", c40.turnover, `p.${c40.page}, clause 40, total turnover`);
    put("tar_turnover_prior", c40.turnover_prior, `p.${c40.page}, clause 40, total turnover, preceding year`);
    put("tar_gross_profit_pct", frac(c40.gp), `p.${c40.page}, clause 40, gross profit / turnover`, "pct");
    put("tar_net_profit_pct", frac(c40.np), `p.${c40.page}, clause 40, net profit / turnover`, "pct");
    put("tar_stock_pct", frac(c40.stock), `p.${c40.page}, clause 40, stock-in-trade / turnover`, "pct");
  } else notRead.push("clause 40 (turnover and margins)");

  const c26 = unpaid43b(p);
  if (!c26) {
    notRead.push("clause 26 (section 43B)");
    findings.push({ id: "3cd.unpaid_43b", state: "not_read", severity: "info", title: "Clause 26 (section 43B) not read", detail: "The clause was not found in the text of this file.", source_ref: null });
  } else {
    const total = c26.items.reduce((s, d) => s + d.amount, 0);
    const bank = c26.items.filter((d) => d.kind === "bank_interest");
    const msme = c26.items.filter((d) => d.kind === "msme");
    put("tar_43b_unpaid", total, `p.${c26.page}, clause 26 (i)(B)(b)`);
    put("tar_43b_unpaid_bank_interest", bank.reduce((s, d) => s + d.amount, 0), `p.${c26.page}, clause 26, 43B(d)/(e)`);
    put("tar_43b_unpaid_msme", msme.reduce((s, d) => s + d.amount, 0), `p.${c26.page}, clause 26, 43B(h)`);
    findings.push(c26.items.length === 0
      ? { id: "3cd.unpaid_43b", state: "clean", severity: "info", title: `${label}: no statutory dues or interest under section 43B left unpaid at the return's due date`, detail: "Clause 26 lists nothing under (B)(b), not paid on or before the due date.", source_ref: `p.${c26.page}, clause 26` }
      : {
        id: "3cd.unpaid_43b", state: "finding", severity: bank.length || msme.length ? "high" : "medium",
        title: bank.length
          ? `${label}: interest due to banks or financial institutions was not paid by the return's due date`
          : msme.length ? `${label}: payments due to micro and small suppliers were not made in time (section 43B(h))` : `${label}: statutory dues of ${rs(total)} were not paid by the return's due date`,
        detail: `${c26.items.slice(0, 6).map((d) => `${d.section} ${d.nature ? `${d.nature}: ` : ""}${rs(d.amount)}`).join("; ")}. Unpaid interest to a lender is a sign of stress the lender should already know of; ask whether it was paid since.`,
        source_ref: `p.${c26.page}, clause 26 (i)(B)(b)`,
      });
  }

  const c20 = lateContributions(p);
  if (!c20) {
    notRead.push("clause 20(b) (employees' contributions)");
    findings.push({ id: "3cd.pf_esi_late", state: "not_read", severity: "info", title: "Clause 20(b) (employees' PF and ESI) not read", detail: "The clause was not found in the text of this file.", source_ref: null });
  } else if (c20.rows === 0) {
    findings.push({ id: "3cd.pf_esi_late", state: "not_applicable", severity: "info", title: `${label}: no employees' contributions listed in clause 20(b)`, detail: "The table has no rows with a due date and a payment date.", source_ref: `p.${c20.page}, clause 20(b)` });
  } else {
    const late = c20.items.reduce((s, x) => s + x.received, 0);
    put("tar_pf_esi_late", late, `p.${c20.page}, clause 20(b)`);
    findings.push(c20.items.length === 0
      ? { id: "3cd.pf_esi_late", state: "clean", severity: "info", title: `${label}: employees' PF and ESI contributions were paid by their due dates`, detail: `All ${c20.rows} rows of clause 20(b) were paid on or before the due date.`, source_ref: `p.${c20.page}, clause 20(b)` }
      : { id: "3cd.pf_esi_late", state: "finding", severity: "medium", title: `${label}: ${c20.items.length} of ${c20.rows} employees' contributions were paid late`, detail: `${c20.items.slice(0, 5).map((x) => `${x.fund} due ${x.due}, paid ${x.paid} (${x.days} days late)`).join("; ")}. Money deducted from salaries and held back is a sign of tight cash.`, source_ref: `p.${c20.page}, clause 20(b)` });
  }

  const c22 = msmeInterest(p);
  if (c22) {
    put("tar_msme_interest", c22.amount, `p.${c22.page}, clause 22`);
    findings.push(c22.amount > 0
      ? { id: "3cd.msme_interest", state: "finding", severity: "medium", title: `${label}: interest of ${rs(c22.amount)} on late payments to micro and small suppliers`, detail: "Clause 22 reports interest under section 23 of the MSMED Act, which arises only when suppliers were paid after the agreed or 45-day limit.", source_ref: `p.${c22.page}, clause 22` }
      : { id: "3cd.msme_interest", state: "clean", severity: "info", title: `${label}: no interest on late payments to micro and small suppliers`, detail: "Clause 22 reports nil.", source_ref: `p.${c22.page}, clause 22` });
  } else notRead.push("clause 22 (MSMED Act interest)");

  const obs = observations(p);
  if (obs) {
    findings.push(obs.said
      ? { id: "3cd.observations", state: "finding", severity: "medium", title: `${label}: the tax auditor's report carries observations or qualifications`, detail: `"${obs.said}"`, source_ref: `p.${obs.page}, Form 3CA/3CB` }
      : { id: "3cd.observations", state: "clean", severity: "info", title: `${label}: the tax auditor's report has no observations or qualifications`, detail: "The report says nil or none where observations would be listed.", source_ref: `p.${obs.page}, Form 3CA/3CB` });
  }

  return {
    doc_type: "tax_audit_3cd",
    reader_version: TAX_AUDIT_VERSION,
    period_start, period_end, facts, findings,
    coverage: { periods: [label], not_read: notRead },
    notes: ["Read from the PDF's text by the form's clause numbers. The reader has not yet been tried on a real borrower's file; check each figure against its page."],
    summary: { form: "3CD", year: label, pan, name, turnover: c40?.turnover ?? null, file: file.filename },
  };
}

export const taxAuditType: DocType = {
  id: "tax_audit_3cd",
  label: "Tax audit report (Form 3CA/3CB with 3CD, PDF)",
  version: TAX_AUDIT_VERSION,
  accepts: ["pdf", "text"],
  sniff: sniffTaxAudit,
  read: (file) => readTaxAudit(file),
  checks: [],
  exportMap: [{ table: "FactAnnual", metrics: TAX_AUDIT_METRICS }],
};
