// The memo's added parts: fixed categories, the rupee context, covenant headroom and the lender policy. Each is checked for the honest failure as well as the good case:
// a rule that could not be tested is never "met", a finding with no printed amount gets no size line, a malformed policy is refused with reasons.
import test from "node:test";
import assert from "node:assert/strict";
import { serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { buildForensicMemo } from "../../app/sentinel/lib/forensicMemo";
import { categoryFor, covenantTable, evaluatePolicy, parsePolicy, printedAmountCrore, rupeeContext, rupeeLine, FINDING_CATEGORIES } from "../../app/sentinel/lib/memoParts";
import { findingsFor } from "../../app/sentinel/lib/portfolio";
import { evaluateAll, type CovenantRow } from "../../app/sentinel/lib/covenants";
import { st, ws } from "./helpers";

const W = ws("a", { owner_id: "me", is_public_reference: false, comparison_basis: "consolidated", company_name: "Acme Ltd", currency_unit: "INR_CRORE" });
type F = { note: AnnualNotes["findings"][number]["note"]; id: string; severity: "high" | "medium" | "info"; title: string; page: number };
const notes = (read: Partial<AnnualNotes["read"]>, findings: F[]) =>
  serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 0, disclosures: 0, ...read }, ratios: [], caro_clauses: [], findings: findings.map((f) => ({ ...f, detail: `printed words for ${f.title}` })) } as AnnualNotes);
const fy = (n: string | null, extra: Record<string, unknown> = {}) => st("a", { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", annual_report_notes: n, ...extra });
const TODAY = "2026-12-10";

test("each reader maps to one fixed category, and every category is reachable", () => {
  assert.equal(categoryFor("notes", "ageing"), "Receivables");
  assert.equal(categoryFor("notes", "related_parties"), "Related parties");
  assert.equal(categoryFor("notes", "caro"), "Auditor's report and statutory answers");
  assert.equal(categoryFor("auditor"), "Auditor's report and statutory answers");
  assert.equal(categoryFor("covenant"), "Borrowings and covenants");
  const reached = new Set(["ageing", "ratios", "caro", "contingent", "maturity", "related_parties", "disclosures"].map((k) => categoryFor("notes", k as never)));
  assert.equal(reached.size, FINDING_CATEGORIES.length);
});

test("a printed amount is read in the unit printed beside it, not the company's unit", () => {
  assert.equal(printedAmountCrore("Contingent liability - claims: 1,944 crore"), 1944);
  assert.equal(printedAmountCrore("Contingent liability - tax: 500 lakh (up from 400 lakh)"), 5);
  assert.equal(printedAmountCrore("Contingent liability - total: 250 million"), 25);
  assert.equal(printedAmountCrore("12% of trade receivables is over a year past due"), null);
});

test("the rupee line sets the amount against net worth and PBT, says it is not a loss estimate, and gives no ratio on a loss or negative equity", () => {
  const latest = fy(null, { total_equity: 10000, profit_before_tax: 2000 });
  const rc = rupeeContext({ title: "Contingent liability - claims: 1,000 crore", source: "notes" }, latest, W)!;
  assert.equal(rc.pct_of_net_worth, 0.1);
  assert.equal(rc.pct_of_pbt, 0.5);
  assert.match(rupeeLine(rc), /10\.0% of net worth and 50.0% of profit before tax/);
  assert.match(rupeeLine(rc), /not an estimate of loss/);
  const loss = rupeeContext({ title: "Contingent liability - claims: 1,000 crore", source: "notes" }, fy(null, { total_equity: -5, profit_before_tax: -30 }), W)!;
  assert.equal(loss.pct_of_net_worth, null);
  assert.equal(loss.pct_of_pbt, null);
  assert.equal(rupeeContext({ title: "No amount here", source: "notes" }, latest, W), null);
  assert.equal(rupeeContext({ title: "Net debt / EBITDA: covenant breached 4,000 crore", source: "covenant" }, latest, W), null);
});

test("a lakh-reporting company's net worth is converted before the comparison", () => {
  const lakhW = { ...W, currency_unit: "INR_LAKH" };
  const rc = rupeeContext({ title: "Contingent liability - claims: 10 crore", source: "notes" }, fy(null, { total_equity: 100_000, profit_before_tax: 20_000 }), lakhW)!;
  assert.equal(rc.pct_of_net_worth, 0.01); // 1,000 crore net worth
});

test("covenant headroom lists every covenant with its limit, actual and status", () => {
  const cov: CovenantRow[] = [
    { workspace_id: "a", name: "Leverage", metric: "net_debt_ebitda", comparator: "max", limit_value: 3 },
    { workspace_id: "a", name: "Cover", metric: "interest_cover", comparator: "min", limit_value: 2.5, next_test_date: "2027-03-31" },
  ];
  const results = evaluateAll(cov, [fy(null, { ebitda: 100, total_debt: 150, cash_and_equivalents: 50, profit_before_tax: 80, finance_costs: 10 })], [W], TODAY);
  const t = covenantTable(results);
  assert.equal(t.rows.length, 2);
  assert.match(t.rows[0][1], /no higher than 3/);
  assert.match(t.rows[1][5], /2027-03-31/);
});

test("a policy file with a bad rule is refused with the reason, and a good one is read", () => {
  assert.equal(parsePolicy(null).policy, null);
  assert.equal(parsePolicy({ name: "x" }).policy, null);
  const bad = parsePolicy({ rules: [{ type: "ratio", metric: "roe", limit: 1 }, { type: "no_finding", category: "Weather" }, { type: "magic" }] });
  assert.equal(bad.policy, null);
  assert.equal(bad.errors.length, 3);
  const good = parsePolicy({ name: "Bank X", rules: [{ id: "cr", label: "Current ratio at least 1.33", type: "ratio", metric: "current_ratio", limit: 1.33 }, { type: "no_finding", category: "Related parties", min_severity: "medium" }] });
  assert.equal(good.policy?.rules.length, 2);
});

test("policy rules: breach, met, and 'not tested' is never 'met'", () => {
  const fs: F[] = [{ note: "caro", id: "caro_xi", severity: "high", title: "The auditor's CARO answer on fraud is not the clean one (standalone)", page: 437 }];
  const stmts = [fy(notes({ caro: 5 }, fs), { current_assets: 100, current_liabilities: 100 })];
  const { findings } = findingsFor(W, stmts, [], TODAY);
  const { policy } = parsePolicy({ name: "P", rules: [
    { id: "cr", label: "Current ratio at least 1.33", type: "ratio", metric: "current_ratio", limit: 1.33 },
    { id: "aud", label: "No high auditor finding", type: "no_finding", category: "Auditor's report and statutory answers", min_severity: "high" },
    { id: "rp", label: "No related-party finding", type: "no_finding", category: "Related parties", min_severity: "medium" },
    { id: "lev", label: "Leverage at most 3x", type: "ratio", metric: "net_debt_ebitda", limit: 3 },
  ] });
  const out = evaluatePolicy(policy!, W, stmts, findings, { notes_read: { ageing: 0, ratios: 0, caro: 5, contingent: 0, maturity: 0, related_parties: 0, disclosures: 0 }, auditor_read: false, covenants_on_file: false }, TODAY);
  const by = Object.fromEntries(out.map((o) => [o.rule.id, o]));
  assert.equal(by.cr.status, "breach");           // 1.0 < 1.33
  assert.equal(by.aud.status, "breach");          // the CARO fraud answer
  assert.equal(by.aud.page, 437);
  assert.equal(by.rp.status, "not_tested");       // the related-party note was not read: silence is not "met"
  assert.equal(by.lev.status, "not_tested");      // no EBITDA/debt on file
  const reread = evaluatePolicy(policy!, W, stmts, findings, { notes_read: { ageing: 0, ratios: 0, caro: 5, contingent: 0, maturity: 0, related_parties: 3, disclosures: 0 }, auditor_read: false, covenants_on_file: false }, TODAY);
  assert.equal(reread.find((o) => o.rule.id === "rp")!.status, "met");
});

test("the memo opens with policy breaches when a policy is given, lists categories, covenants and the appendix, and none of it appears without them", () => {
  const fs: F[] = [{ note: "contingent", id: "contingent", severity: "medium", title: "Contingent liability - claims: 1,000 crore", page: 262 }];
  const stmts = [fy(notes({ contingent: 1 }, fs), { total_equity: 10000, profit_before_tax: 2000, current_assets: 100, current_liabilities: 100 })];
  const { policy } = parsePolicy({ name: "Bank X", rules: [{ id: "cr", label: "Current ratio at least 1.33", type: "ratio", metric: "current_ratio", limit: 1.33 }] });
  const cov: CovenantRow[] = [{ workspace_id: "a", name: "Cover", metric: "current_ratio", comparator: "min", limit_value: 1.2 }];
  const withAll = buildForensicMemo(W, stmts, cov, TODAY, { policy, changes_logged: 3 })!;
  assert.match(withAll.sections[0].heading, /^Policy breaches: Bank X/);
  const heads = withAll.sections.map((s) => s.heading);
  assert.ok(heads.includes("Findings by category") && heads.includes("Covenant headroom") && heads.includes("How this memo was made"));
  const t = JSON.stringify(withAll.sections);
  assert.match(t, /BREACH/);
  assert.match(t, /10\.0% of net worth and 50.0% of profit before tax/);
  assert.match(t, /3 changes recorded/);
  assert.match(t, /Contingent liabilities/);
  const plain = buildForensicMemo(W, stmts, [], TODAY)!;
  assert.ok(!plain.sections.some((s) => /^Policy breaches/.test(s.heading) || s.heading === "Covenant headroom"));
  assert.match(JSON.stringify(plain.sections), /change log was not available/);
});
