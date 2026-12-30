// The accuracy scorecard for what Sentinel reads out of annual reports. Anyone with the same PDFs gets the same numbers.
//
//   npm run score:notes -- <folder of annual-report PDFs> [--out <folder>] [--truth <truth.json>] [--basis standalone|consolidated]
//
// It writes, into --out (default ./scorecard-out):
//   backtest       with --backtest docs/backtest/backtest.json: catch rate over the cases (unseen apart from tuned-on) and false-alarm rate over the controls,
//                  per the pre-registered protocol, the checks behind each flag, and backtest.json with every row
//   scorecard.md   coverage of each reader on each report, tie-outs against the report's own figures, statement figures against typed ground truth,
//                  and every finding raised
//   items.csv      every extracted item with its page and the text it came from and an EMPTY verdict column - the sheet an outside checker marks
//   precision.md   (written by `--marked items.csv` instead of a folder) precision per reader from a marked sheet, with a 95% interval
//
// truth.json: { "<pdf file name without .pdf>": { "basis": "standalone", "period": "FY26", "fields": { "revenue_from_operations": 220938, ... } } }
//
// What it is not: a claim of accuracy. The tie-outs and the typed figures cover the few reports they cover; the checker's sheet is the real test.

import fs from "node:fs";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { autofillFromPdfPages } from "../app/sentinel/lib/autofill/pdf";
import { planImport } from "../app/sentinel/lib/autofill/plan";
import { isLenderReport } from "../app/sentinel/lib/autofill/notes/leverage";
import { earlyVerdict, earlyVerdictV2, earlyVerdictV3, earlyVerdictV4, figureSigns } from "../app/sentinel/lib/earlyWarning";
import { BASELINE_NAMES, baselineFlags } from "../app/sentinel/lib/evaluation/baseline";
import type { FinancialStatement, Workspace } from "../app/sentinel/lib/types";
import { readReceivablesAgeing, summariseTable } from "../app/sentinel/lib/autofill/notes/ageing";
import { readCaro } from "../app/sentinel/lib/autofill/notes/caro";
import { readContingentLiabilities } from "../app/sentinel/lib/autofill/notes/contingent";
import { readAnnualNotes, NOTE_KINDS, NOTE_LABEL } from "../app/sentinel/lib/autofill/notes";
import { readMaturities } from "../app/sentinel/lib/autofill/notes/maturity";
import { readReportedRatios } from "../app/sentinel/lib/autofill/notes/ratios";
import { readRelatedParties } from "../app/sentinel/lib/autofill/notes/relatedParty";
import { compareFields, precisionFromSheet, summariseBacktest, summariseComparison, tieOutAgeing, toCsv, type BacktestRow, type SheetRow } from "../app/sentinel/lib/evaluation/notesScorecard";
import type { PdfPage } from "../app/sentinel/lib/autofill/../extraction";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const pct = (v: number | null) => (v == null ? "n/a" : `${(v * 100).toFixed(0)}%`);

async function readPages(file: string): Promise<PdfPage[]> {
  const parser = new PDFParse({ data: fs.readFileSync(file) });
  try { return (await parser.getText()).pages.map((p) => ({ num: p.num, text: p.text })); } finally { await parser.destroy(); }
}

async function main() {
  const marked = flag("marked");
  if (marked) {
    const p = precisionFromSheet(fs.readFileSync(marked, "utf8"));
    const lines = ["# Precision from the checker's marked sheet", "", "| Reader | Right | Partly | Wrong | Unmarked | Precision (right of marked) | 95% interval |", "|---|---|---|---|---|---|---|"];
    for (const [k, v] of Object.entries(p)) lines.push(`| ${k} | ${v.right} | ${v.partly} | ${v.wrong} | ${v.unmarked} | ${pct(v.precision)} | ${v.interval ? `${pct(v.interval[0])} - ${pct(v.interval[1])}` : "n/a"} |`);
    console.log(lines.join("\n"));
    return;
  }
  const dir = args.find((a) => !a.startsWith("--") && fs.existsSync(a) && fs.statSync(a).isDirectory());
  if (!dir) { console.error("Usage: npm run score:notes -- <folder of PDFs> [--out dir] [--truth truth.json] [--basis standalone|consolidated]  |  --marked items.csv"); process.exit(2); }
  const out = flag("out") ?? "scorecard-out";
  fs.mkdirSync(out, { recursive: true });
  const truth = flag("truth") ? (JSON.parse(fs.readFileSync(flag("truth")!, "utf8")) as Record<string, { basis?: "standalone" | "consolidated"; period: string; fields: Record<string, number> }>) : {};
  const sheet: SheetRow[] = [];
  const md: string[] = ["# Sentinel notes reader - scorecard", "", `Run on ${new Date().toISOString().slice(0, 10)} over the PDFs in \`${dir}\`. Not a claim of accuracy: see the end of this file.`, ""];
  const coverage: string[][] = [];
  const tie: string[] = [];
  const figs: string[] = [];
  const findingsMd: string[] = [];
  const backtestSpec = flag("backtest") ? (JSON.parse(fs.readFileSync(flag("backtest")!, "utf8")) as Record<string, { label: "case" | "control"; hard?: boolean; seen?: boolean; not_counted?: string; before?: "one" | "two" }>) : {};
  const backtest: BacktestRow[] = [];
  const earlyInputs: unknown[] = [];

  for (const file of fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".pdf")).sort()) {
    const name = file.replace(/\.pdf$/i, "");
    const t0 = Date.now();
    const pages = await readPages(path.join(dir, file));
    const t1 = Date.now();
    const t = truth[name];
    const basis = (flag("basis") as "standalone" | "consolidated" | undefined) ?? t?.basis ?? "consolidated";
    let result: ReturnType<typeof autofillFromPdfPages> | null = null, statementError = "";
    try { result = autofillFromPdfPages(pages, { preferredBasis: basis }); } catch (e) { statementError = (e as Error).message; }
    const notes = readAnnualNotes(pages);
    const t2 = Date.now();

    coverage.push([name, String(pages.length), ...NOTE_KINDS.map((k) => String(notes.read[k])), String(notes.findings.filter((f) => f.severity === "high").length), String(notes.findings.filter((f) => f.severity === "medium").length), `${((t2 - t1) / 1000).toFixed(1)}s`]);

    // ---- backtest: flagged = at least one high finding from the notes, or an auditor's report that is not unmodified or carries a going-concern paragraph
    const spec = backtestSpec[name];
    if (spec) {
      const ac = result?.annual_report_checks;
      const auditorHigh = ac && (ac.opinion === "qualified" || ac.opinion === "adverse" || ac.opinion === "disclaimer" || ac.findings.some((f) => f.severity === "high"));
      const high = notes.findings.filter((f) => f.severity === "high").length + (auditorHigh ? 1 : 0);
      const top = notes.findings.find((f) => f.severity === "high") ?? null;
      const flags = [...notes.findings.filter((f) => f.severity === "high").map((f) => `${f.note}:${f.id}`), ...(auditorHigh ? ["auditor_report"] : [])];
      // Amendment (i): early signs only, from the notes and from the statements this report prints (its year against the year before).
      let signs: ReturnType<typeof figureSigns> = [], signs3: ReturnType<typeof figureSigns> = [];
      let cash: number | null = null, debt: number | null = null;
      let cur0: FinancialStatement | null = null, prior0: FinancialStatement | null = null, parent0: { cur: FinancialStatement; prior: FinancialStatement | null } | null = null;
      const years = (r: NonNullable<typeof result>, b: string, strict = false) => {
        const ws = { currency_unit: "INR_CRORE", comparison_basis: b, fiscal_year_start_month: 4 } as unknown as Workspace;
        return planImport([{ name: `${name}.pdf (${b})`, result: r, unit: r.unit.unit! }], ws, []).filter((x) => x.statement && x.period_type === "FY" && (!strict || x.basis === b))
          .map((x) => x.statement as unknown as FinancialStatement).sort((a, c) => c.period_end_date.localeCompare(a.period_end_date));
      };
      if (result?.unit.unit) {
        const fy = years(result, basis);
        const lender = isLenderReport(pages);
        if (fy[0]) {
          signs = figureSigns(fy[0], fy[1] ?? null, lender);
          // Amendment (j): the parent's own figures from the same report, when the signs are read from the group's.
          let parent: { cur: FinancialStatement; prior: FinancialStatement | null } | null = null;
          if (basis === "consolidated") {
            let sa: ReturnType<typeof autofillFromPdfPages> | null = null;
            try { sa = autofillFromPdfPages(pages, { preferredBasis: "standalone" }); } catch { sa = null; }
            const sy = sa?.unit.unit ? years(sa, "standalone", true) : [];
            if (sy[0] && sy[0].period_end_date === fy[0].period_end_date) parent = { cur: sy[0], prior: sy[1] ?? null };
          }
          signs3 = figureSigns(fy[0], fy[1] ?? null, lender, { parent, growthAdjusted: true });
          cash = fy[0].cash_and_equivalents ?? null; debt = fy[0].total_debt ?? null;
          cur0 = fy[0]; prior0 = fy[1] ?? null; parent0 = parent;
        }
      }
      const ev = earlyVerdict(notes.findings, signs);
      const ev2 = earlyVerdictV2(notes.findings, signs);
      const ev3 = earlyVerdictV3(notes.findings, signs3, cash, debt);
      const ev4 = earlyVerdictV4(notes.findings, signs3, cash, debt);
      const base = baselineFlags(cur0, isLenderReport(pages));
      // The inputs of the early verdicts, kept so the regression tests (tests/sentinel/early-regressions.test.ts) re-run them without the PDFs.
      earlyInputs.push({ file: name, label: spec.label, seen: !!spec.seen, not_counted: !!spec.not_counted, lender: isLenderReport(pages), findings: notes.findings.map((f) => ({ id: f.id, severity: f.severity })), cur: cur0, prior: prior0, parent: parent0, cash, debt });
      backtest.push({ file: name, label: spec.label, before: spec.before, hard: spec.hard, seen: spec.seen, not_counted: spec.not_counted, flags, early: ev.flagged, early_reasons: ev.reasons, early_v2: ev2.flagged, early_v3: ev3.flagged, early_v3_reasons: ev3.reasons, early_v4: ev4.flagged, baseline_icr: base.icr, baseline_altman: base.altman, baseline_either: base.either, high, medium: notes.findings.filter((f) => f.severity === "medium").length, flagged: high > 0, top: auditorHigh && !top ? `auditor's report: ${ac!.opinion}` : top ? `[${NOTE_LABEL[top.note]}] p.${top.page} ${top.title}` : null, not_read: NOTE_KINDS.filter((k) => notes.read[k] === 0).map((k) => NOTE_LABEL[k]) });
    }

    // ---- sheet rows
    const ageing = readReceivablesAgeing(pages);
    for (const a of ageing) { const s = summariseTable(a); sheet.push({ file: name, reader: "ageing", page: a.page, what: `receivables ageing table (year ${a.year_hint ?? "?"})`, values: `gross ${a.total[a.total.length - 1]}; allowance ${a.allowance ?? "-"}; over 1y ${s?.over_1y != null ? pct(s.over_1y) : "-"}; ${a.rows.length} rows, ${a.rows_rejected} rejected`, source: a.excerpt }); }
    for (const r of readReportedRatios(pages)) sheet.push({ file: name, reader: "ratios", page: r.page, what: r.label, values: `${r.current} (last year ${r.previous}; printed variance ${r.printed_variance ?? "-"} ${r.variance_kind ?? ""}; ${r.basis ?? "basis unknown"})`, source: r.source });
    for (const c of readCaro(pages)) for (const cl of c.clauses) sheet.push({ file: name, reader: "caro", page: cl.page, what: `clause (${cl.id}) ${cl.title} [${c.scope}]`, values: cl.status, source: cl.excerpt });
    for (const i of readContingentLiabilities(pages)) sheet.push({ file: name, reader: "contingent", page: i.page, what: `${i.kind}: ${i.subject ?? ""}`, values: `${i.current}${i.prior != null ? ` / ${i.prior}` : ""} ${i.unit ?? ""}`, source: i.text });
    for (const m of readMaturities(pages)) for (const r of m.rows.filter((x) => x.kind !== "other")) sheet.push({ file: name, reader: "maturity", page: m.page, what: `${r.kind}: ${r.label} (year ${m.year_hint ?? "?"})`, values: `${JSON.stringify(r.buckets)} total ${r.total} ${m.unit ?? ""}`, source: r.text });
    for (const t of readRelatedParties(pages)) for (const r of t.rows.filter((x) => x.kind !== "other")) sheet.push({ file: name, reader: "related_parties", page: t.page, what: `${r.kind}: ${r.label} (year ${t.year_hint ?? "?"})`, values: `${JSON.stringify(r.columns)} total ${r.total}`, source: r.text });
    for (const f of notes.findings) sheet.push({ file: name, reader: "finding", page: f.page, what: `[${f.severity}] ${f.title}`, values: f.id, source: f.detail });

    // ---- tie-outs
    const tos = ageing.map((a) => tieOutAgeing(a, pages.find((p) => p.num === a.page)));
    const tied = tos.filter((x) => x.status === "tied").length, no = tos.filter((x) => x.status === "no_match").length, nt = tos.filter((x) => x.status === "not_testable").length;
    tie.push(`| ${name} | ${ageing.length} | ${tied} | ${no} | ${nt} | ${tos.filter((x) => x.status === "no_match").map((x) => `p${x.page}`).join(", ") || "-"} |`);
    const caro = readCaro(pages).filter((c) => c.clauses_found.length > 1);
    const clauses = caro.length ? `${caro[0].clauses_found.length} clauses (${caro[0].scope})` : "annexure not found";

    // ---- statement figures against typed truth
    if (t && result) {
      const p = result.periods.find((x) => x.period_label === t.period && (x.basis === basis || x.basis == null));
      const got = Object.fromEntries(Object.keys(t.fields).map((k) => [k, (p?.fields as Record<string, { value: number } | undefined>)?.[k]?.value ?? null]));
      const cmp = compareFields(t.fields, got);
      const s = summariseComparison(cmp);
      figs.push(`| ${name} | ${t.period} ${basis} | ${s.n} | ${s.match} | ${s.wrong} | ${s.missing} | ${pct(s.n ? s.match / s.n : null)} (${s.interval ? `${pct(s.interval[0])}-${pct(s.interval[1])}` : "n/a"}) | ${cmp.filter((c) => c.status === "wrong").map((c) => `${c.field}: got ${c.got}, typed ${c.expected}`).slice(0, 6).join("; ") || "-"} |`);
    } else if (t && !result) figs.push(`| ${name} | ${t.period} ${basis} | ${Object.keys(t.fields).length} | 0 | 0 | ${Object.keys(t.fields).length} | 0% | the statement reader failed: ${statementError.slice(0, 120)} |`);

    findingsMd.push(`### ${name} (${clauses})`, "");
    const shown = notes.findings.filter((f) => f.severity !== "info");
    findingsMd.push(shown.length ? shown.map((f) => `- **${f.severity}** [${NOTE_LABEL[f.note]}] p.${f.page}: ${f.title}`).join("\n") : "- nothing at high or medium", "", `- statement reader: ${result ? `${result.periods.length} period(s) read in ${((t1 - t0) / 1000).toFixed(1)}s load + ${((t2 - t1) / 1000).toFixed(1)}s read` : `failed (${statementError.slice(0, 100)})`}`, "");
  }

  md.push("## What each reader found, per report", "", "A zero means the reader did not recognise that note in that report. It is not a statement that the note is clean.", "",
    `| Report | Pages | ${NOTE_KINDS.map((k) => NOTE_LABEL[k]).join(" | ")} | High | Medium | Time |`, `|---|---|${NOTE_KINDS.map(() => "---").join("|")}|---|---|---|`, ...coverage.map((r) => `| ${r.join(" | ")} |`), "",
    "## Tie-outs: receivables gross less allowance against the net figure printed on the page", "", "| Report | Tables | Tied | No match | Not testable | No-match pages |", "|---|---|---|---|---|---|", ...tie, "",
    "No match is not proof of an error (a report may print its net on another page); it is the list to look at first.", "");
  if (figs.length) md.push("## Statement figures against figures typed from the filing", "", "| Report | Period | Fields | Match | Wrong | Missing | Match rate (95% interval) | Wrong values |", "|---|---|---|---|---|---|---|---|", ...figs, "", "A missing figure is a gap; a wrong one is a danger. Both are counted against the reader.", "");
  if (backtest.length) {
    const b = summariseBacktest(backtest);
    const r = (x: { n: number; flagged: number; rate: number | null; interval: [number, number] | null }) => `${x.flagged} of ${x.n} (${pct(x.rate)}; 95% interval ${x.interval ? `${pct(x.interval[0])}-${pct(x.interval[1])}` : "n/a"})`;
    md.push("## Backtest (pre-registered protocol: docs/backtest/PROTOCOL.md)", "", `- Cases flagged before the event: **${r(b.catch)}**`, `  - cases the readers were never tuned on: **${r(b.catch_unseen)}**`, `  - cases the readers were tuned on (shows the layout is read, not that a new failure would be caught): ${r(b.catch_seen)}`, `- Controls flagged (false alarms): **${r(b.false_alarm)}**`, `- Hard controls (distressed, survived) flagged: ${r(b.hard_controls)}`, "",
      "### Early signs only (amendment i, written before this was run)", "", "The same reports, counting only signs that come before an admitted default: the CARO default and unpaid-dues answers, a modified audit opinion and a lender's own bad-loan disclosures are left out, and signs read from the statements are added. In-sample: the rules were written by someone who had seen these reports.", "",
      `- Cases flagged early: **${r(b.early.catch)}**`, `  - unseen cases: **${r(b.early.catch_unseen)}**`, `- Controls flagged early (false alarms): **${r(b.early.false_alarm)}**`, `- Hard controls flagged early: ${r(b.early.hard_controls)}`, "",
      "The early-v2 rule (PROTOCOL-v2.md: interest cover under one is high only two years running), on the same reports. Also in-sample, since it was written after amendment (i)'s run; it is here so the v2 test can be compared with it, not as evidence.", "",
      `- Cases flagged early-v2: ${r(b.early_v2.catch)}`, `- Controls flagged early-v2: ${r(b.early_v2.false_alarm)}`, "",
      "The early-v3 rule (AMENDMENT-2026-12-30-j.md: early-v2, plus a strong parent, the auditor's answer, cash against short-term debt and growth-adjusted receivables). In-sample: its causes were found on these reports. The reader fixes of rules 2 and 5 apply to every measure in this run.", "",
      `- Cases flagged early-v3: ${r(b.early_v3.catch)}`, `  - unseen cases: ${r(b.early_v3.catch_unseen)}`, `- Controls flagged early-v3: ${r(b.early_v3.false_alarm)}`, "",
      "The early-v4 rule (AMENDMENT-2026-12-30-k.md, written after seeing early-v3's result: a group-only sign does not count towards two medium signs). In-sample.", "",
      `- Cases flagged early-v4: ${r(b.early_v4.catch)}`, `  - unseen cases: ${r(b.early_v4.catch_unseen)}`, `- Controls flagged early-v4: ${r(b.early_v4.false_alarm)}`, "",
      "### The plain checks Sentinel has to beat (amendment l)", "", "Worked out from the same statement year Sentinel judged. A check that cannot be worked out (a lender, a missing figure) counts as not flagged and is counted apart. Adds: cases Sentinel's rule flags that the plain check does not. Misses: the reverse.", "",
      "| Plain check | Cases flagged | Controls flagged | Not worked out (cases, controls) | Sentinel's flag rule adds | misses | Early-v4 adds | misses |", "|---|---|---|---|---|---|---|---|",
      ...(["icr", "altman", "either"] as const).map((k) => { const x = b.baselines[k]; const nm = BASELINE_NAMES[k];
        return `| ${nm} | ${r(x.catch)} | ${r(x.false_alarm)} | ${x.not_worked_out.cases}, ${x.not_worked_out.controls} | ${x.vs_flagged.adds.length} | ${x.vs_flagged.misses.length} | ${x.vs_early_v4.adds.length} | ${x.vs_early_v4.misses.length} |`; }), "",
      ...(b.by_before.length ? ["Cases by which report before the event (PROTOCOL-v2 reports them apart):", "", "| Report before the event | Sentinel's flag rule | Early-v4 | Interest cover below 1 |", "|---|---|---|---|",
        ...b.by_before.map((x) => `| ${x.before === "one" ? "The last one" : "The one before that"} | ${r(x.flagged)} | ${r(x.early_v4)} | ${r(x.icr)} |`), ""] : []),
      "| Report | Label | Flagged early | Signs |", "|---|---|---|---|", ...backtest.filter((x) => !x.not_counted).map((x) => `| ${x.file} | ${x.label} | ${x.early ? "yes" : "no"} | ${(x.early_reasons ?? []).join(", ") || "-"} |`), "",
      ...(b.left_out.length ? ["Run but left out of every rate above, because the protocol counts only a company with a dated failure and a report published before it:", "", ...b.left_out.map((x) => `- ${x.file} (${x.flagged ? "flagged" : "not flagged"}): ${x.why}.`), ""] : []),
      "| Report | Label | High | Medium | Flagged | Top finding | Readers that did not recognise their note |", "|---|---|---|---|---|---|---|", ...backtest.map((x) => `| ${x.file} | ${x.label}${x.hard ? " (hard)" : ""}${x.label === "case" ? (x.seen ? " (tuned on)" : " (unseen)") : ""} | ${x.high} | ${x.medium} | ${x.flagged ? "yes" : "no"} | ${x.top ?? "-"} | ${x.not_read.join(", ") || "-"} |`), "",
      "With this few reports the intervals are wide. This shows whether the idea is worth pursuing; it does not establish an accuracy.", "",
      "### Which check raised each flag", "", "A check that fires on controls about as often as on cases is noise. Controls are healthy companies, so every count in the Controls column is a false alarm.", "",
      "| Check | Cases | Controls | Controls it fired on |", "|---|---|---|---|", ...(b.by_check.length ? b.by_check.map((c) => `| ${c.check} | ${c.cases} | ${c.controls} | ${c.control_files.join(", ") || "-"} |`) : ["| - | 0 | 0 | - |"]), "");
    fs.writeFileSync(path.join(out, "backtest.json"), JSON.stringify({ run_on: new Date().toISOString().slice(0, 10), summary: b, rows: backtest }, null, 2));
    fs.writeFileSync(path.join(out, "early-inputs.json"), JSON.stringify({ run_on: new Date().toISOString().slice(0, 10), rows: earlyInputs }));
  }
  md.push("## Findings raised (high and medium)", "", ...findingsMd, "## What this scorecard does not show", "",
    "- Precision of the findings. That needs a person to look at `items.csv` against the PDF and fill the verdict column; then run `npm run score:notes -- --marked items.csv`.",
    "- Recall. Nobody has listed every receivables table, CARO answer or contingent liability in these reports, so what was missed is unknown.",
    "- Anything about reports that were not in the folder. The author chose these; a different set will give different numbers.", "");
  fs.writeFileSync(path.join(out, "scorecard.md"), md.join("\n"));
  fs.writeFileSync(path.join(out, "items.csv"), toCsv(sheet));
  console.log(`Wrote ${path.join(out, "scorecard.md")} and ${path.join(out, "items.csv")} (${sheet.length} items to check).`);
}

main().catch((e) => { console.error(e); process.exit(1); });
