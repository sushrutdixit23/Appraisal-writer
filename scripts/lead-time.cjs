#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */
// How early would Sentinel have warned? For every back-test case (a company that later defaulted, was referred for insolvency or was downgraded), the months
// between the annual report Sentinel read and the event, and whether Sentinel raised a high finding on it.
//
//   node scripts/lead-time.cjs <run>/backtest.json [docs/backtest/backtest.json] > docs/backtest/lead-time.md
//
// <run>/backtest.json is the output of `npm run score:notes -- <pdfs> --backtest docs/backtest/backtest.json --out <run>`.
// The report's publication date is the one recorded in the back-test file. Where none is recorded it is taken as 30 September after the year end (the
// usual date for an Indian annual report), and the table says it is an estimate. The events and their dates are the ones in the back-test file, with its sources.

const fs = require("node:fs");
const path = require("node:path");

const runPath = process.argv[2];
const labelsPath = process.argv[3] || path.join(__dirname, "..", "docs", "backtest", "backtest.json");
if (!runPath) {
  console.error("usage: node scripts/lead-time.cjs <run>/backtest.json [labels]");
  process.exit(1);
}
const run = JSON.parse(fs.readFileSync(runPath, "utf8"));
const labels = JSON.parse(fs.readFileSync(labelsPath, "utf8"));
const rows = new Map(run.rows.map((r) => [String(r.file).replace(/\.pdf$/, ""), r]));

const months = (a, b) => Math.round(((new Date(b) - new Date(a)) / (1000 * 60 * 60 * 24 * 30.44)) * 10) / 10;
const fyEnd = (fy) => {
  const m = /FY(\d{4})-(\d{2})/.exec(fy || "");
  return m ? `${Number(m[1]) + 1}-03-31` : null;
};

const out = [];
for (const [id, l] of Object.entries(labels)) {
  if (l.label !== "case" || !l.event) continue;
  const r = rows.get(id);
  if (!r) continue; // the report was not in the run (no PDF)
  const end = fyEnd(l.fy);
  const published = l.published || (end ? `${end.slice(0, 4)}-09-30` : null);
  if (!published) continue;
  out.push({ id, company: l.company, fy: l.fy, published, estimated: !l.published, event: l.event, lead: months(published, l.event), flagged: !!r.flagged, early: r.early_v4 == null ? null : !!r.early_v4, icr: r.baseline_icr ?? null, high: r.high ?? 0, top: typeof r.top === "string" ? r.top : null });
}
out.sort((a, b) => b.lead - a.lead);

const flagged = out.filter((o) => o.flagged && o.lead > 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const med = median(flagged.map((o) => o.lead));

const lines = [];
lines.push("# How early would Sentinel have warned?");
lines.push("");
lines.push(`Run: \`${path.basename(path.dirname(runPath))}\` (${run.run_on ?? "date not recorded"}). Made by \`node scripts/lead-time.cjs\`; do not edit by hand.`);
lines.push("");
lines.push(`Of ${out.length} reports of companies that later defaulted or were referred for insolvency, Sentinel raised a finding on ${out.filter((o) => o.flagged).length}. On those, the report it read was public a median of **${med == null ? "-" : med.toFixed(1)} months** before the event.`);
lines.push("");
lines.push("A report Sentinel did not flag is listed too: a miss is part of the result. The lead time is the time an analyst had, from the report being public to the event, not a forecast that Sentinel would have prevented anything.");
lines.push("");
const yn = (v) => (v == null ? "-" : v ? "yes" : "no");
lines.push("| Company | Report | Public on | Event | Months before | Sentinel flagged | Early signs (v4) | Interest cover below 1 | First high finding |");
lines.push("|---|---|---|---|---|---|---|---|---|");
for (const o of out) {
  lines.push(`| ${o.company} | ${o.fy} | ${o.published}${o.estimated ? " (estimated)" : ""} | ${o.event} | ${o.lead > 0.5 ? o.lead.toFixed(1) : "none: the report came out at or after the event"} | ${o.flagged ? `yes (${o.high} high)` : "no"} | ${yn(o.early)} | ${yn(o.icr)} | ${(o.top ?? "-").replace(/\|/g, "/").slice(0, 110)} |`);
}
lines.push("");
lines.push("Estimated publication dates are 30 September after the year end, the usual date for an Indian annual report. Events and their dates are the ones recorded in docs/backtest/backtest.json, with the sources listed there.");
process.stdout.write(lines.join("\n") + "\n");
