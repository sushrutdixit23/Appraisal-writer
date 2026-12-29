// The note figures the Credit page draws: contingent liabilities as one total, the debt wall, related-party lending. Pages below are trimmed copies of how
// real reports print them (JSW Steel FY16 p.171, Srei FY21 p.152, Monnet FY16 p.123, Sasken FY22 p.124), so a reader change that breaks one shows here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readContingentLiabilities } from "../../app/sentinel/lib/autofill/notes/contingent";
import { bucketLabels, contingentTotal, debtWall } from "../../app/sentinel/lib/autofill/notes/credit";
import type { MaturityTable } from "../../app/sentinel/lib/autofill/notes/maturity";

const page = (num: number, text: string) => ({ num, text });

test("contingent: the note after a one-line contingent figure (the auditor's fees) is not read as contingent liabilities", () => {
  const p = page(171, ["OTHER MATTERS", "Contingent liabilities \t6.77 \t10.54", "Capital commitment \t4.95 \t6.33", "17. ADDITIONAL INFORMATION:", "A) \tAUDITOR'S REMUNERATION (EXCLUDING SERVICE TAX) INCLUDED IN MISCELLANEOUS EXPENSES IN NOTE 24 COMPRISE OF:", "(` in crores)", "Current year \tPrevious year", "As audit fees (including limited review) \t4.47 \t3.45", "For tax audit fees \t0.48 \t0.40", "For certification and other services \t1.20 \t2.12", "Total \t6.26 \t6.07"].join("\n"));
  const items = readContingentLiabilities([p]);
  assert.ok(!items.some((i) => /audit/i.test(i.text)), items.map((i) => i.text).join(" | "));
  assert.ok(!items.some((i) => i.kind === "table_total" && i.current === 12.52), "no total that adds the fee rows to their own total");
});

test("contingent: a printed Total is taken as the total, not added to the rows it totals", () => {
  const p = page(152, ["31. Contingent Liabilities and Commitments (To the Extent Not Provided for)", "(` in Lacs)", "Particulars As at", "31st March, 2021", "As at", "31st March, 2020", "A. Contingent Liabilities", "(b) Guarantees:", "Corporate Guarantees \t5,270 \t-", "Bank Guarantees1 \t1,698 \t1,376", "Total \t6,968 \t1,376", "B. Commitments"].join("\n"));
  const t = contingentTotal(readContingentLiabilities([p]));
  assert.ok(t);
  assert.equal(t!.current, 6968);
  assert.equal(t!.unit, "lakh", "Lacs is lakh");
  assert.equal(t!.basis, "printed_total");
});

test("contingent: the unit the table states for itself beats a unit mentioned in passing on the page", () => {
  const p = page(124, ["The Company has been sanctioned a non-fund-based credit facility of ` 35 crores by Union Bank of India.", "(Amount ` in lakhs, except share and per share data, unless otherwise stated)", "33. \tContingent liabilities", "Particulars \tAs at", "Bank guarantees \t5.85 \t5.55", "Indirect taxes (VAT and service tax) \t9,808.88 \t9,808.88"].join("\n"));
  const t = contingentTotal(readContingentLiabilities([p]));
  assert.equal(t?.unit, "lakh");
  assert.equal(t?.current, 9814.73);
});

test("contingent: a gratuity reconciliation under the heading is not a contingent table", () => {
  const p = page(87, ["Contingent liabilities", "Present Value of Benefit Obligation at the Beginning of the Period \t0.50 \t7.21", "Interest Cost \t0.04 \t0.20", "Current Service Cost \t0.05 \t0.23"].join("\n"));
  assert.equal(readContingentLiabilities([p]).filter((i) => i.kind !== "sentence").length, 0);
});

const table = (over: Partial<MaturityTable>): MaturityTable => ({ page: 130, unit: "crore", year_hint: 2018, bucket_count: 3, excerpt: "", rows: [], ...over });

test("debt wall: every borrowings row is added bucket by bucket, leases and payables are left out, and the headings name the buckets", () => {
  const w = debtWall([table({
    header: "Less than 1 year 1-3 years More than 3 years Total",
    rows: [
      { label: "Borrowings", kind: "borrowings", buckets: [100, 50, 25], total: 175, text: "Borrowings 100 50 25 175" },
      { label: "Debentures", kind: "borrowings", buckets: [10, 20, 30], total: 60, text: "Debentures 10 20 30 60" },
      { label: "Trade payables", kind: "payables", buckets: [500, 0, 0], total: 500, text: "Trade payables 500 0 0 500" },
    ],
  })]);
  assert.ok(w);
  assert.deepEqual(w!.borrowings, [110, 70, 55]);
  assert.equal(w!.total, 235);
  assert.deepEqual(w!.labels, ["Within 1 year", "1-3 years", "More than 3 years"]);
});

test("debt wall: the latest year's table is used, and rows with different bucket layouts are not added together", () => {
  const old = table({ year_hint: 2017, rows: [{ label: "Borrowings", kind: "borrowings", buckets: [1, 1, 1], total: 3, text: "" }] });
  const mixed = table({ rows: [{ label: "Borrowings", kind: "borrowings", buckets: [1, 1, 1], total: 3, text: "" }, { label: "Bonds", kind: "borrowings", buckets: [1, 1], total: 2, text: "" }] });
  assert.equal(debtWall([old, mixed]), null);
  assert.equal(debtWall([old])?.year, 2017);
});

test("debt wall: headings that cannot be matched one to one give plain names rather than wrong ones", () => {
  assert.deepEqual(bucketLabels("Less than 1 year Total", 2), ["Within 1 year", "After 1 year"]);
  assert.deepEqual(bucketLabels(undefined, 3), ["Within 1 year", "Later (1)", "Later (2)"]);
});

test("contingent liabilities listed as sentences with last year in brackets are added up, leaving out an amount 'including' inside another (JSW Steel FY16)", async () => {
  const { readContingentLiabilities } = await import("../../app/sentinel/lib/autofill/notes/contingent");
  const { contingentTotal } = await import("../../app/sentinel/lib/autofill/notes/credit");
  const text = [
    "NOTE 27",
    "1. \tCONTINGENT LIABILITIES:",
    "a) \tBills discounted with re-course ` Nil (previous year",
    "` 194.52 crores).",
    "b) \tGuarantees provided ` 129.66 crores (previous year",
    "` 162.82 crores).",
    "(i) \tExcise duty ` 388.36 crores (previous year",
    "` 551.43 crores);",
    "e) \tClaims related to Forest Development Tax ` 966.98",
    "crores (previous year ` 909.38 crores) (including FDT",
    "amount paid under protest ` 665.00 crores (previous",
    "year ` 665.00 crores)).",
    "2. \tEstimated amount of contracts remaining to be executed",
    "on capital account ` 5,832.24 crores (previous year ` 6,307.20 crores).",
  ].join("\n");
  const t = contingentTotal(readContingentLiabilities([{ num: 208, text }]));
  assert.equal(t?.current, 1485);
  assert.equal(t?.prior, 1818.15);
  assert.equal(t?.unit, "crore");
});

test("a housing finance company's maturity table with buckets to 7, 10 and over 10 years is read, with 'Advance' in the singular (DHFL FY18)", async () => {
  const { readMaturityPattern } = await import("../../app/sentinel/lib/autofill/notes/lenderDisclosures");
  const text = [
    "Maturity pattern of certain items of Assets Liabilities)",
    "(` in Lakh)",
    "particulars \tupto 30/31 days (one month) over 1 month & up to 2 month over 2 month & up to 3 month over 3 month & up to 6 month over 6 month & up to 12 month",
    "over 1 year & up to 3 years over 3 year & up to 5 years over 5 year & up to 7 years over 7 year & up to 10 years over 10 years Total",
    "Liabilities",
    "Deposits \t10,735 \t29,915 \t66,060 \t137,736 \t223,841 \t472,022 \t74,161 \t5,723 \t13,374 \t381 \t1,033,949",
    "Borrowings from Bank \t249,912 \t36,284 \t79,234 \t154,522 \t310,595 \t1,402,974 1,079,513 \t547,532 298,859 \t45,468 \t4,204,894",
    "Assets",
    "Advance \t170,086 \t45,856 \t46,240 \t141,019 \t291,821 \t1,237,280 1,409,463 1,065,563 965,054 3,820,850 \t9,193,232",
  ].join("\n");
  const m = readMaturityPattern([{ num: 215, text }]);
  assert.ok(m);
  assert.equal(m!.buckets!.year, 5);
  assert.equal(m!.year.out, 10735 + 29915 + 66060 + 137736 + 223841 + 249912 + 36284 + 79234 + 154522 + 310595);
  assert.equal(m!.year.in, 170086 + 45856 + 46240 + 141019 + 291821);
  assert.equal(m!.unit, "lakh");
});

test("a maturity row printed one figure short, whose figures still add to its total, is read in printed order and named, not dropped (DHFL FY18)", async () => {
  const { readMaturityPattern } = await import("../../app/sentinel/lib/autofill/notes/lenderDisclosures");
  const text = [
    "Maturity pattern of certain items of Assets Liabilities)",
    "(` in Lakh)",
    "particulars \tupto 30/31 days (one month) over 1 month & up to 2 month over 2 month & up to 3 month over 3 month & up to 6 month over 6 month & up to 12 month",
    "over 1 year & up to 3 years over 3 year & up to 5 years over 5 year & up to 7 years over 7 year & up to 10 years over 10 years Total",
    "Liabilities",
    "Deposits \t10,735 \t29,915 \t66,060 \t137,736 \t223,841 \t472,022 \t74,161 \t5,723 \t13,374 \t381 \t1,033,949",
    "Foreign Currency Liabilities \t- \t- \t- \t14,794 \t14,794 \t131,357 \t135,531 \t- \t- \t296,476",
    "Assets",
    "Advance \t170,086 \t45,856 \t46,240 \t141,019 \t291,821 \t1,237,280 1,409,463 1,065,563 965,054 3,820,850 \t9,193,232",
  ].join("\n");
  const m = readMaturityPattern([{ num: 215, text }]);
  assert.ok(m);
  assert.equal(m!.year.out, 10735 + 29915 + 66060 + 137736 + 223841 + 14794 + 14794);
  assert.deepEqual(m!.short_rows, ["Foreign Currency Liabilities"]);
  // A row one short that does not add up is not a dropped dash, and the table is not read at all.
  const bad = readMaturityPattern([{ num: 215, text: text.replace("\t296,476", "\t300,000") }]);
  assert.equal(bad, null);
});
