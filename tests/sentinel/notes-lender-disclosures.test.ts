// Three disclosures only a lender prints: RBI's divergence table, the net owned fund, and the maturity pattern. Layouts follow RBI's own templates (RBI/DOR/2025-26/359);
// the Yes Bank gross NPA figures are the publicly reported FY2015-16 ones (748.98 reported, 4,925.68 assessed), the rest are invented. Expected values are worked by hand.

import test from "node:test";
import assert from "node:assert/strict";
import { lenderDisclosureFindings, readDivergence, readMaturityPattern, readOwnedFund } from "../../app/sentinel/lib/autofill/notes/lenderDisclosures";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";

const page = (text: string, num = 200) => [{ num, text }];
const ids = (text: string) => lenderDisclosureFindings(page(text), true).map((f) => [f.id, f.severity]);

const TABLE = (reported: string, assessed: string, div: string, pat = "2,539.45", adj = "1,502.72") => `Divergence in Asset Classification and Provisioning
Sr. Particulars Amount
1. Gross NPAs as on March 31, 2016* as reported by the Bank ${reported}
2. Gross NPAs as on March 31, 2016 as assessed by the Reserve Bank of India/ NHB ${assessed}
3. Divergence in Gross NPAs (2-1) ${div}
4. Net NPAs as on March 31, 2016 as reported by the Bank 284.47
9. Divergence in provisioning (8-7) 1,036.73
11. Reported Net Profit after Tax (PAT) for the year ended March 31, 2016 ${pat}
12. Adjusted (notional) Net Profit after Tax (PAT) for the year ended March 31, 2016 after considering the divergence in provisioning ${adj}`;

test("divergence: the reported, assessed and diverged figures are read past the dates in their labels, and a six-fold gap is high", () => {
  const d = readDivergence(page(TABLE("748.98", "4,925.68", "4,176.70")))!;
  assert.deepEqual([d.reported, d.assessed, d.divergence, d.profit_reported, d.profit_adjusted, d.page], [748.98, 4925.68, 4176.7, 2539.45, 1502.72, 200]);
  const f = lenderDisclosureFindings(page(TABLE("748.98", "4,925.68", "4,176.70")), true)[0];
  assert.equal(f.severity, "high");
  assert.match(f.title, /4,925\.68 where the company reported 748\.98: 558% more/);
});

test("divergence: 5% is medium, under 5% is silent, and a profit that becomes a loss is high however small the gap", () => {
  assert.deepEqual(ids(TABLE("1,000.00", "1,050.00", "50.00")), [["lender_divergence", "medium"]]);
  assert.deepEqual(ids(TABLE("1,000.00", "1,040.00", "40.00")), []);
  assert.deepEqual(ids(TABLE("1,000.00", "1,060.00", "60.00", "20.00", "(15.00)")), [["lender_divergence", "high"]]);
});

test("divergence: a table that does not add up is not read, and a page that only mentions the word is not one", () => {
  assert.equal(readDivergence(page(TABLE("748.98", "4,925.68", "1,176.70"))), null);
  assert.equal(readDivergence(page("There was no divergence in asset classification assessed by the Reserve Bank of India for the year.")), null);
});

test("net owned fund: negative, eroded or short is high; the rule being quoted, or being met, is not", () => {
  for (const s of [
    "As at March 31, 2021 the Company's Net Owned Fund is negative and it has not complied with the capital adequacy norms.",
    "The Net Owned Fund of the Company has been fully eroded.",
    "The Company's NOF was below the regulatory minimum of Rs 5 crore.",
    "There is a shortfall in net owned funds as at the balance sheet date.",
  ]) assert.ok(readOwnedFund(page(s)), s);
  for (const s of [
    "Every NBFC shall maintain a net owned fund of not less than Rs 10 crore.",
    "The Company's Net Owned Fund is above the regulatory minimum.",
    "If the net owned fund is below the minimum the registration can be cancelled.",
    "Exposure exceeding 15% of net owned funds was not taken during the year.",
  ]) assert.equal(readOwnedFund(page(s)), null, s);
});

const ALM10 = `Maturity pattern of certain items of assets and liabilities as at March 31, 2024
1 to 7 days 8 to 14 days 15 to 30/31 days Over one month upto 2 months Over 2 months upto 3 months Over 3 months upto 6 months Over 6 months upto 1 year Over 1 year upto 3 years Over 3 years upto 5 years Over 5 years Total
Deposits 10 10 20 30 30 100 100 200 50 0 550
Advances 20 10 30 40 40 120 240 900 500 100 2000
Investments 5 0 0 0 0 0 5 0 0 40 50
Borrowings 60 20 80 100 100 240 300 500 200 0 1600`;

test("maturity pattern: the first month is three buckets and the year is seven; both gaps are worked out and stay medium", () => {
  // month: out 10+10+20 + 60+20+80 = 200, in 20+10+30 + 5 = 65: 67.5% short. year: out 300 + 900 = 1200, in 500 + 10 = 510: 57.5% short.
  const m = readMaturityPattern(page(ALM10))!;
  assert.deepEqual([m.month, m.year], [{ in: 65, out: 200 }, { in: 510, out: 1200 }]);
  assert.deepEqual(ids(ALM10), [["lender_alm_month", "medium"], ["lender_alm_year", "medium"]]);
});

test("maturity pattern: last year's table below is not added, a matched book is silent, and one row that does not add up leaves the table unread", () => {
  const twice = `${ALM10}\nMaturity pattern as at March 31, 2023\nDeposits 1 1 1 1 1 1 1 1 1 1 10\nAdvances 1 1 1 1 1 1 1 1 1 1 10`;
  assert.deepEqual(readMaturityPattern(page(twice))!.month, { in: 65, out: 200 });
  const matched = `Maturity pattern of certain items of assets and liabilities\nUpto 30/31 days Over 1 month upto 2 months 2-3 months 3-6 months 6 months-1 year 1-3 years 3-5 years Over 5 years Total
Advances 100 100 100 200 300 800 300 100 2000\nBorrowings 90 90 90 180 280 700 300 0 1730`;
  assert.deepEqual(readMaturityPattern(page(matched))!.month, { in: 100, out: 90 });
  assert.deepEqual(ids(matched), []);
  assert.equal(readMaturityPattern(page(matched.replace("1730", "2730"))), null);
});

// The layouts below are how real reports print it (figures changed): a label broken over two lines, a bracketed second line, and one figure to a line.
const HEAD = "Maturity pattern of certain items of assets and liabilities - As at March 31, 2019\nUpto 1 month Over 1 month to 2 months\n";

test("maturity pattern: labels broken over lines and one figure to a line are read, and no borrowings row is lost", () => {
  const broken = `${HEAD}Liabilities\nBorrowing from 100 10 10 10 10 10 10 - 160\nBanks\nMarket 50 10 10 10 10 10 10 10 120\nBorrowings\nAssets\nAdvances (Net 90 10 10 10 10 10 10 10 160\nof Provision)\nForeign currency\nassets - - - - - - - - -`;
  assert.deepEqual(readMaturityPattern(page(broken))!.month, { in: 90, out: 150 });
  const bracket = `${HEAD}Public deposits 5 5 5 5 5 5 5 \u2013 35\nAdvances\n(Receivables under financing activity) 90 10 10 10 10 10 10 10 160\nBorrowings\n(Other than public deposits) 50 10 10 10 10 10 10 10 120`;
  assert.deepEqual(readMaturityPattern(page(bracket))!.month, { in: 90, out: 55 });
  const stacked = `${HEAD}Advances\n \n90\n10\n10\n10\n10\n10\n10\n10\n160\nReserves & surplus\n- \n- \n- \n- \n- \n- \n- 500\n500\nBorrowings\n50\n10\n10\n10\n10\n10\n10\n10\n120`;
  assert.deepEqual(readMaturityPattern(page(stacked))!.month, { in: 90, out: 50 });
});

test("maturity pattern: a full row that cannot be placed leaves the table unread, because it may be money owed", () => {
  const t = `${HEAD}Advances 90 10 10 10 10 10 10 10 160\nBorrowings 50 10 10 10 10 10 10 10 120`;
  assert.ok(readMaturityPattern(page(t)));
  assert.equal(readMaturityPattern(page(`${t}\nCommercial paper 80 - - - - - - - 80`)), null);
});

test("maturity pattern: last year's table on its own page is never read as this year's", () => {
  const t = (y: number, b: number) => `Maturity pattern of certain items of assets and liabilities as at March 31, ${y}\nAdvances 90 10 10 10 10 10 10 10 160\nBorrowings ${b} 10 10 10 10 10 10 10 ${b + 70}`;
  const pages = (a: string, b: string) => [{ num: 1, text: a }, { num: 2, text: b }];
  assert.equal(readMaturityPattern(pages(t(2018, 300), t(2019, 50)))!.month.out, 50);
  assert.equal(readMaturityPattern(pages(t(2018, 300), "Maturity pattern of certain items as at March 31, 2019\n(printed sideways)")), null);
});

test("only a lender's report is read this way, and the findings reach the stored notes", () => {
  const NBFC = "The Company is registered with the Reserve Bank of India as a Non-Banking Financial Company under section 45-IA of the RBI Act, 1934. The Company has been registered under section 45-IA.";
  const t = TABLE("748.98", "4,925.68", "4,176.70");
  assert.equal(readAnnualNotes(page(t)).findings.filter((f) => f.id === "lender_divergence").length, 0);
  assert.ok(readAnnualNotes(page(`${NBFC}\n${t}`)).findings.some((f) => f.id === "lender_divergence" && f.note === "disclosures" && f.page === 200));
});
