"use client";

// Sentinel - the Tax audit and GST annual tab: the tax audit report (Form 3CA/3CB with 3CD) and GSTR-9C, with their findings,
// and one table of the year's turnover as the statements, the tax audit, GSTR-9C and GSTR-3B each state it.

import { useDisplayUnit } from "../lib/displayUnit";
import { ownFromCrore } from "../lib/performance/display";
import { turnoverYears, type TurnoverYear } from "../lib/performance/taxAnnual";
import { DataTable } from "../lib/viz/DataTable";
import { SERIF, T } from "../lib/theme";
import type { DocFinding } from "../lib/docs/types";
import type { FinancialStatement, Workspace } from "../lib/types";
import { DocUploader, FindingsList, NotSetUp, SavedDocs, useDocuments, type SavedDoc } from "./DocUpload";

const savedFindings = (docs: SavedDoc[]): DocFinding[] =>
  docs.flatMap((d) => ((d.read_summary as { findings?: DocFinding[] } | null | undefined)?.findings ?? []).map((f) => ({ ...f, id: `${d.id}:${f.id}` })));

export function TaxAnnual({ workspace, statements, canWrite }: { workspace: Workspace; statements: FinancialStatement[]; canWrite: boolean }) {
  const du = useDisplayUnit();
  const tar = useDocuments(workspace.id, "tax_audit_3cd");
  const g9c = useDocuments(workspace.id, "gstr9c");
  const g3b = useDocuments(workspace.id, "gstr3b");
  if (!tar.setUp) return <NotSetUp what="Tax audit reports and GSTR-9C" />;
  const fromCr = ownFromCrore(du, workspace.currency_unit);
  const unit = du.ownLabel(workspace.currency_unit);
  const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const gap = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const years = turnoverYears(statements, workspace.currency_unit, tar.facts, g9c.facts, g3b.facts, workspace.fiscal_year_start_month ?? 4);
  const cr = (v: number | null) => (v == null ? null : fromCr(v));

  return (
    <div>
      <p style={{ fontSize: "0.9rem", color: T.inkSoft, margin: "1rem 0 0", maxWidth: 760, lineHeight: 1.5 }}>
        The tax audit report and GSTR-9C are checked by an auditor against the books, so they are the nearest thing to audited figures for tax. Sentinel reads them from the filed PDFs by the forms&apos; clause and row names. These readers are new and have not yet been tried on a real borrower&apos;s file, so check each figure against its page before relying on it.
      </p>
      {canWrite && (
        <>
          <DocUploader state={tar} label="Add a tax audit report (Form 3CA/3CB with 3CD, PDF)" accept=".pdf,application/pdf" testid="tax-audit" noun="report"
            describe={(d) => `Form 3CD, ${String(d.summary.year ?? "")}${d.summary.pan ? `, PAN ${String(d.summary.pan)}` : ""}${d.summary.turnover != null ? `, turnover Rs ${Number(d.summary.turnover).toLocaleString("en-IN")}` : ""}${d.findings.some((f) => f.state === "finding") ? ", with findings" : ""}`} />
          <DocUploader state={g9c} label="Add GSTR-9C (filed PDF, one per GSTIN)" accept=".pdf,application/pdf" testid="gstr9c" noun="statement"
            describe={(d) => `GSTR-9C, ${String(d.summary.year ?? "")}, ${String(d.summary.gstin ?? "")}${d.findings.some((f) => f.state === "finding") ? ", with findings" : ""}`} />
        </>
      )}
      {(tar.error || g9c.error) && <p style={{ color: T.oxblood }}>{tar.error ?? g9c.error}</p>}

      {years.length === 0 ? (
        <p style={{ color: T.inkSoft, marginTop: "1rem", maxWidth: 720 }}>No tax audit report or GSTR-9C saved yet. Once one is, its turnover is set beside the audited statements and GSTR-3B for the same year.</p>
      ) : (
        <section data-testid="turnover-sources" aria-label="Turnover by source">
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.3rem" }}>Turnover as each source states it</h2>
          <p style={{ fontSize: "0.85rem", color: T.inkSoft, margin: "0 0 0.8rem", maxWidth: 760, lineHeight: 1.5 }}>
            Gaps are against the audited statements (standalone where on file). GST turnover leaves out income outside GST, and each GSTR-9C covers one GSTIN, so add every GSTIN&apos;s statement before comparing. GSTR-3B is shown only with all twelve months on file.
          </p>
          <DataTable<TurnoverYear>
            columns={[
              { key: "y", header: "Year", value: (r) => r.label },
              { key: "s", header: "Audited statements", unit, value: (r) => cr(r.statements), format: fmt },
              { key: "t", header: "Tax audit (3CD clause 40)", unit, value: (r) => cr(r.tax_audit), format: fmt },
              { key: "tv", header: "Tax audit gap", value: (r) => r.vs.tax_audit, format: gap },
              { key: "a", header: "GSTR-9C audited turnover", unit, value: (r) => cr(r.afs_9c), format: fmt },
              { key: "av", header: "9C gap", value: (r) => r.vs.afs_9c, format: gap },
              { key: "r", header: "Declared in GSTR-9", unit, value: (r) => cr(r.gstr9_9c), format: fmt },
              { key: "n", header: "GSTINs with 9C", value: (r) => r.gstins_9c },
              { key: "b", header: "GSTR-3B, 12 months", unit, value: (r) => cr(r.gstr3b), format: fmt },
              { key: "bv", header: "3B gap", value: (r) => r.vs.gstr3b, format: gap },
            ]}
            rows={years}
            rowKey={(r) => r.label}
            ariaLabel="Turnover by source and year"
            csvName={`${workspace.company_name}-turnover-by-source`}
          />
        </section>
      )}
      <FindingsList title="Tax audit report findings" findings={savedFindings(tar.docs)} />
      <FindingsList title="GSTR-9C findings" findings={savedFindings(g9c.docs)} />
      <SavedDocs noun="Tax audit reports" state={tar} canWrite={canWrite} />
      <SavedDocs noun="GSTR-9C statements" state={g9c} canWrite={canWrite} />
    </div>
  );
}
