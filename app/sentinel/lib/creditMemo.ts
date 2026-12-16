// Sentinel - the credit appraisal note (CAM): the proposal write-up a credit officer sends to the sanctioning authority, as a Word draft.
//
// Every bank has its own template, but the questions each section answers are the same: what is asked for, who the borrower is, what the
// checks and the account conduct show, what the financials say, how much working capital the business needs, what drawing power and
// security cover it, what the risks are, and the recommendation. This note keeps that broad order and fills only what Sentinel holds:
// the filed annual statements, the facility terms, stock and bank statements, covenants, alerts and annual-report findings. Everything
// else (promoters, KYC, bureau, site visit, rate, rating, the recommendation) is left as a labelled blank for the officer.
//
// It adds no rating, score or recommendation of its own. Every figure is one of the following: a filed line, a ratio of filed lines
// (excel/cma-export.ts cmaFigures, the same arithmetic as the CMA workbook), or a figure the Performance tabs show for the same documents.
// It is a DRAFT, and says so. This file builds the plain document model (earningsNote.ts); earningsNoteDocx.ts renders it to Word.

import type { Alert } from "./alerts";
import { buildCreditRead } from "./creditRead";
import { evaluateAll, type CovenantResult, type CovenantRow } from "./covenants";
import { cmaFigures, CMA_FIELDS } from "./excel/cma-export";
import type { EarningsNote, NoteBlock, NoteSection } from "./earningsNote";
import { KIND_LABEL, termsOn, type FacilityRow } from "./facilities";
import { checkCharges, type Charge } from "./mcaCharges";
import { concernLine, concernPoints, covenantTable } from "./memoParts";
import type { DocSet } from "./performance/docSet";
import { findingsFor } from "./portfolio";
import { buildReadingBrief } from "./readingBrief";
import { reviewLines, stockAge } from "./reviewAlerts";
import type { FinancialStatement, Workspace } from "./types";

export const CAM_BANNER = "DRAFT for the credit officer. Sentinel filled what it holds; every blank is for the officer, and every figure should be checked against its source before the note goes to the sanctioning authority.";
const BLANK = "To be filled by the officer.";
const NOT_CHECKED = "Not checked by Sentinel";
const YEARS = 3;
const ALERT_ROWS = 15;
const RISK_FINDINGS = 8;

export type CamAlert = Pick<Alert, "title" | "severity" | "status" | "raised_at" | "due_at" | "source">;

export type CreditMemoInput = {
  workspace: Workspace;
  /** Every statement the caller can see (the findings and the covenant tests read the company's own). */
  statements: FinancialStatement[];
  covenants: CovenantRow[];
  /** The caller's own facility terms for the company, amounts in rupees. */
  facilities: FacilityRow[];
  /** The stock and bank statement views, built as the Performance tabs build them (docSet.ts); null when none are on file. */
  docs: Pick<DocSet, "stock" | "bank">;
  /** The caller's own alerts on this company; null when the alert desk is not set up. */
  alerts: CamAlert[] | null;
  /** Charges the officer loaded from a list downloaded from MCA (mcaCharges.parseChargeCsv); null when none. */
  charges: Charge[] | null;
  /** YYYY-MM-DD. */
  today: string;
  /** Amounts in the file: a company figure (its reporting unit) and a rupee figure (facilities, stock and bank statements) in one unit. */
  unit: { label: string; fromCompany: (v: number) => number; fromRupees: (v: number) => number };
};

const fmt = (v: number | null | undefined, dp = 2) => (v == null || !Number.isFinite(v) ? "-" : v.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp }));
const pct = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "-" : `${(v * 100).toFixed(1)}%`);
const times = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "-" : `${v.toFixed(2)}x`);
const days = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "-" : `${Math.round(v)} days`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const blanks = (items: string[]): NoteBlock => ({ kind: "bullets", items: items.map((i) => `${i}: `) });

/** A statement's CMA lines in the note's unit; a missing line stays null. */
function valuesOf(s: FinancialStatement, toUnit: (v: number) => number): Record<string, number | null> {
  return Object.fromEntries(
    CMA_FIELDS.map((k) => {
      const raw = (s as unknown as Record<string, unknown>)[k];
      const num = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
      return [k, Number.isFinite(num) ? toUnit(num) : null];
    })
  );
}

/** The year-end month's outstanding on the borrower's stock statement, in rupees, when there is one; it stands in for the year's bank borrowings. */
function yearEndOutstanding(stmt: FinancialStatement, docs: CreditMemoInput["docs"]): { value: number; label: string } | null {
  const row = docs.stock?.rows.find((r) => r.month === stmt.period_end_date.slice(0, 7) && r.outstanding != null);
  return row ? { value: row.outstanding!, label: row.label } : null;
}

export function buildCreditMemo(input: CreditMemoInput): EarningsNote | null {
  const { workspace, statements, covenants, facilities, docs, alerts, charges, today, unit } = input;
  const own = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY").sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  if (own.length === 0) return null;
  const latest = own[own.length - 1];
  const shown = own.slice(-YEARS);
  const u = unit.label;
  const sections: NoteSection[] = [];

  const inForce = termsOn(today, facilities);
  const wc = inForce.filter((f) => f.kind === "working_capital");
  const wcLimit = wc.reduce((a, f) => a + f.sanctioned_limit, 0);
  const stockRows = docs.stock?.rows ?? [];
  const lastStock = [...stockRows].reverse().find((r) => r.outstanding != null || r.stock_total != null) ?? null;
  const conduct = docs.bank?.conduct ?? null;
  const myCovenants = covenants.filter((c) => !c.workspace_id || c.workspace_id === workspace.id);
  const covenantResults: CovenantResult[] = myCovenants.length ? evaluateAll(myCovenants.map((c) => ({ ...c, workspace_id: workspace.id })), statements, [workspace], today) : [];
  const { findings } = findingsFor(workspace, statements, covenants, today);
  const brief = buildReadingBrief(workspace, statements, covenants, today, 10);
  const verdict = buildCreditRead(workspace, statements, covenants, today).verdict;
  const age = stockAge(docs.stock ?? null, today);
  const reviews = reviewLines(facilities.map((f) => ({ ...f, workspace_id: workspace.id })), today);
  const openAlerts = (alerts ?? []).filter((a) => a.status === "open" || a.status === "proposed" || a.status === "escalated");

  // 1. Proposal summary.
  const facilityRows = inForce.map((f) => [
    f.name,
    f.lender ?? "-",
    KIND_LABEL[f.kind],
    fmt(unit.fromRupees(f.sanctioned_limit)),
    "",
    f.review_due_date ?? "-",
  ]);
  sections.push({
    heading: "Proposal summary",
    blocks: [
      { kind: "paragraph", text: verdict.headline, tone: verdict.tone },
      {
        kind: "table",
        table: {
          head: ["Item", "Detail"],
          rows: [
            ["Borrower", workspace.company_name],
            ["Sector", [workspace.sector, workspace.industry].filter(Boolean).join(", ") || "-"],
            ["Latest annual statement", `${latest.period_label} (${latest.basis}), ${plural(own.length, "year")} on file`],
            ["Constitution", ""],
            ["Banking relationship since", ""],
            ["Purpose of the proposal", ""],
            ["Internal rating", ""],
            ["Sanctioning authority", ""],
          ],
          numeric: false,
        },
      },
      facilityRows.length > 0
        ? { kind: "table", table: { head: ["Facility", "Lender", "Type", `Existing limit (${u})`, `Proposed (${u})`, "Review due"], rows: facilityRows, numeric: false } }
        : { kind: "paragraph", text: "No facility terms are entered in Sentinel for this company. Enter them on the Facilities panel, or fill the existing and proposed limits here by hand.", italic: true },
      { kind: "paragraph", text: "The proposed column is the officer's. Sentinel does not suggest a limit.", italic: true },
    ],
  });

  // 2. Borrower and promoter profile: Sentinel holds none of it.
  sections.push({
    heading: "Borrower and promoter profile",
    blocks: [
      { kind: "paragraph", text: "Sentinel holds no promoter, shareholding or group data. These are for the officer.", italic: true },
      blanks(["Promoters and their background", "Shareholding and group concerns", "Management depth and succession", "Guarantors and their net worth"]),
    ],
  });

  // 3. Due diligence and account conduct.
  const ddBlocks: NoteBlock[] = [
    {
      kind: "table",
      table: {
        head: ["Check", "Done by Sentinel", "Result and date"],
        rows: [
          ["KYC of the borrower and guarantors", NOT_CHECKED, ""],
          ["Credit bureau reports (company and promoters)", NOT_CHECKED, ""],
          ["Defaulter and caution lists", NOT_CHECKED, ""],
          ["Site or unit visit", NOT_CHECKED, ""],
          ["Annual report read (notes and auditor's report)", brief?.period_label ? `Yes, ${brief.period_label}` : "No report read", ""],
          ["Stock statements", age ? `Yes, latest ${age.label}` : "None on file", ""],
          ["Bank statements, daily balances", conduct ? `Yes, ${plural(conduct.accounts.length, "account")}` : "None on file", ""],
        ],
        numeric: false,
      },
    },
  ];
  if (age) ddBlocks.push({ kind: "paragraph", text: `The latest stock statement is as at ${age.as_at} (${age.label}), ${age.days} days before ${today}${age.band === "current" ? "." : age.band === "late" ? ", so the next one is late." : ". For a large borrower, RBI IRACP Directions 2025 para 15(4) deems outstanding based on drawing power from a statement older than three months irregular."}` });
  if (conduct && conduct.months.length > 0) {
    const recent = conduct.months.slice(-6);
    const last = conduct.months[conduct.months.length - 1];
    const year = conduct.months.slice(-12);
    const longest = Math.max(0, ...year.map((m) => m.longest_over));
    ddBlocks.push({ kind: "paragraph", text: `Account conduct: ${last.status ?? "not known"} at the end of ${last.label}. The longest run above the lower of the limit and drawing power in the last ${plural(year.length, "month")} on file is ${plural(longest, "day")}.` });
    ddBlocks.push({
      kind: "table",
      table: {
        head: ["Month", `Peak drawn (${u})`, `Limit or drawing power, lower (${u})`, "Days above it", "Status"],
        rows: recent.map((m) => [m.label, fmt(m.peak_drawn == null ? null : unit.fromRupees(m.peak_drawn)), fmt(m.line_at_end == null ? null : unit.fromRupees(m.line_at_end)), String(m.days_over), m.status ?? "-"]),
        numeric: true,
      },
    });
    ddBlocks.push({ kind: "paragraph", text: "Status as RBI Resolution of Stressed Assets Directions 2025 para 15 (SMA-1 above 30 days, SMA-2 above 60) and IRACP Directions 2025 para 5(7) (out of order at 90 days), read from the bank statements on file. Days the statements do not cover break a run.", italic: true });
  } else {
    ddBlocks.push({ kind: "paragraph", text: "No bank statements with daily balances are on file, so account conduct was not checked. Read it from the bank's own system.", italic: true });
  }
  sections.push({ heading: "Due diligence and account conduct", blocks: ddBlocks });

  // 4. Business and industry.
  sections.push({
    heading: "Business and industry",
    blocks: [blanks(["Products and services", "Main customers and suppliers, and concentration", "Capacity, licences and utilisation", "Industry outlook", "Order book (where relevant)"])],
  });

  // 5. Financial analysis.
  const figs = shown.map((s) => {
    const v = valuesOf(s, unit.fromCompany);
    const bank = yearEndOutstanding(s, docs);
    return { s, v, f: cmaFigures(v, bank ? unit.fromRupees(bank.value) : 0) };
  });
  const line = (label: string, get: (x: (typeof figs)[number]) => string) => [label, ...figs.map(get)];
  const finRows = [
    line(`Revenue from operations (${u})`, (x) => fmt(x.v.revenue_from_operations)),
    line(`EBITDA (${u})`, (x) => fmt(x.v.ebitda)),
    line("EBITDA margin", (x) => pct(x.f.ebitdaMargin)),
    line(`Profit after tax (${u})`, (x) => fmt(x.v.profit_after_tax)),
    line(`Net worth, total equity (${u})`, (x) => fmt(x.v.total_equity)),
    line(`Total debt (${u})`, (x) => fmt(x.v.total_debt)),
    line("Total outside liabilities / net worth", (x) => times(x.f.tolTnw)),
    line("Debt / equity", (x) => times(x.f.debtEquity)),
    line("Current ratio", (x) => times(x.f.currentRatio)),
    line("Interest cover (EBITDA / finance costs)", (x) => times(x.f.interestCover)),
    line(`Net working capital (${u})`, (x) => fmt(x.f.netWorkingCapital)),
    line("Inventory holding", (x) => days(x.f.inventoryDays)),
    line("Receivables collection", (x) => days(x.f.receivableDays)),
    line("Payables", (x) => days(x.f.payableDays)),
    line(`Cash from operations (${u})`, (x) => fmt(x.v.cash_from_operations)),
  ];
  const movement: string[] = [];
  if (figs.length >= 2) {
    const [a, b] = [figs[figs.length - 2], figs[figs.length - 1]];
    const rev = [a.v.revenue_from_operations, b.v.revenue_from_operations];
    if (rev[0] != null && rev[1] != null && rev[0] !== 0) movement.push(`Revenue ${rev[1] >= rev[0] ? "rose" : "fell"} ${pct(Math.abs(rev[1] / rev[0] - 1))} from ${a.s.period_label} to ${b.s.period_label}.`);
    if (a.f.ebitdaMargin != null && b.f.ebitdaMargin != null) movement.push(`EBITDA margin moved from ${pct(a.f.ebitdaMargin)} to ${pct(b.f.ebitdaMargin)}.`);
    if (a.f.currentRatio != null && b.f.currentRatio != null) movement.push(`Current ratio moved from ${times(a.f.currentRatio)} to ${times(b.f.currentRatio)}.`);
    if (a.f.tolTnw != null && b.f.tolTnw != null) movement.push(`Outside liabilities to net worth moved from ${times(a.f.tolTnw)} to ${times(b.f.tolTnw)}.`);
  }
  sections.push({
    heading: "Financial analysis",
    blocks: [
      { kind: "table", table: { head: ["Line", ...figs.map((x) => x.s.period_label)], rows: finRows, numeric: true } },
      ...(movement.length ? [{ kind: "bullets" as const, items: movement }] : []),
      { kind: "paragraph", text: "From the filed annual statements. Net worth is total equity as filed; intangibles and revaluation reserves are not deducted, so this is not tangible net worth. Holding periods are on cost of goods sold where filed, else on revenue. The estimate and projected years are on the CMA workbook's Projections sheet.", italic: true },
      { kind: "paragraph", text: "Officer's comment on turnover, margins, leverage, liquidity and cash flow:" },
    ],
  });

  // 6. Assessment of working capital limits, on the latest filed year.
  const last = figs[figs.length - 1];
  const bankAt = yearEndOutstanding(last.s, docs);
  const turnover = last.v.revenue_from_operations;
  const mpbf = last.f.mpbfMethod2;
  const wcLimitUnit = wc.length ? unit.fromRupees(wcLimit) : null;
  const tRows: string[][] = turnover != null
    ? [
        [`Turnover, ${last.s.period_label} (filed)`, fmt(turnover)],
        ["Working capital requirement, 25% of turnover", fmt(0.25 * turnover)],
        ["Borrower's margin, 5% of turnover", fmt(0.05 * turnover)],
        ["Bank finance, 20% of turnover", fmt(0.2 * turnover)],
        ["Accepted projected turnover (officer)", ""],
        ["Bank finance, 20% of the projected turnover", ""],
      ]
    : [];
  const mRows: string[][] = [
    [`Current assets, ${last.s.period_label}`, fmt(last.v.current_assets)],
    ["Less: current liabilities other than bank borrowings", fmt(last.f.ocl)],
    ["Working capital gap", fmt(last.f.workingCapitalGap)],
    ["Less: borrower's margin, 25% of current assets", fmt(last.f.minNwcMethod2)],
    ["Maximum permissible bank finance (second method)", fmt(mpbf)],
  ];
  const compare: string[] = [];
  if (wcLimitUnit != null && mpbf != null && mpbf > 0) compare.push(`Working capital limits in force total ${fmt(wcLimitUnit)} ${u}, ${pct(wcLimitUnit / mpbf)} of the second-method figure.`);
  if (wcLimitUnit != null && turnover != null && turnover > 0) compare.push(`They are ${pct(wcLimitUnit / turnover)} of ${last.s.period_label} turnover.`);
  if (mpbf != null && mpbf <= 0) compare.push("The second method gives no bank finance on these figures: current liabilities other than bank borrowings already fund more than 75% of current assets.");
  sections.push({
    heading: "Assessment of working capital limits",
    blocks: [
      { kind: "paragraph", text: `Both methods on the ${last.s.period_label} filed figures, in ${u}. The bank's own loan policy decides which method applies to this borrower and at what thresholds; cash budgeting is used for seasonal and contract businesses and is not worked here.` },
      ...(tRows.length ? [{ kind: "paragraph" as const, text: "Turnover method" }, { kind: "table" as const, table: { head: ["Line", u], rows: tRows, numeric: true } }] : [{ kind: "paragraph" as const, text: "Turnover method: no revenue is filed for the latest year.", italic: true }]),
      { kind: "paragraph", text: "Second method of lending (MPBF)" },
      { kind: "table", table: { head: ["Line", u], rows: mRows, numeric: true } },
      {
        kind: "paragraph",
        text: bankAt
          ? `Bank borrowings are taken as the outstanding on the borrower's stock statement for ${bankAt.label}, ${fmt(unit.fromRupees(bankAt.value))} ${u}. Replace it with the bank's figure if it differs.`
          : "No stock statement is on file for the year-end month, so bank borrowings are taken as nil and every current liability counts as other than bank finance. The gap and MPBF are understated by the bank borrowings in current liabilities; use the CMA workbook's Form V for the corrected figure.",
        italic: true,
      },
      ...(compare.length ? [{ kind: "bullets" as const, items: compare }] : []),
      { kind: "paragraph", text: "The turnover method follows RBI's MSME FAQ (question 7, updated 29 July 2025): working capital limits for MSEs up to Rs 5 crore at a minimum of 20% of estimated turnover. The second method is 75% of current assets less current liabilities other than bank borrowings.", italic: true },
      blanks(["Assessed requirement accepted by the officer", "Limit requested", "Non-fund limits (LC, BG) and their assessment", "Term loans: project cost, means of finance and DSCR for each year of the tenure"]),
    ],
  });

  // 7. Drawing power.
  const dpBlocks: NoteBlock[] = [];
  if (lastStock) {
    const r = lastStock;
    const rows: string[][] = [
      ["Stock", fmt(r.stock_total == null ? null : unit.fromRupees(r.stock_total))],
      ["Creditors", fmt(r.creditors == null ? null : unit.fromRupees(r.creditors))],
      ["Receivables up to 90 days", fmt(r.receivables_upto_90 == null ? null : unit.fromRupees(r.receivables_upto_90))],
      ["Margin on stock", pct(r.margin_stock)],
      ["Margin on receivables", pct(r.margin_receivables)],
      ["Drawing power worked out by Sentinel", fmt(r.dp_worked == null ? null : unit.fromRupees(r.dp_worked))],
      ["Drawing power printed by the borrower", fmt(r.drawing_power == null ? null : unit.fromRupees(r.drawing_power))],
      ["Working capital limits in force", fmt(r.sanctioned_limit == null ? null : unit.fromRupees(r.sanctioned_limit))],
      ["Drawing power to use (lower of the two above)", fmt(r.dp_to_use == null ? null : unit.fromRupees(r.dp_to_use))],
      ["Outstanding", fmt(r.outstanding == null ? null : unit.fromRupees(r.outstanding))],
      ["Drawn beyond drawing power to use", fmt(r.over_dp_to_use == null ? null : unit.fromRupees(r.over_dp_to_use))],
    ];
    dpBlocks.push({ kind: "paragraph", text: `From the stock statement for ${r.label}, in ${u}.` });
    dpBlocks.push({ kind: "table", table: { head: ["Line", u], rows, numeric: true } });
    if (r.dp_note) dpBlocks.push({ kind: "paragraph", text: r.dp_note, italic: true });
    if (r.dp_gap != null && Math.abs(r.dp_gap) >= 0.05) dpBlocks.push({ kind: "paragraph", text: `The borrower's figure is ${pct(Math.abs(r.dp_gap))} ${r.dp_gap > 0 ? "above" : "below"} Sentinel's working.` });
  } else {
    dpBlocks.push({ kind: "paragraph", text: "No stock statement is on file, so drawing power was not worked out.", italic: true });
  }
  sections.push({ heading: "Drawing power", blocks: dpBlocks });

  // 8. Security and charges.
  const secBlocks: NoteBlock[] = [{ kind: "table", table: { head: ["Security", "Description", `Value (${u})`, "Valuation date"], rows: [["Primary", "", "", ""], ["Collateral", "", "", ""], ["Guarantees", "", "", ""]], numeric: false } }];
  const cc = charges && charges.length > 0 ? checkCharges(charges, workspace, statements) : null;
  if (cc) {
    secBlocks.push({ kind: "paragraph", text: `${cc.open} open and ${cc.closed} satisfied charge${cc.open + cc.closed === 1 ? "" : "s"} on the list loaded from MCA; open charges secure up to ${fmt(cc.open_total_crore, 1)} crore (a ceiling on the security, not the amount drawn).` });
    if (cc.holders.length > 0) secBlocks.push({ kind: "table", table: { head: ["Charge holder (open)", "Crore, up to"], rows: cc.holders.slice(0, 15).map((h) => [h.holder, fmt(h.amount_crore, 1)]), numeric: true } });
    if (cc.items.length > 0) secBlocks.push({ kind: "bullets", items: cc.items.map((i) => i.text) });
  } else {
    secBlocks.push({ kind: "paragraph", text: "No MCA charge list was loaded, so the charge register was not consulted.", italic: true });
  }
  sections.push({ heading: "Security and charges", blocks: secBlocks });

  // 9. Covenants.
  sections.push({
    heading: "Covenants",
    blocks: covenantResults.length
      ? [{ kind: "table", table: { ...covenantTable(covenantResults), numeric: false } }, { kind: "paragraph", text: "Tested by Sentinel on the filed annual statement with the limits entered. The facility agreement's own definition governs.", italic: true }]
      : [{ kind: "paragraph", text: "No covenants are entered in Sentinel for this company.", italic: true }],
  });

  // 10. Early warning signals.
  const ewBlocks: NoteBlock[] = [];
  if (alerts == null) ewBlocks.push({ kind: "paragraph", text: "The alert desk is not set up, so no alerts were read.", italic: true });
  else if (openAlerts.length === 0) ewBlocks.push({ kind: "paragraph", text: "No open alerts on this company." });
  else {
    ewBlocks.push({ kind: "paragraph", text: `${plural(openAlerts.length, "open alert")} on this company.` });
    ewBlocks.push({
      kind: "table",
      table: {
        head: ["Alert", "Severity", "Status", "Raised", "Due"],
        rows: openAlerts.slice(0, ALERT_ROWS).map((a) => [a.title, a.severity === "high" ? "High" : "Medium", a.status, a.raised_at.slice(0, 10), a.due_at.slice(0, 10)]),
        numeric: false,
      },
    });
    if (openAlerts.length > ALERT_ROWS) ewBlocks.push({ kind: "paragraph", text: `${openAlerts.length - ALERT_ROWS} more are on the Alerts page.`, italic: true });
  }
  if (brief && brief.items.length > 0) {
    ewBlocks.push({ kind: "paragraph", text: concernLine(concernPoints(findings)), italic: true });
    ewBlocks.push({ kind: "table", table: { head: ["Annual-report finding", "Severity", "PDF page"], rows: brief.items.map((i) => [i.title, i.severity === "high" ? "High" : "Medium", i.page != null ? String(i.page) : "-"]), numeric: false } });
    ewBlocks.push({ kind: "paragraph", text: "Each finding's printed words are in the forensic memo.", italic: true });
  }
  sections.push({ heading: "Early warning signals", blocks: ewBlocks });

  // 11. Risks and mitigants: risks Sentinel can see, each with its source; the mitigant is the officer's.
  const risks: string[][] = [];
  for (const f of findings.filter((x) => x.severity === "high" && x.source !== "covenant").slice(0, RISK_FINDINGS)) risks.push([f.title, `Annual report${f.page != null ? `, PDF page ${f.page}` : ""}`, ""]);
  if (conduct) {
    const lastMonth = conduct.months.at(-1);
    if (lastMonth?.status && lastMonth.status !== "Regular") risks.push([`Account ${lastMonth.status} at the end of ${lastMonth.label}`, "Bank statements", ""]);
  }
  for (const r of covenantResults.filter((x) => x.status === "breach" || x.status === "tight")) risks.push([`Covenant ${r.covenant.name} ${r.status === "breach" ? "breached" : "tight"}`, "Covenant test", ""]);
  if (age && age.band !== "current") risks.push([`Latest stock statement is ${age.days} days old`, "Stock statements", ""]);
  if (lastStock?.over_dp_to_use != null && lastStock.over_dp_to_use > 0) risks.push([`Drawn ${fmt(unit.fromRupees(lastStock.over_dp_to_use))} ${u} beyond drawing power in ${lastStock.label}`, "Stock statement", ""]);
  for (const r of reviews.filter((x) => x.state !== "soon")) risks.push([`Review of ${r.facility.name} ${r.state === "lapsed" ? "not done 180 days after the due date" : "overdue"} (due ${r.due})`, "Facility terms", ""]);
  if (last.f.mpbfMethod2 != null && wcLimitUnit != null && last.f.mpbfMethod2 > 0 && wcLimitUnit > last.f.mpbfMethod2) risks.push(["Working capital limits in force are above the second-method figure", "Assessment above", ""]);
  sections.push({
    heading: "Risks and mitigants",
    blocks: [
      risks.length > 0
        ? { kind: "table", table: { head: ["Risk", "Seen in", "Mitigant (officer)"], rows: risks, numeric: false } }
        : { kind: "paragraph", text: "Sentinel saw no high-severity finding, conduct, covenant, stock statement or review issue. That is not a clean result: see what was not read below." },
      blanks(["Other risks the officer sees", "Deviations from the loan policy, each with its justification and approving authority"]),
    ],
  });

  // 12. Terms, conditions and review.
  const termBullets = wc.filter((f) => f.review_due_date).map((f) => `${f.name}: review due ${f.review_due_date}.`);
  sections.push({
    heading: "Terms, conditions and review",
    blocks: [
      ...(termBullets.length ? [{ kind: "bullets" as const, items: termBullets }] : []),
      blanks(["Rate of interest and charges", "Pre-disbursement conditions", "Post-disbursement conditions", "Covenants to stipulate", "Next review date"]),
    ],
  });

  // 13. Recommendation: the officer's.
  sections.push({
    heading: "Recommendation",
    blocks: [
      { kind: "paragraph", text: `${BLANK} Sentinel gives no rating, view or recommendation.`, italic: true },
      blanks(["Recommended limits", "Conditions attached", "Recommended by"]),
    ],
  });

  sections.push({
    heading: "Sign-off",
    blocks: [
      { kind: "table", table: { head: ["Role", "Name", "Date", "Signature"], rows: [["Prepared by", "", "", ""], ["Recommended by", "", "", ""], ["Sanctioned by", "", "", ""]], numeric: false } },
      { kind: "paragraph", text: "Sentinel does not record who signs. Complete this block on the saved or printed note.", italic: true },
    ],
  });

  const notRead = [
    ...(brief?.not_read ?? ["No annual-report notes or auditor's report were read for this company."]),
    ...(docs.stock ? [] : ["No stock statements are on file."]),
    ...(conduct ? [] : ["No bank statements with daily balances are on file."]),
    ...(inForce.length ? [] : ["No facility terms are entered."]),
    ...(alerts == null ? ["The alert desk is not set up."] : []),
    ...(cc ? [] : ["No MCA charge list was loaded."]),
  ];
  sections.push({ heading: "What Sentinel did not read", blocks: [{ kind: "paragraph", text: "A blank or a zero here is not a clean result." }, { kind: "bullets", items: notRead }] });

  sections.push({
    heading: "How this note was made",
    blocks: [
      {
        kind: "bullets",
        items: [
          `Annual figures: ${shown.map((s) => s.period_label).join(", ")} as filed (${plural(own.length, "year")} on file), converted to ${u}.`,
          `Facilities: ${plural(inForce.length, "facility")} in force on ${today}, as entered by the officer.`,
          `Stock statements: ${stockRows.length ? `${plural(stockRows.length, "month")}, latest ${stockRows[stockRows.length - 1].label}` : "none"}. Bank statements: ${docs.bank ? `${plural(docs.bank.rows.length, "month")}` : "none"}.`,
          `Covenants: ${myCovenants.length}. Open alerts: ${alerts == null ? "not read" : openAlerts.length}. MCA charges: ${cc ? `${cc.open + cc.closed} loaded` : "none loaded"}.`,
          "Fixed arithmetic, not a model, produced every figure. The section order follows the broad structure Indian banks use; the bank's own template governs.",
          `Prepared ${today}.`,
        ],
      },
    ],
  });

  return {
    title: `${workspace.company_name}: credit appraisal note`,
    subtitle: `Draft prepared ${today} from the figures and documents on file in Sentinel`,
    banner: CAM_BANNER,
    description: "Draft credit appraisal note generated from the figures and documents on file",
    sections,
  };
}
