// What the back-test annual reports taught the PDF reader (December 2026). Each page below is a small made-up statement laid out the way a
// real report printed it; the figures are invented, the layouts are the reports'. A line in each test names the report the layout came from.

import test from "node:test";
import assert from "node:assert/strict";
import { autofillFromPdfPages } from "../../app/sentinel/lib/autofill/pdf";
import { matchLabel } from "../../app/sentinel/lib/autofill/labels";
import { primaryStatement, selectStatementPages } from "../../app/sentinel/lib/extraction";
import { detectUnitInText } from "../../app/sentinel/lib/units";

type Read = ReturnType<typeof autofillFromPdfPages>;
const val = (r: Read, label: string, field: string): number | undefined => {
  const period = r.periods.find((p) => p.period_label === label);
  return (period?.fields as Record<string, { value: number } | undefined> | undefined)?.[field]?.value;
};
const labels = (r: Read) => r.periods.map((p) => p.period_label);

test("'as at <date>' under the title is the statement's own date, not a column: balance-sheet note numbers are not read as figures", () => {
  // Alok, Videocon, Cigniti
  const bs = `Standalone Balance Sheet
as at 31st March, 2016
(Rs. in crore)
Particulars Note As at 31.03.2016 As at 31.03.2015
Trade receivables 14 1,204.50 1,310.20
Total assets 9,876.10 9,654.30
Total equity 2,345.60 2,890.10
Trade payables 21 812.40 760.90
`;
  const r = autofillFromPdfPages([{ num: 1, text: bs }], {});
  assert.deepEqual(labels(r), ["FY16", "FY15"]);
  assert.equal(val(r, "FY16", "trade_receivables"), 1204.5);
  assert.equal(val(r, "FY15", "trade_payables"), 760.9);
});

test("a heading that carries only its note number is skipped when the page heads a Note column, though most lines have no note", () => {
  // Infosys standalone, laid out with sub-lines and totals that carry no note
  const bs = `Standalone Balance Sheet
Particulars Note As at March 31,
2026 2025
Trade receivables 2.8 300 260
Total current assets 800 770
Total assets 1,260 1,240
Trade payables 2.14
Total outstanding dues of micro enterprises 9 8
Total outstanding dues of other creditors 353 272
Total equity 808 873
Total current liabilities 396 317
`;
  const r = autofillFromPdfPages([{ num: 1, text: bs }], {});
  assert.notEqual(val(r, "FY26", "trade_payables"), 2.14);
});

test("a long label with a letter and formula after it is still read, one step below the same words printed bare", () => {
  // Cholamandalam: "Profit for the period - A = (V) - (VI)" is before the share of associates; the bare line after it is the full profit.
  const lettered = matchLabel("Profit for the period - A = (V) - (VI)", "pl");
  const bare = matchLabel("Profit for the period", "pl");
  assert.equal(lettered?.target, "profit_after_tax");
  assert.equal(bare?.target, "profit_after_tax");
  assert.ok((lettered?.weight ?? 0) < (bare?.weight ?? 0));
});

test("profit lines the reports word their own way are read", () => {
  assert.equal(matchLabel("Total Profit Before Tax", "pl")?.target, "profit_before_tax"); // Srei
  assert.equal(matchLabel("Total Profit After Tax", "pl")?.target, "profit_after_tax"); // Srei
  assert.equal(matchLabel("Net Profit for the Period/Year", "pl")?.target, "profit_after_tax"); // Videocon
  assert.equal(matchLabel("Profit for the year carried to Balance Sheet", "pl")?.target, "profit_after_tax"); // L&T
  assert.equal(matchLabel("Profit from continuing and discontinued operations", "pl")?.target, "profit_after_tax"); // Videocon
  assert.equal(matchLabel("Net Revenue from Operations", "pl")?.target, "revenue_from_operations"); // Videocon
  assert.equal(matchLabel("Profit attributable to owners", "pl"), null);
  // Not the profit for the year: read only as a helper, which closes the profit sum when a "Total profit before tax" includes it (Srei FY2019-20).
  assert.equal(matchLabel("Profit from discontinued operations", "pl")?.target, "pbt_discontinued");
  assert.equal(matchLabel("Profit from discontinued operations (after tax)", "pl"), null);
});

test("a heading split over two lines, and '& its subsidiaries', still make a primary statement", () => {
  // Tata Steel prints "STATEMENT OF" on one line and "PROFIT AND LOSS FOR THE YEAR..." on the next; Parabolic names the group in the title.
  const split = primaryStatement(`STATEMENT OF\nPROFIT AND LOSS FOR THE YEAR ENDED 31ST MARCH, 2016\nNote Year ended Year ended\nRevenue from operations 1 2`);
  assert.equal(split.primary, true);
  const group = {
    num: 5,
    text: "Statement of Profit and Loss of Acme Drugs & its Subsidiaries\nfor the year ended 31st March, 2016\nNote 2016 2015\nRevenue from operations 1 200 300\nOther income 2 10 20\nTotal income 210 320\nProfit before tax 50 60\nProfit for the year 40 50\n",
  };
  assert.equal(selectStatementPages([group])?.basisByPage[5], "consolidated");
});

test("a notes page whose long line mentions the balance sheet is not taken for a statement title", () => {
  const note = primaryStatement(
    "Notes forming part of the financial statements\nThe Company assesses at each Balance Sheet date, using all reasonable and supportable information that is available without undue cost or effort, whether there is any indication of impairment\nNote 2016 2015"
  );
  assert.equal(note.titled ?? false, false);
});

test("in a report whose consolidated pages say so and whose standalone pages carry no basis, the untitled-basis statements are the standalone ones", () => {
  // L&T, Srei, Videocon and others: the company's own statements are titled plainly, the group's say "Consolidated".
  const pl = (basis: string, n: number) => ({
    num: n,
    text: `${basis}Statement of Profit and Loss for the year ended 31st March, 2016\n(Rs. crore)\nNote 2015-16 2014-15\nRevenue from operations 18 ${n}00.00 ${n}50.00\nOther income 19 ${n}.10 ${n}.20\nTotal expenses ${n}90.00 ${n}95.00\nProfit before tax ${n}0.00 ${n}5.00\nProfit for the year ${n}.00 ${n}.50\n`,
  });
  const bs = (basis: string, n: number) => ({
    num: n,
    text: `${basis}Balance Sheet as at 31st March, 2016\n(Rs. crore)\nNote As at 31.03.2016 As at 31.03.2015\nTrade receivables 7 ${n}0.00 ${n}1.00\nTotal assets ${n}00.00 ${n}10.00\nTotal equity ${n}0.00 ${n}2.00\nTrade payables 12 ${n}.00 ${n}.30\nTotal equity and liabilities ${n}00.00 ${n}10.00\n`,
  });
  const pages = [pl("", 10), bs("", 11), pl("Consolidated ", 40), bs("Consolidated ", 41)];
  const standalone = selectStatementPages(pages, { preferredBasis: "standalone" });
  const consolidated = selectStatementPages(pages, { preferredBasis: "consolidated" });
  assert.deepEqual(standalone?.pages, [10, 11]);
  assert.deepEqual(consolidated?.pages, [40, 41]);
});

test("a column headed by its month span ('April 2017 - March 2018') is one column, not two", () => {
  // Gammon
  const pl = `Statement of Profit and Loss
(Rs. in crore)
Particulars Note April 2017 - March 2018 April 2016 - March 2017
Revenue from operations 20 704.13 1,667.62
Profit before tax (1,627.76) (1,136.91)
Profit for the year (1,621.45) (1,153.78)
`;
  const r = autofillFromPdfPages([{ num: 1, text: pl }], {});
  assert.deepEqual(labels(r), ["FY18", "FY17"]);
  assert.equal(val(r, "FY18", "revenue_from_operations"), 704.13);
  assert.equal(val(r, "FY17", "profit_after_tax"), -1153.78);
});

test("units printed as a bare rupee sign, or as one unit word per column, are read", () => {
  assert.equal(detectUnitInText("Balance Sheet as at 31st March, 2016\n(`)\nParticulars Note 31.03.2016 31.03.2015")?.unit, "INR"); // Monnet
  assert.equal(detectUnitInText("Statement of Profit and Loss\n(Amount in `)\nParticulars")?.unit, "INR"); // Jaypee
  assert.equal(detectUnitInText("Statement of Profit and Loss\nNote crore crore\nRevenue from operations")?.unit, "INR_CRORE"); // L&T
});

test("when the printed total liabilities covers current liabilities only, total liabilities is worked out from equity and the balance-sheet total", () => {
  // Cigniti: "Total liabilities" is printed under the current-liabilities block.
  const bs = `Consolidated Balance Sheet
(Rs. in lakh)
Particulars Note As at March 31, 2022 As at March 31, 2021
Total assets 60,000 50,000
Total equity 40,000 33,000
Total current liabilities 12,000 10,000
Total liabilities 12,000 10,000
Total equity and liabilities 60,000 50,000
`;
  const r = autofillFromPdfPages([{ num: 1, text: bs }], {});
  assert.equal(val(r, "FY22", "total_liabilities"), 20000);
  assert.equal(val(r, "FY21", "total_liabilities"), 17000);
});
