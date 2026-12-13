// Who the company deals with: the party-per-row related-party table (a heading per type of transaction, a line per party, a pair of year columns per type of party)
// and the section 186(4) particulars. Party names and figures are invented; the layouts are the ones listed companies print.

import test from "node:test";
import assert from "node:assert/strict";
import { counterpartyFindings, normName, promoterLinkedNames, read186, readPartyRows } from "../../app/sentinel/lib/autofill/notes/counterparty";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";

const DEFS = {
  num: 40,
  text: `Note 41 Related Party Disclosure
(A) Subsidiaries
- Alpha Solar Private Limited
(C) Other Related Parties :
1 Relatives of Key Management Personnel
- Meera Rao (Relative of CEO)
2 Enterprises significantly influenced by Key Management Personnel and / or their relatives
- Kite Mobility Pvt Ltd
- Rao Ventures Private Limited
(B) Key Management Personnel :`,
};

const TABLE = (rows: string) => ({
  num: 41,
  text: `Notes to the Standalone Financial Statements
for the year ended March 31, 2026
41.2 Disclosures of Transactions during the year between the Company and Related Parties :
(₹ in Crore)
Sr.
No. Nature of Transaction
Subsidiaries Key Management
Personnel Other Related Parties
Year ended
March
31,2026
Year ended
March
31,2025
Year ended
March
31,2026
Year ended
March
31,2025
Year ended
March
31,2026
Year ended
March
31,2025
${rows}`,
});

const RISKY = TABLE(`1 \tSale of Goods /
Services :-
Alpha Solar
Private Limited
4.00 \t3.00 \t- \t- \t- \t-
Kite Mobility
Private Limited
- \t- \t- \t- \t60.00 \t10.00
2 \tLoans & Advances Given :-
Rao Ventures Private Limited
- \t- \t- \t- \t25.00 \t-
Arun Rao
- \t- \t0.50 \t- \t- \t-`);

test("party names match across Pvt Ltd and Private Limited", () => {
  assert.equal(normName("Kite Mobility Pvt Ltd"), normName("Kite Mobility Private Limited"));
});

test("the company's own list says which other related parties the management controls", () => {
  const s = promoterLinkedNames([DEFS]);
  assert.ok(s.has(normName("Kite Mobility Private Limited")));
  assert.ok(s.has(normName("Rao Ventures Private Limited")));
  assert.ok(!s.has(normName("Alpha Solar Private Limited")));
});

test("the party-per-row table: party type from the column, this year from the header's order", () => {
  const rows = readPartyRows([DEFS, RISKY]);
  const kite = rows.find((r) => r.party.startsWith("Kite"))!;
  assert.deepEqual([kite.type, kite.kind, kite.current, kite.previous], ["promoter_linked", "sale", 60, 10]);
  assert.equal(rows.find((r) => r.party === "Arun Rao")!.type, "kmp");
  assert.equal(rows.find((r) => r.party.startsWith("Alpha"))!.type, "subsidiary");
});

test("sales mostly to a management-controlled company, and loans to insiders, are raised", () => {
  const f = counterpartyFindings(readPartyRows([DEFS, RISKY]), [], null);
  const by = Object.fromEntries(f.map((x) => [x.id, x]));
  assert.equal(by.rpt_top_sale_insider.severity, "high");
  assert.match(by.rpt_top_sale_insider.title, /Kite Mobility/);
  assert.equal(by.rpt_loans_to_insiders.severity, "high");
  assert.match(by.rpt_loans_to_insiders.title, /2 parties, 25.5/);
  // High whatever the net worth (amendment 2026-12-13 c): net worth is often not read on a full annual report.
  assert.equal(counterpartyFindings(readPartyRows([DEFS, RISKY]), [], 100000).find((x) => x.id === "rpt_loans_to_insiders")!.severity, "high");
});

test("a company that deals mostly with its own subsidiaries raises nothing", () => {
  const healthy = TABLE(`1 \tSale of Goods /
Services :-
Alpha Solar
Private Limited
40.00 \t30.00 \t- \t- \t- \t-
Kite Mobility
Private Limited
- \t- \t- \t- \t6.00 \t5.00
2 \tLoans & Advances Given :-
Alpha Solar Private Limited
12.00 \t8.00 \t- \t- \t- \t-`);
  assert.equal(counterpartyFindings(readPartyRows([DEFS, healthy]), [], null).length, 0);
});

const S186 = (items: string) => ({
  num: 128,
  text: `49. Particulars of Loans, Guarantee and Investment under Section 186(4) of the Companies Act, 2013
S No. Name Relation Amount as at March 31, 2026 Maximum outstanding Amount as at March 31, 2025
a corporate guarantee given
${items}
50. Details of miscellaneous expenses`,
});

test("section 186(4): a guarantee for a company outside the group is raised, one for a subsidiary is not", () => {
  const g = read186([S186(`I Kite Mobility Limited for
various borrowing facilities.
900.00
Not
Applicable
1,100.00
II Alpha Solar Private Limited for issuing of Bank
Guarantee
Subsidiary 18.00 18.00`)]);
  assert.deepEqual(g.map((x) => [x.party, x.relation, x.amount]), [["Kite Mobility Limited", null, 900], ["Alpha Solar Private Limited", "Subsidiary", 18]]);
  const f = counterpartyFindings([], g, null);
  assert.equal(f.length, 1);
  assert.equal(f[0].id, "s186_outside_group");
  assert.equal(f[0].severity, "medium");
  assert.equal(counterpartyFindings([], g, 2000)[0].severity, "high");
  assert.equal(counterpartyFindings([], read186([S186("I Alpha Solar Private Limited for working capital Subsidiary 18.00 18.00")]), null).length, 0);
});

test("through the notes reader: tagged as related parties", () => {
  const n = readAnnualNotes([DEFS, RISKY]);
  assert.ok(n.findings.some((f) => f.id === "rpt_top_sale_insider" && f.note === "related_parties"));
});
