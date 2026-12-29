// Permanent guards for amendment (j) and (k) (docs/backtest/AMENDMENT-2026-12-30-j.md, -k.md). The fixture holds what the back-test read from each of the 37
// reports: the note findings and the statement years it judged. These tests re-run the early verdicts on it, without the PDFs, so that:
//   - none of the healthy companies fixed by (j) and (k) is flagged again for the same cause;
//   - none of the failures caught early is lost;
//   - the false alarms still standing are listed by name, so a change that adds or removes one is seen.
// Regenerate the fixture with `npm run score:notes -- <pdfs> --backtest docs/backtest/backtest.json --out <dir>` and copy <dir>/early-inputs.json here; a
// change to the expected lists below needs a new amendment, written before the run.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { earlyVerdict, earlyVerdictV3, earlyVerdictV4, figureSigns } from "../../app/sentinel/lib/earlyWarning";
import { readDisclosures } from "../../app/sentinel/lib/autofill/notes/disclosures";
import { coverMaturityWithCash } from "../../app/sentinel/lib/autofill/notes/maturity";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

type Row = { file: string; label: "case" | "control"; seen: boolean; not_counted: boolean; lender: boolean; findings: { id: string; severity: string }[];
  cur: FinancialStatement | null; prior: FinancialStatement | null; parent: { cur: FinancialStatement; prior: FinancialStatement | null } | null; cash: number | null; debt: number | null };

const rows = (JSON.parse(readFileSync(join(process.cwd(), "tests", "sentinel", "fixtures", "early-inputs.json"), "utf-8")) as { rows: Row[] }).rows.filter((r) => !r.not_counted);
const byFile = new Map(rows.map((r) => [r.file, r]));
const signsV1 = (r: Row) => (r.cur ? figureSigns(r.cur, r.prior, r.lender) : []);
const signsV3 = (r: Row) => (r.cur ? figureSigns(r.cur, r.prior, r.lender, { parent: r.parent, growthAdjusted: true }) : []);
const v1 = (r: Row) => earlyVerdict(r.findings, signsV1(r));
const v3 = (r: Row) => earlyVerdictV3(r.findings, signsV3(r), r.cash, r.debt);
const v4 = (r: Row) => earlyVerdictV4(r.findings, signsV3(r), r.cash, r.debt);
const get = (f: string) => {
  const r = byFile.get(f);
  assert.ok(r, `${f} is missing from the fixture`);
  return r!;
};

// The ten failures amendment (i) caught on early signs alone.
const CAUGHT_EARLY = ["case-alok-fy16", "case-bhushansteel-fy16", "case-futureretail-fy21", "case-gammon-fy18", "case-gensol-fy24", "case-gvkpower-fy16", "case-hcc-fy18",
  "case-jaypeeinfratech-fy17", "case-jyotistructures-fy16", "case-parabolic-fy16", "case-sintex-fy20", "case-unitech-fy17", "case-videocon-fy17"];

test("no failure caught early is lost by the fixes", () => {
  for (const f of CAUGHT_EARLY.filter((x) => byFile.has(x))) {
    const r = get(f);
    if (!v1(r).flagged) continue; // the fixture's own baseline: only a report amendment (i) flagged is held to it
    assert.ok(v3(r).flagged, `${f} is no longer flagged by early-v3`);
    assert.ok(v4(r).flagged, `${f} is no longer flagged by early-v4`);
  }
  const kept = rows.filter((r) => r.label === "case" && v4(r).flagged).length;
  assert.ok(kept >= 10, `early-v4 flags only ${kept} cases`);
});

test("one bad year of interest cover does not flag a healthy company (JSW Steel FY16, Trent FY21)", () => {
  for (const f of ["control-jswsteel-fy16", "control-trent-fy21"]) assert.equal(v3(get(f)).flagged, false, f);
});

test("an auditor's resignation that CARO calls clean does not flag (Bajaj Finserv FY22)", () => {
  assert.equal(v3(get("control-bajajfinserv-fy22")).flagged, false);
  const pages = [{ num: 261, text: "xviii. M/s S R B C & CO LLP, the statutory auditors of the Company have resigned with effect from\n27 October 2021. As informed, there have been no issues, objections or concerns raised by the said\noutgoing auditors." }];
  const hit = readDisclosures(pages).hits.find((h) => h.rule === "auditor_resigned");
  assert.equal(hit?.severity, "medium");
  assert.match(hit?.explained ?? "", /no issues, objections or concerns/);
});

test("a resignation with no reason stays high (Alok Industries FY16)", () => {
  const pages = [{ num: 66, text: "The maximum gap between any two meetings was less than 4 months except one meeting which was earlier scheduled on November 9, 2015 then postponed to December 17, 2015 due to resignation of Statutory Auditors of the Company." }];
  assert.equal(readDisclosures(pages).hits.find((h) => h.rule === "auditor_resigned")?.severity, "high");
});

test("a sentence that says it did not happen, or charges levied on customers, is not a finding", () => {
  const pages = [{ num: 45, text: "Utilisation of funds raised through Preferential Allotment/Qualified Institutions Placement The Company has not raised funds by issue of equity shares either on preferential basis or through Qualified Institutions Placement." },
    { num: 129, text: "Delayed payment interest (penal interest) levied on customers for delay in repayments of contractual cashflows is recognised on realisation." }];
  const rules = readDisclosures(pages).hits.map((h) => h.rule);
  assert.ok(!rules.includes("preferential_issue"), rules.join(","));
  assert.ok(!rules.includes("lender_default"), rules.join(","));
});

test("a group-only weakness with a strong parent does not flag under early-v4 (Tata Steel FY16, L&T FY16)", () => {
  for (const f of ["control-tatasteel-fy16", "control-lt-fy16"]) {
    const r = get(f);
    assert.ok(signsV3(r).some((g) => g.group_only), `${f}: no sign was marked group-only`);
    assert.equal(v4(r).flagged, false, f);
  }
});

test("short-term debt covered by cash reads as medium", () => {
  const f = [{ id: "maturity_borrowings", severity: "high" as const, detail: "x" }];
  assert.equal(coverMaturityWithCash(f, 120, 100)[0].severity, "medium");
  assert.equal(coverMaturityWithCash(f, 80, 100)[0].severity, "high");
});

test("the false alarms still standing are these, by name", () => {
  const standing = rows.filter((r) => r.label === "control" && v4(r).flagged).map((r) => r.file).sort();
  // Cigniti FY22: cash read is below borrowings (current investments are not read). KPI Green FY24: receivable days rose even against the sales run rate.
  assert.deepEqual(standing, ["control-cigniti-fy22", "control-kpigreen-fy24"]);
});
