// Sentinel - the forensic memo: the reading brief for one company's latest annual report as a Word document an analyst edits and attaches to a credit file.
// It is the same content the project page shows under "Read first" (readingBrief.ts), in one order, each finding with its PDF page and the words as printed,
// plus what was NOT read, and a blank place for the analyst's own conclusion. It adds no figure, rating or recommendation of its own: nothing here is a model's
// say-so, and the points only order the reading. It is a DRAFT, and says so.
//
// This file builds the plain document model (earningsNote.ts's blocks); earningsNoteDocx.ts renders it to Word.

import { buildBasisGap } from "./basisGap";
import { decisionKey, decisionLine, isDismissed, isProposedDismissal, type Decision } from "./findingDecisions";
import { checkCharges, type Charge } from "./mcaCharges";
import { parseChecks } from "./autofill/annualChecks";
import { NOTE_KINDS, parseNotes } from "./autofill/notes";
import { evaluateAll, type CovenantRow } from "./covenants";
import type { EarningsNote, NoteBlock, NoteSection } from "./earningsNote";
import { concernLine, concernPoints, covenantTable, evaluatePolicy, FINDING_CATEGORIES, rupeeContext, rupeeLine, type LenderPolicy } from "./memoParts";
import { findingsFor } from "./portfolio";
import { BRIEF_CAVEAT, buildReadingBrief } from "./readingBrief";
import { buildCreditRead } from "./creditRead";
import type { FinancialStatement, Workspace } from "./types";

export const MEMO_BANNER = "DRAFT for analyst review. Built from the findings Sentinel's readers produced; open each page in the filing and check it before it goes into a credit file.";
const MEMO_MAX_ITEMS = 40;
const SOURCE_LABEL = { notes: "Notes to the accounts", auditor: "Auditor's report", covenant: "Covenant" } as const;

export type MemoOptions = {
  /** A lender's own policy, already parsed (memoParts.parsePolicy). With one, "Policy breaches" leads the memo. */
  policy?: LenderPolicy | null;
  /** How many times a figure on the company's statements was edited after import (sentinel_statement_changes); null when that log is not available. */
  changes_logged?: number | null;
  /** The company's charges, as the analyst loaded them from a list downloaded from MCA (mcaCharges.parseChargeCsv). */
  charges?: Charge[] | null;
  /** The analyst's keep / dismiss calls (findingDecisions.ts). They are printed beside each finding; a dismissed finding stays in the memo. */
  decisions?: Decision[] | null;
};

/** The memo, or null when the company has no annual statement on file (there is no report to write about). */
export function buildForensicMemo(workspace: Workspace, statements: FinancialStatement[], covenants: CovenantRow[], today: string, options: MemoOptions = {}): EarningsNote | null {
  const brief = buildReadingBrief(workspace, statements, covenants, today, MEMO_MAX_ITEMS);
  if (!brief) return null;
  const sections: NoteSection[] = [];
  const mine = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY").sort((a, b) => b.period_end_date.localeCompare(a.period_end_date));
  const latest = mine[0] ?? null;
  const { findings: allFindings } = findingsFor(workspace, statements, covenants, today);
  const notesRow = mine.find((s) => parseNotes(s.annual_report_notes));
  const notes = notesRow ? parseNotes(notesRow.annual_report_notes) : null;
  const checksRow = mine.find((s) => parseChecks(s.annual_report_checks));
  const decided = new Map((options.decisions ?? []).map((d) => [d.finding_key, d]));
  const myCovenants = covenants.filter((c) => !c.workspace_id || c.workspace_id === workspace.id);

  if (options.policy) {
    const outcomes = evaluatePolicy(options.policy, workspace, statements, allFindings, { notes_read: notes?.read ?? null, auditor_read: !!checksRow, covenants_on_file: myCovenants.length > 0 }, today);
    const breaches = outcomes.filter((o) => o.status === "breach");
    const untested = outcomes.filter((o) => o.status === "not_tested");
    sections.push({
      heading: `Policy breaches: ${options.policy.name}`,
      blocks: [
        { kind: "paragraph", text: `${breaches.length} of ${outcomes.length} rule${outcomes.length === 1 ? "" : "s"} breached, ${untested.length} could not be tested, ${outcomes.length - breaches.length - untested.length} met. The rules are the lender's own, as loaded; Sentinel only reads the filing against them.` },
        {
          kind: "table",
          table: {
            head: ["Rule", "Result", "Why", "PDF page"],
            rows: [...breaches, ...untested, ...outcomes.filter((o) => o.status === "met")].map((o) => [o.rule.label, o.status === "breach" ? "BREACH" : o.status === "met" ? "Met" : "Not tested", o.why, o.page != null ? String(o.page) : "-"]),
            numeric: false,
          },
        },
        { kind: "paragraph", text: "\"Not tested\" means Sentinel could not read that area, which is not the same as met.", italic: true },
      ],
    });
  }

  // The same one-line verdict the PDF credit pack and the committee deck open with (creditRead.ts), so the three files cannot disagree.
  const verdict = buildCreditRead(workspace, statements, covenants, today).verdict;
  const start: NoteBlock[] = [{ kind: "paragraph", text: verdict.headline, tone: verdict.tone }, { kind: "paragraph", text: brief.headline }, { kind: "paragraph", text: concernLine(concernPoints(allFindings)), italic: true }];
  if (brief.items.length > 0) {
    start.push({
      kind: "table",
      table: {
        head: ["#", "Finding", "Category", "Severity", "Where", "PDF page"],
        rows: brief.items.map((i) => [String(i.rank), i.title, i.category, i.severity === "high" ? "High" : "Medium", SOURCE_LABEL[i.source], i.page != null ? String(i.page) : "-"]),
        numeric: false,
      },
    });
    if (brief.more > 0) start.push({ kind: "paragraph", text: `${brief.more} more finding${brief.more === 1 ? "" : "s"} at medium or high are on the Sentinel project page but are not listed here.`, italic: true });
  }
  sections.push({ heading: "Where to start", blocks: start });

  const counts = FINDING_CATEGORIES.map((c) => [c, allFindings.filter((f) => f.category === c && f.severity === "high").length, allFindings.filter((f) => f.category === c && f.severity === "medium").length] as const);
  sections.push({
    heading: "Findings by category",
    blocks: [
      { kind: "table", table: { head: ["Category", "High", "Medium"], rows: counts.map(([c, h, m]) => [c, String(h), String(m)]), numeric: true } },
      { kind: "paragraph", text: "Counts cover every finding at medium or high, not only those listed above. A zero is a finding count, not a clean result; see \"What was not read\".", italic: true },
    ],
  });

  if (brief.items.length > 0) {
    sections.push({
      heading: "Each finding, in the filing's own words",
      blocks: brief.items.flatMap((i): NoteBlock[] => {
        const rc = rupeeContext(i, latest, workspace);
        return [
          { kind: "paragraph", text: `${i.rank}. ${i.title}${i.page != null ? ` (PDF page ${i.page})` : ""}` },
          { kind: "bullets", items: [`As printed: ${i.detail}`, ...(rc ? [rupeeLine(rc)] : []), ...(decided.get(decisionKey(i)) ? [`Analyst decision: ${decisionLine(decided.get(decisionKey(i))!)}`] : []), `Why it ranks here: ${i.reasons.join("; ")} (${i.points} point${i.points === 1 ? "" : "s"}).`] },
        ];
      }),
    });
  }

  if (myCovenants.length > 0) {
    const results = evaluateAll(myCovenants.map((c) => ({ ...c, workspace_id: workspace.id })), statements, [workspace], today);
    sections.push({
      heading: "Covenant headroom",
      blocks: [
        { kind: "table", table: { ...covenantTable(results), numeric: false } },
        { kind: "paragraph", text: "Computed by Sentinel from the filed annual statement with the limits the analyst entered. A facility agreement may define the ratio differently; check its own definition.", italic: true },
      ],
    });
  }

  // A dismissal counts only once a second person agreed (findingDecisions.ts); one that waits for a checker, or was sent back, is listed as proposed.
  const dismissed = allFindings.filter((f) => isDismissed(decided.get(decisionKey(f))));
  const proposed = allFindings.filter((f) => isProposedDismissal(decided.get(decisionKey(f))));
  if (dismissed.length > 0) {
    sections.push({
      heading: "Dismissed by the analyst",
      blocks: [
        { kind: "paragraph", text: "These findings were raised by Sentinel's readers and dismissed by the analyst, with the reason given, and a second person agreed where the decision was made after dismissals needed one. They still count in the points, the category counts and the policy check above; a dismissal records a judgement, it does not remove the finding." },
        { kind: "table", table: { head: ["Finding", "PDF page", "Reason", "Date", "Checker"], rows: dismissed.map((f) => { const d = decided.get(decisionKey(f))!; return [f.title, f.page != null ? String(f.page) : "-", d.reason ?? "", d.decided_at.slice(0, 10), d.checked_at ? `agreed ${d.checked_at.slice(0, 10)}${d.checker_note ? `: ${d.checker_note}` : ""}` : "before checks were needed"]; }), numeric: false } },
      ],
    });
  }
  if (proposed.length > 0) {
    sections.push({
      heading: "Dismissals waiting for a checker",
      blocks: [
        { kind: "paragraph", text: "The analyst proposed to dismiss these findings, but no second person has agreed, so they stand as findings." },
        { kind: "table", table: { head: ["Finding", "PDF page", "Reason given", "Status"], rows: proposed.map((f) => { const d = decided.get(decisionKey(f))!; return [f.title, f.page != null ? String(f.page) : "-", d.reason ?? "", d.review_status === "sent_back" ? `sent back${d.checker_note ? `: ${d.checker_note}` : ""}` : "waiting for a checker"]; }), numeric: false } },
      ],
    });
  }

  const gap = buildBasisGap(workspace, statements);
  if (gap?.status === "both") {
    const f = (v: number | null) => (v == null ? "-" : v.toLocaleString("en-IN", { maximumFractionDigits: 1 }));
    sections.push({
      heading: `Standalone against consolidated, ${gap.period_label}`,
      blocks: [
        { kind: "table", table: { head: ["Line (crore)", "Standalone", "Consolidated"], rows: gap.rows.map((r) => [r.line, f(r.standalone), f(r.consolidated)]), numeric: true } },
        gap.items.length > 0 ? { kind: "bullets", items: gap.items.map((i) => i.text) } : { kind: "paragraph", text: "Nothing stands out on the thresholds used (starting assumptions)." },
      ],
    });
  }

  if (options.charges && options.charges.length > 0) {
    const cc = checkCharges(options.charges, workspace, statements);
    if (cc) {
      const f = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
      sections.push({
        heading: "Charges loaded from MCA",
        blocks: [
          { kind: "paragraph", text: `${cc.open} open and ${cc.closed} satisfied charge${cc.open + cc.closed === 1 ? "" : "s"} on the list you loaded; open charges cover up to ${f(cc.open_total_crore)} crore (a ceiling on the security, not the amount drawn)${cc.debt_crore != null ? `; the ${cc.period_label} statement shows ${f(cc.debt_crore)} crore of debt` : ""}.` },
          ...(cc.holders.length > 0 ? [{ kind: "table" as const, table: { head: ["Charge holder (open)", "Crore, up to"], rows: cc.holders.slice(0, 15).map((h) => [h.holder, f(h.amount_crore)]), numeric: true } }] : []),
          cc.items.length > 0 ? { kind: "bullets", items: cc.items.map((i) => i.text) } : { kind: "paragraph", text: "Nothing stands out against the balance-sheet date or the debt on the statement." },
          { kind: "paragraph", text: "The list is as loaded by the analyst; Sentinel has not checked it against the registry.", italic: true },
        ],
      });
    }
  }

  const notRead = [...brief.not_read, ...(gap?.status === "one_basis" ? [gap.reason] : [])];
  sections.push({
    heading: "What was not read",
    blocks: notRead.length > 0
      ? [{ kind: "paragraph", text: "Absence of a finding is not a clean result for any of these." }, { kind: "bullets", items: notRead }]
      : [{ kind: "paragraph", text: "Every note and check Sentinel is set up to read was recognised in the latest report." }],
  });

  sections.push({
    heading: "Analyst conclusion",
    blocks: [
      { kind: "paragraph", text: "To be written by the analyst. Sentinel gives no rating, view or recommendation.", italic: true },
      { kind: "bullets", items: ["Conclusion on each finding above (explained, accepted, or taken up with management):", "Questions for management:", "Management's response, and its date:"] },
    ],
  });

  sections.push({
    heading: "Sign-off",
    blocks: [
      { kind: "table", table: { head: ["Role", "Name", "Date", "Signature"], rows: [["Prepared by (maker)", "", "", ""], ["Checked by (checker)", "", "", ""], ["Approved by", "", "", ""]], numeric: false } },
      { kind: "paragraph", text: "Sentinel does not record who signs. This is a block to complete on the printed or saved memo; it is not a workflow with roles.", italic: true },
    ],
  });

  sections.push({
    heading: "Basis and limits",
    blocks: [
      { kind: "paragraph", text: BRIEF_CAVEAT },
      { kind: "bullets", items: [
        "Page numbers are PDF page numbers; the number printed on the page itself can differ.",
        "Findings come from fixed rules reading the filed document, not from a model. The thresholds the rules use are starting assumptions, not calibrated values.",
        "Precision and recall of these rules have not been measured by anyone outside this project.",
      ] },
    ],
  });

  const readers = notes ? NOTE_KINDS.map((k) => `${k}: ${notes.read[k]} read`).join(", ") : "no notes read";
  sections.push({
    heading: "How this memo was made",
    blocks: [
      {
        kind: "bullets",
        items: [
          `Source: the ${latest ? latest.period_label : "latest"} annual statement on file${latest?.source_file ? ` (file: ${latest.source_file})` : ""}, ${mine.length} annual period${mine.length === 1 ? "" : "s"} on file for this company.`,
          `Notes read from ${notesRow ? notesRow.period_label : "no report"}; counts per reader: ${readers}.`,
          `Auditor's report checks read from ${checksRow ? checksRow.period_label : "no report"}.`,
          options.changes_logged != null ? `Figures edited after import: ${options.changes_logged} change${options.changes_logged === 1 ? "" : "s"} recorded in the statement change log.` : "The statement change log was not available when this memo was made.",
          `Charges: ${options.charges && options.charges.length > 0 ? `${options.charges.length} loaded from a list the analyst downloaded` : "none loaded (the MCA charge register was not consulted)"}.`,
          `Decisions: ${(options.decisions ?? []).length} recorded by the analyst (${dismissed.length} dismissed, ${proposed.length} waiting for a checker).`,
          `Covenants: ${myCovenants.length} on file. Policy: ${options.policy ? `${options.policy.name} (${options.policy.rules.length} rule${options.policy.rules.length === 1 ? "" : "s"})` : "none loaded"}.`,
          "Rules, not a model, produced the findings. A model was not used to write or rank anything in this memo.",
          `Prepared ${today}.`,
        ],
      },
    ],
  });

  return {
    title: `${workspace.company_name}: forensic memo${brief.period_label ? `, ${brief.period_label}` : ""}`,
    subtitle: `Prepared ${today} from the annual-report findings on file in Sentinel`,
    banner: MEMO_BANNER,
    description: "Draft forensic memo generated from annual-report findings on file",
    sections,
  };
}
