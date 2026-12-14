// Builds and runs the bank statement PDF check (check-bank-pdf.ts) with the project's own TypeScript,
// the same throwaway-compile pattern as test-sentinel.mjs.
//
//   npm run check:bank-pdf -- <file.pdf | folder>
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
const build = spawnSync(process.execPath, [tsc, "-p", join(root, "scripts", "tsconfig.check-bank-pdf.json")], {
  stdio: "inherit",
  cwd: root,
});
if (build.status !== 0) {
  console.error("TypeScript build of the bank PDF check failed.");
  process.exit(build.status ?? 1);
}

const entry = join(root, "node_modules", ".cache", "check-bank-pdf", "scripts", "check-bank-pdf.js");
const run = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], { stdio: "inherit", cwd: root });
process.exit(run.status ?? 1);
