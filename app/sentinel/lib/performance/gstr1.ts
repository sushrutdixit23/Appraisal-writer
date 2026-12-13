// Sentinel - GSTR-1 over time: sales by kind (B2B, B2C, exports), credit notes, buyers, places of supply and HSN lines,
// from docs/performance/METRICS.md "Mix and buyers", and GSTR-1 against GSTR-3B for the same GSTIN and month. Where
// two GSTR-1 files give the same GSTIN and month, the later save wins whole.

import { fiscalYearOfMonth, monthLabel } from "../docs/facts";
import { STATES } from "../docs/gstin";
import type { DocFinding } from "../docs/types";
import type { StoredFact } from "./monthly";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";

export type Gstr1Row = {
  month: string;
  label: string;
  gstins: string[];
  b2b: number; b2c: number; exports: number; credit_notes: number; debit_notes: number;
  domestic_net: number; // b2b + b2c - credit notes + debit notes
  b2c_share: number | null;
  gstr3b_taxable: number | null; // 3.1 (a), same GSTINs and month
  vs_3b: number | null; // GSTR-1 / GSTR-3B - 1
};
export type Ranked = { key: string; label: string; value: number; share: number | null };
export type Gstr1Year = { fy: number; label: string; months: number; total: number; top10_share: number | null; b2c_share: number | null; credit_note_pct: number | null; buyers: Ranked[]; hsn: Ranked[]; states: Ranked[] };
export type Gstr1Monthly = { rows: Gstr1Row[]; years: Gstr1Year[]; findings: DocFinding[] };

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;
const level = (v: number, t: { medium: number; high: number }) => (v > t.high ? "high" : v > t.medium ? "medium" : null);

export function buildGstr1Monthly(facts1: StoredFact[], facts3b: StoredFact[], fyStartMonth: number): Gstr1Monthly {
  // The latest document per GSTIN and month.
  const own = (f: StoredFact) => (f.dimension_type === "gstin" ? f.dimension_key : f.dimension_key.split(":")[0]);
  const pick = new Map<string, { doc: string; saved: string }>();
  for (const f of facts1) {
    if (f.grain !== "month") continue;
    const k = `${own(f)}|${f.period_start.slice(0, 7)}`;
    const p = pick.get(k);
    if (!p || (f.saved_at ?? "") > p.saved) pick.set(k, { doc: f.document_id, saved: f.saved_at ?? "" });
  }
  const live = facts1.filter((f) => f.grain === "month" && pick.get(`${own(f)}|${f.period_start.slice(0, 7)}`)?.doc === f.document_id);

  // GSTR-3B taxable outward 3.1 (a) by GSTIN and month, later save wins.
  const t3 = new Map<string, { v: number | null; saved: string }>();
  for (const f of facts3b) {
    if (f.metric !== "gst_taxable_outward" || f.grain !== "month") continue;
    const k = `${f.dimension_key}|${f.period_start.slice(0, 7)}`;
    const p = t3.get(k);
    if (!p || (f.saved_at ?? "") >= p.saved) t3.set(k, { v: f.value, saved: f.saved_at ?? "" });
  }

  const months = [...new Set(live.map((f) => f.period_start.slice(0, 7)))].sort();
  const findings: DocFinding[] = [];
  const gaps: { month: string; gstin: string; g1: number; g3: number; gap: number }[] = [];
  const rows: Gstr1Row[] = months.map((month) => {
    const mf = live.filter((f) => f.period_start.startsWith(month) && f.dimension_type === "gstin");
    const gstins = [...new Set(mf.map((f) => f.dimension_key))].sort();
    const sum = (m: string, g?: string) => mf.filter((f) => f.metric === m && (!g || f.dimension_key === g)).reduce((s, f) => s + (f.value ?? 0), 0);
    let g3sum = 0, g3any = false, g1matched = 0;
    for (const g of gstins) {
      const three = t3.get(`${g}|${month}`)?.v;
      if (three == null) continue;
      const one = sum("gstr1_domestic_taxable_net", g);
      g3sum += three; g3any = true; g1matched += one;
      if (three > 0) gaps.push({ month, gstin: g, g1: one, g3: three, gap: one / three - 1 });
    }
    const b2b = sum("gstr1_b2b_taxable"), b2c = sum("gstr1_b2cl_taxable") + sum("gstr1_b2cs_taxable");
    return {
      month, label: monthLabel(month), gstins, b2b, b2c, exports: sum("gstr1_export_taxable"), credit_notes: sum("gstr1_cn_taxable"), debit_notes: sum("gstr1_dn_taxable"),
      domestic_net: sum("gstr1_domestic_taxable_net"), b2c_share: b2b + b2c > 0 ? b2c / (b2b + b2c) : null,
      gstr3b_taxable: g3any ? g3sum : null, vs_3b: g3any && g3sum > 0 ? g1matched / g3sum - 1 : null,
    };
  });

  // GSTR-1 against GSTR-3B.
  const note3b = `${STARTING_ASSUMPTION}: more than ${pct(T.gstr1Vs3b.medium)} apart medium, more than ${pct(T.gstr1Vs3b.high)} high`;
  if (!gaps.length) {
    if (rows.length) findings.push({ id: "gstr1.vs_3b", state: "not_read", severity: "info", title: "GSTR-1 against GSTR-3B not compared", detail: "No GSTIN and month has both returns on file.", source_ref: null });
  } else {
    const off = gaps.filter((g) => level(Math.abs(g.gap), T.gstr1Vs3b));
    const worst = off.some((g) => Math.abs(g.gap) > T.gstr1Vs3b.high) ? "high" : "medium";
    findings.push(off.length
      ? { id: "gstr1.vs_3b", state: "finding", severity: worst, title: `GSTR-1 and GSTR-3B taxable sales differ in ${off.length} of ${gaps.length} returns compared`, detail: off.slice(0, 6).map((g) => `${monthLabel(g.month)}, ${g.gstin}: GSTR-1 ${rs(g.g1)}, GSTR-3B ${rs(g.g3)} (${g.gap > 0 ? "+" : ""}${pct(g.gap)})`).join("; ") + ". GSTR-1 above GSTR-3B means sales were declared but tax on them was not paid that month.", source_ref: "GSTR-1 b2b, b2cl, b2cs, cdnr; GSTR-3B 3.1 (a)", threshold_note: note3b }
      : { id: "gstr1.vs_3b", state: "clean", severity: "info", title: `GSTR-1 agrees with GSTR-3B in all ${gaps.length} returns compared`, detail: `Every GSTIN and month within ${pct(T.gstr1Vs3b.medium)}.`, source_ref: "GSTR-1; GSTR-3B 3.1 (a)", threshold_note: note3b });
  }

  // By financial year: buyers, HSN, states, shares.
  const years: Gstr1Year[] = [];
  for (const fy of [...new Set(months.map((m) => fiscalYearOfMonth(m, fyStartMonth)))].sort()) {
    const inYear = (f: StoredFact) => fiscalYearOfMonth(f.period_start.slice(0, 7), fyStartMonth) === fy;
    const yr = rows.filter((r) => fiscalYearOfMonth(r.month, fyStartMonth) === fy);
    const total = yr.reduce((s, r) => s + r.domestic_net + r.exports, 0);
    const gross = yr.reduce((s, r) => s + r.b2b + r.b2c + r.exports + r.debit_notes, 0);
    const cn = yr.reduce((s, r) => s + r.credit_notes, 0);
    const b2b = yr.reduce((s, r) => s + r.b2b, 0), b2c = yr.reduce((s, r) => s + r.b2c, 0);
    const rank = (metric: string, name: (k: string) => string): Ranked[] => {
      const m = new Map<string, number>();
      for (const f of live.filter((x) => x.metric === metric && inYear(x))) {
        const k = f.dimension_key.split(":").slice(1).join(":");
        if (k === "others") continue;
        m.set(k, (m.get(k) ?? 0) + (f.value ?? 0));
      }
      return [...m].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, label: name(key), value, share: total > 0 ? value / total : null }));
    };
    const buyers = rank("gstr1_buyer_taxable", (k) => k);
    const hsn = rank("gstr1_hsn_taxable", (k) => `HSN ${k}`);
    const states = rank("gstr1_state_taxable", (k) => STATES[k] ?? `State ${k}`);
    const top10 = total > 0 && buyers.length ? buyers.slice(0, 10).reduce((s, b) => s + b.value, 0) / total : null;
    const label = `FY${String(fy % 100).padStart(2, "0")}`;
    years.push({ fy, label, months: yr.length, total, top10_share: top10, b2c_share: b2b + b2c > 0 ? b2c / (b2b + b2c) : null, credit_note_pct: gross > 0 ? cn / gross : null, buyers: buyers.slice(0, 10), hsn: hsn.slice(0, 10), states });
    const period = `${yr.length} month${yr.length === 1 ? "" : "s"} on file (${yr[0].label} to ${yr.at(-1)!.label})`;
    if (top10 != null) {
      const l = level(top10, T.buyerTop10);
      findings.push({ id: `gstr1.top10_buyers.${label}`, state: l ? "finding" : "clean", severity: l ?? "info", title: `${label}: ten largest B2B buyers took ${pct(top10)} of taxable sales`, detail: `${period}. Largest: ${buyers.slice(0, 3).map((b) => `${b.key} ${pct(b.share ?? 0)}`).join(", ")}.`, source_ref: "GSTR-1 b2b, cdnr", threshold_note: `${STARTING_ASSUMPTION}: above ${pct(T.buyerTop10.medium)} medium, above ${pct(T.buyerTop10.high)} high` });
    }
    if (gross > 0) {
      const share = cn / gross, l = level(share, T.creditNotes);
      findings.push({ id: `gstr1.credit_notes.${label}`, state: l ? "finding" : "clean", severity: l ?? "info", title: `${label}: credit notes ${pct(share)} of gross taxable value`, detail: `${period}: ${rs(cn)} against ${rs(gross)}.`, source_ref: "GSTR-1 cdnr, cdnur", threshold_note: `${STARTING_ASSUMPTION}: above ${pct(T.creditNotes.medium)} medium, above ${pct(T.creditNotes.high)} high` });
    }
  }
  return { rows, years, findings };
}
