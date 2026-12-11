// The MCA charge check: reads a downloaded list, never guesses a date, and flags only what can be said from the list and the statement.
import test from "node:test";
import assert from "node:assert/strict";
import { buildForensicMemo } from "../../app/sentinel/lib/forensicMemo";
import { checkCharges, isoDate, parseChargeCsv } from "../../app/sentinel/lib/mcaCharges";
import { st, ws } from "./helpers";

const W = ws("a", { owner_id: "me", is_public_reference: false, company_name: "Acme Ltd", currency_unit: "INR_CRORE" });
const fy = st("a", { period_label: "FY26", period_end_date: "2026-03-31", total_debt: 500 });
const CSV = [
  "Charge ID,Charge Holder Name,Amount,Date of Creation,Date of Satisfaction",
  "1,State Bank of India,\"2,000,000,000\",15/06/2022,",
  "2,HDFC Bank,\"1,000,000,000\",01/05/2026,",
  "3,Old Lender,500000000,10/01/2018,20/02/2021",
].join("\n");

test("dates are read as DD/MM/YYYY or ISO and never guessed", () => {
  assert.equal(isoDate("15/06/2022"), "2022-06-15");
  assert.equal(isoDate("2022-06-15"), "2022-06-15");
  assert.equal(isoDate("June 2022"), null);
  assert.equal(isoDate("31/02/2022"), null);
});

test("the list is read in rupees, open and satisfied charges are told apart, and a bad satisfaction date is refused not skipped", () => {
  const r = parseChargeCsv(CSV);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.charges.map((c) => [c.holder, c.amount_crore, c.open]), [["State Bank of India", 200, true], ["HDFC Bank", 100, true], ["Old Lender", 50, false]]);
  assert.equal(parseChargeCsv("Charge Holder Name,Amount,Date of Creation\nX,1,01/01/2020").errors.length, 1); // no satisfaction column
  assert.match(parseChargeCsv("Charge Holder Name,Amount,Date of Creation,Date of Satisfaction\nX,1,01/01/2020,sometime").errors[0], /not a date/);
});

test("an open charge created after the balance-sheet date is flagged; closed charges are not counted as open", () => {
  const c = checkCharges(parseChargeCsv(CSV).charges, W, [fy])!;
  assert.equal(c.open, 2);
  assert.equal(c.closed, 1);
  assert.equal(c.open_total_crore, 300);
  assert.deepEqual(c.items.map((i) => i.id), ["created_after"]);
  assert.match(c.items[0].text, /HDFC Bank \(2026-05-01, 100 crore\)/);
  assert.deepEqual(c.holders.map((h) => h.holder), ["State Bank of India", "HDFC Bank"]);
});

test("debt on the statement with no open charge is flagged, and the memo carries the section only when a list is loaded", () => {
  const closedOnly = parseChargeCsv("Charge Holder Name,Amount,Date of Creation,Date of Satisfaction\nOld,100,01/01/2018,01/01/2020").charges;
  assert.deepEqual(checkCharges(closedOnly, W, [fy])!.items.map((i) => i.id), ["debt_no_charge"]);
  const withList = buildForensicMemo(W, [fy], [], "2026-12-10", { charges: parseChargeCsv(CSV).charges })!;
  assert.ok(withList.sections.some((s) => s.heading === "Charges loaded from MCA"));
  assert.match(JSON.stringify(withList.sections), /not checked it against the registry/);
  const without = buildForensicMemo(W, [fy], [], "2026-12-10")!;
  assert.ok(!without.sections.some((s) => s.heading === "Charges loaded from MCA"));
  assert.match(JSON.stringify(without.sections), /MCA charge register was not consulted/);
});
