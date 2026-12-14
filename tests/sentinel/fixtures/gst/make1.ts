// Made-up GSTR-1 returns in the portal's JSON shape. Buyer GSTINs are invented with worked-out check characters.
import { makeGstin } from "./make";

const PANS = ["AAACB0001A", "AAACB0002B", "AAACB0003C", "AAACB0004D", "AAACB0005E", "AAACB0006F", "AAACB0007G", "AAACB0008H", "AAACB0009J", "AAACB0010K", "AAACB0011L", "AAACB0012M"];
export const BUYERS = PANS.map((p, i) => makeGstin(i % 2 ? "29" : "27", p));
const item = (txval: number, rt = 18, inter = false) => ({ num: 1, itm_det: { rt, txval, iamt: inter ? (txval * rt) / 100 : 0, camt: inter ? 0 : (txval * rt) / 200, samt: inter ? 0 : (txval * rt) / 200, csamt: 0 } });

/** Amended invoices and notes as later returns file them: revised values with the original date. */
export type Amendments = { b2ba?: { oidt: string; txval: number }[]; b2csa?: { omon: string; txval: number }[]; cdnra?: { ont_dt: string; txval: number; ntty?: "C" | "D" }[]; ata?: boolean };

/** One month. `b2b` is spread over the buyers by `weights` (largest first); B2C small and large; optional exports and notes. */
export function json1(gstin: string, year: number, month: number, o: { b2b?: number; weights?: number[]; b2cs?: number; b2cl?: number; exp?: number; cn?: number; dn?: number; badBuyer?: boolean; amend?: boolean; hsnOff?: number; amendments?: Amendments } = {}) {
  const b2b = o.b2b ?? 600_000;
  const w = o.weights ?? BUYERS.map(() => 1);
  const ws = w.reduce((s, x) => s + x, 0);
  const ctins = BUYERS.slice(0, w.length);
  if (o.badBuyer) ctins[0] = ctins[0].slice(0, 14) + (ctins[0].endsWith("A") ? "B" : "A");
  const b2cs = o.b2cs ?? 300_000, b2cl = o.b2cl ?? 100_000, exp = o.exp ?? 0;
  const ret: Record<string, unknown> = {
    gstin,
    fp: `${String(month).padStart(2, "0")}${year}`,
    gt: 0,
    cur_gt: 0,
    b2b: ctins.map((ctin, i) => ({ ctin, inv: [{ inum: `INV${i}`, idt: `10-${String(month).padStart(2, "0")}-${year}`, val: 0, pos: ctin.slice(0, 2), rchrg: "N", inv_typ: "R", itms: [item((b2b * w[i]) / ws, 18, ctin.slice(0, 2) !== gstin.slice(0, 2))] }] })),
    b2cl: b2cl ? [{ pos: "29", inv: [{ inum: "BL1", idt: "", val: 0, itms: [item(b2cl, 18, true)] }] }] : [],
    b2cs: [{ sply_ty: "INTRA", rt: 18, typ: "OE", pos: gstin.slice(0, 2), txval: b2cs, camt: b2cs * 0.09, samt: b2cs * 0.09, csamt: 0 }],
    exp: exp ? [{ exp_typ: "WOPAY", inv: [{ inum: "E1", idt: "", val: exp, itms: [{ txval: exp, rt: 0, iamt: 0, csamt: 0 }] }] }] : [],
    cdnr: o.cn || o.dn ? [{ ctin: ctins[0], nt: [...(o.cn ? [{ ntty: "C", nt_num: "CN1", nt_dt: "", val: 0, itms: [item(o.cn)] }] : []), ...(o.dn ? [{ ntty: "D", nt_num: "DN1", nt_dt: "", val: 0, itms: [item(o.dn)] }] : [])] }] : [],
    nil: { inv: [{ sply_ty: "INTRAB2C", expt_amt: 5_000, nil_amt: 0, ngsup_amt: 0 }] },
    hsn: { data: [
      { num: 1, hsn_sc: "6109", desc: "T-shirts", uqc: "NOS", qty: 100, txval: (b2b + b2cs + b2cl + exp) * 0.7 * (o.hsnOff ?? 1), iamt: 0, camt: 0, samt: 0, csamt: 0 },
      { num: 2, hsn_sc: "6203", desc: "Trousers", uqc: "NOS", qty: 50, txval: (b2b + b2cs + b2cl + exp) * 0.3 * (o.hsnOff ?? 1), iamt: 0, camt: 0, samt: 0, csamt: 0 },
    ] },
  };
  if (o.amend) ret.b2ba = [{ ctin: ctins[0], inv: [] }];
  const a = o.amendments;
  if (a?.b2ba) ret.b2ba = [{ ctin: ctins[0], inv: a.b2ba.map((x, i) => ({ oinum: `INV${i}`, oidt: x.oidt, inum: `INV${i}A`, idt: x.oidt, val: 0, pos: ctins[0].slice(0, 2), rchrg: "N", inv_typ: "R", itms: [item(x.txval)] })) }];
  if (a?.b2csa) ret.b2csa = a.b2csa.map((x) => ({ omon: x.omon, sply_ty: "INTRA", typ: "OE", pos: gstin.slice(0, 2), itms: [{ rt: 18, txval: x.txval, iamt: 0, camt: x.txval * 0.09, samt: x.txval * 0.09, csamt: 0 }] }));
  if (a?.cdnra) ret.cdnra = [{ ctin: ctins[1], nt: a.cdnra.map((x, i) => ({ ont_num: `CN${i}`, ont_dt: x.ont_dt, nt_num: `CN${i}A`, nt_dt: x.ont_dt, ntty: x.ntty ?? "C", val: 0, itms: [item(x.txval)] })) }];
  if (a?.ata) ret.ata = [{ omon: "092026", pos: gstin.slice(0, 2), itms: [{ rt: 18, ad_amt: 10_000 }] }];
  return ret;
}
