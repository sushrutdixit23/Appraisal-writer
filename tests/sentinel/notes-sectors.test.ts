// The sector readers (real estate, EPC, NBFC cover, manufacturing, power, pharma, IT services), each against a small synthetic report that should be flagged and
// one that should not. The figures are made up; the expected values were worked by hand from the rules in sentinel/sectors/sector-signs.md.

import test from "node:test";
import assert from "node:assert/strict";
import type { PdfPage } from "../../app/sentinel/lib/extraction";
import type { FieldHit } from "../../app/sentinel/lib/autofill/types";
import type { Figures, YearFigures } from "../../app/sentinel/lib/autofill/notes/figures";
import { realEstateFindings } from "../../app/sentinel/lib/autofill/notes/realEstate";
import { epcFindings } from "../../app/sentinel/lib/autofill/notes/epc";
import { nbfcCoverFindings } from "../../app/sentinel/lib/autofill/notes/nbfcCover";
import { manufacturingFindings } from "../../app/sentinel/lib/autofill/notes/manufacturing";
import { powerFindings } from "../../app/sentinel/lib/autofill/notes/power";
import { pharmaFindings } from "../../app/sentinel/lib/autofill/notes/pharma";
import { itFindings } from "../../app/sentinel/lib/autofill/notes/itServices";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { SECTOR_CONFIGS } from "../../app/sentinel/lib/config";

const T = "\t";
const HEAD = "As at March 31, 2021 As at March 31, 2020";
const page = (num: number, lines: string[]): PdfPage => ({ num, text: lines.join("\n") } as PdfPage);
const hit = (value: number, src: string): FieldHit => ({ value, source: src, confidence: "high" });
const ids = (fs: { id: string; severity: string }[]) => fs.map((f) => `${f.id}:${f.severity}`).sort();

/** A balance sheet (p.10) and a profit and loss (p.11) with the figures given, current year first, plus the figures as the statement reader returns them. */
function statements(bs: [string, number, number][], pl: [string, number, number][]): { pages: PdfPage[]; figs: YearFigures } {
  const line = ([l, c, p]: [string, number, number]) => `${l}${T}${c.toFixed(2)}${T}${p.toFixed(2)}`;
  const pages = [page(10, ["Balance Sheet as at March 31, 2021", HEAD, ...bs.map(line)]), page(11, ["Statement of Profit and Loss for the year ended March 31, 2021", "Year Ended March 31, 2021 Year Ended March 31, 2020", ...pl.map(line)])];
  const key: Record<string, keyof Figures> = { "Total assets": "total_assets", "Total Equity": "total_equity", Inventories: "inventory", "Trade receivables": "trade_receivables", Borrowings: "total_debt", "Revenue from operations": "revenue_from_operations", "Finance costs": "finance_costs", "Profit before tax": "profit_before_tax" };
  const current: Figures = {}, prior: Figures = {};
  for (const [rows, num] of [[bs, 10], [pl, 11]] as const) for (const [l, c, p] of rows) {
    const k = key[l];
    if (!k) continue;
    const src = `p.${num} | ${l} | ${c.toFixed(2)}  ${p.toFixed(2)}`;
    current[k] = hit(c, src); prior[k] = hit(p, src);
  }
  return { pages, figs: { current, prior } };
}
const note = (num: number, title: string, rows: [string, number, number][]) => page(num, [title, HEAD, ...rows.map(([l, c, p]) => `${l}${T}${c.toFixed(2)}${T}${p.toFixed(2)}`)]);

test("real estate: years of stock, falling customer advances, interest capitalised", () => {
  const s = statements([["Inventories", 9000, 8000], ["Total assets", 12000, 11000], ["Total Equity", 2000, 2200]], [["Revenue from operations", 1200, 1500], ["Finance costs", 200, 300], ["Profit before tax", -150, 50]]);
  const pages = [page(3, ["The Company is engaged in the development of residential projects registered under RERA."]), ...s.pages,
    note(12, "Other current liabilities", [["Advances from customers", 400, 800]]),
    note(13, "Finance costs", [["Interest", 800, 700], ["Less: Interest capitalised", 600, 400]])];
  // 9,000 / 1,200 = 7.5 years; advances down 50% while inventory rose; 600 / (600 + 200) = 75% capitalised
  assert.deepEqual(ids(realEstateFindings(pages, s.figs, false)), ["re_advances_fall:medium", "re_interest_capitalised:medium", "re_inventory_years:high"]);
  assert.deepEqual(realEstateFindings(pages, s.figs, true), [], "never applied to a lender");
  const healthy = statements([["Inventories", 2000, 1800], ["Total assets", 10000, 9500], ["Total Equity", 5000, 4600]], [["Revenue from operations", 4000, 3600], ["Finance costs", 100, 120], ["Profit before tax", 600, 500]]);
  assert.deepEqual(realEstateFindings([pages[0], ...healthy.pages], healthy.figs, false), [], "stock under 25% of assets: not read as a developer");
});

test("EPC: contract assets, claims and retention, bank guarantees", () => {
  const s = statements([["Total assets", 6000, 5500], ["Total Equity", 1000, 1100]], [["Revenue from operations", 1000, 1400], ["Finance costs", 150, 140], ["Profit before tax", 20, 90]]);
  const pages = [page(3, ["The Company is an EPC contractor; contract revenue is recognised over time."]), ...s.pages,
    note(12, "Other current assets", [["Contract assets", 1200, 900], ["Claims receivable", 300, 200], ["Retention money", 100, 80]]),
    note(13, "Contingent liabilities", [["Bank guarantees", 2500, 2000]])];
  // 1,200 / 1,000 = 1.2x revenue; (300 + 100) / 1,000 = 40% of equity; 2,500 / 1,000 = 2.5x equity
  assert.deepEqual(ids(epcFindings(pages, s.figs, false)), ["epc_claims:medium", "epc_contract_assets:high", "epc_guarantees:high"]);
  const healthyPages = [pages[0], ...s.pages, note(12, "Other current assets", [["Contract assets", 200, 180], ["Retention money", 50, 40]]), note(13, "Contingent liabilities", [["Bank guarantees", 600, 500]])];
  assert.deepEqual(epcFindings(healthyPages, s.figs, false), []);
  assert.deepEqual(epcFindings(s.pages, s.figs, false), [], "no contract assets or construction text: not read as a contractor");
});

test("NBFC: provision cover worked from gross and net NPA, commercial paper share", () => {
  const s = statements([["Borrowings", 1000, 900], ["Total Equity", 200, 220], ["Total assets", 1300, 1200]], [["Revenue from operations", 150, 140], ["Profit before tax", 10, 20]]);
  const pages = [...s.pages, note(12, "Borrowings", [["Commercial paper", 300, 150], ["Term loans from banks", 700, 750]])];
  const gn = (g: number, n: number) => [{ id: "gnpa" as const, current: g, previous: null, page: 40, source: "" }, { id: "nnpa" as const, current: n, previous: null, page: 40, source: "" }];
  // (0.08 - 0.06) / (0.08 x 0.94) = 26.6%: medium; (0.08 - 0.065) / (0.08 x 0.935) = 20.1%: high; commercial paper 300 / 1,000 = 30%: high
  assert.deepEqual(ids(nbfcCoverFindings(pages, s.figs, gn(8, 6), true)), ["nbfc_cp_share:high", "nbfc_provision_cover:medium"]);
  assert.match(nbfcCoverFindings(pages, s.figs, gn(8, 6), true).find((f) => f.id === "nbfc_provision_cover")!.title, /26\.6%/);
  assert.deepEqual(ids(nbfcCoverFindings(s.pages, s.figs, gn(8, 6.5), true)), ["nbfc_provision_cover:high"]);
  assert.deepEqual(nbfcCoverFindings([page(5, ["The provision coverage ratio stood at 72% as at March 31, 2021."]), ...s.pages], s.figs, gn(8, 6), true), [], "a printed cover is preferred to the worked one");
  assert.deepEqual(nbfcCoverFindings(s.pages, s.figs, gn(2, 1.5), true), [], "gross under 3%: too small to judge");
  assert.deepEqual(nbfcCoverFindings(pages, s.figs, gn(8, 6), false), [], "lenders only");
});

test("manufacturing: unfinished plant, its ageing, interest capitalised", () => {
  const s = statements([["Property, plant and equipment", 1000, 1100], ["Capital work-in-progress", 1200, 900], ["Total assets", 4000, 3800], ["Total Equity", 2000, 2100]],
    [["Revenue from operations", 3000, 3200], ["Cost of materials consumed", 1800, 1900], ["Finance costs", 300, 250], ["Profit before tax", 100, 200]]);
  const pages = [...s.pages,
    page(12, ["Capital work-in-progress ageing schedule", "Less than 1 year 1-2 years 2-3 years More than 3 years Total", `Projects in progress${T}100.00${T}200.00${T}300.00${T}400.00${T}1,000.00`]),
    note(13, "Finance costs", [["Interest", 450, 300], ["Less: Borrowing costs capitalised", 150, 50]])];
  // 1,200 / 2,200 = 54.5%: medium; 400 / 1,000 = 40% over 3 years; 150 / (150 + 300) = 33%
  assert.deepEqual(ids(manufacturingFindings(pages, s.figs, false)), ["mfg_cwip:medium", "mfg_cwip_ageing:medium", "mfg_interest_capitalised:medium"]);
  const services = statements([["Property, plant and equipment", 1000, 1100], ["Capital work-in-progress", 1200, 900], ["Total Equity", 2000, 2100], ["Total assets", 4000, 3800]], [["Revenue from operations", 3000, 3200], ["Finance costs", 300, 250], ["Profit before tax", 100, 200]]);
  assert.deepEqual(manufacturingFindings(services.pages, services.figs, false), [], "no cost of materials consumed line: not read as a manufacturer");
});

test("power: slow DISCOM payments, surcharge income, regulatory assets", () => {
  const s = statements([["Trade receivables", 600, 500], ["Total assets", 5000, 4800], ["Total Equity", 1000, 950]], [["Revenue from operations", 1000, 950], ["Finance costs", 200, 210], ["Profit before tax", 200, 180]]);
  const pages = [page(3, ["Our power is sold to state DISCOMs under long-term power purchase agreements."]), ...s.pages,
    note(12, "Other income", [["Late payment surcharge", 50, 40]]),
    note(13, "Regulatory deferral account", [["Regulatory deferral account debit balances", 400, 300]])];
  // 600 / 1,000 x 365 = 219 days; 50 / 200 = 25% of profit before tax; 400 / 1,000 = 40% of equity
  assert.deepEqual(ids(powerFindings(pages, s.figs, false)), ["pwr_lps_income:medium", "pwr_receivable_days:medium", "pwr_regulatory_assets:medium"]);
  assert.deepEqual(powerFindings(s.pages, s.figs, false), [], "no DISCOM or PPA text: not read as a power company");
});

test("pharma: an FDA action is flagged, a denial of one is not; capitalised development", () => {
  const s = statements([["Total assets", 3000, 2800], ["Total Equity", 1000, 1050]], [["Revenue from operations", 2000, 2100], ["Profit before tax", 150, 220]]);
  const pages = [page(3, ["We have 40 ANDAs pending with the USFDA.", "In March 2021 the Indore plant received a warning letter from the USFDA."]), ...s.pages, note(12, "Intangible assets", [["Intangible assets under development", 300, 200]])];
  assert.deepEqual(ids(pharmaFindings(pages, s.figs, false)), ["pharma_capitalised_dev:medium", "pharma_fda_action:medium"]);
  assert.match(pharmaFindings(pages, s.figs, false)[0].detail, /Indore plant/);
  const clean = [page(3, ["We have 40 ANDAs pending with the USFDA.", "No warning letters or import alerts were received during the year."]), ...s.pages];
  assert.deepEqual(pharmaFindings(clean, s.figs, false), []);
});

test("IT services: advances to vendors against revenue", () => {
  const s = statements([["Total assets", 3000, 2800], ["Total Equity", 2000, 1900]], [["Revenue from operations", 1000, 900], ["Profit before tax", 200, 180]]);
  const pages = [page(3, ["The Company provides software and digital advertising services."]), ...s.pages, note(12, "Other current assets", [["Advances to vendors", 400, 100]])];
  assert.deepEqual(ids(itFindings(pages, s.figs, false)), ["it_vendor_advances:high"]);
  assert.deepEqual(itFindings([pages[0], ...s.pages, note(12, "Other current assets", [["Advances to vendors", 50, 40]])], s.figs, false), []);
  const stocked = statements([["Inventories", 200, 150], ["Total assets", 3000, 2800], ["Total Equity", 2000, 1900]], [["Revenue from operations", 1000, 900], ["Profit before tax", 200, 180]]);
  assert.deepEqual(itFindings([pages[0], ...stocked.pages, pages[3]], stocked.figs, false), [], "stock of 20% of revenue: not a services business");
});

test("the sector readers run inside readAnnualNotes, and every new sector has a setting", () => {
  const s = statements([["Inventories", 9000, 8000], ["Total assets", 12000, 11000], ["Total Equity", 2000, 2200]], [["Revenue from operations", 1200, 1500], ["Finance costs", 200, 300], ["Profit before tax", -150, 50]]);
  const notes = readAnnualNotes([page(3, ["Residential projects registered under RERA."]), ...s.pages], { figures: s.figs });
  assert.ok(notes.findings.some((f) => f.id === "re_inventory_years" && f.note === "ratios"));
  for (const k of ["retail", "realestate", "epc", "nbfc", "manufacturing", "power", "pharma"]) assert.equal(SECTOR_CONFIGS[k]?.sector_id, k);
});

test("reading fixes: a third (opening) date column, the older layout's equity and labels, a period line above the column headings", async () => {
  const { repairFigures, findRows } = await import("../../app/sentinel/lib/autofill/notes/figures");
  // Gensol-style: note number, then March 2024, March 2023 and the restated April 2022 opening balance.
  const bs3 = page(20, ["Balance Sheet as at March 31, 2024", "Particulars Note No. As at March 31, 2024 As at March 31, 2023 As at April 1, 2022",
    `(c) Capital work-in-progress${T}7${T}88.36${T}36.94${T}-`, `Total equity${T}313.06${T}207.87${T}45.79`, `Total assets${T}2,327.80${T}1,065.80${T}225.77`]);
  const low = (v: number, src: string): FieldHit => ({ value: v, source: src, confidence: "low" });
  const f3 = repairFigures([bs3], { current: { total_equity: low(313.06, "p.20 | Total equity | 313.06  207.87  45.79"), total_assets: low(2327.8, "p.20 | Total assets | x") }, prior: {} })!;
  assert.equal(f3.current.total_equity?.value, 313.06);
  assert.equal(f3.prior?.total_equity?.value, 207.87, "the year before, not the opening balance");
  assert.deepEqual([findRows([bs3], f3, /^capital work[\s-]*in[\s-]*progress\b/i)?.current, findRows([bs3], f3, /^capital work[\s-]*in[\s-]*progress\b/i)?.prior], [88.36, 36.94]);
  // Videocon-style: older Indian GAAP, a 15-month prior period, item markers, a note number the statement reader kept as the figure, no total equity line.
  const bsOld = page(30, ["CONSOLIDATED BALANCE SHEET", "As at 31st March, 2017", "Particulars Note No. As at 31st Mar., 2017 As at 31st Dec., 2015",
    `a)${T}Share Capital${T}3${T}3,344.59${T}3,344.59`, `b)${T}Reserves and Surplus${T}4${T}55,607.14${T}77,555.68`, `b)${T}Inventories${T}18${T}28,660.70${T}23,649.06`,
    `i)${T}Tangible Assets${T}51,246.45${T}66,517.26`, `iii) Capital work-in-progress${T}158,803.59${T}117,797.05`]);
  const plOld = page(31, ["CONSOLIDATED STATEMENT OF PROFIT AND LOSS", "For the period 1st January, 2016 to 31st March, 2017", "Particulars Note No. 15 Months ended 31st Mar., 2017 Year ended 31st Dec., 2015",
    `Revenue from Operations${T}23${T}143,892.01${T}142,944.26`, `Cost of Materials Consumed${T}44,284.86${T}40,733.04`, `Finance Costs${T}29${T}48,365.94${T}31,910.90`, `V. Profit/(Loss) Before Tax${T}(31,712.75)${T}(22,180.84)`]);
  const fo = repairFigures([bsOld, plOld], { current: { inventory: hit(18, "p.30 | b) Inventories | 18  28,660.70  23,649.06"), revenue_from_operations: low(142944.26, "p.31 | Revenue | 23  143,892.01  142,944.26"), profit_before_tax: low(-22180.84, "p.31 | PBT | x") }, prior: {} })!;
  assert.equal(fo.current.inventory?.value, 28660.7, "the note number is read again as the figure");
  assert.equal(fo.current.total_equity?.value, 58951.73, "share capital and reserves added");
  assert.equal(fo.current.revenue_from_operations?.value, 143892.01, "the column headings, not the period line, set the year order");
  assert.deepEqual(ids(manufacturingFindings([bsOld, plOld], fo, false)), ["mfg_cwip:high"]);
});

test("reading fixes, second round: split non-current and current columns, an unpunctuated roman item number, the older contract labels, stores and spares", async () => {
  const { repairFigures, findRows } = await import("../../app/sentinel/lib/autofill/notes/figures");
  const { readStores } = await import("../../app/sentinel/lib/autofill/notes/stores");
  // ITNL-style: each date split into non-current and current; a row of four figures is two parts of this year and two of last year.
  const bs = page(40, ["Balance Sheet as at March 31, 2018", "Particulars Note As at March 31, 2018 As at March 31, 2017", `Total Equity${T}4,826.16${T}4,559.04`]);
  const note = page(41, ["11. Other financial assets (construction contracts)", "Particulars As at March 31, 2018 As at March 31, 2017", "Non Current Current Non Current Current",
    `Claim receivable from authority${T}354.54${T}1,380.62${T}812.69${T}765.65`, `Unbilled Revenue${T}-${T}179.16${T}-${T}168.69`]);
  const pl = page(42, ["Statement of Profit and Loss for the year ended March 31, 2018", "Particulars Note Year ended March 31, 2018 Year ended March 31, 2017",
    `I${T}Revenue from Operations${T}26${T}8,716.71${T}8,072.46`, `II${T}Other income${T}27${T}1,062.21${T}329.16`]);
  const f = repairFigures([bs, note, pl], { current: { total_equity: hit(4826.16, "p.40 | Total Equity | 4,826.16  4,559.04") }, prior: { total_equity: hit(4559.04, "p.40 | Total Equity | 4,826.16  4,559.04") } })!;
  assert.equal(f.current.revenue_from_operations?.value, 8716.71, "the statement of profit and loss after the balance sheet is found with no line read on it, and 'I' is an item number");
  assert.deepEqual([findRows([note], f, /^claim receivable\b/i)?.current, findRows([note], f, /^claim receivable\b/i)?.prior], [1735.16, 1578.34]);
  assert.deepEqual(ids(epcFindings([bs, note, pl], f, false)), ["epc_claims:medium"]);
  // HCC-style labels before contract assets were called that: unbilled work-in-progress, claims/arbitration awards, a singular "customer".
  const hcc = statements([["Total Equity", 2774.94, 2600], ["Total assets", 11226.23, 11000]], [["Revenue from operations", 4575.08, 4900], ["Profit before tax", 111.97, 120]]);
  hcc.pages.push(page(12, ["Notes", HEAD, `a)${T}Unbilled work-in-progress ^ (Refer note 34)${T}2,820.96${T}3,373.18`, `- Claims/arbitration awards${T}1,554.34${T}1,217.24`, "Gross amount due from customer for contract work 6,159.08 6,509.47", "construction"]));
  assert.deepEqual(ids(epcFindings(hcc.pages, hcc.figs, false)), ["epc_claims:high", "epc_contract_assets:medium"]);
  // "Stores and spares" with an inventory figure before it is not a store count; a decimal's tail is not a count either.
  assert.equal(readStores([page(5, ["Raw materials 33.09 54.95 Stores and Spares 0.05 4.18", "As at March 31, 2017 Stores and spares 19.90 22.59", "Stores and spare parts consumed 36.76"])]).stores, null);
  assert.equal(readStores([page(5, ["We now run 1,308 stores in 397 cities."])]).stores?.n, 1308);
});

test("real estate, changed rule: projects in progress count as stock, the bar is 25% of assets, and a balance sheet's unlabelled Total is read as total assets", async () => {
  const { repairFigures } = await import("../../app/sentinel/lib/autofill/notes/figures");
  // Unitech-style: inventories alone are 5% of assets; the work sits in other current assets as projects in progress, in two blocks of which only the first is stock.
  const s = statements([["Inventories", 500, 520], ["Total assets", 10000, 9800], ["Total Equity", 3000, 3100]], [["Revenue from operations", 600, 700], ["Finance costs", 50, 60], ["Profit before tax", -40, 10]]);
  const pages = [page(3, ["The Company is engaged in real estate development."]), ...s.pages,
    page(14, ["Other current assets", HEAD, "Projects in progress", "On which revenue is not recognised", `Project in Progress${T}3000.00${T}2900.00`, `Less : Advance received from customers${T}(200.00)${T}(250.00)`, "Amount recoverable from Project in progress (on which revenue is recognised)", `Project in Progress${T}4000.00${T}3900.00`])];
  // (500 + 3,000) / 10,000 = 35%, over 25%; 3,500 / 600 = 5.8 years, medium. The second block (4,000) is not stock.
  const f = realEstateFindings(pages, s.figs, false);
  assert.deepEqual(ids(f), ["re_inventory_years:medium"]);
  assert.match(f[0].detail, /plus projects in progress 3,000/);
  // Jaypee-style: total assets printed only as "Total" on each side of the balance sheet.
  const bsPage = page(10, ["Balance Sheet as at March 31, 2021", HEAD, `Inventories${T}5500.00${T}5800.00`, `Total${T}18000.00${T}18300.00`, "EQUITY AND LIABILITIES", `Total Equity${T}5300.00${T}6000.00`, `Total${T}18000.00${T}18300.00`]);
  const inv = hit(5500, "p.10 | Inventories | 5500.00  5800.00"), eq = hit(5300, "p.10 | Total Equity | 5300.00  6000.00");
  const repaired = repairFigures([bsPage], { current: { inventory: inv, total_equity: eq }, prior: { inventory: hit(5800, inv.source), total_equity: hit(6000, eq.source) } });
  assert.equal(repaired!.current.total_assets!.value, 18000);
  assert.equal(repaired!.prior!.total_assets!.value, 18300);
  const unequal = page(10, ["Balance Sheet as at March 31, 2021", HEAD, `Inventories${T}5500.00${T}5800.00`, `Total${T}9000.00${T}9100.00`, `Total${T}18000.00${T}18300.00`]);
  assert.equal(repairFigures([unequal], { current: { inventory: inv }, prior: { inventory: hit(5800, inv.source) } })!.current.total_assets, undefined, "two Total rows that differ are not read");
});
