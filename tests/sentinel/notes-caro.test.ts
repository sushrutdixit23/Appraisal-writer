// The CARO reader, against the real FY26 annual reports of TCS, Infosys, Tech Mahindra, Wipro and HCLTech (the annexure pages are fixtures), and synthetic
// annexures for the adverse wordings a clean report does not show. The two things that matter: a clean answer is never raised (the first version raised the standard
// clean wording of five reports as adverse, because a clean answer contains words like "arrears" and "default" inside a "no"), and a real adverse answer is quoted
// with its page.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { caroFindings, findCaroPages, readCaro } from "../../app/sentinel/lib/autofill/notes/caro";

const load = (co: string) => JSON.parse(readFileSync(join(process.cwd(), "tests", "sentinel", "fixtures", "notes", `caro-${co}.json`), "utf-8")) as { num: number; text: string }[];
const status = (co: string, id: string, scope = "standalone") => readCaro(load(co)).find((r) => r.scope === scope || (scope === "any"))?.clauses.find((c) => c.id === id);

test("TCS, Infosys, Wipro and HCLTech: every clause the reader assesses is clear, so nothing is raised (and the annexure is found whatever its letter)", () => {
  for (const co of ["tcs", "infosys", "wipro", "hcl"]) {
    const results = readCaro(load(co));
    const standalone = results.find((r) => r.clauses_found.length >= 20);
    assert.ok(standalone, `${co}: the CARO annexure was not found`);
    assert.equal(standalone!.clauses_found.length, 20, `${co}: clauses (i) to (xx)`);
    for (const r of results) for (const c of r.clauses) assert.equal(c.status, "clear", `${co} clause (${c.id}): ${c.excerpt}`);
    assert.deepEqual(caroFindings(results), [], co);
  }
});

test("the CARO statement is Annexure A in one report and Annexure B in the next, so it is found by what it says", () => {
  // Infosys and Wipro put it in Annexure B; TCS and Tech Mahindra in Annexure A. The first clause is about property, plant and equipment in all of them.
  for (const co of ["tcs", "infosys", "tml", "wipro", "hcl"]) assert.ok(findCaroPages(load(co)).length >= 1, co);
});

test("Tech Mahindra: three genuine findings, quoted with their pages - title deeds not in the company's name, a section 143(12) fraud report filed, and the group's own list", () => {
  const f = caroFindings(readCaro(load("tml")));
  // Clause (xi) opens on p.437; the ADT-4 sentence the finding quotes is printed on p.438, so that is the page it cites.
  assert.deepEqual(f.map((x) => [x.id, x.severity, x.page]), [["caro_i", "medium", 435], ["caro_xi", "high", 438], ["caro_xxi", "high", 551]]);
  assert.match(f[0].detail, /held in the name of the Company, except for properties \(including three leasehold properties\), included in Appendix 1, which are not held in the name of the Company/);
  // The qualifier that makes clause (a) "no fraud" misleading is kept in the excerpt.
  assert.match(f[1].detail, /report under sub-section \(12\) of section 143[^"]*has been filed by us in Form ADT-4[^"]*However, this has not been considered for our reporting in clause \(a\) above on the basis of materiality/);
  // Two independent readings agree: the consolidated annexure itself names clauses (i)(c) and (xi)(b) of the holding company's CARO as unfavourable.
  assert.match(f[2].detail, /Tech Mahindra Limited \(Holding Company\): Clause \(i\)\(c\) and Clause \(xi\)\(b\)/);
});

test("the clean answer 'no undisputed amounts ... were in arrears' is not adverse; 'were in arrears' on its own is", () => {
  const clean = status("tcs", "vii")!;
  assert.equal(clean.status, "clear");
  const bad = readCaro(annexure({ vii: "(vii) (a) According to our examination, undisputed statutory dues including Provident Fund and Income Tax of Rs 14 crore were in arrears as at 31 March 2026 for a period of more than six months from the date they became payable." }))[0].clauses.find((c) => c.id === "vii")!;
  assert.equal(bad.status, "adverse");
  assert.match(bad.excerpt, /were in arrears/);
});

// ---- synthetic annexures ---------------------------------------------------------------------------------------------------------

const CLEAN: Record<string, string> = {
  i: "(i) (a) (A) The Company has maintained proper records showing full particulars, including quantitative details and situation of Property, Plant and Equipment. (c) the title deeds of immovable properties disclosed in the financial statements are held in the name of the Company.",
  ii: "(ii) (a) The inventory has been physically verified by the management. No discrepancies were noticed on verification between the physical stocks and the book records that were more than 10% in the aggregate of each class of inventory.",
  iii: "(iii) The Company has not made investments or granted loans.",
  iv: "(iv) The Company has complied with sections 185 and 186.",
  v: "(v) The Company has not accepted any deposits.",
  vi: "(vi) Cost records are not applicable.",
  vii: "(vii) (a) The Company has generally been regular in depositing undisputed statutory dues with the appropriate authorities. There were no undisputed amounts payable in arrears as at 31 March 2026 for more than six months.",
  viii: "(viii) There were no transactions relating to previously unrecorded income that were surrendered or disclosed as income in the tax assessments.",
  ix: "(ix) (a) The Company has not defaulted in repayment of loans or borrowings or in the payment of interest thereon to any lender. (b) The Company has not been declared a wilful defaulter.",
  x: "(x) The Company has not raised money by way of initial public offer.",
  xi: "(xi) (a) No fraud by the Company or on the Company has been noticed or reported during the year. (b) No report under sub-section (12) of section 143 of the Companies Act has been filed by the auditors.",
  xii: "(xii) The Company is not a Nidhi Company.",
  xiii: "(xiii) Transactions with related parties are in compliance with sections 177 and 188.",
  xiv: "(xiv) The Company has an internal audit system.",
  xv: "(xv) The Company has not entered into non-cash transactions with directors.",
  xvi: "(xvi) The Company is not required to be registered under section 45-IA of the RBI Act.",
  xvii: "(xvii) The Company has not incurred cash losses in the current and the immediately preceding financial year.",
  xviii: "(xviii) There has been no resignation of the statutory auditors.",
  xix: "(xix) On the basis of the financial ratios, ageing and expected dates of realisation of financial assets and payment of financial liabilities, nothing has come to our attention, which causes us to believe that any material uncertainty exists as on the date of the audit report that the Company is not capable of meeting its liabilities.",
  xx: "(xx) (a) There is no unspent amount under sub-section (5) of section 135 of the Act that requires transfer. (b) The Company has transferred the unspent amount to a Special Account within 30 days.",
};
const annexure = (over: Record<string, string> = {}) => [
  { num: 1, text: `Annexure A to the Independent Auditor's Report\n${Object.entries({ ...CLEAN, ...over }).map(([, v]) => v).join("\n")}` },
];
const clause = (over: Record<string, string>, id: string) => readCaro(annexure(over))[0].clauses.find((c) => c.id === id)!;

test("a fully clean synthetic annexure raises nothing", () => {
  const r = readCaro(annexure());
  assert.equal(r[0].clauses_found.length, 20);
  assert.ok(r[0].clauses.every((c) => c.status === "clear"), JSON.stringify(r[0].clauses.filter((c) => c.status !== "clear")));
  assert.deepEqual(caroFindings(r), []);
});

test("each adverse wording is raised, quoted, and carries its clause: default, wilful defaulter, fraud, section 143(12), cash losses, going concern, CSR, unrecorded income, inventory", () => {
  const cases: [string, string, string][] = [
    ["ix", "(ix) (a) The Company has defaulted in repayment of term loans to State Bank of India amounting to Rs 42 crore and in payment of interest thereon.", "defaulted in repayment of term loans"],
    ["ix", "(ix) (b) The Company has been declared a wilful defaulter by a bank.", "declared a wilful defaulter"],
    ["xi", "(xi) (a) A fraud by the Company amounting to Rs 3 crore has been noticed and reported during the year.", "fraud by the Company amounting to Rs 3 crore"],
    ["xi", "(xi) (a) No fraud has been noticed. (b) A report under section 143(12) of the Act has been filed by us in Form ADT-4 with the Central Government.", "report under section 143(12)"],
    ["xvii", "(xvii) The Company has incurred cash losses of Rs 18 crore in the current year and Rs 9 crore in the immediately preceding year.", "incurred cash losses of Rs 18 crore"],
    ["xix", "(xix) On the basis of our examination, a material uncertainty exists as on the date of the audit report that the Company is not capable of meeting its liabilities existing at the balance sheet date.", "material uncertainty exists"],
    ["xx", "(xx) (a) The Company has not transferred the unspent amount of Rs 4 crore to a Fund specified in Schedule VII within six months.", "has not transferred the unspent amount"],
    ["viii", "(viii) Income of Rs 25 crore has been surrendered or disclosed as income during the year in the tax assessments under the Income Tax Act, 1961.", "surrendered or disclosed as income"],
    ["ii", "(ii) (a) Discrepancies of 12%, more than 10% in the aggregate for a class of inventory, were noticed on verification.", "Discrepancies of 12%"],
  ];
  for (const [id, text, needle] of cases) {
    const c = clause({ [id]: text }, id);
    assert.equal(c.status, "adverse", `${id}: ${text}`);
    assert.ok(c.excerpt.includes(needle), `${id} excerpt ${c.excerpt}`);
  }
  const all = caroFindings(readCaro(annexure({ ix: cases[0][1], xvii: cases[4][1] })));
  assert.deepEqual(all.map((f) => [f.id, f.severity]), [["caro_ix", "high"], ["caro_xvii", "high"]]);
});

test("an auditor's own explanation in the same sentence is not raised: CSR not yet transferred because the 30 days have not elapsed", () => {
  const c = clause({ xx: "(xx) (b) The Company has not transferred the unspent CSR amount as at the Balance Sheet date to a Special Account till the date of our report since the time period for such transfer, i.e., 30 days from the end of the financial year, has not elapsed." }, "xx");
  assert.notEqual(c.status, "adverse");
});

test("wording that is neither the standard clean nor the standard adverse form is 'read it', never 'clear' - and a high-signal clause is still surfaced as information", () => {
  const c = clause({ xvii: "(xvii) Cash position of the Company is monitored by the board on a monthly basis." }, "xvii");
  assert.equal(c.status, "read_it");
  const f = caroFindings(readCaro(annexure({ xvii: "(xvii) Cash position of the Company is monitored by the board on a monthly basis." })));
  assert.deepEqual(f.map((x) => [x.id, x.severity]), [["caro_xvii_read", "info"]]);
});

test("a list of numerals that is not an annexure is not read as one", () => {
  const page = { num: 1, text: "(i) first point about Property, Plant and Equipment and full particulars\n(ii) second\n(iii) third" };
  assert.deepEqual(readCaro([page]), []);
});

test("a consolidated annexure with only clause (xxi): 'did not include any unfavourable answers' is clear", () => {
  const r = readCaro(load("tcs")).find((x) => x.scope === "consolidated")!;
  assert.deepEqual(r.clauses.map((c) => [c.id, c.status]), [["xxi", "clear"]]);
  assert.deepEqual(r.pages, [163]);
});

test("an amount with a decimal point or 'Rs.' does not cut the sentence short: 'Rs. 3.5 crore' is read whole, and the excerpt keeps its full stops", () => {
  const c = clause({ xi: "(xi) (a) A fraud by the Company amounting to Rs. 3.5 crore has been noticed and reported during the year." }, "xi");
  assert.equal(c.status, "adverse");
  assert.match(c.excerpt, /Rs\. 3\.5 crore/);
  const d = clause({ xvii: "(xvii) The Company has incurred cash losses of Rs. 18.25 crore in the current year." }, "xvii");
  assert.equal(d.status, "adverse");
  assert.match(d.excerpt, /Rs\. 18\.25 crore/);
});

// ---- clause (ix)(c) to (f), (xiii), (xviii): the wordings in ICAI's Guidance Note on CARO 2020 (June 2020 edition) -------------------

const IX_A = "(ix) (a) The Company has not defaulted in repayment of loans or borrowings or in the payment of interest thereon to any lender. (b) The Company has not been declared a wilful defaulter.";
const sub = (text: string) => readCaro(annexure({ ix: `${IX_A} ${text}` }))[0].clauses.filter((c) => c.id.startsWith("ix"));

test("(ix)(a) saying 'not defaulted' no longer hides an adverse (ix)(d): short-term funds used for long-term purposes (ICAI's own unfavourable wording)", () => {
  const got = sub("(d) According to the information and explanations given to us, and the procedures performed by us, and on an overall examination of the financial statements of the company, we report that the company has used funds raised on short-term basis aggregating to Rs. 120 crores for long-term purposes.");
  assert.deepEqual(got.map((c) => [c.id, c.status]), [["ix", "clear"], ["ix.d", "adverse"]]);
  assert.match(got[1].excerpt, /used funds raised on short-term basis aggregating to Rs\. 120 crores for long-term purposes/);
  const f = caroFindings(readCaro(annexure({ ix: `${IX_A} (d) The company has used funds raised on short-term basis aggregating to Rs. 120 crores for long-term purposes.` })));
  assert.deepEqual(f.map((x) => [x.id, x.severity]), [["caro_ix_d", "high"]]);
  assert.match(f[0].detail, /^Clause \(ix\)\(d\):/);
});

test("ICAI's clean wordings for (ix)(c) to (f) are read as clear, not raised", () => {
  const got = sub([
    "(c) The term loans were applied for the purpose for which the loans were obtained.",
    "(d) We report that no funds raised on short-term basis have been used for long-term purposes by the company.",
    "(e) We report that the company has not taken any funds from any entity or person on account of or to meet the obligations of its subsidiaries, associates or joint ventures.",
    "(f) We report that the company has not raised loans during the year on the pledge of securities held in its subsidiaries, joint ventures or associate companies.",
  ].join(" "));
  assert.deepEqual(got.map((c) => [c.id, c.status]), [["ix", "clear"], ["ix.c", "clear"], ["ix.d", "clear"], ["ix.e", "clear"], ["ix.f", "clear"]]);
  assert.deepEqual(caroFindings(readCaro(annexure({ ix: `${IX_A} (c) The term loans were applied for the purpose for which the loans were obtained. (d) No funds raised on short-term basis have been used for long-term purposes.` }))), []);
});

test("(ix)(c) diverted term loans, (e) funds taken for subsidiaries and (f) loans on pledged group shares are raised, each with its own clause id", () => {
  const c = sub("(c) The term loans were not applied for the purpose for which the loans were obtained; Rs. 40 crore of term loan was diverted to a group company.");
  assert.equal(c.find((x) => x.id === "ix.c")?.status, "adverse");
  const e = sub("(e) The company has taken funds from the following entities on account of or to meet the obligations of its subsidiaries as per details below: Rs. 15 crore.");
  assert.equal(e.find((x) => x.id === "ix.e")?.status, "adverse");
  const g = sub("(f) The company has raised loans during the year on the pledge of securities held in its subsidiaries as per details below. Further, the company has not defaulted in repayment of such loans raised.");
  assert.equal(g.find((x) => x.id === "ix.f")?.status, "adverse");
  assert.equal(g.find((x) => x.id === "ix")?.status, "clear", "raising such a loan is not a default");
});

test("(ix)(f) ICAI's default wording is read as a default: pledged-share loans that were not repaid", () => {
  const got = sub("(f) The company has raised loans during the year on the pledge of securities held in its subsidiaries and has defaulted in repayment of such loans as per details below.");
  assert.equal(got.find((c) => c.id === "ix")?.status, "adverse");
});

test("a sub-clause the annexure does not mention, or words in an unfamiliar form, add nothing: not read is not clean, and not read is not noise either", () => {
  assert.deepEqual(sub("").map((c) => c.id), ["ix"]);
  assert.deepEqual(sub("(d) Short-term borrowings are used for working capital as sanctioned.").map((c) => c.id), ["ix"]);
});

test("(xviii) auditor resignation: ICAI's two illustrative answers", () => {
  assert.equal(clause({ xviii: "(xviii) There has been no resignation of the statutory auditors during the year and accordingly this clause is not applicable." }, "xviii").status, "clear");
  const bad = clause({ xviii: "(xviii) There has been resignation of the statutory auditors during the year and we have taken into consideration the issues, objections or concerns raised by the outgoing auditors." }, "xviii");
  assert.equal(bad.status, "adverse");
  assert.match(bad.excerpt, /resignation of the statutory auditors/);
});

test("(xiii) related parties: compliance with sections 177 and 188 is clear; a statement that they are not complied with is raised", () => {
  assert.equal(clause({ xiii: "(xiii) In our opinion all transactions with the related parties are in compliance with sections 177 and 188 of Companies Act where applicable and the details have been disclosed in the Financial Statements." }, "xiii").status, "clear");
  assert.equal(clause({ xiii: "(xiii) Transactions with related parties are not in compliance with section 177 of the Act as the approval of the Audit Committee was not obtained." }, "xiii").status, "adverse");
});

// ---- clause (iii)(b) to (f): real clean wordings from the five fixture reports, ICAI's unfavourable wording, and synthetic adverse forms -------

test("clause (iii): the clean answers in the real reports are read as clear where recognised, and nothing is raised", () => {
  for (const co of ["tcs", "infosys", "tml", "wipro", "hcl"]) {
    for (const r of readCaro(load(co))) {
      const iii = r.clauses.filter((c) => c.id.startsWith("iii."));
      assert.ok(iii.every((c) => c.status === "clear"), `${co}: ${JSON.stringify(iii.filter((c) => c.status !== "clear"))}`);
    }
  }
  const infosys = readCaro(load("infosys")).flatMap((r) => r.clauses).filter((c) => c.id.startsWith("iii."));
  assert.deepEqual(infosys.map((c) => c.id), ["iii.b", "iii.c", "iii.d", "iii.e", "iii.f"], "Infosys answers every sub-clause in the standard wording");
  const tml = readCaro(load("tml")).flatMap((r) => r.clauses).filter((c) => c.id.startsWith("iii."));
  assert.deepEqual(tml.map((c) => c.id), ["iii.b", "iii.c", "iii.d", "iii.e", "iii.f"], "Tech Mahindra answers every sub-clause in the standard wording too");
});

const iii = (text: string) => readCaro(annexure({ iii: `(iii) ${text}` }))[0].clauses.filter((c) => c.id.startsWith("iii"));
const one = (text: string, id: string) => iii(text).find((c) => c.id === id);

test("(iii)(b) ICAI's unfavourable example is raised; 'not prejudicial' is not", () => {
  const bad = one("(b) The guarantee provided and the terms and conditions of loans granted by the company to its associate are prejudicial to the company's interest on account of the fact that the guarantee was provided without obtaining requisite approvals as required under section 186.", "iii.b");
  assert.equal(bad?.status, "adverse");
  assert.equal(one("(b) In our opinion the terms and conditions of the grant of loans are, prima facie, not prejudicial to the Company's interest.", "iii.b")?.status, "clear");
});

test("(iii)(c) a repayment schedule that was never stipulated, or repayments that are not regular, are raised", () => {
  assert.equal(one("(c) In respect of loans granted, the schedule of repayment of principal and payment of interest has not been stipulated, and we are unable to make a specific comment on the regularity of repayment.", "iii.c")?.status, "adverse");
  assert.equal(one("(c) The schedule of repayment of principal and payment of interest has been stipulated, but the repayments of principal and receipts of interest are not regular in 3 cases.", "iii.c")?.status, "adverse");
  assert.equal(one("(c) The schedule of repayment of principal and payment of interest has been stipulated and the repayments or receipts are generally regular.", "iii.c")?.status, "clear");
});

test("(iii)(d) an amount overdue for more than ninety days is raised; 'no overdue amount' is not", () => {
  assert.equal(one("(d) The total amount overdue for more than ninety days is Rs. 12.5 crore in respect of 3 cases, and in our opinion reasonable steps have been taken for recovery.", "iii.d")?.status, "adverse");
  assert.equal(one("(d) Reasonable steps have not been taken by the company for recovery of the overdue principal and interest.", "iii.d")?.status, "adverse");
  assert.equal(one("(d) There is no overdue amount for more than ninety days in respect of loans given.", "iii.d")?.status, "clear");
});

test("(iii)(e) evergreening wording is raised; 'no loan ... has been renewed' is not", () => {
  assert.equal(one("(e) Loans aggregating Rs. 40 crore which had fallen due during the year have been renewed or extended, and fresh loans were granted to settle the overdues of existing loans given to the same parties.", "iii.e")?.status, "adverse");
  assert.equal(one("(e) No loan granted by the Company which has fallen due during the year has been renewed or extended or fresh loans granted to settle the overdue of existing loans given to the same parties.", "iii.e")?.status, "clear");
});

test("(iii)(f) loans repayable on demand are raised; the clean 'has not granted any loans ... repayable on demand' is not", () => {
  assert.equal(one("(f) The Company has granted loans repayable on demand to related parties aggregating Rs. 75 crore, being 82% of the total loans granted.", "iii.f")?.status, "adverse");
  assert.equal(one("(f) The Company has not granted any loans or advances in the nature of loans either repayable on demand or without specifying any terms or period of repayment during the year.", "iii.f")?.status, "clear");
});

test("a clause (iii) that answers none of its sub-clauses in a recognised form adds nothing", () => {
  assert.deepEqual(iii("The Company has made investments in subsidiaries during the year and details are given in note 9."), []);
});
