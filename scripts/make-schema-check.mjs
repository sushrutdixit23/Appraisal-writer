// Writes supabase/compare-live-schema.sql: a query to paste into the Supabase SQL editor that lists every column the migrations in this repository
// expect on the sentinel_ tables and says, for each, whether the live database has it (and with the same type). The expected list is not written by
// hand: it is read from an embedded Postgres after every migration has been applied, so it can only drift if the migrations do (a test checks that).
//
//   npm run schema:check      rewrites the file
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildBundle } from "./bundle-migrations.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = path.join(root, "supabase", "compare-live-schema.sql");

export async function buildSchemaCheck() {
  const db = new PGlite();
  await db.exec(`create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$; create role authenticated; grant usage on schema auth to authenticated;`);
  await db.exec(buildBundle());
  const cols = (await db.query(`select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name like 'sentinel\\_%' order by table_name, ordinal_position`)).rows;
  const rls = (await db.query(`select relname, relrowsecurity from pg_class where relkind = 'r' and relname like 'sentinel\\_%' order by relname`)).rows;
  const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const colRows = cols.map((c) => `    (${q(c.table_name)}, ${q(c.column_name)}, ${q(c.data_type)}, ${q(c.is_nullable)})`).join(",\n");
  const rlsRows = rls.map((r) => `    (${q(r.relname)}, ${r.relrowsecurity})`).join(",\n");
  return `-- Compare the live database with what this repository's migrations expect. Read-only: it changes nothing.
-- Paste the whole file into the Supabase SQL editor and run it. Built by scripts/make-schema-check.mjs from the migrations themselves.
--
-- Result 1 (columns): only the rows that need a look.
--   MISSING IN LIVE   the app or a migration expects this column and the live table does not have it. Run the migrations, or fix the table.
--   TYPE DIFFERS      the column exists with another type. Decide which side is right before changing either.
--   NULLABLE DIFFERS  the column exists, but one side allows blanks and the other does not.
--   EXTRA IN LIVE     the live table has a column the repository does not know about. Usually harmless (something added by hand); the app ignores it.
-- No rows from Result 1 means the live columns match.
--
-- Result 2 (row-level security): the tables where the live setting differs from the migrations. The five core tables are expected to be "on" only
-- after 20261027000000_sentinel_rls.sql has been run (see docs/sentinel-tech-checklist.md, C3).

with expected(table_name, column_name, data_type, is_nullable) as (
  values
${colRows}
), live as (
  select table_name::text, column_name::text, data_type::text, is_nullable::text
  from information_schema.columns
  where table_schema = 'public' and table_name like 'sentinel\\_%'
), tables_expected as (select distinct table_name from expected)
select coalesce(e.table_name, l.table_name) as table_name,
       coalesce(e.column_name, l.column_name) as column_name,
       case when l.column_name is null then 'MISSING IN LIVE'
            when e.column_name is null then 'EXTRA IN LIVE'
            when e.data_type <> l.data_type then 'TYPE DIFFERS'
            else 'NULLABLE DIFFERS' end as problem,
       e.data_type as expected_type, l.data_type as live_type,
       e.is_nullable as expected_nullable, l.is_nullable as live_nullable
from expected e
full join live l on l.table_name = e.table_name and l.column_name = e.column_name
where (e.column_name is null and l.table_name in (select table_name from tables_expected))
   or l.column_name is null
   or e.data_type <> l.data_type
   or e.is_nullable <> l.is_nullable
order by 1, 3, 2;

with expected_rls(table_name, rls_on) as (
  values
${rlsRows}
)
select e.table_name, e.rls_on as expected_by_migrations, c.relrowsecurity as live_rls_on
from expected_rls e
left join pg_class c on c.relname = e.table_name and c.relkind = 'r'
where c.relrowsecurity is distinct from e.rls_on
order by 1;
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(OUT, await buildSchemaCheck());
  console.log(`Wrote ${path.relative(root, OUT)}.`);
}
