// Sentinel - the forensic memo: the reading brief for one company's latest annual report as a Word document an analyst edits and attaches to a credit file.
// It is the same content the project page shows under "Read first" (readingBrief.ts), in one order, each finding with its PDF page and the words as printed,
// plus what was NOT read, and a blank place for the analyst's own conclusion. It adds no figure, rating or recommendation of its own: nothing here is a model's
// say-so, and the points only order the reading. It is a DRAFT, and says so.
//
// This file builds the plain document model (earningsNote.ts's blocks); earningsNoteDocx.ts renders it to Word.

import type { CovenantRow } from "./covenants";
import type { EarningsNote, NoteBlock, NoteSection } from "./earningsNote";
import { BRIEF_CAVEAT, buildReadingBrief } from "./readingBrief";
import type { FinancialStatement, Workspace } from "./types";

export const MEMO_BANNER = "DRAFT for analyst review. Built from the findings Sentinel's readers produced; open each page in the filing and check it before it goes into a credit file.";
const MEMO_MAX_ITEMS = 40;
const SOURCE_LABEL = { notes: "Notes to the accounts", auditor: "Auditor's report", covenant: "Covenant" } as const;

/** The memo, or null when the company has no annual statement on file (there is no report to write about). */
export function buildForensicMemo(workspace: Workspace, statements: FinancialStatement[], covenants: CovenantRow[], today: string): EarningsNote | null {
  const brief = buildReadingBrief(workspace, statements, covenants, today, MEMO_MAX_ITEMS);
  if (!brief) return null;
  const sections: NoteSection[] = [];

  const start: NoteBlock[] = [{ kind: "paragraph", text: brief.headline }];
  if (brief.items.length > 0) {
    start.push({
      kind: "table",
      table: {
        head: ["#", "Finding", "Severity", "Where", "PDF page"],
        rows: brief.items.map((i) => [String(i.rank), i.title, i.severity === "high" ? "High" : "Medium", SOURCE_LABEL[i.source], i.page != null ? String(i.page) : "-"]),
        numeric: false,
      },
    });
    if (brief.more > 0) start.push({ kind: "paragraph", text: `${brief.more} more finding${brief.more === 1 ? "" : "s"} at medium or high are on the Sentinel project page but are not listed here.`, italic: true });
  }
  sections.push({ heading: "Where to start", blocks: start });

  if (brief.items.length > 0) {
    sections.push({
      heading: "Each finding, in the filing's own words",
      blocks: brief.items.flatMap((i): NoteBlock[] => [
        { kind: "paragraph", text: `${i.rank}. ${i.title}${i.page != null ? ` (PDF page ${i.page})` : ""}` },
        { kind: "bullets", items: [`As printed: ${i.detail}`, `Why it ranks here: ${i.reasons.join("; ")} (${i.points} point${i.points === 1 ? "" : "s"}).`] },
      ]),
    });
  }

  sections.push({
    heading: "What was not read",
    blocks: brief.not_read.length > 0
      ? [{ kind: "paragraph", text: "Absence of a finding is not a clean result for any of these." }, { kind: "bullets", items: brief.not_read }]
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

  return {
    title: `${workspace.company_name}: forensic memo${brief.period_label ? `, ${brief.period_label}` : ""}`,
    subtitle: `Prepared ${today} from the annual-report findings on file in Sentinel`,
    banner: MEMO_BANNER,
    description: "Draft forensic memo generated from annual-report findings on file",
    sections,
  };
}
