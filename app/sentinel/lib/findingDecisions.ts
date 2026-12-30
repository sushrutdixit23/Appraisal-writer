// Sentinel - the analyst's decision on a finding: keep it, or dismiss it with a reason. The finding is identified by where it came from, its page and its title
// (the same identity the reading brief uses to drop duplicates), so a decision follows the finding across re-reads and does not attach to a different one.
//
// A dismissal changes nothing Sentinel computes: the finding still counts in the points, the policy check and the counts by category. It only records the
// analyst's reasoning, and the memo prints every dismissed finding with it.

import { findingKey } from "./notesChange";

// A dismissal needs a second person (migration 20261230100000_sentinel_dismissal_checks.sql): the owner proposes it, a checker the owner named on the alert
// desk agrees or sends it back. Rows saved before that file carry no review status and read as before.
export type ReviewStatus = "proposed" | "agreed" | "sent_back";
export type Decision = {
  finding_key: string; title: string; decision: "keep" | "dismiss"; reason: string | null; decided_at: string;
  review_status?: ReviewStatus | null; checker_note?: string | null; checked_at?: string | null;
};

/** The review status a new decision starts with: a kept finding needs no second person, a dismissal waits for a checker. */
export const startingReview = (decision: "keep" | "dismiss"): ReviewStatus => (decision === "dismiss" ? "proposed" : "agreed");

/** Only an agreed dismissal counts as dismissed. A proposed or sent-back one is the owner's proposal, printed as such. */
export const isDismissed = (d: Decision | undefined) => !!d && d.decision === "dismiss" && (d.review_status == null || d.review_status === "agreed");
export const isProposedDismissal = (d: Decision | undefined) => !!d && d.decision === "dismiss" && (d.review_status === "proposed" || d.review_status === "sent_back");

export type ReviewAction = { kind: "agree" | "send_back"; note: string };
export function parseReview(body: Record<string, unknown>): { ok: true; action: ReviewAction } | { ok: false; error: string } {
  if (body.action !== "agree" && body.action !== "send_back") return { ok: false, error: "The action must be \"agree\" or \"send_back\"." };
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
  if (body.action === "send_back" && note.length < 3) return { ok: false, error: "Say why it is sent back, so the owner can answer it." };
  return { ok: true, action: { kind: body.action, note } };
}

/** One checker's step on a proposed dismissal. The person who dismissed it can never agree with it. */
export function applyReview(d: { decision: string; review_status: ReviewStatus | null; owner_id: string }, action: ReviewAction, actorId: string, role: "maker" | "checker" | null):
  { ok: true; patch: { review_status: ReviewStatus; checker_id: string; checker_note: string | null; checked_at: string } } | { ok: false; error: string; status: number } {
  if (role !== "checker") return { ok: false, error: "Only a checker the owner named on the alert desk can agree with a dismissal or send it back.", status: 403 };
  if (d.owner_id === actorId) return { ok: false, error: "The person who dismissed a finding cannot also agree with it.", status: 403 };
  if (d.decision !== "dismiss" || d.review_status !== "proposed") return { ok: false, error: "This dismissal is not waiting for a checker.", status: 409 };
  return { ok: true, patch: { review_status: action.kind === "agree" ? "agreed" : "sent_back", checker_id: actorId, checker_note: action.note || null, checked_at: new Date().toISOString() } };
}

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

export function decisionLine(d: Decision): string {
  const when = d.decided_at.slice(0, 10), why = d.reason ? `: ${d.reason}` : "";
  if (d.decision === "keep") return `Kept by the analyst on ${when}${why}`;
  if (d.review_status === "proposed") return `Dismissal proposed on ${when}${why}. It counts as dismissed only once a checker agrees.`;
  if (d.review_status === "sent_back") return `Dismissal sent back by the checker${d.checker_note ? `: "${d.checker_note}"` : ""}. Proposed on ${when}${why}.`;
  if (d.review_status === "agreed" && d.checked_at) return `Dismissed on ${when}${why}. Agreed by a checker on ${d.checked_at.slice(0, 10)}${d.checker_note ? `: "${d.checker_note}"` : ""}.`;
  return `Dismissed by the analyst on ${when}${why}`;
}
