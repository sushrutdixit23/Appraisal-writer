// Sentinel - the MCA charge check. A charge register lists the security a company has given its lenders. Sentinel does not fetch it (the MCA site is not an
// open feed, and its director and charge data is sold); the analyst downloads the company's list of charges and loads it here. This reads that list and sets it
// beside the borrowings the annual statement discloses.
//
// A charge amount is the most the security can cover, not what has been drawn, so open charges adding up to more than the debt is normal. What is worth a line:
//   - an open charge created after the balance-sheet date (borrowing arranged since the report was written);
//   - debt on the statement but no open charge on the list (unsecured, or the list is incomplete);
//   - the lenders that hold the open charges, so the analyst can ask why one is missing from the borrowings note.
// The list is as the analyst loaded it; Sentinel has not checked it against the registry.

import { splitCsv } from "./portfolio";
import type { FinancialStatement, Workspace } from "./types";
import { toCrore } from "./units";

export type Charge = { holder: string; amount_crore: number | null; created: string | null; satisfied: string | null; open: boolean };
export type ChargeList = { charges: Charge[]; errors: string[] };

const COL = {
  holder: /^(charge ?holder( name)?|name of (the )?charge ?holder|holder)$/i,
  amount: /^(amount|charge amount|amount secured|amount of charge)( \(.*\))?$/i,
  created: /^(date of (charge )?creation|creation date|created( on)?|date of registration)$/i,
  satisfied: /^(date of satisfaction|satisfaction date|satisfied( on)?)$/i,
};

/** DD/MM/YYYY, DD-MM-YYYY or YYYY-MM-DD to YYYY-MM-DD; anything else is null (never guessed). */
export function isoDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return new Date(Date.parse(`${t}T00:00:00Z`)).toISOString().slice(0, 10) === t ? t : null;
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
  if (!m) return null;
  const d = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const t0 = Date.parse(`${d}T00:00:00Z`);
  return Number.isNaN(t0) || new Date(t0).toISOString().slice(0, 10) !== d ? null : d;
}

/** The amounts MCA prints are in rupees; the file is read as rupees unless the header says crore or lakh. */
export function parseChargeCsv(text: string): ChargeList {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const out: ChargeList = { charges: [], errors: [] };
  if (lines.length < 2) { out.errors.push("The file needs a header row and at least one charge."); return out; }
  const head = splitCsv(lines[0]);
  const idx = (re: RegExp) => head.findIndex((h) => re.test(h.trim()));
  const [iHolder, iAmount, iCreated, iSat] = [idx(COL.holder), idx(COL.amount), idx(COL.created), idx(COL.satisfied)];
  if (iHolder < 0) out.errors.push("No charge-holder column found (expected \"Charge Holder Name\").");
  if (iAmount < 0) out.errors.push("No amount column found (expected \"Amount\").");
  if (iSat < 0) out.errors.push("No satisfaction-date column found (expected \"Date of Satisfaction\"): without it, open and closed charges cannot be told apart.");
  if (out.errors.length) return out;
  const unit = /crore/i.test(head[iAmount]) ? 1 : /lakh/i.test(head[iAmount]) ? 0.01 : 1e-7;
  lines.slice(1).forEach((line, i) => {
    const c = splitCsv(line);
    const raw = (c[iAmount] ?? "").replace(/[,\s]/g, "");
    const n = raw === "" ? NaN : Number(raw);
    const sat = (c[iSat] ?? "").trim();
    const satIso = sat === "" || /^(-|na|n\/a|nil)$/i.test(sat) ? null : isoDate(sat);
    if (sat !== "" && !/^(-|na|n\/a|nil)$/i.test(sat) && !satIso) { out.errors.push(`Row ${i + 2}: the satisfaction date "${sat}" is not a date, so the charge was left out.`); return; }
    out.charges.push({ holder: (c[iHolder] ?? "").trim() || "(no name)", amount_crore: Number.isFinite(n) ? n * unit : null, created: iCreated >= 0 ? isoDate(c[iCreated] ?? "") : null, satisfied: satIso, open: satIso == null });
  });
  if (out.charges.length === 0 && out.errors.length === 0) out.errors.push("No charges were read.");
  return out;
}

export type ChargeCheck = { open: number; closed: number; open_total_crore: number; debt_crore: number | null; period_label: string; items: { id: string; severity: "medium" | "info"; text: string }[]; holders: { holder: string; amount_crore: number }[] };

export function checkCharges(list: Charge[], workspace: Workspace, statements: FinancialStatement[]): ChargeCheck | null {
  const latest = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY").sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0];
  if (!latest) return null;
  const open = list.filter((c) => c.open);
  const debt = latest.total_debt != null ? toCrore(latest.total_debt, workspace.currency_unit) : null;
  const openTotal = open.reduce((n, c) => n + (c.amount_crore ?? 0), 0);
  const items: ChargeCheck["items"] = [];
  const after = open.filter((c) => c.created && c.created > latest.period_end_date);
  if (after.length > 0) items.push({ id: "created_after", severity: "medium", text: `${after.length} open charge${after.length === 1 ? " was" : "s were"} created after ${latest.period_end_date}, the balance-sheet date: ${after.slice(0, 3).map((c) => `${c.holder} (${c.created}${c.amount_crore != null ? `, ${c.amount_crore.toLocaleString("en-IN", { maximumFractionDigits: 1 })} crore` : ""})`).join("; ")}. The ${latest.period_label} report cannot show this borrowing.` });
  if (debt != null && debt > 0 && open.length === 0) items.push({ id: "debt_no_charge", severity: "medium", text: `The ${latest.period_label} statement shows ${debt.toLocaleString("en-IN", { maximumFractionDigits: 1 })} crore of debt but the list has no open charge: the debt is unsecured, or the list is incomplete.` });
  if (list.some((c) => c.created == null)) items.push({ id: "undated", severity: "info", text: "Some charges have no readable creation date, so they could not be tested against the balance-sheet date." });
  const byHolder = new Map<string, number>();
  for (const c of open) byHolder.set(c.holder, (byHolder.get(c.holder) ?? 0) + (c.amount_crore ?? 0));
  return { open: open.length, closed: list.length - open.length, open_total_crore: openTotal, debt_crore: debt, period_label: latest.period_label, items, holders: [...byHolder.entries()].map(([holder, amount_crore]) => ({ holder, amount_crore })).sort((a, b) => b.amount_crore - a.amount_crore) };
}
