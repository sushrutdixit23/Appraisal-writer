// The disclosures reader: sentences that state a regulator's action, an insolvency proceeding, a default to lenders, a restructuring, attached shares, an auditor's
// resignation, a preferential issue or a rating downgrade. Every sentence here is written for the test in the wording annual reports use; none is copied from the
// back-test reports. The negative cases are the standard "nothing happened" wording that healthy reports print, which must never become a finding.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { disclosureFindings, readDisclosures, sentencesOf } from "../../app/sentinel/lib/autofill/notes/disclosures";

const page = (num: number, ...lines: string[]) => ({ num, text: lines.join("\n") });
const rules = (...lines: string[]) => readDisclosures([page(1, ...lines)]).hits.map((h) => [h.rule, h.severity]);

test("each event is found, at its severity (the four lender-worded events capped at medium)", () => {
  assert.deepEqual(rules("SEBI has appointed an independent firm to conduct a forensic audit of the books of the Company for the last three years."), [["regulator_action", "medium"]]);
  assert.deepEqual(rules("The Securities and Exchange Board of India passed an interim order restraining the promoters from dealing in securities."), [["regulator_action", "medium"]]);
  assert.deepEqual(rules("An application under section 7 of the Insolvency and Bankruptcy Code was filed by a financial creditor against the Company."), [["insolvency", "medium"]]);
  assert.deepEqual(rules("The Company acquired Acme Limited under the Corporate Insolvency Resolution Process approved by the NCLT order dated 4 May."), [["insolvency", "medium"]]);
  assert.deepEqual(rules("During the year there were delays in repayment of principal and interest to banks and financial institutions."), [["lender_default", "medium"]]);
  assert.deepEqual(rules("The Company has not been able to service interest on the debentures since October."), [["lender_default", "medium"]]);
  assert.deepEqual(rules("The lenders have classified the account as NPA with effect from 31 March."), [["lender_default", "medium"]]);
  assert.deepEqual(rules("The lenders invoked the one-time restructuring under the resolution framework on 20 October."), [["debt_restructuring", "medium"]]);
  assert.deepEqual(rules("The Company availed the moratorium on its term loans offered by the lenders."), [["debt_restructuring", "medium"]]);
  assert.deepEqual(rules("The income tax department has provisionally attached the shares held by the promoter in the Company."), [["shares_attached", "high"]]);
  assert.deepEqual(rules("The Enforcement Directorate ordered the attachment of the promoter's equity shares in the Company."), [["regulator_action", "medium"], ["shares_attached", "high"]]);
  assert.deepEqual(rules("The statutory auditors resigned with effect from 12 August citing lack of information."), [["auditor_resigned", "high"]]);
  assert.deepEqual(rules("The Board allotted 5,00,00,000 warrants on a preferential basis to non-promoter investors."), [["preferential_issue", "medium"]]);
  assert.deepEqual(rules("CARE downgraded the rating of the long-term bank facilities to BB from A."), [["rating_downgrade", "medium"]]);
  assert.deepEqual(rules("ICRA downgraded the rating of the non-convertible debentures, which are now rated D."), [["rating_downgrade", "high"]]);
});

test("the standard 'nothing happened' wording of healthy reports is never a finding", () => {
  assert.deepEqual(rules(
    "The Company has not defaulted in the repayment of loans or other borrowings or in the payment of interest thereon to any lender.",
    "No penalties or strictures have been imposed on the Company by the Stock Exchanges or SEBI on any matter related to capital markets.",
    "There are no proceedings initiated or pending against the Company under the Insolvency and Bankruptcy Code, 2016.",
    "The Company has not made any preferential allotment or private placement of shares during the year.",
    "There was no delay in payment of interest or principal to the lenders.",
    "Details of penalties imposed by SEBI: None.",
    "Rights, preferences and restrictions attached to the equity shares: the Company has only one class of equity shares having a par value of Rs 2 each.",
    "Indebtedness of the Company including interest outstanding or accrued but not due for payment, and interest due but not paid, is given below.",
  ), []);
});

test("policy wording and conditionals are not findings", () => {
  assert.deepEqual(rules(
    "Expected credit loss is measured using the probability of default and the loss given default of each exposure.",
    "If the Company defaults on its covenants, the lenders may recall the loans.",
    "The auditor evaluates whether the Company has defaulted in repayment of dues.",
    "Rate of interest is MIBOR plus 600 basis points. Any delay in repayment of interest entails payment of penal interest at 2% a year.",
  ), []);
});

test("statutory and tax dues are left to the CARO reader, not counted as a default to lenders", () => {
  assert.deepEqual(rules("There were delays in payment of income-tax and GST dues during the year."), []);
});

test("the same sentence printed twice (standalone and consolidated) is one hit; findings are one per rule with the pages", () => {
  const s = "During the year there were delays in repayment of principal and interest to banks and financial institutions.";
  const { hits } = readDisclosures([page(10, s), page(90, s), page(91, "The lenders have classified the account as NPA with effect from 31 March.")]);
  assert.equal(hits.length, 2);
  const [f] = disclosureFindings(hits);
  assert.equal(f.id, "disclosure_lender_default");
  assert.equal(f.severity, "medium");
  assert.match(f.title, /\(p\. 10, 91\)/);
  assert.match(f.detail, /p\. 10: "During the year there were delays/);
});

test("lines broken across the page are joined into sentences", () => {
  assert.deepEqual(sentencesOf("The lenders have classi-\nfied the account as NPA\nwith effect from 31 March. Next sentence follows here."), ["The lenders have classified the account as NPA with effect from 31 March.", "Next sentence follows here."]);
});

test("healthy tech companies' saved pages (TCS, Infosys, Wipro, HCLTech, Tech Mahindra notes and auditor's reports) give no high finding", () => {
  const dir = join(process.cwd(), "tests", "sentinel", "fixtures");
  const files = [...readdirSync(join(dir, "notes")).map((f) => join(dir, "notes", f)), join(dir, "auditor-report-tcs.json"), join(dir, "auditor-report-infosys.json")].filter((f) => f.endsWith(".json"));
  const pages = files.flatMap((f) => JSON.parse(readFileSync(f, "utf-8")) as { num: number; text: string }[]);
  const high = disclosureFindings(readDisclosures(pages).hits).filter((f) => f.severity === "high");
  assert.deepEqual(high.map((f) => f.title), []);
});

test("a lender's own report about its borrowers is shown but never high: the words cannot say who the debtor is", () => {
  assert.deepEqual(rules("During the year the Company made one application under the Insolvency and Bankruptcy Code, 2016 against a borrower."), [["insolvency", "medium"]]);
  assert.deepEqual(rules("The Company has used one time restructuring under the resolution framework approved by the Board for eligible customers."), [["debt_restructuring", "medium"]]);
  // Amendment (j) rule 5: a charge the company levies on its own customers is not the company paying its lenders late, so it is not a finding at all.
  assert.deepEqual(rules("Delayed payment interest is levied on customers for delays in repayment of their loans."), []);
});
