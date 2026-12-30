// Sentinel - GSTR-1, the monthly return of outward supplies, from the JSON the GST portal or offline tool gives. One
// return is one GSTIN for one month (fp as MMYYYY). It splits sales by kind (B2B, large B2C, small B2C, exports, nil),
// by buyer GSTIN, by place of supply and by HSN, and nets off credit and debit notes. See docs/doctypes/gstr1.md.
// Amendment tables (b2ba, b2cla, b2csa, cdnra, cdnura, expa) are read as their own figures: each amended invoice or
// note gives its revised taxable value, tied to the month it amends. The original value is not in the amendment, and
// Sentinel keeps monthly totals rather than invoices, so the earlier month is not restated. ata and txpda stay unread.

import { monthBounds } from "./facts";
import { checkGstin } from "./gstin";
import { DocReadError, type DocFinding, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";

export const GSTR1_VERSION = 2;

type Item = { txval?: unknown; iamt?: unknown; camt?: unknown; samt?: unknown; csamt?: unknown; rt?: unknown };
type Inv = { inum?: unknown; val?: unknown; pos?: unknown; itms?: { itm_det?: Item }[] | Item[] };
type Note = Inv & { ntty?: unknown; nt_num?: unknown };
type Json1 = {
  gstin?: unknown; fp?: unknown;
  b2b?: { ctin?: unknown; inv?: Inv[] }[];
  b2cl?: { pos?: unknown; inv?: Inv[] }[];
  b2cs?: (Item & { pos?: unknown; typ?: unknown })[];
  exp?: { exp_typ?: unknown; inv?: Inv[] }[];
  cdnr?: { ctin?: unknown; nt?: Note[] }[];
  cdnur?: Note[];
  nil?: { inv?: { expt_amt?: unknown; nil_amt?: unknown; ngsup_amt?: unknown }[] };
  hsn?: { data?: HsnRow[]; hsn_b2b?: HsnRow[]; hsn_b2c?: HsnRow[] };
  [k: string]: unknown;
};
type HsnRow = { hsn_sc?: unknown; desc?: unknown; txval?: unknown; val?: unknown };

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const items = (inv: Inv): Item[] => (inv.itms ?? []).map((i) => ("itm_det" in (i as object) ? (i as { itm_det?: Item }).itm_det ?? {} : (i as Item)));
const taxable = (inv: Inv) => items(inv).reduce((s, i) => s + num(i.txval), 0);
const tax = (inv: Inv | Item) => ("itms" in inv ? items(inv as Inv) : [inv as Item]).reduce((s, i) => s + num(i.iamt) + num(i.camt) + num(i.samt) + num(i.csamt), 0);
const isJson1 = (j: unknown): j is Json1 => !!j && typeof j === "object" && typeof (j as Json1).gstin === "string" && typeof (j as Json1).fp === "string" && ["b2b", "b2cs", "b2cl", "hsn", "cdnr", "exp", "nil"].some((k) => k in (j as object));
const AMENDMENTS = ["b2ba", "b2cla", "b2csa", "cdnra", "cdnura", "expa", "ata", "txpda"];
const UNREAD_AMENDMENTS = ["ata", "txpda"];
type AmendInv = Inv & { oinum?: unknown; oidt?: unknown; ont_num?: unknown; ont_dt?: unknown; ntty?: unknown };
type AmendTables = {
  b2ba?: { ctin?: unknown; inv?: AmendInv[] }[];
  b2cla?: { pos?: unknown; inv?: AmendInv[] }[];
  b2csa?: (Item & { omon?: unknown; pos?: unknown; itms?: Item[] })[];
  expa?: { inv?: AmendInv[] }[];
  cdnra?: { ctin?: unknown; nt?: AmendInv[] }[];
  cdnura?: AmendInv[];
};
/** "dd-mm-yyyy" (or dd/mm/yyyy) or "MMYYYY" to "YYYY-MM"; null when it is neither. */
export function originalMonth(raw: unknown): string | null {
  const t = String(raw ?? "").trim();
  let m = t.match(/^\d{1,2}[-/](\d{1,2})[-/](20\d\d)$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${m[1].padStart(2, "0")}`;
  m = t.match(/^(0[1-9]|1[0-2])(20\d\d)$/);
  return m ? `${m[2]}-${m[1]}` : null;
}

/** Revised taxable value per original month from the amendment tables. Credit notes count negative. */
export function readAmendments(j: AmendTables): { byMonth: Map<string, { value: number; count: number; tables: Set<string> }>; count: number; unknown: number } {
  const byMonth = new Map<string, { value: number; count: number; tables: Set<string> }>();
  let count = 0, unknown = 0;
  const add = (table: string, orig: unknown, v: number) => {
    count++;
    const k = originalMonth(orig);
    if (!k) { unknown++; return; }
    const cur = byMonth.get(k) ?? { value: 0, count: 0, tables: new Set<string>() };
    cur.value += v; cur.count++; cur.tables.add(table);
    byMonth.set(k, cur);
  };
  for (const g of j.b2ba ?? []) for (const inv of g.inv ?? []) add("b2ba", inv.oidt, taxable(inv));
  for (const g of j.b2cla ?? []) for (const inv of g.inv ?? []) add("b2cla", inv.oidt, taxable(inv));
  for (const r of j.b2csa ?? []) add("b2csa", r.omon, (r.itms?.length ? r.itms : [r]).reduce((s, i) => s + num(i.txval), 0));
  for (const g of j.expa ?? []) for (const inv of g.inv ?? []) add("expa", inv.oidt, taxable(inv));
  const note = (table: string, n: AmendInv) => add(table, n.ont_dt, (String(n.ntty ?? "C").toUpperCase() === "D" ? 1 : -1) * taxable(n));
  for (const g of j.cdnra ?? []) for (const n of g.nt ?? []) note("cdnra", n);
  for (const n of j.cdnura ?? []) note("cdnura", n);
  return { byMonth, count, unknown };
}
const TOP = 25;
// Buyers are kept by name up to this many per return, so buyer retention year on year sees nearly every buyer; the rest are one "others" line.
const BUYERS_KEPT = 500;

export const GSTR1_METRICS = [
  "gstr1_b2b_taxable", "gstr1_b2cl_taxable", "gstr1_b2cs_taxable", "gstr1_export_taxable", "gstr1_nil_exempt",
  "gstr1_cn_taxable", "gstr1_dn_taxable", "gstr1_domestic_taxable_net", "gstr1_tax_total", "gstr1_b2b_buyers",
  "gstr1_buyer_taxable", "gstr1_state_taxable", "gstr1_hsn_taxable",
  "gstr1_amend_items", "gstr1_amend_taxable", "gstr1_amend_count",
];

export function returnToRead(j: Json1, filename: string): DocRead {
  const fp = String(j.fp);
  if (!/^(0[1-9]|1[0-2])20\d\d$/.test(fp)) throw new DocReadError(`The return period "${fp}" is not a month (MMYYYY).`);
  const month = Number(fp.slice(0, 2)), year = Number(fp.slice(2));
  const b = monthBounds(year, month);
  const own = checkGstin(String(j.gstin));
  const facts: PeriodFact[] = [];
  const put = (metric: string, value: number, ref: string, dim: { type: PeriodFact["dimension_type"]; key: string } = { type: "gstin", key: own.gstin }, unit = "INR") =>
    facts.push({ ...b, grain: "month", metric, dimension_type: dim.type, dimension_key: dim.key, value: unit === "INR" ? r2(value) : value, unit, source_ref: ref, confidence: "high" });

  // By buyer, place of supply, HSN.
  const buyers = new Map<string, number>();
  const states = new Map<string, number>();
  const addState = (pos: unknown, v: number) => { const k = String(pos ?? "").padStart(2, "0"); if (/^\d{2}$/.test(k)) states.set(k, (states.get(k) ?? 0) + v); };
  let b2b = 0, b2cl = 0, b2cs = 0, exp = 0, cn = 0, dn = 0, taxTotal = 0;
  const badBuyers: string[] = [];
  for (const party of j.b2b ?? []) {
    const ctin = String(party.ctin ?? "").toUpperCase();
    let v = 0;
    for (const inv of party.inv ?? []) { const t = taxable(inv); v += t; taxTotal += tax(inv); addState(inv.pos ?? ctin.slice(0, 2), t); }
    b2b += v;
    buyers.set(ctin, (buyers.get(ctin) ?? 0) + v);
    if (ctin && !checkGstin(ctin).check_ok) badBuyers.push(ctin);
  }
  for (const g of j.b2cl ?? []) for (const inv of g.inv ?? []) { const t = taxable(inv); b2cl += t; taxTotal += tax(inv); addState(g.pos, t); }
  for (const r of j.b2cs ?? []) { const t = num(r.txval); b2cs += t; taxTotal += tax(r); addState(r.pos, t); }
  for (const g of j.exp ?? []) for (const inv of g.inv ?? []) { exp += taxable(inv); taxTotal += tax(inv); }
  const notes = (n: Note, ctin: string | null) => {
    const t = taxable(n), x = tax(n);
    const debit = String(n.ntty ?? "C").toUpperCase() === "D";
    if (debit) { dn += t; taxTotal += x; } else { cn += t; taxTotal -= x; }
    if (ctin) buyers.set(ctin, (buyers.get(ctin) ?? 0) + (debit ? t : -t));
  };
  for (const party of j.cdnr ?? []) for (const n of party.nt ?? []) notes(n, String(party.ctin ?? "").toUpperCase());
  for (const n of j.cdnur ?? []) notes(n, null);
  const nil = (j.nil?.inv ?? []).reduce((s, r) => s + num(r.expt_amt) + num(r.nil_amt) + num(r.ngsup_amt), 0);
  const hsnRows = [...(j.hsn?.data ?? []), ...(j.hsn?.hsn_b2b ?? []), ...(j.hsn?.hsn_b2c ?? [])];
  const hsn = new Map<string, { v: number; desc: string }>();
  for (const h of hsnRows) {
    const k = String(h.hsn_sc ?? "").trim();
    if (!k) continue;
    const cur = hsn.get(k) ?? { v: 0, desc: String(h.desc ?? "").trim() };
    cur.v += num(h.txval ?? h.val);
    hsn.set(k, cur);
  }

  const domesticNet = b2b + b2cl + b2cs - cn + dn;
  put("gstr1_b2b_taxable", b2b, "b2b");
  put("gstr1_b2cl_taxable", b2cl, "b2cl");
  put("gstr1_b2cs_taxable", b2cs, "b2cs");
  put("gstr1_export_taxable", exp, "exp");
  put("gstr1_nil_exempt", nil, "nil");
  put("gstr1_cn_taxable", cn, "cdnr, cdnur (credit notes)");
  put("gstr1_dn_taxable", dn, "cdnr, cdnur (debit notes)");
  put("gstr1_domestic_taxable_net", domesticNet, "b2b + b2cl + b2cs - credit notes + debit notes");
  put("gstr1_tax_total", taxTotal, "IGST + CGST + SGST + cess over all tables, credit notes netted");
  put("gstr1_b2b_buyers", buyers.size, "b2b, distinct ctin", undefined, "count");
  const ranked = [...buyers].sort((a, b) => b[1] - a[1]);
  ranked.slice(0, BUYERS_KEPT).forEach(([ctin, v]) => put("gstr1_buyer_taxable", v, `b2b and cdnr, ctin ${ctin}`, { type: "counterparty", key: `${own.gstin}:${ctin}` }));
  if (ranked.length > BUYERS_KEPT) put("gstr1_buyer_taxable", ranked.slice(BUYERS_KEPT).reduce((s, [, v]) => s + v, 0), `b2b and cdnr, ${ranked.length - BUYERS_KEPT} other buyers`, { type: "counterparty", key: `${own.gstin}:others` });
  for (const [code, v] of states) put("gstr1_state_taxable", v, `place of supply ${code}`, { type: "state", key: `${own.gstin}:${code}` });
  const hsnRanked = [...hsn].sort((a, b) => b[1].v - a[1].v);
  hsnRanked.slice(0, TOP).forEach(([k, h]) => put("gstr1_hsn_taxable", h.v, `hsn ${k}${h.desc ? ` (${h.desc.slice(0, 40)})` : ""}`, { type: "hsn", key: `${own.gstin}:${k}` }));
  if (hsnRanked.length > TOP) put("gstr1_hsn_taxable", hsnRanked.slice(TOP).reduce((s, [, h]) => s + h.v, 0), `${hsnRanked.length - TOP} other HSN codes`, { type: "hsn", key: `${own.gstin}:others` });

  // Amendments: a count for the return (0 included, so a later reader knows this return was checked), then the revised
  // value per month amended, keyed GSTIN:YYYY-MM. Stored under this return's month so "the later save wins" still holds.
  const am = readAmendments(j as AmendTables);
  put("gstr1_amend_items", am.count, "b2ba, b2cla, b2csa, cdnra, cdnura, expa", undefined, "count");
  for (const [orig, a] of [...am.byMonth].sort()) {
    const ref = `${[...a.tables].join(", ")} amending ${orig}`;
    put("gstr1_amend_taxable", a.value, ref, { type: "segment", key: `${own.gstin}:${orig}` });
    put("gstr1_amend_count", a.count, ref, { type: "segment", key: `${own.gstin}:${orig}` }, "count");
  }

  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const findings: DocFinding[] = [];
  if (!own.check_ok) findings.push({ id: "gstr1.gstin_check", state: "finding", severity: "medium", title: `GSTIN ${own.gstin} fails its check digit`, detail: "Check it against the registration certificate before relying on this return.", source_ref: "JSON gstin" });
  if (badBuyers.length) findings.push({ id: "gstr1.buyer_gstin_check", state: "finding", severity: "medium", title: `${badBuyers.length} buyer GSTIN${badBuyers.length > 1 ? "s fail" : " fails"} the check digit`, detail: "Sales to a GSTIN that cannot exist are worth asking about; they may be mistyped or invented.", source_ref: `b2b ctin ${badBuyers.slice(0, 5).join(", ")}` });
  const hsnTotal = hsnRanked.reduce((s, [, h]) => s + h.v, 0);
  const salesTotal = b2b + b2cl + b2cs + exp - cn + dn;
  if (hsnRows.length && salesTotal > 0 && Math.abs(hsnTotal / salesTotal - 1) > 0.05) findings.push({ id: "gstr1.hsn_total", state: "finding", severity: "info", title: `${label}: HSN summary differs from the invoice tables by ${(Math.abs(hsnTotal / salesTotal - 1) * 100).toFixed(1)}%`, detail: `HSN summary Rs ${Math.round(hsnTotal).toLocaleString("en-IN")}; invoices less notes Rs ${Math.round(salesTotal).toLocaleString("en-IN")}. The HSN table is a summary the business fills in; a gap is a filing quality point, not a sales figure.`, source_ref: "hsn" });
  const amend = AMENDMENTS.filter((k) => Array.isArray(j[k]) && (j[k] as unknown[]).length);
  const unread = amend.filter((k) => UNREAD_AMENDMENTS.includes(k));
  const read = amend.filter((k) => !UNREAD_AMENDMENTS.includes(k));
  return {
    doc_type: "gstr1",
    reader_version: GSTR1_VERSION,
    period_start: b.period_start,
    period_end: b.period_end,
    facts,
    findings,
    coverage: { periods: [b.period_start.slice(0, 7)], not_read: unread.map((k) => `${k} (amendment table)`) },
    notes: [
      ...(read.length ? [`Amendment tables (${read.join(", ")}): ${am.count} invoice${am.count === 1 ? "" : "s"} or note${am.count === 1 ? "" : "s"} amended, read as revised values for the months they change. The original values are not in the return, so those months are not restated.`] : []),
      ...(am.unknown ? [`${am.unknown} amendment${am.unknown > 1 ? "s have" : " has"} no readable original date and ${am.unknown > 1 ? "are" : "is"} counted but not tied to a month.`] : []),
      ...(unread.length ? [`Advance tables (${unread.join(", ")}) are not read.`] : []),
      ...(!hsnRows.length ? ["No HSN summary in this return."] : []),
    ],
    summary: { gstin: own.gstin, state: own.state, month: b.period_start.slice(0, 7), b2b_buyers: buyers.size, taxable_net: Math.round(domesticNet), file: filename },
  };
}

function parse(file: RawFile): Json1[] {
  try {
    const j = JSON.parse(file.text ?? file.buffer.toString("utf8")) as unknown;
    return (Array.isArray(j) ? j : [j]).filter(isJson1);
  } catch {
    return [];
  }
}

export function sniffGstr1(file: RawFile): number {
  if (file.kind !== "json") return 0;
  const t = (file.text ?? "").slice(0, 200_000);
  return /"fp"\s*:/.test(t) && /"(b2b|b2cs|b2cl|hsn|cdnr)"\s*:/.test(t) && !/"sup_details"/.test(t) ? 0.95 : 0;
}

export function readGstr1(file: RawFile): DocRead {
  const returns = parse(file);
  if (!returns.length) throw new DocReadError("This looks like a GSTR-1 but its GSTIN or return period (fp) could not be read.");
  const reads = returns.map((r) => returnToRead(r, file.filename));
  if (reads.length === 1) return reads[0];
  const starts = reads.map((r) => r.period_start!).sort(), ends = reads.map((r) => r.period_end!).sort();
  return {
    doc_type: "gstr1",
    reader_version: GSTR1_VERSION,
    period_start: starts[0],
    period_end: ends.at(-1)!,
    facts: reads.flatMap((r) => r.facts),
    findings: reads.flatMap((r) => r.findings.map((f) => ({ ...f, id: `${f.id}.${r.period_start!.slice(0, 7)}.${r.summary.gstin}` }))),
    coverage: { periods: [...new Set(reads.flatMap((r) => r.coverage.periods))].sort(), not_read: [...new Set(reads.flatMap((r) => r.coverage.not_read))] },
    notes: [`${reads.length} returns in one file.`, ...new Set(reads.flatMap((r) => r.notes))],
    summary: { gstin: [...new Set(reads.map((r) => String(r.summary.gstin)))].join(", "), returns: reads.length, file: file.filename },
  };
}

export const gstr1Type: DocType = {
  id: "gstr1",
  label: "GSTR-1 monthly return of outward supplies (portal JSON)",
  version: GSTR1_VERSION,
  accepts: ["json"],
  sniff: sniffGstr1,
  read: (file) => readGstr1(file),
  checks: [],
  exportMap: [{ table: "FactMonthly", metrics: GSTR1_METRICS.slice(0, 10) }, { table: "FactByState", metrics: ["gstr1_state_taxable"] }],
};
