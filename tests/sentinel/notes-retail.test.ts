// The retail and liquidity readers (leases, stock and suppliers, MSME interest, refinancing wall, store figures), against a synthetic annual report laid out the
// way Future Retail's FY2020-21 report is: a note-number column beside the figures, the current lease liability inside the notes, trade payables split under a
// heading, current maturities inside other financial liabilities. The figures are made up; the expected values were worked by hand.

import test from "node:test";
import assert from "node:assert/strict";
import type { PdfPage } from "../../app/sentinel/lib/extraction";
import type { FieldHit } from "../../app/sentinel/lib/autofill/types";
import { repairFigures, type Figures, type YearFigures } from "../../app/sentinel/lib/autofill/notes/figures";
import { leaseFindings, readLeases } from "../../app/sentinel/lib/autofill/notes/leases";
import { readWorkingCapital, workingCapitalFindings } from "../../app/sentinel/lib/autofill/notes/workingCapital";
import { liquidityFindings, readLiquidity } from "../../app/sentinel/lib/autofill/notes/liquidity";
import { msmeFindings, readMsme } from "../../app/sentinel/lib/autofill/notes/msme";
import { readStores, storeFindings } from "../../app/sentinel/lib/autofill/notes/stores";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";

const T = "\t";
const page = (num: number, lines: string[]): PdfPage => ({ num, text: lines.join("\n") } as PdfPage);

const BS = page(10, [
  "Balance Sheet as at March 31, 2021",
  "Note No. As at March 31, 2021 As at March 31, 2020",
  "2. current assets",
  `Inventories${T}8${T}4,000.00${T}5,000.00`,
  `Cash and Cash Equivalents${T}10${T}30.00${T}90.00`,
  `Bank Balances Other Than The Above${T}11${T}40.00${T}60.00`,
  `Total current assets${T}9,000.00${T}11,000.00`,
  `Total assets${T}19,000.00${T}21,000.00`,
  `Total Equity${T}1,200.00${T}4,300.00`,
  "1. non-current Liabilities",
  `Borrowings${T}17${T}4,400.00${T}4,350.00`,
  `Lease Liability${T}18${T}900.00${T}1,700.00`,
  `Total non-current Liabilities${T}5,300.00${T}6,050.00`,
  "2. current Liabilities",
  "Financial Liabilities",
  `Borrowings${T}20${T}6,400.00${T}4,400.00`,
  `Trade Payables${T}21`,
  `Due to Micro and Small Enterprises${T}60.00${T}50.00`,
  `Due to Others${T}4,000.00${T}5,400.00`,
  `Total current Liabilities${T}12,000.00${T}10,000.00`,
]);
const PL = page(11, [
  "Statement of Profit and Loss for the year ended March 31, 2021",
  "Note No. Year Ended March 31, 2021 Year Ended March 31, 2020",
  `Revenue From Operations${T}25${T}6,000.00${T}20,000.00`,
  `Other Income${T}26${T}180.00${T}80.00`,
  `Purchase of Stock-In-Trade${T}3,800.00${T}15,000.00`,
  `Change in Inventories of Stock-In-Trade${T}27${T}1,000.00${T}(200.00)`,
  `Finance Costs${T}29${T}1,400.00${T}1,000.00`,
  `Depreciation and Amortization Expense${T}2&3${T}1,300.00${T}1,000.00`,
  `profit/(Loss) Before Tax${T}(3,100.00)${T}30.00`,
]);
const CF = page(12, [
  "Statement of Cash Flow for the year ended March 31, 2021",
  `Net Cash Flows from Operating Activities${T}(150.00)${T}(1,800.00)`,
  `Payment of Lease${T}(780.00)${T}(1,430.00)`,
]);
const LEASE_NOTE = page(13, ["Leases", "As at March 31, 2021 As at March 31, 2020", `Current lease liabilities${T}830.00${T}510.00`, `Non-current lease liabilities${T}900.00${T}1,700.00`]);
const OTHER_INCOME = page(14, [
  "26 Other Income",
  "Year Ended March 31, 2021 Year Ended March 31, 2020",
  `Interest Income${T}10.00${T}30.00`,
  `Lease Rent Concessions${T}150.00${T}-`,
  `Miscellaneous Income${T}20.00${T}50.00`,
  `180.00${T}80.00`,
]);
const MSME = page(15, [
  "Disclosure under the Micro, Small and Medium Enterprises Development Act, 2006",
  "Particulars As at March 31, 2021 As at March 31, 2020",
  `- Principal amount due to micro and small enterprises${T}38.00${T}15.00`,
  `- Interest due on above${T}2.00${T}0.30`,
]);
const MDA = page(4, ["We added 8 new large stores during the year and closed 21 stores as a part of our strategy.", "We have a pan India presence with 1,308 stores in 397", "cities and total retail space of approximately 15.69 million sq. ft."]);
const PAGES = [MDA, BS, PL, CF, LEASE_NOTE, OTHER_INCOME, MSME];

const hit = (value: number, src: string, confidence: FieldHit["confidence"] = "high"): FieldHit => ({ value, source: src, confidence });
// As the statement reader leaves this layout: sure of the lines without a note number, unsure (holding the note number) of the lines with one, and a summed
// borrowings figure that took rows from another page.
const CURRENT: Figures = {
  revenue_from_operations: hit(25, "p.11 | Revenue From Operations | 25  6,000.00  20,000.00", "low"),
  other_income: hit(26, "p.11 | Other Income | 26  180.00  80.00", "low"),
  finance_costs: hit(29, "p.11 | Finance Costs | 29  1,400.00  1,000.00", "low"),
  depreciation_amortisation: hit(2, "p.40 | Depreciation | 2  1,350.00", "low"),
  profit_before_tax: hit(-3100, "p.11 | profit/(Loss) Before Tax | (3,100.00)  30.00"),
  inventory: hit(4000, "p.10 | Inventories | 8  4,000.00  5,000.00"),
  total_equity: hit(1200, "p.10 | Total Equity | 1,200.00  4,300.00"),
  total_assets: hit(19000, "p.10 | Total assets | 19,000.00  21,000.00"),
  total_debt: { ...hit(21600, "p.10 | Borrowings | ... ; p.40 | Borrowings", "low"), derived: "borrowings rows added" },
  cash_from_operations: hit(-150, "p.12 | Net Cash Flows from Operating Activities | (150.00)  (1,800.00)"),
};
const PRIOR: Figures = {
  revenue_from_operations: hit(6000, "p.11 | Revenue From Operations | 25  6,000.00  20,000.00", "low"),
  profit_before_tax: hit(30, "p.11 | profit/(Loss) Before Tax | (3,100.00)  30.00", "low"),
  inventory: hit(5000, "p.10 | Inventories | 8  4,000.00  5,000.00"),
  total_equity: hit(4300, "p.10 | Total Equity | 1,200.00  4,300.00"),
};
const RAW: YearFigures = { current: CURRENT, prior: PRIOR };
const ids = (fs: { id: string; severity: string }[]) => fs.map((f) => `${f.id}:${f.severity}`).sort();

test("repairFigures: lines read with a note number are read again on the statement page; sure lines are kept as read", () => {
  const f = repairFigures(PAGES, RAW)!;
  assert.equal(f.current.revenue_from_operations?.value, 6000);
  assert.equal(f.prior?.revenue_from_operations?.value, 20000);
  assert.equal(f.current.finance_costs?.value, 1400);
  assert.equal(f.current.depreciation_amortisation?.value, 1300, "taken from this basis's own profit and loss page, not page 40");
  assert.equal(f.current.other_income?.value, 180);
  assert.equal(f.current.total_debt?.value, 10800, "non-current 4,400 + current 6,400 on the balance-sheet page");
  assert.equal(f.prior?.total_debt?.value, 8750);
  assert.equal(f.current.trade_payables?.value, 4060, "micro and small 60 + others 4,000 under the heading");
  assert.equal(f.prior?.trade_payables?.value, 5450);
  assert.equal(f.current.inventory?.value, 4000);
  assert.equal(f.current.profit_before_tax?.confidence, "high");
  assert.equal(f.prior?.profit_before_tax?.value, 30, "a prior line that cannot be read again is left as it was");
  assert.equal(repairFigures(PAGES, null), null);
});

test("leases: the face line plus the current part from the note; payments from the cash flow; concessions from the other-income note", () => {
  const f = repairFigures(PAGES, RAW)!;
  const r = readLeases(PAGES, f);
  assert.equal(r.liabilities?.current, 1730);
  assert.equal(r.liabilities?.prior, 2210);
  assert.equal(r.payments?.current, 780);
  assert.equal(r.concessions?.current, 150);
  assert.equal(r.concessions?.page, 14);
  // debt with leases (10,800 + 1,730) / 1,200 = 10.44; EBITDA -3,100 + 1,400 + 1,300 = -400, less 780 of lease payments; concessions 150 are 2.5% of revenue
  assert.deepEqual(ids(leaseFindings(r, f, false)), ["lease_concessions:medium", "lease_debt_equity:high", "lease_ebitda:high"]);
  assert.match(leaseFindings(r, f, false).find((x) => x.id === "lease_ebitda")!.title, /-1,180/);
  assert.deepEqual(leaseFindings(r, f, true), [], "never applied to a lender");
});

test("working capital: days on purchases plus change in inventories, both years", () => {
  const f = repairFigures(PAGES, RAW)!;
  const w = readWorkingCapital(PAGES, f)!;
  assert.equal(w.on, "cost of goods");
  assert.equal(w.cogs?.current, 4800);
  assert.equal(w.cogs?.prior, 14800);
  assert.deepEqual(w.inventory_days, [304, 123]);
  assert.deepEqual(w.payables_days, [309, 134]);
  assert.deepEqual(ids(workingCapitalFindings(w, f, false)), ["wc_inventory_days:high", "wc_payables_days:medium"]);
});

test("liquidity: current borrowings against cash and bank balances, with operating cash flow left out when negative", () => {
  const f = repairFigures(PAGES, RAW)!;
  const l = readLiquidity(PAGES, f)!;
  assert.equal(l.due, 6400);
  assert.equal(l.liquid, 70);
  const out = liquidityFindings(l, f, 1730, false);
  assert.deepEqual(ids(out), ["liquidity_due_in_year:high"]);
  assert.match(out[0].title, /cover 0\.01/);
});

test("liquidity: current maturities printed as a heading in the other-financial-liabilities note are added from the lines under it", () => {
  const note = page(30, ["30 Other current financial liabilities", "As at March 31, 2021 As at March 31, 2020", "Current maturities of long-term debt *", `- Debentures${T}100.00${T}350.00`, `- Term loans${T}560.00${T}680.00`, `Interest accrued but not due on borrowings${T}16.00${T}43.00`]);
  const l = readLiquidity([...PAGES, note], repairFigures(PAGES, RAW))!;
  assert.equal(l.due, 7060);
});

test("MSME: interest due to micro and small suppliers is a late-payment sign", () => {
  const r = readMsme(PAGES);
  assert.equal(r[0].principal, 38);
  assert.equal(r[0].interest, 2);
  assert.deepEqual(ids(msmeFindings(r)), ["msme_interest:medium"]);
  const none = readMsme([page(15, MSME.text.replace("2.00", "-").split("\n"))]);
  assert.deepEqual(msmeFindings(none), []);
});

test("stores: the store base is the count with cities after it, not a count of stores closed; a negative same-store figure and a fall in the count are findings", () => {
  const s = readStores(PAGES);
  assert.equal(s.stores?.n, 1308);
  assert.deepEqual(ids(storeFindings(s)), ["stores_base:info"]);
  const bad = readStores([page(5, ["Same store sales growth was (8.5)% for the year.", "The store count went from 1,500 stores to 1,308 stores."])]);
  assert.deepEqual(ids(storeFindings(bad)), ["stores_closures:medium", "stores_sssg:medium"]);
});

test("a healthy services company: small leases, little stock, cash well above what falls due - nothing is raised", () => {
  const bs = page(10, [
    "Balance Sheet as at March 31, 2026", "Note As at March 31, 2026 As at March 31, 2025",
    "Current assets", `Inventories${T}5${T}10.00${T}9.00`, `Cash and cash equivalents${T}6${T}5,000.00${T}4,000.00`, `Total current assets${T}9,000.00${T}8,000.00`,
    `Total assets${T}20,000.00${T}18,000.00`, `Total equity${T}15,000.00${T}13,000.00`,
    "Current liabilities", `Lease liabilities${T}7${T}300.00${T}280.00`, `Trade payables${T}8${T}400.00${T}380.00`, `Total current liabilities${T}3,000.00${T}2,800.00`,
  ]);
  const pl = page(11, ["Statement of Profit and Loss", "Year ended March 31, 2026 Year ended March 31, 2025", `Revenue from operations${T}12,000.00${T}11,000.00`, `Other income${T}400.00${T}350.00`, `Finance costs${T}30.00${T}25.00`, `Depreciation and amortisation expense${T}400.00${T}380.00`, `Profit before tax${T}3,000.00${T}2,800.00`]);
  const cf = page(12, ["Statement of Cash Flows", `Net cash generated by operating activities${T}2,500.00${T}2,300.00`, `Payment of lease liabilities${T}(320.00)${T}(300.00)`]);
  const cur: Figures = {
    revenue_from_operations: hit(12000, "p.11 | Revenue from operations | 12,000.00  11,000.00"), profit_before_tax: hit(3000, "p.11 | Profit before tax | 3,000.00  2,800.00"),
    finance_costs: hit(30, "p.11 | Finance costs | 30.00  25.00"), depreciation_amortisation: hit(400, "p.11 | Depreciation | 400.00  380.00"), other_income: hit(400, "p.11 | Other income | 400.00  350.00"),
    inventory: hit(10, "p.10 | Inventories | 5  10.00  9.00"), total_equity: hit(15000, "p.10 | Total equity | 15,000.00  13,000.00"), total_assets: hit(20000, "p.10 | Total assets | 20,000.00  18,000.00"),
    trade_payables: hit(400, "p.10 | Trade payables | 8  400.00  380.00"), cash_from_operations: hit(2500, "p.12 | Net cash | 2,500.00  2,300.00"),
  };
  const notes = readAnnualNotes([bs, pl, cf], { figures: { current: cur, prior: null } });
  assert.deepEqual(notes.findings.filter((f) => /^(lease_|wc_|msme_|liquidity_|stores_)/.test(f.id)), []);
});
