// The credit appraisal note (lib/creditMemo.ts) and its route (/api/sentinel/export/cam).
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { POST } from "../../app/api/sentinel/export/cam/route";
import { buildCreditMemo, type CreditMemoInput } from "../../app/sentinel/lib/creditMemo";
import type { EarningsNote } from "../../app/sentinel/lib/earningsNote";
import type { FacilityRow } from "../../app/sentinel/lib/facilities";
import type { BankMonthly } from "../../app/sentinel/lib/performance/bank";
import type { StockMonthly, StockRow } from "../../app/sentinel/lib/performance/stock";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";
import { st, ws } from "./helpers";

const W = ws("acme", { owner_id: "u1", is_public_reference: false, company_name: "Acme Tyres" });
const FY25 = st("acme", { period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 800, ebitda: 80, current_assets: 400, current_liabilities: 250, total_equity: 300, total_liabilities: 450, total_debt: 150, finance_costs: 20 });
const FY26 = st("acme", { period_label: "FY26", period_end_date: "2026-03-31", revenue_from_operations: 1000, ebitda: 120, current_assets: 500, current_liabilities: 300, total_equity: 350, total_liabilities: 500, total_debt: 160, finance_costs: 24 });
const CC: FacilityRow = { id: "f1", workspace_id: "acme", name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 3e9, effective_from: "2025-04-01", review_due_date: "2026-06-30", margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, notes: null };

const row = (over: Partial<StockRow>): StockRow => ({
  month: "2026-03", label: "Mar 2026", stock_total: null, raw_material: null, wip: null, finished_goods: null, stock_in_trade: null, receivables: null, receivables_over_90: null, over_90_share: null,
  creditors: null, sales: null, purchases: null, drawing_power: null, limit: null, outstanding: null, dp_used: null, stock_days_of_sales: null, gst_turnover: null, receivables_upto_90: null,
  margin_stock: null, margin_receivables: null, deduct_creditors: null, paid_stock: null, dp_worked: null, sanctioned_limit: null, dp_to_use: null, dp_gap: null, over_dp_to_use: null, dp_note: null, ...over,
});
// The year-end outstanding is Rs 20 crore (2e8 rupees): with the note in crore, bank borrowings of 20 sit inside FY26's current liabilities.
const stock = { rows: [row({ stock_total: 3e9, creditors: 5e8, receivables_upto_90: 1e9, margin_stock: 0.25, margin_receivables: 0.4, dp_worked: 2.475e9, drawing_power: 2.8e9, sanctioned_limit: 3e9, dp_to_use: 2.475e9, outstanding: 2e8, over_dp_to_use: -2.275e9, dp_gap: 0.131 })], years: [], findings: [] } as unknown as StockMonthly;
const bank = { rows: [{}, {}], years: [], accounts: [], findings: [], conduct: { accounts: ["CC 001"], days: [], findings: [], months: [
  { month: "2026-02", label: "Feb 2026", days_known: 28, peak_drawn: 2.9e9, line_at_end: 2.475e9, days_over: 10, longest_over: 10, credits: 0, interest: 0, status: "Regular" },
  { month: "2026-03", label: "Mar 2026", days_known: 31, peak_drawn: 3.1e9, line_at_end: 2.475e9, days_over: 31, longest_over: 41, credits: 0, interest: 0, status: "SMA-1" },
] } } as unknown as BankMonthly;

const base = (over: Partial<CreditMemoInput> = {}): CreditMemoInput => ({
  workspace: W, statements: [FY25, FY26], covenants: [], facilities: [CC], docs: { stock, bank },
  alerts: [{ title: "Stock statement late", severity: "medium", status: "open", raised_at: "2026-11-01T00:00:00Z", due_at: "2026-12-01T00:00:00Z", source: "document" }],
  charges: null, today: "2026-12-16", unit: { label: "Rs crore", fromCompany: (v) => v, fromRupees: (v) => v / 1e7 }, ...over,
});
const text = (n: EarningsNote) => n.sections.map((s) => [s.heading, ...s.blocks.map((b) => (b.kind === "paragraph" ? b.text : b.kind === "bullets" ? b.items.join("\n") : [b.table.head.join("|"), ...b.table.rows.map((r) => r.join("|"))].join("\n")))].join("\n")).join("\n");
const section = (n: EarningsNote, heading: string) => { const s = n.sections.find((x) => x.heading === heading); assert.ok(s, `no section ${heading}`); return text({ ...n, sections: [s] }); };

test("the note follows the order banks use, from proposal summary to sign-off", () => {
  const n = buildCreditMemo(base())!;
  assert.deepEqual(n.sections.map((s) => s.heading), [
    "Proposal summary", "Borrower and promoter profile", "Due diligence and account conduct", "Business and industry", "Financial analysis",
    "Assessment of working capital limits", "Drawing power", "Security and charges", "Covenants", "Early warning signals", "Risks and mitigants",
    "Terms, conditions and review", "Recommendation", "Sign-off", "What Sentinel did not read", "How this note was made",
  ]);
  assert.equal(n.title, "Acme Tyres: credit appraisal note");
  assert.match(n.banner, /^DRAFT/);
});

test("proposal summary: the facility in force with its limit in the note's unit, and an empty proposed column", () => {
  const s = section(buildCreditMemo(base())!, "Proposal summary");
  assert.ok(s.includes("Cash credit|Made-up Bank|Working capital (fund based)|300.00||2026-06-30"), s);
  assert.ok(s.includes("Sentinel does not suggest a limit"));
});

test("financial analysis: three columns at most, ratios from the filed lines, and the year's movement", () => {
  const s = section(buildCreditMemo(base())!, "Financial analysis");
  assert.ok(s.includes("Line|FY25|FY26"));
  assert.ok(s.includes("Current ratio|1.60x|1.67x"), s);
  assert.ok(s.includes("EBITDA margin|10.0%|12.0%"));
  assert.ok(s.includes("Revenue rose 25.0% from FY25 to FY26."));
});

test("working capital: turnover method on filed turnover, second method with the year-end stock statement outstanding as bank borrowings", () => {
  const s = section(buildCreditMemo(base())!, "Assessment of working capital limits");
  assert.ok(s.includes("Bank finance, 20% of turnover|200.00"), s);
  // CA 500, CL 300 less bank 20 = 280; gap 220; margin 125; MPBF 95.
  assert.ok(s.includes("Less: current liabilities other than bank borrowings|280.00"));
  assert.ok(s.includes("Maximum permissible bank finance (second method)|95.00"));
  assert.ok(s.includes("outstanding on the borrower's stock statement for Mar 2026, 20.00 Rs crore"));
  assert.ok(s.includes("Working capital limits in force total 300.00 Rs crore, 315.8% of the second-method figure."));
});

test("without a year-end stock statement, bank borrowings are nil and the note says the MPBF is understated", () => {
  const s = section(buildCreditMemo(base({ docs: { stock: null, bank: null } }))!, "Assessment of working capital limits");
  assert.ok(s.includes("Maximum permissible bank finance (second method)|75.00"));
  assert.ok(s.includes("bank borrowings are taken as nil"));
});

test("a second-method figure at or below nil is said plainly", () => {
  const thin = st("acme", { period_label: "FY26", current_assets: 100, current_liabilities: 90 });
  const s = section(buildCreditMemo(base({ statements: [thin], docs: { stock: null, bank: null } }))!, "Assessment of working capital limits");
  assert.ok(s.includes("The second method gives no bank finance on these figures"));
});

test("account conduct and drawing power come from the documents; the SMA month and the limit above MPBF become risks", () => {
  const n = buildCreditMemo(base())!;
  const dd = section(n, "Due diligence and account conduct");
  assert.ok(dd.includes("Account conduct: SMA-1 at the end of Mar 2026. The longest run above the lower of the limit and drawing power in the last 2 months on file is 41 days."), dd);
  assert.ok(dd.includes("Mar 2026|310.00|247.50|31|SMA-1"));
  const dp = section(n, "Drawing power");
  assert.ok(dp.includes("Drawing power worked out by Sentinel|247.50"));
  assert.ok(dp.includes("The borrower's figure is 13.1% above Sentinel's working."));
  const risks = section(n, "Risks and mitigants");
  assert.ok(risks.includes("Account SMA-1 at the end of Mar 2026|Bank statements|"));
  assert.ok(risks.includes("Working capital limits in force are above the second-method figure"));
  assert.ok(risks.includes("Review of Cash credit overdue (due 2026-06-30)"), risks);
  assert.ok(risks.includes("Latest stock statement is 260 days old|Stock statements|"));
});

test("open alerts are listed; the recommendation is left to the officer", () => {
  const n = buildCreditMemo(base())!;
  assert.ok(section(n, "Early warning signals").includes("Stock statement late|Medium|open|2026-11-01|2026-12-01"));
  assert.ok(section(n, "Recommendation").includes("Sentinel gives no rating, view or recommendation."));
});

test("with nothing but the filed years, every missing source is named rather than left silent", () => {
  const n = buildCreditMemo(base({ facilities: [], docs: { stock: null, bank: null }, alerts: null }))!;
  assert.ok(section(n, "Proposal summary").includes("No facility terms are entered in Sentinel"));
  assert.ok(section(n, "Drawing power").includes("No stock statement is on file"));
  assert.ok(section(n, "Early warning signals").includes("The alert desk is not set up"));
  const nr = section(n, "What Sentinel did not read");
  for (const t of ["No stock statements are on file.", "No bank statements with daily balances are on file.", "No facility terms are entered.", "The alert desk is not set up.", "No MCA charge list was loaded."]) assert.ok(nr.includes(t), t);
});

test("a company with no annual statement gives no note", () => {
  assert.equal(buildCreditMemo(base({ statements: [] })), null);
});

test("the source holds plain ASCII only", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["app/sentinel/lib/creditMemo.ts", "app/api/sentinel/export/cam/route.ts"]) assert.ok(!/[^\x00-\x7f]/.test(readFileSync(f, "utf8")), f);
});

// ---- the route ----------------------------------------------------------------------------------------------
const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "", bare = "";
before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); });
after(() => backend.stop());
beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  mine = randomUUID(); theirs = randomUUID(); bare = randomUUID();
  const b = { sector: "technology", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", is_public_reference: false };
  backend.tables.sentinel_workspaces = [
    { id: mine, owner_id: A, company_name: "Acme Systems", ...b },
    { id: theirs, owner_id: B, company_name: "Theirs", ...b },
    { id: bare, owner_id: A, company_name: "No Years", ...b },
  ];
  backend.tables.sentinel_statements = [
    { id: randomUUID(), ...st(mine, { current_assets: 500, current_liabilities: 300 }) },
    { id: randomUUID(), ...st(theirs, { current_assets: 7777, current_liabilities: 1 }) },
  ];
  backend.tables.sentinel_facilities = [
    { id: randomUUID(), workspace_id: mine, owner_id: A, name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 5e8, effective_from: "2025-04-01", review_due_date: "2027-03-31", margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, notes: null },
    { id: randomUUID(), workspace_id: mine, owner_id: B, name: "Someone else's line", lender: "Other Bank", kind: "working_capital", sanctioned_limit: 9e9, effective_from: "2025-04-01", review_due_date: null, margin_stock: null, margin_receivables: null, deduct_creditors: true, notes: null },
  ];
});
const call = (token: string | null, body: unknown) => POST(new Request("http://localhost/api/sentinel/export/cam", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));
const xmlOf = async (res: Response) => (await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()))).file("word/document.xml")!.async("string");

test("route: the owner gets a Word note named for the company, with only their own facility, in the display unit", async () => {
  const res = await call("tok-a", { workspace_id: mine, unit: "INR_CRORE" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /wordprocessingml\.document/);
  assert.match(res.headers.get("content-disposition") ?? "", /filename="Acme_Systems_credit_appraisal_note\.docx"/);
  const xml = await xmlOf(res);
  assert.ok(xml.includes("Acme Systems: credit appraisal note"));
  assert.ok(xml.includes("Made-up Bank") && xml.includes("50.00"));
  assert.ok(!xml.includes("Someone else") && !xml.includes("Other Bank"));
});

test("route: another person's company is not found; no token is 401; no annual statement is 404", async () => {
  assert.equal((await call("tok-a", { workspace_id: theirs })).status, 404);
  assert.equal((await call(null, { workspace_id: mine })).status, 401);
  assert.equal((await call("tok-a", { workspace_id: bare })).status, 404);
});

test("route: an unreadable charge list is refused with the reasons, not ignored", async () => {
  const res = await call("tok-a", { workspace_id: mine, charges_csv: "nothing,useful\n1,2" });
  assert.equal(res.status, 400);
  assert.match(((await res.json()) as { error: string }).error, /^The charge list was not used/);
});
