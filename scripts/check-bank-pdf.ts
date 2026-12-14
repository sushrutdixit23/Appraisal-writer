// Reads real bank statement PDFs on this computer with the same reader the app uses and prints what it found, one
// line per file, so a layout the reader gets wrong shows up before anyone relies on it. Nothing is uploaded or saved,
// and no narration is printed.
//
//   npm run check:bank-pdf -- <file.pdf | folder> [more files or folders]
//
// [OK]   the file was read and its running balance follows from the transactions
// [MISS] the file could not be read, the balance breaks, or some lines were left out (the reason follows)
// [SKIP] not a PDF, or not taken for a bank statement

import fs from "node:fs";
import path from "node:path";
import { bankStatementType } from "../app/sentinel/lib/docs/bankStatement";
import { RawFileError, toRawFile } from "../app/sentinel/lib/docs/rawFile";
import { detectDocType } from "../app/sentinel/lib/docs/registry";

const args = process.argv.slice(2);
if (!args.length) { console.error("Usage: npm run check:bank-pdf -- <file.pdf | folder> [more]"); process.exit(1); }
const files: string[] = [];
for (const a of args) {
  if (!fs.existsSync(a)) { console.log(`[MISS] ${a}: not found`); continue; }
  if (fs.statSync(a).isDirectory()) for (const f of fs.readdirSync(a).sort()) files.push(path.join(a, f));
  else files.push(a);
}
const lakh = (v: unknown) => `${(Number(v) / 1e5).toFixed(2)} lakh`;

async function main() {
  let ok = 0, miss = 0, skip = 0;
  for (const f of files) {
    const name = path.basename(f);
    if (!/\.pdf$/i.test(f)) { console.log(`[SKIP] ${name}: not a PDF`); skip++; continue; }
    try {
      const raw = await toRawFile(fs.readFileSync(f), name, "application/pdf");
      const d = detectDocType(raw);
      if (d.status !== "matched" || d.type.id !== "bank_statement") {
        const bankScore = bankStatementType.sniff(raw);
        console.log(`[SKIP] ${name}: not taken for a bank statement (${d.status === "matched" ? `read as ${d.type.id}` : d.status}; bank score ${bankScore.toFixed(2)}). If it is one, the column heading was not found.`);
        skip++;
        continue;
      }
      const r = await bankStatementType.read(raw, { fyStartMonth: 4 });
      const chain = r.findings.find((x) => x.id === "bank.balance_chain");
      const leftOut = r.notes.filter((n) => /left out/.test(n));
      const s = r.summary;
      const line = `${name}: ${s.bank ?? "bank not named"}, ${s.account}, ${s.from} to ${s.to}, ${s.transactions} transactions, credits ${lakh(s.credits)}, debits ${lakh(s.debits)}`;
      const problems = [chain?.state === "finding" ? `${chain.title} (${chain.source_ref})` : "", chain?.state === "not_read" ? "no balance column, so nothing was checked" : "", ...leftOut].filter(Boolean);
      if (problems.length) { console.log(`[MISS] ${line}`); for (const p of problems) console.log(`         ${p}`); miss++; }
      else { console.log(`[OK]   ${line}`); ok++; }
      for (const n of r.notes.filter((n) => /PDF|sided|heading/.test(n))) console.log(`         ${n}`);
    } catch (e) {
      const msg = e instanceof RawFileError || e instanceof Error ? e.message : String(e);
      console.log(`[MISS] ${name}: ${msg}`);
      miss++;
    }
  }
  console.log(`\n${ok} OK, ${miss} MISS, ${skip} SKIP`);
}
main();
