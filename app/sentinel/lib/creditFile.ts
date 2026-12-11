// Sentinel - where an analyst is on one company's credit file. Five steps in the order the work is done; each one's state is read from what is on file, never
// from a tick box, so it cannot say "done" for work that was not done.

import { parseChecks } from "./autofill/annualChecks";
import { parseNotes } from "./autofill/notes";
import type { FinancialStatement } from "./types";

export type StepState = "done" | "todo" | "partial";
export type CreditFileStep = { id: "figures" | "report" | "findings" | "covenants" | "memo"; label: string; state: StepState; detail: string; href: string };

export type CreditFileInput = {
  workspaceId: string;
  statements: FinancialStatement[];
  /** The findings on "Read first" and how many of them the analyst has kept or dismissed. */
  findings: { listed: number; decided: number };
  covenants: number;
};

export function creditFileSteps(i: CreditFileInput): CreditFileStep[] {
  const annual = i.statements.filter((s) => s.period_type === "FY");
  const withNotes = annual.filter((s) => parseNotes(s.annual_report_notes)).length;
  const withChecks = annual.filter((s) => parseChecks(s.annual_report_checks)).length;
  const base = `/sentinel/projects/${i.workspaceId}`;
  const reportDone = withNotes > 0 && withChecks > 0;
  const f = i.findings;
  return [
    { id: "figures", label: "Figures imported", state: annual.length > 0 ? "done" : "todo", detail: annual.length > 0 ? `${annual.length} annual period${annual.length === 1 ? "" : "s"} on file.` : "No annual statement yet.", href: `${base}/import` },
    { id: "report", label: "Annual report read", state: reportDone ? "done" : withNotes > 0 || withChecks > 0 ? "partial" : "todo", detail: reportDone ? "Notes and auditor's report both read." : withNotes > 0 || withChecks > 0 ? `Only the ${withNotes > 0 ? "notes" : "auditor's report"} were read.` : "Neither the notes nor the auditor's report has been read.", href: `${base}/import` },
    { id: "findings", label: "Findings decided", state: f.listed === 0 ? (reportDone ? "done" : "todo") : f.decided >= f.listed ? "done" : f.decided > 0 ? "partial" : "todo", detail: f.listed === 0 ? (reportDone ? "Nothing at medium or high to decide." : "Nothing to decide until the report is read.") : `${f.decided} of ${f.listed} listed finding${f.listed === 1 ? "" : "s"} kept or dismissed.`, href: `${base}#reading-brief` },
    { id: "covenants", label: "Covenants entered", state: i.covenants > 0 ? "done" : "todo", detail: i.covenants > 0 ? `${i.covenants} covenant${i.covenants === 1 ? "" : "s"} tracked.` : "None entered; optional if the lender has none.", href: "/sentinel/covenants" },
    { id: "memo", label: "Memo downloaded", state: "todo", detail: "Export the forensic memo, with a policy or charge list if you have them.", href: `/sentinel/export?workspace=${i.workspaceId}` },
  ];
}
