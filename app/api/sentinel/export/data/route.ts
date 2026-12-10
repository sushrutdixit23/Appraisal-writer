// Sentinel - the tidy data export: the company's figures, ratios and findings as Excel Tables, CSV or SQL, for analysts who keep their own workbooks,
// databases and Power BI models. Same access rules as the other exports (the caller must be able to read the company).

import { NextResponse } from "next/server";
import { buildDataWorkbook } from "../../../../sentinel/lib/excel/data-export";
import { isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";
import { buildTidyFacts, buildTidyFindings, FACT_COLUMNS, FINDING_COLUMNS, toCsv, toSql } from "../../../../sentinel/lib/tidy";

export const runtime = "nodejs";

type Format = "xlsx" | "csv" | "sql" | "json";
const FORMATS: Format[] = ["xlsx", "csv", "sql", "json"];

export async function POST(req: Request) {
  // loadExportContext reads the JSON body itself, so the format is read from the query string, not the body.
  const url = new URL(req.url);
  const wanted = (url.searchParams.get("format") ?? "xlsx") as Format;
  if (!FORMATS.includes(wanted)) return NextResponse.json({ error: `format must be one of ${FORMATS.join(", ")}.` }, { status: 400 });
  const which = url.searchParams.get("table") === "findings" ? "findings" : "facts";

  const ctx = await loadExportContext(req);
  if (isFailure(ctx)) return ctx.error;
  const { workspace, statements, display: du } = ctx;
  const unitLabel = du.ownLabel(workspace.currency_unit);
  const facts = buildTidyFacts(workspace, statements, unitLabel);
  const findings = buildTidyFindings(workspace, statements);
  const base = safeFilename(workspace.company_name);

  try {
    if (wanted === "csv") {
      const text = which === "findings" ? toCsv(findings, FINDING_COLUMNS) : toCsv(facts, FACT_COLUMNS);
      return new NextResponse("﻿" + text, { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}_${which}.csv"` } });
    }
    if (wanted === "json") {
      // For programs rather than people: the same rows as the CSV and the workbook, with a version number and the column names, so a script or an agent can
      // read them without guessing. Findings keep their page and printed words; a finding is a reason to read the page, not a conclusion.
      const body = {
        schema_version: 1,
        company: workspace.company_name,
        unit: unitLabel,
        note: "A blank value (null) means the filing did not give it or the ratio could not be worked out; it is never zero. A finding is a reason to read the page it names, not a conclusion about the company.",
        columns: { facts: FACT_COLUMNS, findings: FINDING_COLUMNS },
        facts,
        findings,
      };
      return new NextResponse(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${base}_sentinel.json"` } });
    }
    if (wanted === "sql") {
      return new NextResponse(toSql(facts, findings), { status: 200, headers: { "Content-Type": "application/sql; charset=utf-8", "Content-Disposition": `attachment; filename="${base}_sentinel.sql"` } });
    }
    const buffer = await buildDataWorkbook({ company: workspace.company_name, unitLabel, facts, findings });
    return new NextResponse(new Uint8Array(buffer), { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}_Sentinel_data.xlsx"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 502 });
  }
}
