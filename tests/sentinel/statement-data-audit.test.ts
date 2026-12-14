// Defects found by checking every company in the report seed (tests/sentinel/e2e/report-seed.json) against its own figures, December 2026.
// Each test rebuilds, in synthetic page text with hand-worked figures, the layout that produced a wrong number in a real report:
//   - a lender's balance sheet (Schedule III Division III) splits debt into four lines; reading "Borrowings" alone gave Bajaj Finance a third of it
//   - Future Retail FY21: both balance sheets were read for "consolidated" and borrowings were added across the two (exactly double)
//   - Cholamandalam FY21: total liabilities read as 7.96 crore against 74,548 crore of assets
// and the seed itself is held to the checks a reviewer would run on it.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { autofillFromPdfPages } from "../../app/sentinel/lib/autofill/pdf";
import type { PdfPage } from "../../app/sentinel/lib/extraction";

const pg = (num: number, lines: string[]): PdfPage => ({ num, text: lines.join("\n") });
const val = (p: { fields: Record<string, { value: number } | undefined> }, f: string) => p.fields[f]?.value ?? null;

const PL = (num: number, title: string) =>
  pg(num, [
    title,
    "(₹ in crore)",
    "Particulars Note No. Year ended March 31, 2021 Year ended March 31, 2020",
    "Revenue from operations 24 1,000.00 900.00",
    "Other income 25 50.00 45.00",
    "Total income 1,050.00 945.00",
    "Finance costs 28 400.00 380.00",
    "Employee benefits expense 27 100.00 90.00",
    "Depreciation and amortisation expense 2 20.00 18.00",
    "Other expenses 29 330.00 297.00",
    "Total expenses 850.00 785.00",
    "Profit before tax 200.00 160.00",
    "Tax expense 50.00 40.00",
    "Profit for the year 150.00 120.00",
  ]);

// ---- a lender's balance sheet ---------------------------------------------------------------------------------------------------------
const LENDER_BS = pg(10, [
  "Balance Sheet as at March 31, 2021",
  "(₹ in crore)",
  "Particulars Note No. As at March 31, 2021 As at March 31, 2020",
  "ASSETS",
  "Financial assets",
  "Cash and cash equivalents 3 500.00 400.00",
  "Loans 6 9,000.00 8,000.00",
  "Investments 7 800.00 700.00",
  "Total financial assets 10,300.00 9,100.00",
  "Non-financial assets",
  "Property, plant and equipment 9 200.00 180.00",
  "Total assets 10,500.00 9,280.00",
  "LIABILITIES AND EQUITY",
  "Financial liabilities",
  "Trade payables 12",
  "Total outstanding dues of micro enterprises and small enterprises 1.00 1.00",
  "Total outstanding dues of creditors other than micro enterprises and small enterprises 99.00 89.00",
  "Debt securities 13 2,000.00 1,800.00",
  "Borrowings (other than debt securities) 14 3,000.00 2,700.00",
  "Deposits 15 2,500.00 2,200.00",
  "Subordinated liabilities 16 400.00 380.00",
  "Other financial liabilities 17 300.00 270.00",
  "Total financial liabilities 8,300.00 7,460.00",
  "Non-financial liabilities",
  "Provisions 18 200.00 160.00",
  "Total non-financial liabilities 200.00 160.00",
  "Equity",
  "Equity share capital 19 100.00 100.00",
  "Other equity 20 1,900.00 1,560.00",
  "Total equity 2,000.00 1,660.00",
  "Total liabilities and equity 10,500.00 9,280.00",
]);

test("a lender's total debt is debt securities + borrowings + deposits + subordinated liabilities, not the 'Borrowings' line alone", () => {
  const r = autofillFromPdfPages([LENDER_BS, PL(11, "Statement of Profit and Loss for the year ended March 31, 2021")], { fyStartMonth: 4 });
  const fy21 = r.periods.find((p) => p.period_end_date === "2021-03-31")!;
  const fy20 = r.periods.find((p) => p.period_end_date === "2020-03-31")!;
  assert.equal(val(fy21, "total_debt"), 2000 + 3000 + 2500 + 400);
  assert.equal(val(fy20, "total_debt"), 1800 + 2700 + 2200 + 380);
  assert.match(fy21.fields.total_debt!.derived ?? "", /debt securities/);
});

test("a manufacturer's 'Deposits' line is not debt: deposits count only on a lender's balance sheet", () => {
  const MAKER_BS = pg(10, [
    "Balance Sheet as at March 31, 2021",
    "(₹ in crore)",
    "Particulars Note No. As at March 31, 2021 As at March 31, 2020",
    "ASSETS",
    "Property, plant and equipment 2 1,000.00 900.00",
    "Total current assets 500.00 450.00",
    "Total assets 1,500.00 1,350.00",
    "EQUITY AND LIABILITIES",
    "Total equity 900.00 800.00",
    "Non-current liabilities",
    "Borrowings 18 300.00 320.00",
    "Total non-current liabilities 300.00 320.00",
    "Current liabilities",
    "Borrowings 20 100.00 90.00",
    "Deposits 21 50.00 40.00",
    "Trade payables 22 150.00 100.00",
    "Total current liabilities 300.00 230.00",
    "Total equity and liabilities 1,500.00 1,350.00",
  ]);
  const r = autofillFromPdfPages([MAKER_BS, PL(11, "Statement of Profit and Loss for the year ended March 31, 2021")], { fyStartMonth: 4 });
  const fy21 = r.periods.find((p) => p.period_end_date === "2021-03-31")!;
  assert.equal(val(fy21, "total_debt"), 400);
});

// ---- two balance sheets that nothing labels ---------------------------------------------------------------------------------------------
const plainBs = (num: number, nc: string, cur: string) =>
  pg(num, [
    "Balance Sheet as at March 31, 2021",
    "(₹ in crore)",
    "Particulars Note No. As at March 31, 2021 As at March 31, 2020",
    "ASSETS",
    "Property, plant and equipment 2 1,000.00 900.00",
    "Total current assets 500.00 450.00",
    "Total assets 1,500.00 1,350.00",
    "EQUITY AND LIABILITIES",
    "Total equity 900.00 800.00",
    "Non-current liabilities",
    `Borrowings 18 ${nc}`,
    "Total non-current liabilities 300.00 320.00",
    "Current liabilities",
    `Borrowings 20 ${cur}`,
    "Trade payables 22 200.00 140.00",
    "Total current liabilities 300.00 230.00",
    "Total equity and liabilities 1,500.00 1,350.00",
  ]);

test("borrowings are added up on one balance sheet only: two unlabelled balance sheets are not summed into double the debt", () => {
  const pages = [plainBs(40, "300.00 320.00", "100.00 90.00"), PL(41, "Statement of Profit and Loss for the year ended March 31, 2021"),
    plainBs(120, "300.00 320.00", "100.00 90.00"), PL(121, "Statement of Profit and Loss for the year ended March 31, 2021")];
  const r = autofillFromPdfPages(pages, { preferredBasis: "consolidated", fyStartMonth: 4 });
  const fy21 = r.periods.find((p) => p.period_end_date === "2021-03-31")!;
  assert.equal(val(fy21, "total_debt"), 400, "300 + 100 on one sheet, not 800 across two");
  assert.ok(r.notes.some((n) => /do not say whether they are standalone or consolidated/.test(n)), "the reader says it could not tell the two apart");
});

test("a statement's own title decides its basis even when only one page of the set is titled", () => {
  const cons = plainBs(120, "500.00 450.00", "200.00 150.00");
  cons.text = cons.text.replace("Balance Sheet as at", "Consolidated Balance Sheet as at");
  const pages = [plainBs(40, "300.00 320.00", "100.00 90.00"), PL(41, "Statement of Profit and Loss for the year ended March 31, 2021"), cons,
    PL(121, "Consolidated Statement of Profit and Loss for the year ended March 31, 2021")];
  const r = autofillFromPdfPages(pages, { preferredBasis: "consolidated", fyStartMonth: 4 });
  const fy21 = r.periods.find((p) => p.period_end_date === "2021-03-31")!;
  assert.equal(val(fy21, "total_debt"), 700);
  assert.equal(fy21.basis, "consolidated");
});

test("total liabilities smaller than the debt inside them is left unread, not kept", () => {
  const BAD = pg(10, [
    "Balance Sheet as at March 31, 2021",
    "(₹ in crore)",
    "Particulars Note No. As at March 31, 2021 As at March 31, 2020",
    "Total assets 1,500.00 1,350.00",
    "EQUITY AND LIABILITIES",
    "Non-current liabilities",
    "Borrowings 18 300.00 320.00",
    "Current liabilities",
    "Borrowings 20 100.00 90.00",
    "Total current liabilities 300.00 230.00",
    "Total liabilities 7.96 6.10",
  ]);
  const r = autofillFromPdfPages([BAD, PL(11, "Statement of Profit and Loss for the year ended March 31, 2021")], { fyStartMonth: 4 });
  const fy21 = r.periods.find((p) => p.period_end_date === "2021-03-31")!;
  assert.equal(val(fy21, "total_liabilities"), null);
  assert.equal(val(fy21, "total_debt"), 400);
  assert.ok(fy21.notes.some((n) => /smaller than total debt/.test(n)));
});

// ---- the seed held to a reviewer's checks ---------------------------------------------------------------------------------------------
type Stmt = Record<string, unknown> & { workspace_id: string; basis: string; period_end_date: string; extraction_notes: string | null };
const seed = JSON.parse(fs.readFileSync(join(process.cwd(), "tests", "sentinel", "e2e", "report-seed.json"), "utf8")).tables as {
  sentinel_workspaces: { id: string; company_name: string; sector: string; industry: string }[];
  sentinel_statements: Stmt[];
};
const manifest = JSON.parse(fs.readFileSync(join(process.cwd(), "data", "report-seed", "manifest.json"), "utf8")) as { company_name: string; sector: string; industry: string }[];
const n = (s: Stmt, k: string) => (typeof s[k] === "number" ? (s[k] as number) : null);
const SECTORS = ["tyre", "technology", "fmcg", "retail", "realestate", "epc", "nbfc", "manufacturing", "power", "pharma", "general"];

test("seed: every company carries a known sector, the one the manifest gives it", () => {
  for (const w of seed.sentinel_workspaces) {
    assert.ok(SECTORS.includes(w.sector), `${w.company_name}: unknown sector ${w.sector}`);
    const m = manifest.find((x) => x.company_name === w.company_name);
    assert.ok(m, `${w.company_name} is not in the manifest`);
    assert.equal(w.sector, m.sector, w.company_name);
    assert.equal(w.industry, m.industry, w.company_name);
  }
});

test("seed: every balance sheet balances, and liabilities are never smaller than the debt inside them", () => {
  for (const s of seed.sentinel_statements) {
    const name = `${seed.sentinel_workspaces.find((w) => w.id === s.workspace_id)!.company_name} ${s.basis} ${s.period_end_date}`;
    const ta = n(s, "total_assets"), tl = n(s, "total_liabilities"), te = n(s, "total_equity"), debt = n(s, "total_debt");
    if (ta != null && tl != null && te != null) assert.ok(Math.abs(tl + te - ta) <= Math.max(1, Math.abs(ta) * 0.01), `${name}: does not balance`);
    if (tl != null && debt != null && debt > 0) assert.ok(tl >= debt, `${name}: total liabilities ${tl} below total debt ${debt}`);
  }
});

test("seed: a consolidated period is never a copy of the standalone one, and its debt is never the standalone debt counted twice", () => {
  const key = (s: Stmt) => `${s.workspace_id}|${s.period_end_date}`;
  const stand = new Map(seed.sentinel_statements.filter((s) => s.basis === "standalone").map((s) => [key(s), s]));
  for (const c of seed.sentinel_statements.filter((s) => s.basis === "consolidated")) {
    const s = stand.get(key(c));
    if (!s) continue;
    const name = `${seed.sentinel_workspaces.find((w) => w.id === c.workspace_id)!.company_name} ${c.period_end_date}`;
    const same = ["revenue_from_operations", "profit_after_tax", "total_assets"].every((k) => n(c, k) != null && n(c, k) === n(s, k));
    assert.ok(!same, `${name}: consolidated revenue, profit and total assets are the standalone ones`);
    const cd = n(c, "total_debt"), sd = n(s, "total_debt");
    if (cd != null && sd != null && sd > 0) assert.ok(Math.abs(cd - 2 * sd) > 1, `${name}: consolidated debt is exactly twice the standalone debt`);
  }
});

test("seed: a lender's total debt from a Division III balance sheet is not the 'Borrowings' line alone", () => {
  const lenders = new Set(seed.sentinel_workspaces.filter((w) => w.sector === "nbfc").map((w) => w.id));
  for (const s of seed.sentinel_statements.filter((x) => lenders.has(x.workspace_id) && x.period_end_date >= "2019-03-31")) {
    if (n(s, "total_debt") == null) continue;
    assert.match(s.extraction_notes ?? "", /a lender's debt lines added together/, `${seed.sentinel_workspaces.find((w) => w.id === s.workspace_id)!.company_name} ${s.basis} ${s.period_end_date}`);
  }
});
