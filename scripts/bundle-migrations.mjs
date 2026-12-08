// Joins the Sentinel migrations into one file, in order, to paste into the Supabase SQL editor in one go.
//
//   npm run migrations:bundle                 writes supabase/sentinel-migrations.bundle.sql (not committed; rebuilt on demand)
//   npm run migrations:bundle -- --with-rls   also includes the PROPOSED row-level-security file
//
// The row-level-security file is left out by default: it is a proposal that must be reviewed against the live schema and tried on a copy first
// (see its header). Every other migration is safe to run twice. The base tables (sentinel_workspaces, sentinel_statements) are not created here:
// they are in the live database already, and their definitions are not in this repository.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "supabase", "migrations");
const withRls = process.argv.includes("--with-rls");

export function migrationFiles({ withRls = false } = {}) {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql") && (withRls || !/_rls_proposed\.sql$/.test(f))).sort();
}

export function buildBundle(opts) {
  const files = migrationFiles(opts);
  const parts = [
    `-- Sentinel migrations, ${files.length} files in order. Built by scripts/bundle-migrations.mjs.`,
    `-- Run this in the Supabase SQL editor. Every file below is safe to run twice.`,
    opts?.withRls ? "-- Includes the PROPOSED row-level-security file: review it first (see its header)." : "-- The proposed row-level-security file is NOT included (use --with-rls after reviewing it).",
    "",
  ];
  for (const f of files) parts.push(`-- ===== ${f} =====`, fs.readFileSync(path.join(dir, f), "utf8").trimEnd(), "");
  return parts.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(root, "supabase", "sentinel-migrations.bundle.sql");
  fs.writeFileSync(out, buildBundle({ withRls }));
  console.log(`Wrote ${path.relative(root, out)} (${migrationFiles({ withRls }).length} files${withRls ? ", with the proposed RLS file" : ", RLS proposal left out"}).`);
}
