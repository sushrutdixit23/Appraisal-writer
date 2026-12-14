/* eslint-disable @typescript-eslint/no-require-imports */
// Holds the report seed (tests/sentinel/e2e/report-seed.json) to the checks a reviewer would run on figures read from annual reports, and
// removes what fails them. It never invents or edits a figure: a value that contradicts the report's own other figures is set to unread (null),
// and the row says why in its extraction notes. make-report-seed.cjs runs it on every new seed; run it alone to audit the committed one.
//
//   node scripts/audit-report-seed.cjs            audits tests/sentinel/e2e/report-seed.json in place and prints what it changed
//
// The checks:
//   1. A consolidated year whose revenue, profit and total assets are exactly the standalone year's is the standalone pages read twice: removed.
//   2. Consolidated debt exactly twice the standalone debt is two balance sheets added together: left unread.
//   3. Consolidated debt below half the standalone debt cannot be right (consolidation adds the subsidiaries' debt): left unread.
//   4. Total liabilities smaller than the debt inside them were read from the wrong line: left unread.
//   5. A lender's debt on a Division III balance sheet (from FY2018-19) is four lines; a total built from "Borrowings" alone is a third of it or less: left unread.
//   6. A year that is not twelve months after the one before it (Videocon's fifteen-month 2016-17) is said so, so nobody reads its change as a year's.
const fs = require("fs"), path = require("path");

const MONTHS = (a, b) => {
  const [ya, ma] = a.split("-").map(Number), [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
};

function auditTables(tables) {
  const changes = [];
  const ws = new Map(tables.sentinel_workspaces.map((w) => [w.id, w]));
  const name = (s) => `${ws.get(s.workspace_id)?.company_name ?? s.workspace_id} ${s.basis} ${s.period_label ?? s.period_end_date}`;
  const note = (s, text) => { s.extraction_notes = `${s.extraction_notes ? `${s.extraction_notes.trimEnd()} ` : ""}Data check (Dec 2026): ${text}`; };
  const unread = (s, field, why) => {
    if (s[field] == null) return;
    changes.push(`${name(s)}: ${field} ${s[field]} left unread - ${why}`);
    note(s, `${field.replace(/_/g, " ")} (${s[field]}) was left unread: ${why}`);
    s[field] = null;
  };
  const key = (s) => `${s.workspace_id}|${s.period_end_date}|${s.period_type}`;
  const stand = new Map(tables.sentinel_statements.filter((s) => s.basis === "standalone").map((s) => [key(s), s]));

  // 1-3. Consolidated against standalone for the same year.
  const drop = new Set();
  for (const c of tables.sentinel_statements.filter((s) => s.basis === "consolidated")) {
    const s = stand.get(key(c));
    if (!s) continue;
    const same = ["revenue_from_operations", "profit_after_tax", "total_assets"].every((k) => c[k] != null && c[k] === s[k]);
    if (same) {
      drop.add(c);
      changes.push(`${name(c)}: removed - revenue, profit and total assets are exactly the standalone year's, so the standalone pages were read twice`);
      continue;
    }
    if (c.total_debt != null && s.total_debt != null && s.total_debt > 0) {
      if (Math.abs(c.total_debt - 2 * s.total_debt) <= 1) unread(c, "total_debt", `it is exactly twice the standalone debt (${s.total_debt}): two balance sheets were added together`);
      else if (c.total_debt < s.total_debt * 0.5) unread(c, "total_debt", `it is below half the standalone debt for the same year (${s.total_debt}); consolidation adds the subsidiaries' debt, it cannot halve it`);
    }
  }
  tables.sentinel_statements = tables.sentinel_statements.filter((s) => !drop.has(s));
  // A company whose consolidated years were all removed is compared on its standalone figures.
  for (const w of tables.sentinel_workspaces) {
    const mine = tables.sentinel_statements.filter((s) => s.workspace_id === w.id);
    if (w.comparison_basis === "consolidated" && mine.length > 0 && !mine.some((s) => s.basis === "consolidated")) {
      w.comparison_basis = "standalone";
      changes.push(`${w.company_name}: compared on standalone figures (no consolidated year left)`);
    }
  }

  for (const s of tables.sentinel_statements) {
    // 4. Liabilities contain the debt.
    if (s.total_liabilities != null && s.total_debt != null && s.total_debt > 0 && s.total_liabilities < s.total_debt) {
      unread(s, "total_liabilities", `it is smaller than total debt (${s.total_debt}), which is part of it`);
    }
    // 5. A lender's four debt lines.
    const w = ws.get(s.workspace_id);
    if (w?.sector === "nbfc" && s.period_end_date >= "2019-03-31" && s.total_debt != null && !/a lender's debt lines added together/.test(s.extraction_notes ?? "")) {
      unread(s, "total_debt", "a lender's balance sheet prints debt as debt securities, borrowings, deposits and subordinated liabilities, and this total was read from the borrowings line alone; re-read the report to fill it");
    }
  }

  // 6. Period length.
  const byBasis = new Map();
  for (const s of tables.sentinel_statements.filter((x) => x.period_type === "FY")) {
    const k = `${s.workspace_id}|${s.basis}`;
    if (!byBasis.has(k)) byBasis.set(k, []);
    byBasis.get(k).push(s);
  }
  for (const rows of byBasis.values()) {
    rows.sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
    for (let i = 1; i < rows.length; i++) {
      const m = MONTHS(rows[i - 1].period_end_date, rows[i].period_end_date);
      if (m !== 12 && !/months after the period before it/.test(rows[i].extraction_notes ?? "")) {
        note(rows[i], `this period ends ${m} months after the period before it (${rows[i - 1].period_end_date}), so its change on that period is not a year's change.`);
        changes.push(`${name(rows[i])}: noted as ${m} months after the period before it`);
      }
    }
  }
  return changes;
}

module.exports = { auditTables };

if (require.main === module) {
  const file = path.join(__dirname, "..", "tests", "sentinel", "e2e", "report-seed.json");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const changes = auditTables(data.tables);
  // Same ASCII-only writing as make-report-seed.cjs, so the file reads the same whichever script wrote it last.
  fs.writeFileSync(file, JSON.stringify(data, null, 1).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));
  console.log(changes.length ? changes.join("\n") : "No changes: the seed passes every check.");
}
