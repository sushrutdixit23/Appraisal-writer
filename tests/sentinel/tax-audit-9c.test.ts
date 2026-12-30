// The tax audit report (Form 3CA/3CB with 3CD) and GSTR-9C readers, on made-up files laid out as the portals print them.
// Every check shows its states: clean, finding, not read and (where it applies) not applicable.
import test from "node:test";
import assert from "node:assert/strict";
import { readTaxAudit, sniffTaxAudit } from "../../app/sentinel/lib/docs/taxAudit";
import { readGstr9c, sniffGstr9c } from "../../app/sentinel/lib/docs/gstr9c";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { DocReadError, type RawFile } from "../../app/sentinel/lib/docs/types";
import { GSTIN, PAN, pages3cd, pages9c } from "./fixtures/tax/make";

const pdf = (pages: { num: number; text: string }[], filename = "file.pdf"): RawFile => ({ buffer: Buffer.from(""), filename, mimeType: "application/pdf", kind: "pdf", pages });
const fact = (r: { facts: { metric: string; value: number | null }[] }, m: string) => r.facts.find((f) => f.metric === m)?.value;
const finding = (r: { findings: { id: string; state: string; severity: string; title: string; detail: string }[] }, id: string) => r.findings.find((f) => f.id === id || f.id.startsWith(id + "."));

test("3CD: recognised, with its year, PAN, name and the clause 40 turnover and margins", () => {
  const f = pdf(pages3cd());
  assert.equal(sniffTaxAudit(f), 0.95);
  const d = detectDocType(f);
  assert.equal(d.status, "matched");
  assert.equal(d.status === "matched" && d.type.id, "tax_audit_3cd");
  const r = readTaxAudit(f);
  assert.deepEqual([r.period_start, r.period_end], ["2025-04-01", "2026-03-31"]);
  assert.equal(r.summary.pan, PAN);
  assert.equal(r.summary.name, "Zenith Polymers Private Limited");
  assert.equal(fact(r, "tar_turnover"), 1_25_40_00_000);
  assert.equal(fact(r, "tar_turnover_prior"), 1_10_20_00_000);
  assert.equal(fact(r, "tar_gross_profit_pct"), 0.245); // printed as a percentage, kept as a fraction
  assert.equal(fact(r, "tar_net_profit_pct"), 0.062);
  assert.equal(fact(r, "tar_stock_pct"), 0.148);
  // The assessment year alone gives the same year.
  assert.equal(readTaxAudit(pdf(pages3cd({ ay: true }))).period_end, "2026-03-31");
});

test("3CD clause 26: nothing unpaid is clean; unpaid bank interest is high; unpaid tax alone is medium; a missing clause is not read", () => {
  assert.equal(finding(readTaxAudit(pdf(pages3cd())), "3cd.unpaid_43b")?.state, "clean");
  const bank = readTaxAudit(pdf(pages3cd({ unpaid: ["43B(e) Any sum payable as interest on any loan or advances from a scheduled bank 18,40,000", "43B(b) Any sum payable as employer contribution to provident fund 2,10,000"] })));
  const b = finding(bank, "3cd.unpaid_43b")!;
  assert.equal(b.severity, "high");
  assert.match(b.title, /interest due to banks/);
  assert.equal(fact(bank, "tar_43b_unpaid"), 20_50_000);
  assert.equal(fact(bank, "tar_43b_unpaid_bank_interest"), 18_40_000);
  const tax = finding(readTaxAudit(pdf(pages3cd({ unpaid: ["43B(a) Any sum payable by way of tax, duty, cess or fee 75,000"] }))), "3cd.unpaid_43b")!;
  assert.equal(tax.severity, "medium");
  const msme = finding(readTaxAudit(pdf(pages3cd({ unpaid: ["43B(h) Any sum payable to a micro or small enterprise beyond the time limit 9,00,000"] }))), "3cd.unpaid_43b")!;
  assert.equal(msme.severity, "high");
  assert.equal(finding(readTaxAudit(pdf(pages3cd({ noClause26: true }))), "3cd.unpaid_43b")?.state, "not_read");
});

test("3CD clause 20(b), clause 22 and the auditor's observations", () => {
  const clean = readTaxAudit(pdf(pages3cd()));
  assert.equal(finding(clean, "3cd.pf_esi_late")?.state, "clean");
  assert.equal(finding(clean, "3cd.msme_interest")?.state, "clean");
  assert.equal(finding(clean, "3cd.observations")?.state, "clean");
  const bad = readTaxAudit(pdf(pages3cd({ late: true, msme: 3_40_000, observations: "The company has not maintained a stock register for the traded goods; quantitative details in clause 35 are as certified by the management." })));
  const late = finding(bad, "3cd.pf_esi_late")!;
  assert.equal(late.state, "finding");
  assert.match(late.title, /1 of 2 employees' contributions were paid late/);
  assert.match(late.detail, /48 days late/);
  assert.equal(fact(bad, "tar_pf_esi_late"), 1_20_000);
  assert.equal(finding(bad, "3cd.msme_interest")?.state, "finding");
  assert.equal(fact(bad, "tar_msme_interest"), 3_40_000);
  assert.match(finding(bad, "3cd.observations")!.detail, /stock register/);
});

test("3CD: a file without the form, or without a year, is refused with the reason", () => {
  assert.throws(() => readTaxAudit(pdf([{ num: 1, text: "Balance Sheet as at 31 March 2026" }])), DocReadError);
  const noYear = pages3cd().map((p) => ({ ...p, text: p.text.replace(/7 Previous year from[^\n]*/, "") }));
  assert.throws(() => readTaxAudit(pdf(noYear)), /previous year/);
});

test("GSTR-9C: recognised; audited and declared turnover agree is clean; a gap over 5% is high; the tax and ITC lines too", () => {
  const f = pdf(pages9c());
  assert.equal(sniffGstr9c(f), 0.95);
  const d = detectDocType(f);
  assert.equal(d.status === "matched" && d.type.id, "gstr9c");
  const r = readGstr9c(f);
  assert.equal(r.summary.gstin, GSTIN);
  assert.equal(r.period_end, "2026-03-31");
  assert.equal(fact(r, "g9c_turnover_afs"), 98_00_00_000);
  assert.equal(fact(r, "g9c_turnover_adjusted"), 98_12_00_000);
  assert.equal(fact(r, "g9c_turnover_gstr9"), 98_12_00_000);
  assert.equal(fact(r, "g9c_turnover_unreconciled"), 0);
  assert.equal(finding(r, "g9c.turnover")?.state, "clean");
  assert.equal(finding(r, "g9c.tax")?.state, "clean");
  assert.equal(finding(r, "g9c.itc")?.state, "clean");
  const gap = readGstr9c(pdf(pages9c({ unreconciled: -6_00_00_000, tax: 54_00_000, itc: 2_00_00_000 })));
  const t = finding(gap, "g9c.turnover")!;
  assert.equal(t.severity, "high");
  assert.match(t.title, /Rs 6,00,00,000 of turnover is left unreconciled \(6\.1% of audited turnover\)/);
  assert.equal(finding(gap, "g9c.tax")?.state, "finding");
  assert.equal(finding(gap, "g9c.itc")?.severity, "medium");
  assert.equal(fact(gap, "g9c_taxable_unreconciled"), -6_00_00_000);
});

test("GSTR-9C: Table 5 missing is not read; no valid GSTIN or year is refused", () => {
  assert.equal(finding(readGstr9c(pdf(pages9c({ noTable5: true }))), "g9c.turnover")?.state, "not_read");
  const bad = pages9c().map((p) => ({ ...p, text: p.text.replace(GSTIN, GSTIN.slice(0, 14) + (GSTIN.endsWith("A") ? "B" : "A")) }));
  assert.throws(() => readGstr9c(pdf(bad)), /valid GSTIN/);
  const noYear = pages9c().map((p) => ({ ...p, text: p.text.replace("1 Financial Year 2025-26", "") }));
  assert.throws(() => readGstr9c(pdf(noYear)), /financial year/);
});

test("turnover by source: statements (standalone first), tax audit, 9C summed over GSTINs, and GSTR-3B only with twelve months", async () => {
  const { turnoverYears } = await import("../../app/sentinel/lib/performance/taxAnnual");
  const stored = (r: { facts: object[] }, id: string) => r.facts.map((f) => ({ ...(f as object), document_id: id, saved_at: "2026-12-30T00:00:00Z" })) as never[];
  const tax = stored(readTaxAudit(pdf(pages3cd())), "t1");
  const nine = stored(readGstr9c(pdf(pages9c())), "n1");
  const st = [
    { period_type: "FY", period_end_date: "2026-03-31", basis: "consolidated", revenue_from_operations: 140 },
    { period_type: "FY", period_end_date: "2026-03-31", basis: "standalone", revenue_from_operations: 125 },
  ] as never[];
  const months = Array.from({ length: 11 }, (_, i) => ({ metric: "gst_turnover", grain: "month", dimension_type: "gstin", dimension_key: GSTIN, period_start: "", period_end: `${i < 9 ? 2025 : 2026}-${String(((i + 3) % 12) + 1).padStart(2, "0")}-28`, value: 10_00_00_000, document_id: `m${i}` })) as never[];
  const [y] = turnoverYears(st, "INR_CRORE", tax, nine, months);
  assert.equal(y.label, "FY26");
  assert.equal(y.statements, 125);
  assert.equal(y.statements_basis, "standalone");
  assert.equal(y.tax_audit, 125.4);
  assert.equal(y.afs_9c, 98);
  assert.equal(y.gstins_9c, 1);
  assert.equal(y.gstr3b, null); // eleven months only
  assert.equal(y.gstr3b_months, 11);
  assert.equal(y.vs.tax_audit!.toFixed(4), (125.4 / 125 - 1).toFixed(4));
});
