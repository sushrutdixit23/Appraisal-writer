// Reads a company's XBRL file and its annual-report PDF with Sentinel's own readers and compares the statement figures line by line.
// See app/sentinel/lib/evaluation/xbrlCheck.ts for what agreement does and does not show.
//
//   npm run xbrl:check -- <file.xml> <report.pdf> [--basis consolidated|standalone] [--tolerance 0.005]
//
// Exits 1 if any line differs, so it can gate a check. Reading is by rules, no model, no network.

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { readFileToResult } from "../app/sentinel/lib/autofill/readFile";
import { compareReadings, formatReport } from "../app/sentinel/lib/evaluation/xbrlCheck";

const argv = process.argv.slice(2);
const flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const files = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--")));

async function main() {
  if (files.length !== 2) {
    console.error("Usage: npm run xbrl:check -- <file.xml> <report.pdf> [--basis consolidated|standalone] [--tolerance 0.005]");
    process.exit(2);
  }
  const basis = flag("basis") as "consolidated" | "standalone" | undefined;
  if (basis && basis !== "consolidated" && basis !== "standalone") { console.error("--basis must be consolidated or standalone."); process.exit(2); }
  const [xmlPath, pdfPath] = files;
  const opts = { preferredBasis: basis ?? null };
  const xbrl = await readFileToResult(readFileSync(xmlPath), basename(xmlPath), "application/xml", { ...opts, sourceFile: basename(xmlPath) });
  const pdf = await readFileToResult(readFileSync(pdfPath), basename(pdfPath), "application/pdf", { ...opts, sourceFile: basename(pdfPath) });
  const report = compareReadings(xbrl, pdf, { tolerance: flag("tolerance") ? Number(flag("tolerance")) : undefined });
  console.log(formatReport(report));
  process.exit(report.differ > 0 || report.compared === 0 ? 1 : 0);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(2); });
