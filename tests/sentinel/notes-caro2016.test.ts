// The CARO reader on annexures written under the Companies (Auditor's Report) Order, 2016, which covered financial years 2016-17 to 2020-21. Its sixteen clauses are
// numbered differently from CARO 2020: (viii) is default on borrowings, (ix) the use of offer money and term loans, (x) fraud. Before this, a 2016 annexure was read
// with the 2020 numbering, so its default clause was checked for unrecorded income and its fraud clause for related parties. The wordings below are the Order's own
// questions and ICAI's illustrative answers (Guidance Note on CARO 2016), not any one company's report.

import test from "node:test";
import assert from "node:assert/strict";
import { caroFindings, clauseKey, readCaro } from "../../app/sentinel/lib/autofill/notes/caro";
import { buildEws } from "../../app/sentinel/lib/ews";
import { readAnnualNotes, serialiseNotes } from "../../app/sentinel/lib/autofill/notes";
import { st, ws } from "./helpers";

const CLEAN_2016: Record<string, string> = {
  i: "(i) (a) The Company has maintained proper records showing full particulars, including quantitative details and situation of fixed assets. (b) The fixed assets have been physically verified by the management during the year. (c) The title deeds of immovable properties are held in the name of the Company.",
  ii: "(ii) The inventory has been physically verified by the management during the year and no material discrepancies were noticed.",
  iii: "(iii) The Company has granted unsecured loans to companies covered in the register maintained under section 189 of the Act. (a) The terms and conditions of the grant of such loans are not prejudicial to the Company's interest. (b) The schedule of repayment of principal and payment of interest has been stipulated and the repayments or receipts are regular. (c) There is no overdue amount for more than ninety days.",
  iv: "(iv) In respect of loans, investments, guarantees and security, the Company has complied with the provisions of sections 185 and 186 of the Act.",
  v: "(v) The Company has not accepted any deposits from the public.",
  vi: "(vi) We have broadly reviewed the cost records maintained by the Company.",
  vii: "(vii) (a) The Company has been generally regular in depositing undisputed statutory dues including provident fund, income tax, goods and services tax and other statutory dues with the appropriate authorities. No undisputed amounts payable were in arrears as at the year end for a period of more than six months from the date they became payable.",
  viii: "(viii) The Company has not defaulted in repayment of loans or borrowings to a financial institution, bank, Government or dues to debenture holders.",
  ix: "(ix) The Company has not raised moneys by way of initial public offer or further public offer (including debt instruments) and the term loans have been applied for the purposes for which those are raised.",
  x: "(x) No fraud by the Company or on the Company by its officers or employees has been noticed or reported during the year.",
  xi: "(xi) Managerial remuneration has been paid or provided in accordance with the requisite approvals mandated by the provisions of section 197 read with Schedule V to the Act.",
  xii: "(xii) The Company is not a Nidhi company.",
  xiii: "(xiii) All transactions with the related parties are in compliance with sections 177 and 188 of the Act where applicable.",
  xiv: "(xiv) The Company has not made any preferential allotment or private placement of shares or fully or partly convertible debentures during the year.",
  xv: "(xv) The Company has not entered into any non-cash transactions with directors or persons connected with him.",
  xvi: "(xvi) The Company is not required to be registered under section 45-IA of the Reserve Bank of India Act, 1934.",
};
const annexure = (over: Record<string, string> = {}, head = "Annexure B to the Independent Auditors' Report\nReferred to in paragraph 1 under 'Report on Other Legal and Regulatory Requirements' of our report of even date") => [
  { num: 51, text: `${head}\n${Object.values({ ...CLEAN_2016, ...over }).join("\n")}` },
];
const read = (over: Record<string, string> = {}, head?: string) => readCaro(annexure(over, head))[0];
const clause = (over: Record<string, string>, id: string) => read(over).clauses.find((c) => c.id === id)!;

test("a clean CARO 2016 annexure is recognised as the 2016 Order, every clause read is clear, and nothing is raised", () => {
  const r = read();
  assert.equal(r.order, 2016);
  assert.equal(r.clauses_found.length, 16);
  assert.ok(r.clauses.every((c) => c.status === "clear"), JSON.stringify(r.clauses.filter((c) => c.status !== "clear")));
  assert.deepEqual(caroFindings([r]), []);
  for (const id of ["i", "iii.a", "iii.b", "iii.c", "iv", "vii", "viii", "ix", "x", "xi", "xiii", "xiv", "xv", "xvi"]) assert.ok(r.clauses.some((c) => c.id === id), `clause ${id} read`);
});

test("the annexure opens on 'fixed assets' (the 2016 wording), not only 'property, plant and equipment', also when the PDF splits the 'fi' ligature", () => {
  assert.equal(readCaro(annexure()).length, 1);
  const split = annexure({ i: "i. \t(a) \tThe Company has maintained proper records\nshowing full particulars, including quantitative details\nand situation of fi xed assets." });
  assert.equal(readCaro(split).length, 1);
  assert.equal(readCaro(split)[0].order, 2016);
});

test("the Order is taken from its name where the report says it, else from what its clauses ask: fraud in (x), default in (viii)", () => {
  assert.equal(read({}, "Annexure A\nStatement on the matters specified in paragraphs 3 and 4 of the Companies (Auditor's Report) Order, 2016").order, 2016);
  assert.equal(read({}, "Annexure A\nas required by the Companies (Auditor's Report) Order, 2020").order, 2020);
  assert.equal(read().order, 2016); // no name: clause (x) asks about fraud
  assert.equal(read({ x: "(x) Nothing to report." }).order, 2016); // and clause (viii) about default to banks and debenture holders
});

test("(viii) default to a bank or debenture holders is raised high, with ICAI's 'period of default' table form too", () => {
  const cases = [
    "(viii) The Company has defaulted in repayment of loans to banks and financial institutions. The details are: Lender, Amount of default Rs 412 crore, Period of default 1 to 90 days.",
    "(viii) There have been delays in repayment of principal and payment of interest to banks during the year, as under.",
    "(viii) According to the records of the Company, the Company has delayed in repayment of loans as follows: Particulars, Amount, Period of default, Remarks.",
  ];
  for (const text of cases) {
    const c = clause({ viii: text }, "viii");
    assert.equal(c.status, "adverse", text);
  }
  const f = caroFindings([read({ viii: cases[0] })]);
  assert.deepEqual(f.map((x) => [x.id, x.severity]), [["caro16_viii", "high"]]);
  assert.match(f[0].title, /CARO 2016 answer on default on borrowings/);
  assert.match(f[0].detail, /^CARO 2016 clause \(viii\): "(?:\(viii\) )?The Company has defaulted in repayment of loans/);
});

test("'has not defaulted ... except' is the adverse answer, in both Orders: the exception is the default", () => {
  const c16 = clause({ viii: "(viii) During the year the Company has not defaulted in repayment of loans or borrowings to banks, financial institutions, Government or dues to debenture holders except overdue interest of Rs. 23.86 crores which was due on 31 March, 2021." }, "viii");
  assert.equal(c16.status, "adverse");
  assert.match(c16.excerpt, /except overdue interest of Rs\. 23\.86 crores/);
  assert.equal(clause({ viii: "(viii) The Company has not defaulted in repayment of dues to banks except as detailed below: Bank, Amount, Period of default." }, "viii").status, "adverse");
  assert.equal(clause({}, "viii").status, "clear");
});

test("(ix) term loans or offer money not applied for their purpose are raised high; the clean form is not", () => {
  const c = clause({ ix: "(ix) The term loans have not been applied for the purposes for which those were raised; Rs 120 crore was used for general corporate purposes." }, "ix");
  assert.equal(c.status, "adverse");
  assert.equal(clause({ ix: "(ix) Term loans were applied for the purpose for which the loans were obtained." }, "ix").status, "read_it"); // "for which the loans were" is not a form the rule knows, so it is read, not called clear
  const f = caroFindings([read({ ix: "(ix) Term loans were applied for the purpose for which the loans were obtained." })]);
  assert.deepEqual(f.map((x) => [x.id, x.severity]), [["caro16_ix_read", "info"]]);
});

test("(x) fraud noticed or reported is raised high under its 2016 numeral; (xi) is remuneration, not fraud", () => {
  const c = clause({ x: "(x) A fraud by an employee of the Company amounting to Rs 2.4 crore has been noticed and reported during the year." }, "x");
  assert.equal(c.status, "adverse");
  assert.match(c.title, /Fraud/);
  assert.match(clause({}, "xi").title, /remuneration/i);
});

test("the medium 2016 clauses: sections 185 and 186, remuneration over the limit, section 42 placements, non-cash transactions, no RBI registration", () => {
  const cases: [string, string][] = [
    ["iv", "(iv) The Company has not complied with the provisions of section 185 of the Act in respect of loans given to a director."],
    ["xi", "(xi) Managerial remuneration of Rs 3 crore has been paid in excess of the limits prescribed under section 197 read with Schedule V, and the Company is taking steps to recover it."],
    ["xi", "(xi) Managerial remuneration paid is subject to the approval of the shareholders in the forthcoming general meeting."],
    ["xiv", "(xiv) The Company has made a preferential allotment of shares and the amounts raised have not been used for the purposes for which the funds were raised."],
    ["xv", "(xv) The Company has entered into non-cash transactions with a director, for which the provisions of section 192 have been complied with."],
    ["xvi", "(xvi) The Company is required to be registered under section 45-IA of the Reserve Bank of India Act, 1934 and has not obtained the registration."],
  ];
  for (const [id, text] of cases) {
    const c = clause({ [id]: text }, id);
    assert.equal(c.status, "adverse", `${id}: ${text}`);
    const f = caroFindings([read({ [id]: text })]);
    assert.deepEqual(f.map((x) => x.severity), ["medium"], `${id} severity`);
  }
});

test("(iii) loans to parties in the section 189 register: overdue more than ninety days is raised as (iii)(c), the 2016 letter", () => {
  const iii = "(iii) The Company has granted loans to companies covered in the register maintained under section 189. (a) The terms are not prejudicial to the Company's interest. (b) The schedule of repayment has been stipulated and the repayments are regular. (c) The total amount overdue for more than ninety days is Rs 56 crore and reasonable steps have not been taken for its recovery.";
  const f = caroFindings([read({ iii })]);
  assert.deepEqual(f.map((x) => [x.id, x.severity]), [["caro16_iii_c", "high"]]);
});

test("a clause stores under '16:' so a 2016 (viii) is never compared with a 2020 (viii); 2020 keys are unchanged", () => {
  assert.equal(clauseKey({ id: "viii", order: 2016 }), "16:viii");
  assert.equal(clauseKey({ id: "ix", order: 2020 }), "ix");
  const notes = readAnnualNotes(annexure({ viii: "(viii) The Company has defaulted in repayment of dues to debenture holders amounting to Rs 90 crore." }));
  assert.ok(notes.caro_clauses?.some((c) => c.id === "16:viii" && c.status === "adverse"));
  assert.ok(!notes.caro_clauses?.some((c) => c.id === "viii"));
});

test("the warning-signs checklist reads a 2016 report's default and fraud clauses, and leaves cash losses not read (CARO 2016 has no such clause)", () => {
  const notes = serialiseNotes(readAnnualNotes(annexure({ viii: "(viii) The Company has defaulted in repayment of dues to debenture holders amounting to Rs 90 crore." })));
  const W = ws("a", { owner_id: "me", is_public_reference: false, sector: "finance", comparison_basis: "standalone" });
  const ews = buildEws(W, [st("a", { period_label: "FY19", period_end_date: "2019-03-31", basis: "standalone", annual_report_notes: notes })]);
  const item = (id: string) => ews.items.find((i) => i.id === id)!;
  assert.equal(item("caro_default").status, "hit");
  assert.equal(item("caro_fraud").status, "clear");
  assert.equal(item("statutory_dues").status, "clear");
  assert.equal(item("caro_cash_losses").status, "not_read");
});
