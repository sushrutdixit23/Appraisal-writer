// Sentinel - the analyst's decision on a finding: keep it, or dismiss it with a reason. The finding is identified by where it came from, its page and its title
// (the same identity the reading brief uses to drop duplicates), so a decision follows the finding across re-reads and does not attach to a different one.
//
// A dismissal changes nothing Sentinel computes: the finding still counts in the points, the policy check and the counts by category. It only records the
// analyst's reasoning, and the memo prints every dismissed finding with it.

import { findingKey } from "./notesChange";

export type Decision = { finding_key: string; title: string; decision: "keep" | "dismiss"; reason: string | null; decided_at: string };

export const decisionKey = (f: { source: string; page: number | null; title: string }) => `${f.source}|${f.page}|${findingKey("", f.title)}`;

export function validateDecision(body: Record<string, unknown>): { ok: true; row: { finding_key: string; title: string; decision: "keep" | "dismiss"; reason: string | null } } | { ok: false; error: string } {
  const key = typeof body.finding_key === "string" ? body.finding_key.trim() : "";
  if (key.length < 3 || key.length > 400) return { ok: false, error: "Say which finding the decision is about." };
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 400) : "";
  if (!title) return { ok: false, error: "The finding's title is needed to record the decision." };
  if (body.decision !== "keep" && body.decision !== "dismiss") return { ok: false, error: "The decision must be \"keep\" or \"dismiss\"." };
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
  if (body.decision === "dismiss" && reason.length < 3) return { ok: false, error: "A dismissal needs a reason, so the next reader can see why." };
  return { ok: true, row: { finding_key: key, title, decision: body.decision, reason: reason || null } };
}

export const decisionLine = (d: Decision) => `${d.decision === "keep" ? "Kept" : "Dismissed"} by the analyst on ${d.decided_at.slice(0, 10)}${d.reason ? `: ${d.reason}` : ""}`;
