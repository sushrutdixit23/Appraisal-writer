// Sentinel - a lender's own early-warning list. RBI's fraud risk directions in force since 31 July 2026 list no indicators: each lender's board Risk Management
// Committee approves its own (paragraph 14 of RBI/DoS/2026-27/412; docs/rbi-ews-check.md). So the checklist Sentinel ships is a template, and this is where a
// lender makes it theirs: switch an indicator off, put it in the committee's own words, set how serious it is, and record who approved the list and when.
//
// The policy changes what is shown and counted, never what was read: an indicator switched off is still tested, and the Overview says how many are hidden.

import type { EwsChecklist, EwsItem } from "./ews";
import { FIGURE_SIGN_LABEL } from "./earlyWarning";

export type PolicyRow = { item_id: string; enabled: boolean; wording: string | null; severity: "high" | "medium" | null };
export type Policy = { rows: PolicyRow[]; approved_by: string | null; approved_on: string | null };

export const EMPTY_POLICY: Policy = { rows: [], approved_by: null, approved_on: null };

/** Every indicator a policy can name: the template checklist's and the figure signs (lib/earlyWarning.ts). */
export const POLICY_ITEMS: { id: string; group: "Template list" | "Read from the filing" | "Signs in the figures"; wording: string }[] = [
  { id: "statutory_dues", group: "Template list", wording: "Default in undisputed payment to the statutory bodies as declared in the Annual report." },
  { id: "roc_liabilities", group: "Template list", wording: "Liabilities appearing in ROC search report, not reported by the borrower in its annual report" },
  { id: "unbilled_revenue", group: "Template list", wording: "Substantial increase in unbilled revenue year after year." },
  { id: "inconsistency", group: "Template list", wording: "Significant inconsistencies within the annual report (between various sections)" },
  { id: "poor_disclosure", group: "Template list", wording: "Poor disclosure of materially adverse information and no qualification by the statutory auditors" },
  { id: "borrowing_despite_cash", group: "Template list", wording: "Increase in borrowings, despite huge cash and cash equivalents in the borrower's balance sheet" },
  { id: "promoter_pledge", group: "Template list", wording: "Significant reduction in the stake of promoter /director or increase in the encumbered shares of promoter/director." },
  { id: "caro_fraud", group: "Read from the filing", wording: "CARO clause (xi): the auditor's answer on fraud" },
  { id: "caro_default", group: "Read from the filing", wording: "CARO clause (ix): default in repayment of borrowings" },
  { id: "caro_cash_losses", group: "Read from the filing", wording: "CARO clause (xvii): cash losses" },
  { id: "caro_liabilities", group: "Read from the filing", wording: "CARO clause (xix): ability to meet liabilities within a year" },
  { id: "opinion", group: "Read from the filing", wording: "The auditor's opinion is qualified, adverse or disclaimed" },
  { id: "going_concern", group: "Read from the filing", wording: "The auditor reports a material uncertainty about going concern" },
  ...Object.entries(FIGURE_SIGN_LABEL).map(([id, wording]) => ({ id, group: "Signs in the figures" as const, wording })),
];

const ID = /^[a-z][a-z0-9_]{1,40}$/;

/** A policy as sent by the browser, checked: known ids only, wording trimmed to 300 characters, a date as YYYY-MM-DD, an approver's name to 120. */
export function validatePolicy(body: unknown): { policy: Policy } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Send the list as an object." };
  const b = body as Record<string, unknown>;
  const known = new Set(POLICY_ITEMS.map((i) => i.id));
  const rows: PolicyRow[] = [];
  for (const r of Array.isArray(b.rows) ? b.rows : []) {
    if (!r || typeof r !== "object") return { error: "Each indicator must be an object." };
    const x = r as Record<string, unknown>;
    if (typeof x.item_id !== "string" || !ID.test(x.item_id) || !known.has(x.item_id)) return { error: `Unknown indicator: ${String(x.item_id).slice(0, 40)}.` };
    const wording = typeof x.wording === "string" && x.wording.trim() ? x.wording.trim().slice(0, 300) : null;
    const severity = x.severity === "high" || x.severity === "medium" ? x.severity : null;
    rows.push({ item_id: x.item_id, enabled: x.enabled !== false, wording, severity });
  }
  const approved_on = typeof b.approved_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.approved_on) ? b.approved_on : null;
  const approved_by = typeof b.approved_by === "string" && b.approved_by.trim() ? b.approved_by.trim().slice(0, 120) : null;
  return { policy: { rows, approved_by, approved_on } };
}

export type PolicyItem = EwsItem & { own_wording: boolean; severity: "high" | "medium" | null };

/** The checklist as this lender's committee approved it: switched-off indicators taken out (and counted), its own wording and severity put in. */
export function applyPolicy(list: EwsChecklist, policy: Policy): { items: PolicyItem[]; hidden: number; summary: EwsChecklist["summary"] } {
  const by = new Map(policy.rows.map((r) => [r.item_id, r]));
  const items: PolicyItem[] = [];
  let hidden = 0;
  for (const i of list.items) {
    const p = by.get(i.id);
    if (p && !p.enabled) { hidden++; continue; }
    items.push({ ...i, wording: p?.wording ?? i.wording, own_wording: !!p?.wording, severity: p?.severity ?? null });
  }
  const summary = { hit: 0, clear: 0, not_read: 0, not_readable: 0 };
  for (const i of items) summary[i.status]++;
  return { items, hidden, summary };
}

/** Whether a figure sign is on in this policy (on unless switched off). */
export const signEnabled = (policy: Policy, id: string) => policy.rows.find((r) => r.item_id === id)?.enabled !== false;
