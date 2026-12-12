// A lender's own report: capital adequacy, NPA ratios, loans kept out of NPA, moratorium and unhedged foreign borrowing, read only when the report is a lender's.
// The wordings follow the RBI's disclosure schedules for NBFCs; the figures are invented.

import test from "node:test";
import assert from "node:assert/strict";
import { lenderFindings, readLenderFigures } from "../../app/sentinel/lib/autofill/notes/nbfc";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";

const NBFC = "The Company is registered with the Reserve Bank of India as a Non-Banking Financial Company under section 45-IA of the RBI Act, 1934.";

test("weak capital and bad loans are raised against the RBI's own lines", () => {
  const r = readLenderFigures([{ num: 170, text: `${NBFC}\nCapital to Risk Assets Ratio (CRAR) i) CRAR (%) 13.40 16.10 ii) CRAR – Tier I Capital (%) 10.20 12.00\nGross NPA (%) 9.10 6.00 Net NPA (%) 6.40 4.10` }]);
  const by = Object.fromEntries(lenderFindings(r).map((f) => [f.id, f.severity]));
  assert.deepEqual(by, { lender_crar: "high", lender_gnpa: "high", lender_nnpa: "high" });
  assert.equal(r.figures.find((f) => f.id === "crar")!.current, 13.4);
});

test("loans held out of NPA by a court order, a large moratorium and unhedged borrowing", () => {
  const r = readLenderFigures([{ num: 90, text: `${NBFC} In terms of the interim order of the Hon'ble High Court, accounts which were not declared as NPA as on 31 August 2020 have not been classified as NPA till further orders. Customers accounting for 41.5% of the loan book availed the moratorium. Foreign currency borrowings of Rs 300 crore have not been hedged as at the year end.` }]);
  const by = Object.fromEntries(lenderFindings(r).map((f) => [f.id, f.severity]));
  assert.deepEqual(by, { lender_standstill: "high", lender_moratorium: "medium", lender_unhedged_fx: "medium" });
});

test("a sound lender raises nothing", () => {
  const r = readLenderFigures([{ num: 60, text: `${NBFC} CRAR (%) 22.50 21.10 Gross Stage 3 assets (%) 2.10 2.40 Net Stage 3 assets (%) 0.90 1.10. All foreign currency borrowings are fully hedged. Customers accounting for 8% of the loan book availed the moratorium. The economy came to a standstill in April.` }]);
  assert.equal(lenderFindings(r).length, 0);
});

test("only a lender's report is read this way", () => {
  const text = "CRAR (%) 9.00 Gross NPA (%) 12.00 We supply software to Non-Banking Financial Companies.";
  assert.equal(readAnnualNotes([{ num: 5, text }]).findings.filter((f) => f.id.startsWith("lender_")).length, 0);
  assert.ok(readAnnualNotes([{ num: 5, text: `${NBFC} ${text}` }]).findings.some((f) => f.id === "lender_crar" && f.note === "disclosures"));
});
