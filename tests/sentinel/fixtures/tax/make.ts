// Made-up tax audit reports (Form 3CA with 3CD) and GSTR-9C statements, laid out as the portals print them to PDF text:
// clause numbers and printed row names, Indian amounts. The firm, PAN and GSTIN are invented.
import { makeGstin } from "../gst/make";

export const PAN = "AAACZ1234Q";
export const GSTIN = makeGstin("27", PAN);

type Opts3cd = { observations?: string; unpaid?: string[]; late?: boolean; msme?: number; turnover?: number; noClause26?: boolean; ay?: boolean };

export function pages3cd(o: Opts3cd = {}): { num: number; text: string }[] {
  const turnover = (o.turnover ?? 1_25_40_00_000).toLocaleString("en-IN");
  return [
    { num: 1, text: [
      "FORM NO. 3CA",
      "[See rule 6G(1)(a)]",
      "Audit report under section 44AB of the Income-tax Act, 1961, in a case where the accounts of the business or profession of a person have been audited under any other law",
      "In *our opinion and to the best of *our information and according to examination of books of account including other relevant documents and explanations given to *us, the particulars given in the said Form No.3CD are true and correct subject to the following observations/qualifications, if any:",
      o.observations ?? "Nil",
      "",
      "Place: Mumbai",
    ].join("\n") },
    { num: 2, text: [
      "FORM NO. 3CD",
      "[See rule 6G(2)]",
      "Statement of particulars required to be furnished under section 44AB of the Income-tax Act, 1961",
      "PART - A",
      "1 Name of the assessee Zenith Polymers Private Limited",
      "2 Address 12, MIDC Road, Pune",
      `3 Permanent Account Number (PAN) ${PAN}`,
      o.ay ? "8 Assessment year 2026-27" : "7 Previous year from 01/04/2025 to 31/03/2026",
      "PART - B",
      "20 (a) Bonus or commission paid to employees",
      "(b) Details of contributions received from employees for various funds as referred to in section 36(1)(va):",
      "Sr. No. Nature of fund Sum received from employees Due date for payment The actual amount paid The actual date of payment to the concerned authorities",
      o.late ? "1 Provident Fund 1,20,000 15/05/2025 1,20,000 02/07/2025" : "1 Provident Fund 1,20,000 15/05/2025 1,20,000 12/05/2025",
      "2 ESI 30,000 15/06/2025 30,000 14/06/2025",
      "21 (a) Please furnish the details of amounts debited to the profit and loss account, being in the nature of capital, personal, advertisement expenditure etc.",
      "22 Amount of interest inadmissible under section 23 of the Micro, Small and Medium Enterprises Development Act, 2006.",
      o.msme ? o.msme.toLocaleString("en-IN") : "0",
      "23 Particulars of payments made to persons specified under section 40A(2)(b).",
    ].join("\n") },
    { num: 3, text: o.noClause26 ? "24 Amounts deemed to be profits and gains under section 32AC\n27 (a) Amount of Central Value Added Tax credits" : [
      "26 In respect of any sum referred to in clause (a), (b), (c), (d), (e), (f), (g) or (h) of section 43B, the liability for which:-",
      "(i) (A) pre-existed on the first day of the previous year but was not allowed in the assessment of any preceding previous year and was",
      "(a) paid during the previous year;",
      "(b) not paid during the previous year;",
      "(B) was incurred in the previous year and was",
      "(a) paid on or before the due date for furnishing the return of income of the previous year under section 139(1);",
      "43B(a) Any sum payable by way of tax, duty, cess or fee 4,50,000",
      "(b) not paid on or before the aforesaid date.",
      ...(o.unpaid ?? []),
      "(ii) State whether sales tax, goods and services tax, customs duty, excise duty or any other indirect tax, levy, cess, impost etc. is passed through the profit and loss account. Yes",
      "27 (a) Amount of Central Value Added Tax credits availed of or utilised during the previous year",
    ].join("\n") },
    { num: 4, text: [
      "40 Details regarding turnover, gross profit, etc., for the previous year and preceding previous year:",
      "Sr. No. Particulars Previous year Preceding previous year",
      `1 Total turnover of the assessee ${turnover} 1,10,20,00,000`,
      "2 Gross profit/turnover 24.50 25.10",
      "3 Net profit/turnover 6.20 7.05",
      "4 Stock-in-trade/turnover 14.80 12.40",
      "5 Material consumed/finished goods produced 61.00 60.20",
      "41 Please furnish the details of demand raised or refund issued during the previous year under any tax laws",
    ].join("\n") },
  ];
}

type Opts9c = { unreconciled?: number; tax?: number; itc?: number; noTable5?: boolean };

export function pages9c(o: Opts9c = {}): { num: number; text: string }[] {
  const afs = 98_00_00_000;
  const gap = o.unreconciled ?? 0;
  const inr = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2 });
  return [
    { num: 1, text: [
      "FORM GSTR-9C",
      "See rule 80(3)",
      "PART - A - Reconciliation Statement",
      "Pt. I Basic Details",
      "1 Financial Year 2025-26",
      `2 GSTIN ${GSTIN}`,
      "3A Legal Name Zenith Polymers Private Limited",
      "Pt. II Reconciliation of turnover declared in audited Annual Financial Statement with turnover declared in Annual Return (GSTR9)",
      ...(o.noTable5 ? [] : [
        "5 Reconciliation of Gross Turnover",
        `A Turnover (including exports) as per audited financial statements for the State / UT (For multi-GSTIN units under same PAN the turnover shall be derived from the audited Annual Financial Statement) ${inr(afs)}`,
        "B Unbilled revenue at the beginning of Financial Year (+) 0.00",
        "F Trade Discounts accounted for in the audited Annual Financial Statement but are not permissible under GST (+) 12,00,000.00",
        `P Annual turnover after adjustments as above ${inr(afs + 12_00_000)}`,
        `Q Turnover as declared in Annual Return (GSTR9) ${inr(afs + 12_00_000 + gap)}`,
        `R Un-Reconciled turnover (Q - P) ${inr(gap)}`,
      ]),
      "6 Reasons for Un - Reconciled difference in Annual Gross Turnover",
    ].join("\n") },
    { num: 2, text: [
      "7 Reconciliation of taxable turnover",
      `A Annual turnover after adjustments (from 5P above) ${inr(afs + 12_00_000)}`,
      `F Taxable turnover as per liability declared in Annual Return (GSTR9) ${inr(afs)}`,
      `G Unreconciled taxable turnover (F-E) ${inr(gap)}`,
      "9 Reconciliation of rate wise liability and amount payable thereon",
      `R Unreconciled payment of amount ${inr(o.tax ?? 0)}`,
      "Pt. IV Reconciliation of Input Tax Credit (ITC)",
      "12 Reconciliation of Net Input Tax Credit (ITC)",
      "A ITC availed as per audited Annual Financial Statement for the State/ UT 11,40,00,000.00",
      `F Un-reconciled ITC ${inr(o.itc ?? 0)}`,
    ].join("\n") },
  ];
}
