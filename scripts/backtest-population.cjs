/* eslint-disable @typescript-eslint/no-require-imports */
// Back-test v2: the population of failures from IBBI's own lists, and the annual reports to download for each (docs/backtest/PROTOCOL-v2.md).
//
//   node scripts/backtest-population.cjs <folder with IBBI's list PDFs>            writes docs/backtest/v2/population.csv and prints the download list
//   node scripts/backtest-population.cjs <IBBI folder> --check <folder of reports>  says which of the chosen reports are not in the folder yet
//
// Name the IBBI PDFs so the list type is in the name: "resolution" or "liquidation" (for example ibbi-resolution-2025-09.pdf). Run `npm run test:sentinel`
// once first, so the compiled library exists.

const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const lib = path.join(root, "node_modules/.cache/sentinel-tests/app/sentinel/lib");
const { readIbbiList, buildPopulation } = require(path.join(lib, "evaluation/population.js"));
const { PDFParse } = require(path.join(root, "node_modules/pdf-parse"));

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const SIZE = 30, FROM = "2019-04-01", TO = "2024-03-31";

(async () => {
  const dir = args.find((a) => !a.startsWith("--") && fs.existsSync(a) && fs.statSync(a).isDirectory());
  if (!dir) { console.error("Usage: node scripts/backtest-population.cjs <folder of IBBI list PDFs> [--check <folder of annual reports>]"); process.exit(2); }
  const rows = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.toLowerCase().endsWith(".pdf"))) {
    const list = /resolution/i.test(f) ? "resolution" : /liquidation/i.test(f) ? "liquidation" : "unknown";
    const parser = new PDFParse({ data: fs.readFileSync(path.join(dir, f)) });
    const text = (await parser.getText()).pages.map((p) => p.text).join("\n");
    await parser.destroy();
    const got = readIbbiList(text, list);
    console.log(`${f}: ${got.length} rows (${list})`);
    rows.push(...got);
  }
  const already = Object.values(JSON.parse(fs.readFileSync(path.join(root, "docs/backtest/backtest.json"), "utf8"))).map((x) => x.company);
  const p = buildPopulation(rows, { from: FROM, to: TO, exclude: already, size: SIZE });
  console.log(`\n${p.eligible} listed companies began insolvency between ${FROM} and ${TO} and have not been read yet; the fixed sample takes ${p.chosen.length}.\n`);
  const out = path.join(root, "docs/backtest/v2");
  fs.mkdirSync(out, { recursive: true });
  const csv = ["company,cin,commenced,list,report,fy_end,file"];
  for (const c of p.chosen) for (const r of c.reports) csv.push([JSON.stringify(c.company), c.cin, c.commenced, c.list, r.label, r.fy_end, `${r.file}.pdf`].join(","));
  fs.writeFileSync(path.join(out, "population.csv"), csv.join("\n") + "\n");
  // The labels the run and scripts/lead-time.cjs read (amendment l): one entry per report, the event being IBBI's commencement date. Controls are added by
  // hand to the same file from v2/controls.csv, before any report is read.
  const labelsPath = path.join(out, "backtest.json");
  const labels = fs.existsSync(labelsPath) ? JSON.parse(fs.readFileSync(labelsPath, "utf8")) : {};
  for (const c of p.chosen) for (const r of c.reports) labels[r.file] = { label: "case", company: c.company, fy: r.label, event: c.commenced, published: null, seen: false, cin: c.cin, before: c.reports.indexOf(r) === 0 ? "one" : "two" };
  fs.writeFileSync(labelsPath, JSON.stringify(labels, null, 2) + "\n");
  const have = flag("check") ? new Set(fs.readdirSync(flag("check")).map((f) => f.toLowerCase())) : null;
  let missing = 0;
  for (const c of p.chosen) {
    console.log(`${c.company} (${c.cin}), insolvency began ${c.commenced}`);
    for (const r of c.reports) {
      const ok = have ? have.has(`${r.file}.pdf`) : null;
      if (ok === false) missing++;
      console.log(`   ${r.label} annual report -> save as ${r.file}.pdf${ok == null ? "" : ok ? "  [have it]" : "  [missing]"}`);
    }
  }
  if (have) console.log(`\n${missing} of ${p.chosen.length * 2} reports still to download.`);
  console.log(`\nWrote docs/backtest/v2/population.csv and docs/backtest/v2/backtest.json`);
})();
