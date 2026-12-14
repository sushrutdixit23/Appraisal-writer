// Sentinel - Investigation queue: the small pieces the page is built from (labels, status and verdict lines, the
// findings, the signed quote, the confidence bar, the recommendation card). Moved out of page.tsx unchanged, so the
// page itself is the data loading, the actions and the layout.

import { READING, SERIF, T } from "./lib/theme";
import type { AnomalyFlag, Investigation, Recommendation } from "./lib/types";

export const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  edited: "Approved \u00b7 edited",
  rejected: "Rejected",
  archived: "Archived",
};

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        fontSize: "0.66rem",
        fontWeight: 600,
        letterSpacing: "0.07em",
        textTransform: "uppercase",
        color: T.accent,
        margin: "1rem 0 0.35rem 0",
      }}
    >
      {children}
    </p>
  );
}

export function StatusPill({ status }: { status: string }) {
  const color =
    status === "approved" || status === "edited"
      ? T.green
      : status === "rejected"
        ? T.oxblood
        : status === "archived"
          ? T.inkSoft
          : T.ochre;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: "0.68rem",
        fontWeight: 600,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        padding: "0.28rem 0.7rem",
        border: `1px solid ${color}`,
        color,
      }}
    >
      <span style={{ width: 5, height: 5, background: color }} />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function VerdictHeadline({ text }: { text: string }) {
  return (
    <p
      style={{
        fontFamily: SERIF,
        fontWeight: 600,
        fontSize: "1.02rem",
        color: T.ink,
        margin: "0 0 0.5rem 0",
      }}
    >
      {text}
    </p>
  );
}

// A finding, numbered like a footnote - the brand's pattern for "evidence, read closely",
// ported from the Python prototype's .sn-findings. The ordinal is decoration (the flag type
// label and the description carry the meaning), so it is aria-hidden.
export function FlagChip({ flag, n }: { flag: AnomalyFlag; n: number }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1.5rem minmax(120px, auto) 1fr",
        gap: "0.6rem",
        alignItems: "baseline",
        padding: "0.55rem 0",
        borderBottom: `1px solid ${T.rule}`,
        fontSize: "0.9rem",
      }}
    >
      <span aria-hidden="true" style={{ fontFamily: SERIF, fontStyle: "italic", fontWeight: 600, fontSize: "1.15rem", color: T.ochre, lineHeight: 1 }}>
        {n}.
      </span>
      <span
        style={{
          fontSize: "0.66rem",
          fontWeight: 600,
          letterSpacing: "0.07em",
          textTransform: "uppercase",
          color: T.inkSoft,
        }}
      >
        {flag.flag_type}
      </span>
      <span>{flag.description}</span>
    </div>
  );
}

export function FindingsBlock({ flags }: { flags: AnomalyFlag[] }) {
  return (
    <div style={{ marginBottom: "0.4rem", borderTop: `1px solid ${T.rule}` }}>
      <p
        style={{
          fontSize: "0.66rem",
          fontWeight: 600,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: T.inkSoft,
          margin: "0.5rem 0 0.1rem 0",
        }}
      >
        Findings
      </p>
      {flags.map((f, i) => (
        <FlagChip key={i} flag={f} n={i + 1} />
      ))}
    </div>
  );
}

/** Approved text, signed. A pull-quote with a green rule and who/when it was signed off, per the
 * brand: "approved text carrying a signature line". No reviewer name is stored, so the line
 * states only the date - never a fabricated name. */
export function SignedQuote({ text, signedAt }: { text: string; signedAt: string }) {
  return (
    <blockquote
      style={{
        margin: "0.6rem 0 0 0",
        padding: "0.7rem 1.1rem 0.6rem 1.2rem",
        background: T.card,
        borderLeft: `4px solid ${T.green}`,
      }}
    >
      <p style={{ fontFamily: READING, fontStyle: "italic", fontSize: "0.97rem", lineHeight: 1.75, margin: 0, whiteSpace: "pre-wrap" }}>{text}</p>
      <p
        style={{
          margin: "0.6rem 0 0 0",
          paddingTop: "0.5rem",
          borderTop: `1px solid ${T.rule}`,
          fontSize: "0.68rem",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: T.green,
        }}
      >
        Signed off · {new Date(signedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
      </p>
    </blockquote>
  );
}

// `signals` can be missing on an investigation saved before the signals were recorded; the bar then
// shows the score alone instead of taking the whole queue down.
export function ConfidenceBar({ score, signals }: { score: number; signals: Record<string, unknown> | null | undefined }) {
  return (
    <div style={{ margin: "0.9rem 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span
          style={{
            fontSize: "0.66rem",
            fontWeight: 600,
            letterSpacing: "0.07em",
            textTransform: "uppercase",
            color: T.inkSoft,
          }}
        >
          Confidence
        </span>
        <span style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.1rem", color: T.ink }}>
          {score}%
        </span>
      </div>
      <div style={{ height: 4, background: T.rule, marginTop: "0.35rem" }}>
        <div style={{ height: 4, width: `${score}%`, background: T.accent }} />
      </div>
      {signals && typeof signals.flag_count === "number" && (
        <p style={{ fontSize: "0.72rem", color: T.inkSoft, marginTop: "0.35rem" }}>
          {String(signals.flag_count)} flag(s) · {String(signals.corroborating_flag_types)} independent
          signal type(s) agreeing · peer set n={String(signals.peer_sample_size)}
        </p>
      )}
    </div>
  );
}

/** Figures the narrative stated that checkNarrativeGrounding (lib/narrativeGrounding.ts) could
 * not trace back to the data the model was actually given - computed when the narrative was
 * generated, shown here so a reviewer sees it before approving, not buried in a log. Nothing to
 * show, nothing rendered - most investigations have none. */
export function GroundingWarning({ warnings }: { warnings: string[] | null | undefined }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <div style={{ margin: "0.7rem 0", padding: "0.5rem 0.8rem", borderLeft: `3px solid ${T.oxblood}`, background: T.card }}>
      <p style={{ fontSize: "0.7rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", color: T.oxblood, margin: "0 0 0.3rem 0" }}>
        Unverified figure{warnings.length > 1 ? "s" : ""} in this narrative
      </p>
      <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.8rem", lineHeight: 1.55, color: T.inkSoft }}>
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}

// Investigation Engine V2 - named_peer/possible_causes/financial_impact
// are all optional (null/[] on investigations generated before this was
// added), so each section only renders when present. Shared between the
// pending-review view and the approved/edited view - useful context in
// both, not just during review.
export function InvestigationExtras({ inv }: { inv: Investigation }) {
  return (
    <>
      {inv.named_peer && (
        <p style={{ fontSize: "0.8rem", color: T.inkSoft, margin: "0.4rem 0 0 0" }}>
          Closest comparable peer: <strong style={{ color: T.ink }}>{inv.named_peer}</strong>
        </p>
      )}
      {(inv.possible_causes ?? []).length > 0 && (
        <>
          <Eyebrow>Possible causes</Eyebrow>
          <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.88rem", lineHeight: 1.7 }}>
            {(inv.possible_causes ?? []).map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export const btnBase: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "0.85rem",
  fontWeight: 500,
  padding: "0.5rem 1.1rem",
  border: `1px solid ${T.ink}`,
  borderRadius: 3,
  background: "transparent",
  color: T.ink,
  cursor: "pointer",
};
export const btnPrimary: React.CSSProperties = { ...btnBase, border: `1px solid ${T.accent}`, background: T.accent, color: T.background };

export const PRIORITY_COLOR: Record<string, string> = {
  High: T.oxblood,
  Medium: T.ochre,
  Low: T.inkSoft,
};

export function RecommendationCard({
  rec,
  onDecide,
}: {
  rec: Recommendation;
  onDecide: (rec: Recommendation, decision: "approve" | "reject" | "implement") => void;
}) {
  return (
    <div
      style={{
        background: T.background,
        border: `1px solid ${T.rule}`,
        borderLeft: `2px solid ${PRIORITY_COLOR[rec.priority] ?? T.inkSoft}`,
        padding: "0.9rem 1.1rem",
        marginBottom: "0.7rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.4rem" }}>
        <p style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "0.98rem", color: T.ink, margin: 0 }}>
          {rec.title}
        </p>
        <span
          style={{
            fontSize: "0.64rem",
            fontWeight: 600,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: PRIORITY_COLOR[rec.priority] ?? T.inkSoft,
          }}
        >
          {rec.priority} priority
        </span>
      </div>
      <p style={{ fontSize: "0.85rem", lineHeight: 1.6, color: T.ink, margin: "0 0 0.5rem 0" }}>
        {rec.business_value}
      </p>
      <p style={{ fontSize: "0.75rem", color: T.inkSoft, margin: "0 0 0.6rem 0" }}>
        {rec.owner} - {rec.timeline} - {rec.difficulty}
        {rec.confidence_score != null ? ` - Confidence: ${rec.confidence_score}%` : ""}
      </p>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span
          style={{
            fontSize: "0.66rem",
            fontWeight: 600,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: T.inkSoft,
          }}
        >
          {rec.status}
        </span>
        {rec.status === "pending" && (
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              style={{ ...btnBase, padding: "0.35rem 0.8rem", fontSize: "0.78rem" }}
              onClick={() => onDecide(rec, "approve")}
            >
              Approve
            </button>
            <button
              style={{ ...btnBase, padding: "0.35rem 0.8rem", fontSize: "0.78rem" }}
              onClick={() => onDecide(rec, "reject")}
            >
              Reject
            </button>
          </div>
        )}
        {rec.status === "approved" && (
          <button
            style={{ ...btnBase, padding: "0.35rem 0.8rem", fontSize: "0.78rem" }}
            onClick={() => onDecide(rec, "implement")}
          >
            Mark Implemented
          </button>
        )}
      </div>
    </div>
  );
}
