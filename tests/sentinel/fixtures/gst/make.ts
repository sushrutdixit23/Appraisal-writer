// Made-up GSTR-3B returns for tests. No real GSTIN, PAN or company: the PANs are invented and the check characters are worked out.
import { gstinCheckChar } from "../../../../app/sentinel/lib/docs/gstin";

export const makeGstin = (state: string, pan: string, entity = "1") => {
  const first = `${state}${pan}${entity}Z`;
  return first + gstinCheckChar(first);
};

export const GSTIN_MH = makeGstin("27", "ZZQPX1234K");
export const GSTIN_KA = makeGstin("29", "ZZQPX1234K");
export const GSTIN_OTHER_PAN = makeGstin("27", "ZZRPY9876L");

export function json3b(gstin: string, year: number, month: number, taxable: number, opts: { zero?: number; nil?: number; nongst?: number; tax?: number; late?: number; interest?: number; omit?: string[] } = {}) {
  const sup: Record<string, unknown> = {
    osup_det: { txval: taxable, iamt: 0, camt: opts.tax ?? taxable * 0.09, samt: opts.tax ?? taxable * 0.09, csamt: 0 },
    osup_zero: { txval: opts.zero ?? 0, iamt: 0, csamt: 0 },
    osup_nil_exmp: { txval: opts.nil ?? 0 },
    isup_rev: { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 },
    osup_nongst: { txval: opts.nongst ?? 0 },
  };
  for (const k of opts.omit ?? []) delete sup[k];
  return {
    gstin,
    ret_period: `${String(month).padStart(2, "0")}${year}`,
    sup_details: sup,
    itc_elg: { itc_net: { iamt: 1000, camt: 500, samt: 500, csamt: 0 } },
    intr_ltfee: { intr_details: { iamt: 0, camt: opts.interest ?? 0, samt: 0, csamt: 0 }, ltfee_details: { iamt: 0, camt: opts.late ?? 0, samt: opts.late ?? 0, csamt: 0 } },
  };
}

/** Text laid out the way a filed GSTR-3B PDF prints table 3.1, 4 and 5.1, for the text reader. */
export function pdfText3b(gstin: string, fyLabel: string, monthName: string) {
  return [
    "Form GSTR-3B",
    "[See rule 61(5)]",
    `Year ${fyLabel}`,
    `Period ${monthName}`,
    `1. GSTIN ${gstin}`,
    "2(a). Legal name of the registered person Example Retail Private Limited",
    "3.1 Details of Outward supplies and inward supplies liable to reverse charge",
    "Nature of Supplies Total taxable value Integrated tax Central tax State/UT tax Cess",
    "(a) Outward taxable supplies (other than zero rated, nil rated and exempted) 1,25,40,000.00 2,10,000.00 10,23,000.00 10,23,000.00 0.00",
    "(b) Outward taxable supplies (zero rated) 3,00,000.00 0.00 - - 0.00",
    "(c) Other outward supplies (nil rated, exempted) 45,000.00 - - - -",
    "(d) Inward supplies (liable to reverse charge) 12,000.00 0.00 1,080.00 1,080.00 0.00",
    "(e) Non-GST outward supplies 5,000.00 - - - -",
    "4. Eligible ITC",
    "(C) Net ITC Available (A) - (B) 50,000.00 4,00,000.00 4,00,000.00 0.00",
    "5.1 Interest and Late fee for previous tax period",
    "Description Integrated tax Central tax State/UT tax Cess",
    "Interest 0.00 1,200.00 1,200.00 0.00",
    "Late fee - 500.00 500.00 -",
  ].join("\n");
}
