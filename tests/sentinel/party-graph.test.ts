// Named related parties, kept with each year and followed across years and companies. Names and figures are invented.

import test from "node:test";
import assert from "node:assert/strict";
import { parseNotes, readAnnualNotes, serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { collectParties, MAX_PARTIES, namedRows, type NoteParty } from "../../app/sentinel/lib/autofill/notes/parties";
import type { PartyRow } from "../../app/sentinel/lib/autofill/notes/counterparty";
import { buildPartyGraph, kindsLine, sharedParties } from "../../app/sentinel/lib/partyGraph";
import { st, ws } from "./helpers";

const p = (name: string, over: Partial<NoteParty> = {}): NoteParty => ({ name, relation: "promoter_linked", kind: "sale", amount: 100, previous: null, page: 41, unit: "crore", ...over });
const notes = (parties?: NoteParty[]): string => serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 1, disclosures: 0 }, findings: [], ratios: [], ...(parties ? { parties } : {}) });
const year = (w: string, yy: number, parties?: NoteParty[]) => st(w, { period_label: `FY${yy}`, period_end_date: `20${yy}-03-31`, annual_report_notes: notes(parties) });

test("parties are stored and read back; notes stored before they were kept say so by having none", () => {
  const back = parseNotes(notes([p("Kite Mobility Private Limited", { previous: 12.5 })]))!;
  assert.deepEqual(back.parties, [p("Kite Mobility Private Limited", { previous: 12.5 })]);
  assert.equal(parseNotes(notes())!.parties, undefined);
  assert.deepEqual(parseNotes(notes([]))!.parties, []);
});

test("one entry per name and kind: a repeat in the consolidated note is not added, a later relation fills a blank, nil rows are dropped, and the list is capped", () => {
  const r = (party: string, current: number, over: Partial<PartyRow> = {}): PartyRow => ({ party, type: "promoter_linked", kind: "sale", heading: "Sale of goods", current, previous: 0, page: 41, text: "", ...over });
  const pages = [{ num: 41, text: "(₹ in Lakhs)" }];
  const out = collectParties(pages, [r("Kite Mobility Pvt Ltd", 50), r("Kite Mobility Private Limited", 70, { page: 300 }), r("Nil Co Limited", 0), r("A Rao", 9, { kind: "other", type: "kmp" })], [], []);
  assert.deepEqual(out.map((x) => [x.name, x.amount, x.page, x.unit]), [["Kite Mobility Pvt Ltd", 50, 41, "lakh"]]);
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  assert.equal(collectParties(pages, [...Array(60)].map((_, i) => r(`Party ${letters[i % 26]}${letters[Math.floor(i / 26)]} Limited`, i + 1)), [], []).length, MAX_PARTIES);
  const filled = collectParties(pages, [], [{ page: 41, year_hint: 2026, unit: "crore", layout: "by_party", rows: [{ label: "Orbit Limited", kind: "loan_given", columns: [5], total: 5, text: "" }] }], [{ party: "Orbit Ltd", relation: "Joint Venture", kind: "loan", amount: 5, page: 60, text: "" }]);
  assert.deepEqual(filled.map((x) => [x.name, x.relation]), [["Orbit Limited", "joint_venture"]]);
});

test("the names give way before the findings when the stored notes are too long", () => {
  const n = { read: { ageing: 1, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 1, disclosures: 0 }, ratios: [], findings: [...Array(10)].map((_, i) => ({ note: "ageing", id: `x${i}`, severity: "high", title: `finding ${i}`, detail: "d".repeat(300), page: i })), parties: [...Array(30)].map((_, i) => p(`${"Long Party Name ".repeat(4)}${i}`)) } as unknown as AnnualNotes;
  const back = parseNotes(serialiseNotes(n, 4500))!;
  assert.equal(back.findings.length, 10);
  assert.ok(back.parties!.length < 30);
});

test("a party is one line across years whatever its spelling; insiders come first; a year stored before names were kept is marked", () => {
  const g = buildPartyGraph(ws("a"), [
    year("a", 24),
    year("a", 25, [p("Kite Mobility Pvt Ltd", { amount: 40 }), p("Alpha Solar Limited", { relation: "subsidiary", amount: 900 })]),
    year("a", 26, [p("Kite Mobility Private Limited", { amount: 95, page: 52 }), p("Kite Mobility Private Limited", { kind: "loan_given", amount: 10 }), p("Alpha Solar Limited", { relation: "subsidiary", amount: 800 })]),
  ])!;
  assert.deepEqual(g.years, [{ label: "FY24", names: "not_kept" }, { label: "FY25", names: "kept" }, { label: "FY26", names: "kept" }]);
  assert.deepEqual(g.parties.map((x) => [x.name, x.group, x.years_seen]), [["Kite Mobility Private Limited", "insider", 2], ["Alpha Solar Limited", "group", 2]]);
  assert.deepEqual(g.parties[0].by_year.map((y) => y.map((d) => d.amount)), [[], [40], [95, 10]]);
  assert.equal(kindsLine(g.parties[0].by_year[2]), "sold to, lent to");
  assert.equal(buildPartyGraph(ws("a"), [st("a")]), null);
});

test("a name shared by two companies is found, a company in the book that is another's related party counts, and one company's own repeats do not", () => {
  const A = ws("a", { company_name: "Alpha Tyres" }), B = ws("b", { company_name: "Bravo Limited" }), C = ws("c", { company_name: "Kite Mobility Private Limited" });
  const rows = [year("a", 25, [p("Kite Mobility Pvt Ltd"), p("Solo Traders Limited")]), year("a", 26, [p("Kite Mobility Pvt Ltd"), p("Solo Traders Limited"), p("Bravo Ltd", { relation: "associate" })]), year("b", 26, [p("Kite Mobility Private Limited", { relation: null, kind: "loan_given" })])];
  const s = sharedParties([A, B, C], rows);
  assert.deepEqual(s.map((x) => [x.key, x.companies.map((c) => c.company), x.group]), [
    ["kitemobilityprivatelimited", ["Alpha Tyres", "Bravo Limited", "Kite Mobility Private Limited"], "insider"],
    ["bravolimited", ["Alpha Tyres", "Bravo Limited"], "group"],
  ]);
  assert.deepEqual(s[0].companies[0].dealings.map((d) => d.label), ["FY25", "FY26"]);
});

test("a report's own table reaches the stored names", () => {
  const text = `Note 41 Related party transactions for the year ended March 31, 2026 (₹ in crore)
Loans given
Orbit Holdings Limited 25 20
Kite Mobility Limited 12 0
Purchase of goods
Zed Metals Limited 90 80
Orbit Holdings Limited 5 4
Revenue from operations
Zed Metals Limited 33 30
Kite Mobility Limited 14 10`;
  const got = readAnnualNotes([{ num: 77, text }]).parties!;
  assert.deepEqual(got.slice(0, 3).map((x) => [x.name, x.kind, x.amount, x.page, x.unit]), [["Zed Metals Limited", "purchase", 90, 77, "crore"], ["Zed Metals Limited", "sale", 33, 77, "crore"], ["Orbit Holdings Limited", "loan_given", 25, 77, "crore"]]);
});

// The next layouts are how real reports of FY2016 to FY2019 print it, with invented names and figures.
const RP = "Transactions with related parties\n(` in crores)\n";
const found = (text: string) => namedRows([{ num: 7, text: RP + text }]).map((x) => [x.kind, x.name, x.amount, x.previous, x.relation]);

test("company names under a transaction heading: columns that add to a total, this year and last, and a single figure", () => {
  assert.deepEqual(found("PURCHASE OF GOODS / POWER AND FUEL /\nSERVICES\nKite Energy Limited - - 21.43 21.43\n- - 90.91 90.91\nOthers 1 1 1 3\nTotal 1 1 22.43 24.43"), [["purchase", "Kite Energy Limited", 21.43, null, null]]);
  assert.deepEqual(found("Loans given\nOrbit Estates Private Limited 26.80 4.63\nLoans taken\nHarbour Finance Limited 90.00 10.00"), [["loan_given", "Orbit Estates Private Limited", 26.8, 4.63, null]]);
  assert.deepEqual(found("2 Sale of goods/contract revenue & services\nSubsidiaries, including: 771.41\nKite Metro Limited 95.17\nAssociates & joint ventures, including: 74.54\nOrbit Electronics Limited 37.33"),
    [["sale", "Kite Metro Limited", 95.17, null, "subsidiary"], ["sale", "Orbit Electronics Limited", 37.33, null, null]]);
});

test("names are not taken from balances, money received, advances for goods, a class of party, or a page about something else", () => {
  for (const h of ["Trade receivables", "Guarantees given outstanding", "Loans repaid", "Advance towards purchase of coffee", "Advance towards\npurchase of coffee", "Sale of investments", "Interest on loans given"]) assert.deepEqual(found(`${h}\nKite Energy Limited 26.80 4.63`), [], h);
  assert.deepEqual(found("Sale of goods\nJoint Ventures 163.40 100.00\nKite and Sons family trust fund beneficiaries 5 5"), []);
  assert.deepEqual(found("Sale of goods\nKite Energy Limited 5 6 7 90"), []); // columns that do not add up: which figure is the total is not known
  assert.deepEqual(namedRows([{ num: 7, text: "Sale of goods\nKite Energy Limited 26.80 4.63" }]), []);
});

test("the largest party comes first even when two pages use different units, and a row naming a class of party is never a party", () => {
  const out = collectParties([{ num: 1, text: "(` in Million)" }, { num: 2, text: "(` in crore)" }], [
    { party: "Kite Limited", type: "other", kind: "sale", heading: "", current: 500, previous: 0, page: 1, text: "" },
    { party: "Orbit Limited", type: "other", kind: "sale", heading: "", current: 80, previous: 0, page: 2, text: "" },
    { party: "Joint Ventrues", type: "other", kind: "sale", heading: "", current: 900, previous: 0, page: 2, text: "" }], [], []);
  assert.deepEqual(out.map((x) => x.name), ["Orbit Limited", "Kite Limited"]);
});
