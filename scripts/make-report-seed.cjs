/* eslint-disable @typescript-eslint/no-require-imports */
// Turns annual report PDFs into Sentinel companies, read by the app's own rules: the same PDF reader and the same import plan
// (planImport: unit conversion, balance-sheet and identity checks, auditor's report and notes attached to the audited year) a
// person's own upload goes through. A period the Import page would refuse is left out here too, and listed.
//
//   npm run test:sentinel                                         (compiles the library once)
//   node scripts/make-report-seed.cjs <folder with the PDFs>     writes tests/sentinel/e2e/report-seed.json and prints what was read
//   node scripts/make-report-seed.cjs --sql you@example.com      writes supabase/seed/report-companies.local.sql from that JSON
//
// The JSON is for `npm run demo -- --real` (no database). The SQL is for a real Supabase project: it adds each company as a
// project owned by the account with that email, skips any company that account already has under the same name, and is safe to
// run twice. Running a newer file replaces the periods an earlier run of this script added (it knows them by their source file,
// "<report>.pdf (basis)"); a period you entered or imported yourself is never touched. The .local.sql file is not committed (.gitignore), because it carries your email.
//
// Which reports, and as what, is data/report-seed/manifest.json. The held-out back-test retail controls (Avenue Supermarts,
// Trent, Shoppers Stop FY21) are deliberately not in it.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.join(__dirname, "..");
const lib = path.join(root, "node_modules/.cache/sentinel-tests/app/sentinel/lib");
const OUT_JSON = path.join(root, "tests/sentinel/e2e/report-seed.json");
const OUT_SQL = path.join(root, "supabase/seed/report-companies.local.sql");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "data/report-seed/manifest.json"), "utf8"));

// Demo owner (the fake backend's signed-in user) and stable ids, so a re-run gives the same companies.
const DEMO_OWNER = "00000000-0000-4000-8000-00000000000a";
const wsId = (n) => `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const stmtId = (ws, label, basis) => {
  const h = crypto.createHash("sha256").update(`${ws}|${label}|${basis}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

async function readFolder(folder) {
  const req = (m) => require(path.join(lib, m));
  const { autofillFromPdfPages } = req("autofill/pdf.js");
  const { planImport } = req("autofill/plan.js");
  const { classifySource } = req("audit.js");
  const { PDFParse } = require(path.join(root, "node_modules/pdf-parse"));

  // sentinel_field_sources: where each figure came from (the page and printed line, or how it was worked out), the rows the
  // statement route records for a person's own import, so the Financial Statements page can show them for these companies too.
  const tables = { sentinel_workspaces: [], sentinel_statements: [], sentinel_field_sources: [] };
  const report = [];
  // A company whose copy in the folder cannot be read keeps the periods the committed seed already has for it (Shriram Transport: its text is missing
  // capital letters), with the corrections in data/report-seed/corrections.json applied, each checked against the period's own profit lines.
  const previous = fs.existsSync(OUT_JSON) ? JSON.parse(fs.readFileSync(OUT_JSON, "utf8")).tables : null;
  const { corrections } = JSON.parse(fs.readFileSync(path.join(root, "data/report-seed/corrections.json"), "utf8"));
  for (const [i, m] of manifest.entries()) {
    const file = path.join(folder, `${m.file}.pdf`);
    if (!fs.existsSync(file)) { report.push(`${m.company_name}: ${m.file}.pdf not in ${folder}, skipped`); continue; }
    const parser = new PDFParse({ data: fs.readFileSync(file) });
    const pages = (await parser.getText()).pages.map((p) => ({ num: p.num, text: p.text }));
    await parser.destroy();

    const files = [];
    for (const basis of ["consolidated", "standalone"]) {
      try {
        const result = autofillFromPdfPages(pages, { preferredBasis: basis });
        // With no unit printed, the Import page would take the figures as crore, which is wrong for a report in rupees or lakh.
        if (!result.unit.unit) { report.push(`${m.company_name} (${basis}): no unit found on the statement pages, left out`); continue; }
        files.push({ name: `${m.file}.pdf (${basis})`, result, unit: result.unit.unit });
      } catch (e) { report.push(`${m.company_name} (${basis}): ${e.message}`); }
    }
    const ws = { currency_unit: "INR_CRORE", comparison_basis: "consolidated", fiscal_year_start_month: 4 };
    const rows = planImport(files, ws, []);
    const kept = rows.filter((r) => r.status === "new" && r.statement);
    const fy = kept.filter((r) => r.period_type === "FY");
    if (fy.length === 0) {
      const why = rows.map((r) => r.errors[0]).filter(Boolean).slice(0, 2).join(" | ") || "nothing read";
      const was = previous?.sentinel_workspaces.find((w) => w.company_name === m.company_name);
      if (!was) { report.push(`${m.company_name}: no year could be imported (${why}), skipped`); continue; }
      const id = wsId(i + 1);
      tables.sentinel_workspaces.push({ ...was, id });
      for (const st of previous.sentinel_statements.filter((x) => x.workspace_id === was.id)) {
        const row = { ...st, id: stmtId(id, st.period_label, st.basis), workspace_id: id };
        for (const c of corrections.filter((c) => c.company === m.company_name && c.basis === row.basis && c.period === row.period_label)) {
          if (Object.entries(c.set).every(([k, v]) => row[k] === v)) continue; // already in the seed from an earlier run
          const next = { ...row, ...c.set };
          const worked = next.profit_before_tax - next.tax_expense + (next.share_of_associates ?? 0) - (next.minority_interest ?? 0);
          if (Math.abs(worked - next.profit_after_tax) > Math.max(1, Math.abs(next.profit_after_tax) * 0.0005)) throw new Error(`correction for ${m.company_name} ${row.basis} ${row.period_label} does not make profit before tax - tax + associates - minority = profit for the year`);
          const said = `Corrected (Dec 2026) against p.${c.page}: ${Object.entries(c.set).map(([k, v]) => `${k.replace(/_/g, " ")} ${row[k] ?? "unread"} -> ${v}`).join(", ")}. Printed: ${c.printed}`;
          if (!(row.extraction_notes ?? "").includes(said)) next.extraction_notes = `${(row.extraction_notes ?? "").trimEnd()} ${said}`.trim();
          Object.assign(row, next);
        }
        tables.sentinel_statements.push(row);
        for (const f of (previous.sentinel_field_sources ?? []).filter((x) => x.statement_id === st.id)) {
          if (corrections.some((c) => c.company === m.company_name && c.basis === row.basis && c.period === row.period_label && f.field in c.set)) continue;
          tables.sentinel_field_sources.push({ ...f, statement_id: row.id, workspace_id: id });
        }
        for (const c of corrections.filter((c) => c.company === m.company_name && c.basis === row.basis && c.period === row.period_label))
          for (const field of Object.keys(c.set)) tables.sentinel_field_sources.push({ statement_id: row.id, workspace_id: id, field, kind: "typed", detail: `Corrected by hand against p.${c.page}. Printed: ${c.printed}`.slice(0, 500) });
      }
      report.push(`${m.company_name}: no year could be imported from this copy (${why}); kept the ${tables.sentinel_statements.filter((x) => x.workspace_id === id).length} periods already in the seed, with ${corrections.filter((c) => c.company === m.company_name).length} corrections from data/report-seed/corrections.json`);
      continue;
    }

    // The project's basis is the one its richest audited year was read on.
    const richest = fy.reduce((a, b) => (b.figures > a.figures ? b : a));
    const id = wsId(i + 1);
    tables.sentinel_workspaces.push({
      id, owner_id: DEMO_OWNER, is_public_reference: false, company_name: m.company_name, sector: m.sector, industry: m.industry,
      fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: richest.basis, ticker: null, bse_code: null,
    });
    for (const r of kept) {
      const statement = { ...r.statement, id: stmtId(id, r.period_label, r.basis), workspace_id: id, review_cycle_id: null };
      tables.sentinel_statements.push(statement);
      for (const [field, text] of Object.entries(r.sources ?? {})) {
        const src = statement[field] == null ? null : classifySource(text);
        if (src) tables.sentinel_field_sources.push({ statement_id: statement.id, workspace_id: id, field, kind: src.kind, detail: src.detail });
      }
    }

    const notes = fy.find((r) => r.statement.annual_report_notes);
    const findings = notes ? JSON.parse(notes.statement.annual_report_notes).f ?? [] : [];
    const high = findings.filter((f) => f.s === "h").length;
    const blocked = rows.filter((r) => r.status === "blocked").length;
    report.push(`${m.company_name} [${m.sector}]: ${kept.map((r) => `${r.period_label} ${r.basis}`).join(", ")}; notes ${notes ? "read" : "not read"}, ${findings.length} findings (${high} high)${blocked ? `; ${blocked} column(s) refused` : ""}`);
  }
  // Held to a reviewer's checks before it is written: figures that contradict the report's own other figures are left unread, with the reason.
  for (const c of require("./audit-report-seed.cjs").auditTables(tables)) report.push(`data check: ${c}`);
  // ASCII only: text copied from the reports (rupee signs, dashes) is kept as \u escapes, which JSON.parse reads back unchanged.
  fs.writeFileSync(OUT_JSON, JSON.stringify({ tables }, null, 1).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));
  console.log(report.join("\n"));
  console.log(`\nwrote ${path.relative(root, OUT_JSON)}: ${tables.sentinel_workspaces.length} companies, ${tables.sentinel_statements.length} periods, ${tables.sentinel_field_sources.length} figure sources`);
}

// Every literal is ASCII (U&'' strings, with \XXXX for anything else) and long text is cut into pieces of at most 500 characters, one
// per line, so the file reads the same whatever encoding or editor it passes through on the way to the SQL editor.
const piece = (s) => {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === "'") out += "''";
    else if (ch === "\\") out += "\\\\";
    else if (cp >= 32 && cp < 127) out += ch;
    else out += cp > 0xffff ? `\\+${cp.toString(16).padStart(6, "0")}` : `\\${cp.toString(16).padStart(4, "0")}`;
  }
  return `U&'${out}'`;
};
const q = (value) => {
  const chars = [...String(value)];
  if (chars.length <= 500) return piece(chars.join(""));
  const parts = [];
  for (let i = 0; i < chars.length; i += 500) parts.push(piece(chars.slice(i, i + 500).join("")));
  return `(${parts.join("\n  || ")})`;
};
const lit = (v) => (typeof v === "number" ? String(v) : typeof v === "boolean" ? String(v) : q(v));

function writeSql(email) {
  if (!/^[^@\s']+@[^@\s']+$/.test(email)) throw new Error("Give the email you sign in to Sentinel with, e.g. --sql you@example.com");
  const { tables } = JSON.parse(fs.readFileSync(OUT_JSON, "utf8"));
  const owner = `(select id from auth.users where lower(email) = lower(${q(email)}))`;
  const out = [
    "-- Companies read from annual reports by Sentinel's own rules (scripts/make-report-seed.cjs). Run in the Supabase SQL editor.",
    "-- Each becomes a project owned by the account below. A company that account already has under the same name is left alone,",
    "-- A period an earlier run of this file added is replaced; a period you entered or imported yourself is left alone.",
    "-- Figures were read by rules, not hand-checked.",
    "",
    `do $$ begin if ${owner} is null then raise exception 'No Supabase user with that email: sign in to Sentinel once, then run this again.'; end if; end $$;`,
    "",
  ];
  for (const w of tables.sentinel_workspaces) {
    const name = q(w.company_name);
    out.push(
      "insert into sentinel_workspaces (owner_id, company_name, sector, industry, is_public_reference, fiscal_year_start_month, currency, currency_unit, comparison_basis)",
      `select ${owner}, ${name}, ${q(w.sector)}, ${q(w.industry)}, false, 4, 'INR', 'INR_CRORE', ${q(w.comparison_basis)}`,
      `where not exists (select 1 from sentinel_workspaces where owner_id = ${owner} and lower(company_name) = lower(${name}));`,
      ""
    );
    const own = tables.sentinel_statements.filter((x) => x.workspace_id === w.id);
    const sources = [...new Set(own.map((x) => x.source_file.replace(/ \((consolidated|standalone)\)$/, "")))]
      .flatMap((f) => [`${f} (consolidated)`, `${f} (standalone)`]);
    out.push(
      "delete from sentinel_field_sources f using sentinel_statements s, sentinel_workspaces w",
      `where f.statement_id = s.id and s.workspace_id = w.id and w.owner_id = ${owner} and lower(w.company_name) = lower(${name})`,
      `and s.source_file in (${sources.map(q).join(", ")});`,
      "",
      "delete from sentinel_statements s using sentinel_workspaces w",
      `where s.workspace_id = w.id and w.owner_id = ${owner} and lower(w.company_name) = lower(${name})`,
      `and s.source_file in (${sources.map(q).join(", ")});`,
      ""
    );
    for (const s of own) {
      const record = Object.entries(s).filter(([k, v]) => !["id", "workspace_id", "review_cycle_id"].includes(k) && v !== null && v !== undefined);
      out.push(
        `insert into sentinel_statements (workspace_id, ${record.map(([k]) => k).join(", ")})`,
        `select w.id, ${record.map(([, v]) => lit(v)).join(", ")} from sentinel_workspaces w`,
        `where w.owner_id = ${owner} and lower(w.company_name) = lower(${name})`,
        `and not exists (select 1 from sentinel_statements s where s.workspace_id = w.id and s.period_label = ${q(s.period_label)} and s.basis = ${q(s.basis)});`,
        ""
      );
      // Where each figure came from. Kept with the period this file added: a period the person entered themselves keeps its own sources.
      const src = (tables.sentinel_field_sources ?? []).filter((f) => f.statement_id === s.id);
      if (src.length === 0) continue;
      out.push(
        "insert into sentinel_field_sources (statement_id, workspace_id, field, kind, detail)",
        "select s.id, s.workspace_id, v.field, v.kind, v.detail from sentinel_statements s join sentinel_workspaces w on w.id = s.workspace_id",
        `cross join (values\n  ${src.map((f) => `(${q(f.field)}, ${q(f.kind)}, ${f.detail == null ? "null" : q(f.detail)})`).join(",\n  ")}\n) as v(field, kind, detail)`,
        `where w.owner_id = ${owner} and lower(w.company_name) = lower(${name}) and s.period_label = ${q(s.period_label)} and s.basis = ${q(s.basis)} and s.source_file = ${q(s.source_file)}`,
        "on conflict (statement_id, field) do nothing;",
        ""
      );
    }
  }
  fs.mkdirSync(path.dirname(OUT_SQL), { recursive: true });
  fs.writeFileSync(OUT_SQL, out.join("\n"));
  console.log(`wrote ${path.relative(root, OUT_SQL)}: ${tables.sentinel_workspaces.length} companies, ${tables.sentinel_statements.length} periods`);
}

const args = process.argv.slice(2);
if (args[0] === "--sql") writeSql(args[1] ?? "");
else if (args[0]) readFolder(path.resolve(args[0])).catch((e) => { console.error(e); process.exit(1); });
else { console.error("Usage: node scripts/make-report-seed.cjs <folder with the PDFs>   or   --sql you@example.com"); process.exit(1); }
