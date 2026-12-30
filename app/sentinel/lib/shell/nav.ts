// Sentinel shell - the navigation model, the command list and the setup checklist. Pure, so each has a test.

import { findPriorYear } from "../engine";
import { DISPLAY_UNITS, type DisplayUnit } from "../displayUnitCore";
import type { FinancialStatement, Workspace } from "../types";

/** The small line drawing beside a nav item (lib/shell/navIcons.tsx). */
export type NavIcon =
  | "overview" | "import" | "edit" | "statements" | "kpi" | "credit" | "retail" | "peers" | "investigations" | "covenants" | "reviews" | "export" | "settings"
  | "projects" | "digest" | "alerts" | "portfolio" | "calendar" | "executive" | "results" | "calibration" | "warninglist";
export type NavItem = { href: string; label: string; icon?: NavIcon; exact?: boolean; /** What the page is for, shown on hover and found by the command palette. */ hint?: string; /** Extra words that find it: the other ways people say it. */ keywords?: string };
export type NavGroup = { label: string | null; items: NavItem[] };

/** The side nav for one project, in the order an analyst works: bring the figures in, read them, decide what to do, export and share. Read-only companies
 * (the reference set) get the pages that only read. */
export function projectNav(projectId: string, canWrite: boolean, opts: { sector?: string | null } = {}): NavGroup[] {
  const w = `?workspace=${projectId}`;
  // Borrower performance reads the borrower's own GST returns, bank statements, stock statements and sales by buyer, which every borrower files, so it shows
  // for every company that is not a lender (a lender's own GST and stock files say nothing about whether it can repay). Store counts and sales per sq ft
  // stay a retailer's tab inside the page. With no sector known (the command list before the projects load) it stays, so it can still be found.
  const borrower = opts.sector !== "nbfc";
  const groups: NavGroup[] = [
    { label: null, items: [{ href: `/sentinel/projects/${projectId}`, label: "Overview", icon: "overview" as const, exact: true, hint: "What to read first, early warnings, what changed" }] },
    ...(canWrite
      ? [
          {
            label: "Bring in data",
            items: [
              { href: `/sentinel/projects/${projectId}/import`, label: "Import files", icon: "import" as const, hint: "Annual report PDF, Excel, trial balance, BSE fetch, scanned PDF", keywords: "upload pdf excel bse ocr trial balance tally request" },
              { href: `/sentinel/add-period${w}`, label: "Edit periods", icon: "edit" as const, hint: "Add, correct or delete a period by hand", keywords: "add period enter figures manual" },
            ],
          },
        ]
      : []),
    {
      label: "Read",
      items: [
        { href: `/sentinel/statements${w}`, label: "Statements", icon: "statements" as const, hint: "Income statement, balance sheet and cash flow by period" },
        { href: `/sentinel/credit${w}`, label: "Credit", icon: "credit" as const, hint: "Can it repay: when borrowings fall due, debt service cover, and what sits off the balance sheet", keywords: "debt wall maturity dscr debt service coverage repayment refinancing contingent liabilities related party guarantees lender" },
        { href: `/sentinel/kpi${w}`, label: "KPIs", icon: "kpi" as const, hint: "Key figures, health, peer standing, trend", keywords: "ratios beneish altman piotroski accruals" },
        ...(borrower ? [{ href: `/sentinel/performance${w}`, label: "Borrower performance", icon: "retail" as const, hint: "Monthly sales from GST returns, bank statements, stock and drawing power, sales by buyer, margins and cover", keywords: "gst gstr gstr-3b gstr-1 bank statement stock statement drawing power buyers customers concentration monthly sales retail stores sq ft rent cover" } as NavItem] : []),
        { href: `/sentinel/analysis${w}`, label: "Peers and trends", icon: "peers" as const, hint: "Peer benchmark and trend comparison", keywords: "benchmark compare" },
      ],
    },
    {
      label: "Decide",
      items: [
        { href: `/sentinel${w}`, label: "Investigations", icon: "investigations" as const, exact: true, hint: "Flagged items waiting for your decision", keywords: "flags narrative approve reject" },
        ...(canWrite ? [{ href: `/sentinel/covenants${w}`, label: "Covenants", icon: "covenants" as const, hint: "Tested on the latest annual statement", keywords: "breach headroom" }] : []),
        { href: `/sentinel/reviews${w}`, label: "Reviews", icon: "reviews" as const, hint: "Review cycles and sign-off", keywords: "sign off cycle" },
      ],
    },
    { label: null, items: [{ href: `/sentinel/export${w}`, label: "Export", icon: "export" as const, hint: "Excel, CSV, SQL, JSON, PDF, PowerPoint and Word downloads", keywords: "download excel csv sql json pdf pptx powerpoint word docx power bi share" }, { href: `/sentinel/projects/${projectId}/settings`, label: "Settings", icon: "settings" as const, hint: "Unit, share price, filing watch, delete" }] },
  ];
  return groups;
}

/** Pages kept out of the main list to keep it short (docs/forensic-positioning.md), folded under "More" so they can still be found without typing an address. */
export function moreNav(): NavGroup {
  return {
    label: "More",
    items: [
      { href: "/sentinel/executive", label: "Executive dashboard", icon: "executive" as const, hint: "The signed-off findings across every company, nothing that is still a draft", keywords: "summary overview board management" },
      { href: "/sentinel/results", label: "Results brief", icon: "results" as const, hint: "One company's quarter against the last quarter, the same quarter last year and the peers that have reported", keywords: "quarter earnings note brief" },
      { href: "/sentinel/calibration", label: "Confidence calibration", icon: "calibration" as const, hint: "Whether the confidence score matches what reviewers decided, with the AI cost of the drafts", keywords: "accuracy calibration confidence brier" },
    ],
  };
}

/** The pages that look across every company, in the order a morning goes: what needs attention, how big each position is, what is due. (The Executive dashboard, Results brief and Confidence calibration pages are under More.) */
export function bookNav(): NavGroup {
  return {
    label: "Across your book",
    items: [
      { href: "/sentinel/digest", label: "Coverage digest", icon: "digest" as const, hint: "What needs attention across every company", keywords: "today attention todo morning" },
      { href: "/sentinel/alerts", label: "Alert desk", icon: "alerts" as const, hint: "Early-warning alerts on a 30-day clock, with maker and checker sign-off", keywords: "ews early warning red flag rfa fraud maker checker sign off tat turnaround audit" },
      { href: "/sentinel/warning-list", label: "Warning list", icon: "warninglist" as const, hint: "Your own early-warning indicators: on or off, your committee's wording and severity, who approved it", keywords: "ews policy indicators committee rmc board approve customise template" },
      { href: "/sentinel/portfolio", label: "Portfolio", icon: "portfolio" as const, hint: "Holdings and the weight of each finding", keywords: "holdings positions weights book exposure" },
      { href: "/sentinel/calendar", label: "Results calendar", icon: "calendar" as const, hint: "Results due and filed", keywords: "results due deadline quarter earnings season" },
    ],
  };
}

/** Where "switch to project <id>" goes from `pathname`. A page under a project's own address moves to the same
 * sub-page of the other project (Settings stays Settings); any other page stays where it is and only the shared
 * selection changes, which returns null. */
export function projectSwitchTarget(pathname: string, id: string): string | null {
  const m = /^\/sentinel\/projects\/[^/]+(\/.*)?$/.exec(pathname);
  return m ? `/sentinel/projects/${id}${m[1] ?? ""}` : null;
}

/** Is a nav link the current page? Query strings are ignored; the bare /sentinel root matches only itself. */
export function isActive(pathname: string, href: string, exact = false): boolean {
  const path = href.split("?")[0];
  if (exact || path === "/sentinel") return pathname === path;
  return pathname === path || pathname.startsWith(path + "/");
}

export type Command = {
  id: string;
  label: string;
  hint: string;
  group: string;
  /** Extra words that find the command but are not shown: the other ways people spell it. */
  keywords?: string;
  run: { href: string } | { displayUnit: DisplayUnit } | { project: string };
};

// How people write each unit: Indian filings and CAs say lakh, lac, lacs, lakhs; crore is cr or crores; and so on.
const UNIT_KEYWORDS: Record<DisplayUnit, string> = {
  as_reported: "original own native unit",
  INR_CRORE: "cr crores",
  INR_LAKH: "lac lacs lakhs",
  INR_MILLION: "mn mm millions",
};

export function buildCommands(workspaces: (Pick<Workspace, "id" | "company_name" | "owner_id" | "is_public_reference"> & { sector?: string | null })[], userId: string, current: string | null): Command[] {
  const out: Command[] = [
    { id: "go-projects", label: "All projects", hint: "Go to", group: "Go to", run: { href: "/sentinel/projects" } },
    { id: "new-project", label: "New project", hint: "Create a company", group: "Actions", run: { href: "/sentinel/new-project" } },
    ...[...bookNav().items, ...moreNav().items].map((i) => ({ id: `go-${i.label}`, label: i.label, hint: "Go to", group: "Go to", keywords: i.keywords, run: { href: i.href } })),
  ];
  if (current) {
    const ws = workspaces.find((w) => w.id === current);
    const canWrite = !!ws && ws.owner_id === userId;
    for (const g of projectNav(current, canWrite, { sector: ws?.sector })) {
      for (const item of g.items) {
        out.push({ id: `go-${item.label}`, label: item.label, hint: ws ? `Go to, ${ws.company_name}` : "Go to", group: "Go to", keywords: item.keywords, run: { href: item.href } });
      }
    }
    // The form that checks a new period on the server, reached from Edit periods and from here.
    if (canWrite) out.push({ id: "add-period-checked", label: "Add a period (checked on the server)", hint: ws ? `Go to, ${ws.company_name}` : "Go to", group: "Actions", keywords: "new period enter figures validate", run: { href: `/sentinel/data-entry?workspace=${current}` } });
  }
  for (const w of workspaces) {
    out.push({
      id: `switch-${w.id}`,
      label: `Switch to ${w.company_name}`,
      hint: w.owner_id === userId ? "Your project" : "Reference company",
      group: "Projects",
      run: { project: w.id },
    });
  }
  for (const u of DISPLAY_UNITS) {
    out.push({
      id: `unit-${u.value}`,
      label: u.value === "as_reported" ? "Show figures as reported" : `Show figures in ${u.label.replace("₹ ", "").toLowerCase()}`,
      hint: "Display unit",
      group: "Display",
      keywords: UNIT_KEYWORDS[u.value],
      run: { displayUnit: u.value },
    });
  }
  return out;
}

// When two commands match equally, the display unit beats the rest: "lakh" is far more often the unit than a
// project that happens to have lakh in its name (a project is still one more word away: "lakh ind").
const GROUP_RANK: Record<string, number> = { Display: 0, "Go to": 1, Actions: 1, Projects: 2 };

/** Rank commands for a typed query: every word must appear; label-start and whole-word matches rank higher. */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands;
  const scored: { c: Command; score: number; order: number }[] = [];
  commands.forEach((c, order) => {
    const hay = `${c.label} ${c.hint} ${c.group} ${c.keywords ?? ""}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return;
    const label = c.label.toLowerCase();
    const keys = (c.keywords ?? "").toLowerCase().split(/\s+/);
    let score = 0;
    for (const w of words) {
      if (label.startsWith(w)) score += 3;
      else if (label.split(/\s+/).some((t) => t.startsWith(w))) score += 2;
      else if (label.includes(w)) score += 1;
      else if (keys.includes(w)) score += 2; // a spelling of it, matched whole
    }
    scored.push({ c, score, order });
  });
  return scored
    .sort((a, b) => b.score - a.score || (GROUP_RANK[a.c.group] ?? 3) - (GROUP_RANK[b.c.group] ?? 3) || a.order - b.order)
    .map((s) => s.c);
}

// ---- setup checklist --------------------------------------------------------------------------------------

export type SetupStep = { id: string; title: string; detail: string; done: boolean; href: string | null; cta: string | null };

const BALANCE_FIELDS = ["total_assets", "current_assets", "total_equity", "total_debt"] as const;

export function setupChecklist(input: {
  projectId: string;
  statements: FinancialStatement[];
  investigations: { status: string }[];
}): SetupStep[] {
  const { projectId, statements, investigations } = input;
  const annual = statements.filter((s) => s.period_type === "FY");
  const hasBalance = annual.some((s) => BALANCE_FIELDS.some((f) => s[f] != null));
  const hasCash = annual.some((s) => s.cash_from_operations != null);
  const latest = [...annual].sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0];
  const hasPrior = !!latest && findPriorYear(latest, statements) != null;
  const w = `?workspace=${projectId}`;
  return [
    {
      id: "first-year", title: "Add the first annual statement", done: annual.length > 0,
      detail: "Revenue, profit before tax and profit after tax are enough to start. Upload a filing or a spreadsheet, or type the figures.",
      href: `/sentinel/projects/${projectId}/import`, cta: "Import a file",
    },
    {
      id: "balance-sheet", title: "Add the balance sheet", done: hasBalance,
      detail: "Unlocks the liquidity, leverage and working-capital checks.",
      href: `/sentinel/add-period${w}`, cta: "Edit the period",
    },
    {
      id: "cash-flow", title: "Add cash flow", done: hasCash,
      detail: "Unlocks the cash-flow health check (operating cash flow against profit).",
      href: `/sentinel/add-period${w}`, cta: "Edit the period",
    },
    {
      id: "prior-year", title: "Add the previous year", done: hasPrior,
      detail: "Growth rates and the year-on-year flags need a like-for-like prior year (same basis).",
      href: `/sentinel/projects/${projectId}/import`, cta: "Import a file",
    },
    {
      id: "first-investigation", title: "Generate your first investigation", done: investigations.length > 0,
      detail: "Where a figure moves past its threshold, Sentinel drafts an explanation for you to review.",
      href: `/sentinel${w}`, cta: "Open investigations",
    },
    {
      id: "first-approval", title: "Approve a finding", done: investigations.some((i) => i.status === "approved" || i.status === "edited"),
      detail: "Nothing is final until a person approves it, and an approved or edited finding is recorded as such.",
      href: `/sentinel${w}`, cta: "Review",
    },
  ];
}
