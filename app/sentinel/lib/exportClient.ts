"use client";

// Sentinel - one place that turns a POST to an export route into a file the browser saves. The Export page uses it for every download; the pages that already
// had their own copy of this (Statements, KPIs, Results brief) are left as they are.

import { supabase } from "../../lib/supabase";

export type ExportJob = {
  id: string;
  /** The route to POST to, with its query string. */
  path: string;
  body: Record<string, unknown>;
  filename: string;
};

export const safeBase = (name: string) => name.replace(/[^\w.-]+/g, "_");

/** POST the job, save the reply as `filename`. Throws an Error whose message is a sentence the person can read. */
export async function runExport(job: ExportJob): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(job.path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(job.body),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `The export failed (${res.status}).`);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = job.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export type ExportEntry = { id: string; label: string; hint: string; testid: string; job: ExportJob };
export type ExportSection = { title: string; note: string; entries: ExportEntry[] };

/** Every download Sentinel can make for one company, grouped by what it is for. The same list drives the page and its test. */
export function exportSections(workspaceId: string, company: string, unit: string, memoExtras: { policy?: unknown; charges_csv?: string } = {}): ExportSection[] {
  const base = safeBase(company);
  const data = (testid: string, format: string, table: "facts" | "findings", file: string, label: string, hint: string): ExportEntry => ({
    id: testid, label, hint, testid,
    job: { id: testid, path: `/api/sentinel/export/data?format=${format}&table=${table}`, body: { workspace_id: workspaceId }, filename: `${base}_${file}` },
  });
  return [
    {
      title: "Data for analysis",
      note: "Tidy files: one row per period and line, plus every finding with its page and printed words. Amounts are as reported, whatever the display unit says.",
      entries: [
        data("export-data-xlsx", "xlsx", "facts", "Sentinel_data.xlsx", "Excel tables for pivots and Power BI", "SentinelFacts and SentinelFindings as Excel Tables, a Read me sheet, and a Cross-check sheet that recomputes ten ratios with formulas of their own"),
        data("export-data-csv", "csv", "facts", "facts.csv", "Facts as CSV", "One row per period and line, reported and computed ratios"),
        data("export-data-csv-findings", "csv", "findings", "findings.csv", "Findings as CSV", "The annual-report findings with page and printed words"),
        data("export-data-sql", "sql", "facts", "sentinel.sql", "SQL script", "CREATE TABLE and INSERT statements for any SQL engine"),
        data("export-data-json", "json", "facts", "sentinel.json", "Data as JSON", "Facts and findings in one file, with a schema version, for code to read"),
      ],
    },
    {
      title: "Reports",
      note: `Formatted for reading and sending on. Amounts follow the display unit you have chosen (${unit}).`,
      entries: [
        { id: "export-statements", label: "Statements workbook", hint: "The income statement as a formatted Excel workbook", testid: "export-statements", job: { id: "export-statements", path: "/api/sentinel/export/xlsx", body: { workspace_id: workspaceId, unit }, filename: `${base}_Income_Statement.xlsx` } },
        { id: "export-performance-xlsx", label: "Retail performance workbook (Excel)", hint: "A Dashboard with native charts, then yearly, quarterly and monthly GST sales, books against GST and the findings, with live formulas for growth, margins, rent and cover", testid: "export-performance-xlsx", job: { id: "export-performance-xlsx", path: "/api/sentinel/export/performance", body: { workspace_id: workspaceId, unit }, filename: `${base}_Retail_performance.xlsx` } },
        { id: "export-powerbi-zip", label: "Power BI kit (zip)", hint: "The retail performance figures as a star schema in CSV, a TMDL script that builds the model with its relationships and DAX measures (sales YoY, margins, rent, cover, GST TTM and 12-month average), and a Read me with the steps", testid: "export-powerbi-zip", job: { id: "export-powerbi-zip", path: "/api/sentinel/export/powerbi", body: { workspace_id: workspaceId, unit }, filename: `${base}_Power_BI_kit.zip` } },
        { id: "export-tableau-zip", label: "Tableau kit (zip)", hint: "The same CSV files as the Power BI kit, a Tableau workbook that connects to each one with the ratios as calculated fields (margins, cover, drawing power used, routing, buyer share, covenant headroom) and seven starter sheets, and a Read me with the steps", testid: "export-tableau-zip", job: { id: "export-tableau-zip", path: "/api/sentinel/export/tableau", body: { workspace_id: workspaceId, unit }, filename: `${base}_Tableau_kit.zip` } },
        { id: "export-cma", label: "CMA data for a bank (Excel)", hint: "Forms II to VI laid out the way a credit officer reads them: operating statement, balance sheet, current items, MPBF and funds flow, with live formulas", testid: "export-cma", job: { id: "export-cma", path: "/api/sentinel/export/cma", body: { workspace_id: workspaceId, unit }, filename: `${base}_CMA_data.xlsx` } },
        { id: "export-kpi-pdf", label: "Credit read (PDF)", hint: "The verdict, the findings to read first with their pages and printed words, covenant headroom, what was not read, five-year trend and a sign-off block, ready to send", testid: "export-kpi-pdf", job: { id: "export-kpi-pdf", path: "/api/sentinel/export/pdf", body: { workspace_id: workspaceId, unit }, filename: `${base}_Credit_Read.pdf` } },
        { id: "export-kpi-pptx", label: "Credit committee deck (PowerPoint)", hint: "The credit read as about ten editable slides: verdict, findings with pages, covenant headroom, native trend charts and sign-off", testid: "export-kpi-pptx", job: { id: "export-kpi-pptx", path: "/api/sentinel/export/pptx", body: { workspace_id: workspaceId, unit }, filename: `${base}_Credit_Committee_Deck.pptx` } },
        { id: "export-note", label: "Draft earnings note (Word)", hint: "The latest quarter against estimates and peers, built from the Results brief", testid: "export-note", job: { id: "export-note", path: "/api/sentinel/export/docx", body: { workspace_id: workspaceId }, filename: `${base}_earnings_note.docx` } },
        { id: "export-memo", label: "Forensic memo (Word)", hint: "The latest annual report's findings in reading order and in fixed categories, each with its page and printed words, the size of any printed amount, covenant headroom, policy breaches and MCA charges if you load them below, and what was not read", testid: "export-memo", job: { id: "export-memo", path: "/api/sentinel/export/memo", body: { workspace_id: workspaceId, ...(memoExtras.policy ? { policy: memoExtras.policy } : {}), ...(memoExtras.charges_csv ? { charges_csv: memoExtras.charges_csv } : {}) }, filename: `${base}_forensic_memo.docx` } },
        { id: "export-cam", label: "Credit appraisal note (Word)", hint: "A draft CAM in the order banks use: proposal summary with the facilities, due diligence and account conduct, three years of financials, working capital by the turnover and second methods, drawing power, security and MCA charges if you load them below, covenants, alerts, risks, and blanks for the officer", testid: "export-cam", job: { id: "export-cam", path: "/api/sentinel/export/cam", body: { workspace_id: workspaceId, unit, ...(memoExtras.charges_csv ? { charges_csv: memoExtras.charges_csv } : {}) }, filename: `${base}_credit_appraisal_note.docx` } },
      ],
    },
  ];
}
