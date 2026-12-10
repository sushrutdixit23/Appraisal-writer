// Joins the Sentinel migrations into one file, in order, to paste into the Supabase SQL editor in one go.
//
//   npm run migrations:bundle                 writes supabase/sentinel-migrations.bundle.sql (not committed; rebuilt on demand)
//
// The bundle starts with the five base tables (20261026000000, "create table if not exists", so it does nothing to a database that already has
// them) and includes the row-level-security file (20261027000000). That file makes the five core tables read-only from the browser; read its
// header and run the two-account check in docs/sentinel-tech-checklist.md (C3) before pasting the bundle into the live database.
// Every file is safe to run twice.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "supabase", "migrations");

export function migrationFiles() {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
}

export function buildBundle() {
  const files = migrationFiles();
  const parts = [
    `-- Sentinel migrations, ${files.length} files in order. Built by scripts/bundle-migrations.mjs.`,
    `-- Run this in the Supabase SQL editor. Every file below is safe to run twice.`,
    `-- It includes row-level security on the five core tables: read the header of 20261027000000_sentinel_rls.sql and run the two-account check first.`,
    "",
  ];
  for (const f of files) parts.push(`-- ===== ${f} =====`, fs.readFileSync(path.join(dir, f), "utf8").trimEnd(), "");
  return parts.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(root, "supabase", "sentinel-migrations.bundle.sql");
  fs.writeFileSync(out, buildBundle());
  console.log(`Wrote ${path.relative(root, out)} (${migrationFiles().length} files).`);
}
