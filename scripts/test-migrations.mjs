// Runs the Supabase migrations in supabase/migrations against an embedded Postgres (PGlite) with a stand-in for
// Supabase's auth.uid(), and checks what they promise: safe to run twice, the audit trigger records a signed-in
// browser's writes (and not server writes), row-level security lets the right people read and write, and the added
// columns work with the trigger. It does not replace trying them on a copy of the real database.
//
//   npm run test:migrations
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { buildBundle } from "./bundle-migrations.mjs";
import { buildSchemaCheck, OUT as SCHEMA_CHECK_FILE } from "./make-schema-check.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase", "migrations") + path.sep;

async function auditMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid, is_public_reference boolean default false);
  create table sentinel_statements (id uuid primary key default gen_random_uuid(), workspace_id uuid, period_label text, basis text, revenue_from_operations numeric, profit_after_tax numeric, updated_at timestamptz default now());
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261028000000_sentinel_audit.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on sentinel_statement_changes, sentinel_field_sources to authenticated`); // Supabase grants new public tables by default; RLS must be what blocks writes
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const rows = async () => (await db.query(`select action, changed_by, via, changes from sentinel_statement_changes order by changed_at, id`)).rows;

// server-route style write: no person -> trigger records nothing
await db.exec(`set test.uid = ''`);
await db.query(`insert into sentinel_statements (workspace_id, period_label, basis, revenue_from_operations, profit_after_tax) values ('${ws}', 'FY25', 'consolidated', 100, 10)`);
assert.equal((await rows()).length, 0, "service-role write must not be recorded by the trigger");

// browser write by a person
await db.exec(`set test.uid = '${U1}'`);
const id = (await db.query(`insert into sentinel_statements (workspace_id, period_label, basis, revenue_from_operations, profit_after_tax) values ('${ws}', 'FY26', 'consolidated', 200, 20) returning id`)).rows[0].id;
await db.query(`update sentinel_statements set revenue_from_operations = 250, profit_after_tax = 20 where id = '${id}'`);
await db.query(`update sentinel_statements set profit_after_tax = 20 where id = '${id}'`); // no real change
await db.query(`delete from sentinel_statements where id = '${id}'`);
const r = await rows();
assert.deepEqual(r.map((x) => x.action), ["created", "updated", "deleted"]);
assert.ok(r.every((x) => x.via === "browser" && x.changed_by === U1));
assert.deepEqual(r[1].changes, { revenue_from_operations: { old: 200, new: 250 } }, "only the changed field, and not updated_at");
assert.equal(r[2].changes.deleted_row.period_label, "FY26", "a deleted row is kept");

// RLS: owner reads their history, another person reads none, nobody writes from the browser
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_statement_changes`)).rows.length, 3);
await db.exec(`set test.uid = '${U2}'`);
assert.equal((await db.query(`select * from sentinel_statement_changes`)).rows.length, 0);
await assert.rejects(db.query(`insert into sentinel_statement_changes (workspace_id, action, via) values ('${ws}', 'created', 'api')`));
await db.exec(`reset role`);
console.log("ok  audit migration");

}

async function otherMigrations() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid, is_public_reference boolean default false);
  create table sentinel_statements (id uuid primary key default gen_random_uuid(), workspace_id uuid, period_label text, basis text, revenue_from_operations numeric);
  grant usage on schema auth to authenticated;
`);
for (const f of ["20261028000000_sentinel_audit.sql", "20261029000000_sentinel_score_fields.sql", "20261030000000_sentinel_operating_metrics.sql"]) {
  const sql = fs.readFileSync(root + f, "utf8");
  await db.exec(sql); await db.exec(sql);
}
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const cols = (await db.query(`select column_name from information_schema.columns where table_name='sentinel_statements'`)).rows.map((r) => r.column_name);
for (const c of ["retained_earnings", "cost_of_goods_sold", "sga_expense"]) assert.ok(cols.includes(c), c);

const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const pub = (await db.query(`insert into sentinel_workspaces (owner_id, is_public_reference) values (null, true) returning id`)).rows[0].id;
await db.exec(`set test.uid = '${U1}'`);
// the audit trigger picks up the new columns without any change
const sid = (await db.query(`insert into sentinel_statements (workspace_id, period_label, basis) values ('${ws}','FY26','consolidated') returning id`)).rows[0].id;
await db.query(`update sentinel_statements set retained_earnings = 500 where id='${sid}'`);
const ch = (await db.query(`select changes from sentinel_statement_changes where action='updated'`)).rows;
assert.deepEqual(ch[0].changes, { retained_earnings: { old: null, new: 500 } });

// metrics RLS: owner writes and reads; other person reads nothing of it, writes nothing; reference readable by all
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
await db.query(`insert into sentinel_operating_metrics (workspace_id, period_label, metric, value, unit) values ('${ws}','Q3 FY26','attrition_pct', 13.5, '%')`);
await assert.rejects(db.query(`insert into sentinel_operating_metrics (workspace_id, period_label, metric, value) values ('${ws}','Q3 FY26','attrition_pct', 1)`), /duplicate key/);
await db.exec(`reset role`);
await db.query(`insert into sentinel_operating_metrics (workspace_id, period_label, metric, value) values ('${pub}','Q3 FY26','headcount', 300000)`);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U2}'`);
const seen = (await db.query(`select workspace_id from sentinel_operating_metrics`)).rows.map((r) => r.workspace_id);
assert.deepEqual(seen, [pub], "another person sees only the reference company's metrics");
await assert.rejects(db.query(`insert into sentinel_operating_metrics (workspace_id, period_label, metric, value) values ('${ws}','FY26','x',1)`), /row-level security/);
await assert.rejects(db.query(`insert into sentinel_operating_metrics (workspace_id, period_label, metric, value) values ('${pub}','FY26','x',1)`), /row-level security/);
console.log("ok  score-fields and operating-metrics migrations");

}

async function filingsAndDiscussionMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  create table sentinel_investigations (id uuid primary key default gen_random_uuid(), workspace_id uuid, period_label text);
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261107000000_sentinel_filings_and_discussion.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`); // Supabase grants new public tables by default; RLS must be what closes them
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const inv = (await db.query(`insert into sentinel_investigations (workspace_id, period_label) values ('${ws}','FY26') returning id`)).rows[0].id;

// one row per announcement, however many times the watcher sees it
const filing = `insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','n1','results','Financial Results','2026-10-09T17:05:11')`;
await db.query(filing);
await assert.rejects(db.query(filing), /duplicate key/);
await assert.rejects(db.query(`insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','n2','dividend','x','2026-10-09')`), /check constraint/);
assert.equal((await db.query(`select status from sentinel_filings`)).rows[0].status, "new");
// the risk-events migration widens the kinds, runs twice, and still refuses anything else
const risk = fs.readFileSync(root + "20261117000000_sentinel_filing_risk_events.sql", "utf8");
await db.exec(risk);
await db.exec(risk);
await db.query(`insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','n3','auditor_resigned','Resignation of Statutory Auditor','2026-10-10')`);
await assert.rejects(db.query(`insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','n4','dividend','x','2026-10-10')`), /check constraint/);
// the second widening adds late results and investigations, runs twice, keeps the earlier rows and still refuses anything else
const kinds = fs.readFileSync(root + "20261226000000_sentinel_filing_risk_kinds.sql", "utf8");
await assert.rejects(db.query(`insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','n5','results_delayed','x','2026-10-10')`), /check constraint/);
await db.exec(kinds);
await db.exec(kinds);
for (const [n, k] of [["n5", "results_delayed"], ["n6", "investigation"], ["n7", "pledge"]]) await db.query(`insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','${n}','${k}','x','2026-10-10')`);
await assert.rejects(db.query(`insert into sentinel_filings (workspace_id, external_id, kind, headline, filed_at) values ('${ws}','n8','dividend','x','2026-10-10')`), /check constraint/);

// comments: only the two author kinds; a review link needs an expiry and a unique token hash
await db.query(`insert into sentinel_comments (investigation_id, workspace_id, author_kind, author_label, body) values ('${inv}','${ws}','reviewer','CA Rao','Please check unbilled revenue.')`);
await assert.rejects(db.query(`insert into sentinel_comments (investigation_id, workspace_id, author_kind, author_label, body) values ('${inv}','${ws}','stranger','x','y')`), /check constraint/);
const link = `insert into sentinel_review_links (investigation_id, workspace_id, owner_id, token_hash, expires_at) values ('${inv}','${ws}','${U1}','h1', now() + interval '7 days')`;
await db.query(link);
await assert.rejects(db.query(link), /duplicate key/);

// closed to a signed-in browser: RLS is on and no policy exists, so a direct read sees nothing
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
for (const t of ["sentinel_filings", "sentinel_review_links", "sentinel_comments"]) {
  assert.equal((await db.query(`select * from ${t}`)).rows.length, 0, `${t} is closed to browser reads`);
}
await assert.rejects(db.query(`insert into sentinel_comments (investigation_id, workspace_id, author_kind, author_label, body) values ('${inv}','${ws}','owner','me','x')`), /row-level security/);
await db.exec(`reset role`);

// deleting the investigation takes its thread and links with it
await db.query(`delete from sentinel_investigations where id = '${inv}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_comments`)).rows[0].n, 0);
assert.equal((await db.query(`select count(*)::int as n from sentinel_review_links`)).rows[0].n, 0);
console.log("ok  filings and discussion migration");
}

async function estimatesMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261108000000_sentinel_estimates.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const ins = (metric, source, value = 1080, end = "2026-09-30") =>
  `insert into sentinel_estimates (workspace_id, owner_id, period_end_date, metric, source, value_cr) values ('${ws}','${U1}','${end}','${metric}','${source}',${value})`;
await db.query(ins("revenue", "consensus"));
await assert.rejects(db.query(ins("revenue", "consensus")), /duplicate key/, "one estimate per company, person, quarter, line and source");
await db.query(ins("revenue", "own")); // a different source is a different estimate
await db.query(ins("revenue", "consensus", 1100, "2026-12-31")); // so is a different quarter
await assert.rejects(db.query(ins("eps", "own")), /check constraint/);
await assert.rejects(db.query(ins("pat", "rumour")), /check constraint/);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_estimates`)).rows.length, 0, "closed to browser reads");
await assert.rejects(db.query(ins("pat", "own")), /row-level security/);
await db.exec(`reset role`);
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_estimates`)).rows[0].n, 0, "deleting the company takes its estimates");
console.log("ok  estimates migration");
}

async function transcriptsMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261109000000_sentinel_transcripts.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const ins = (end = "2026-09-30") => `insert into sentinel_transcripts (workspace_id, owner_id, period_end_date, items) values ('${ws}','${U1}','${end}','[{"topic":"outlook"}]'::jsonb)`;
await db.query(ins());
await assert.rejects(db.query(ins()), /duplicate key/, "one reading per company, person and quarter");
await db.query(ins("2026-06-30"));
assert.deepEqual((await db.query(`select items from sentinel_transcripts limit 1`)).rows[0].items, [{ topic: "outlook" }]);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_transcripts`)).rows.length, 0, "closed to browser reads");
await assert.rejects(db.query(ins("2026-03-31")), /row-level security/);
await db.exec(`reset role`);
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_transcripts`)).rows[0].n, 0);
console.log("ok  transcripts migration");
}

async function annualChecksMigration() {
const db = new PGlite();
await db.exec(`create table sentinel_statements (id uuid primary key default gen_random_uuid(), period_label text, key_audit_matters_text text);`);
const sql = fs.readFileSync(root + "20261110000000_sentinel_annual_report_checks.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.query(`insert into sentinel_statements (period_label, annual_report_checks) values ('FY26', '{"o":"unmodified","f":[]}')`);
assert.equal((await db.query(`select annual_report_checks from sentinel_statements`)).rows[0].annual_report_checks, '{"o":"unmodified","f":[]}');
console.log("ok  annual-report checks migration");
}

async function holdingsMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261113000000_sentinel_holdings.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const ins = (owner, qty, cost = "null") => `insert into sentinel_holdings (owner_id, workspace_id, quantity, avg_cost) values ('${owner}','${ws}',${qty},${cost})`;
await db.query(ins(U1, 10, 250));
await db.query(ins(U2, 5)); // another person may hold the same company
await assert.rejects(db.query(ins(U1, 20)), /unique/); // one row per person and company
await assert.rejects(db.query(ins(U2, 0).replace(U2, "33333333-3333-3333-3333-333333333333")), /check constraint/);
await assert.rejects(db.query(ins("33333333-3333-3333-3333-333333333333", 1, -5)), /check constraint/);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_holdings`)).rows.length, 0, "closed to browser reads");
await assert.rejects(db.query(ins("44444444-4444-4444-4444-444444444444", 1)), /row-level security/);
await db.exec(`reset role`);
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_holdings`)).rows[0].n, 0, "deleting the company takes its holdings");
console.log("ok  holdings migration");
}

async function covenantsMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261111000000_sentinel_covenants.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const ins = (metric, comparator, limit = 3) =>
  `insert into sentinel_covenants (workspace_id, owner_id, name, metric, comparator, limit_value) values ('${ws}','${U1}','Term loan','${metric}','${comparator}',${limit})`;
await db.query(ins("net_debt_ebitda", "max"));
await db.query(ins("net_debt_ebitda", "max")); // two covenants on the same ratio are allowed (different facilities)
await assert.rejects(db.query(ins("pe_ratio", "max")), /check constraint/);
await assert.rejects(db.query(ins("interest_cover", "exactly")), /check constraint/);
await assert.rejects(db.query(ins("interest_cover", "min", 0)), /check constraint/);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_covenants`)).rows.length, 0, "closed to browser reads");
await assert.rejects(db.query(ins("current_ratio", "min")), /row-level security/);
await db.exec(`reset role`);
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_covenants`)).rows[0].n, 0, "deleting the company takes its covenants");
console.log("ok  covenants migration");
}

async function decisionsMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261115000000_sentinel_finding_decisions.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const ins = (key, decision, reason) =>
  `insert into sentinel_finding_decisions (workspace_id, owner_id, finding_key, title, decision, reason) values ('${ws}','${U1}','${key}','A finding','${decision}',${reason === null ? "null" : `'${reason}'`})`;
await db.query(ins("k1", "keep", null));
await db.query(ins("k2", "dismiss", "Explained by the CFO on the call"));
await assert.rejects(db.query(ins("k3", "dismiss", null)), /check constraint/, "a dismissal needs a reason");
await assert.rejects(db.query(ins("k3", "dismiss", " ")), /check constraint/);
await assert.rejects(db.query(ins("k3", "maybe", "x")), /check constraint/);
await assert.rejects(db.query(ins("k1", "keep", null)), /unique|duplicate/, "one decision per finding per person");
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_finding_decisions`)).rows.length, 0, "closed to browser reads");
await db.exec(`reset role`);
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_finding_decisions`)).rows[0].n, 0, "deleting the company takes its decisions");
console.log("ok  finding decisions migration");
}

async function alertsMigration() {
const db = new PGlite();
const OWNER = "11111111-1111-1111-1111-111111111111", CHECKER = "22222222-2222-2222-2222-222222222222", STRANGER = "33333333-3333-3333-3333-333333333333";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261116000000_sentinel_alerts.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${OWNER}') returning id`)).rows[0].id;
await db.query(`insert into sentinel_workspace_checkers (workspace_id, owner_id, checker_email, checker_id) values ('${ws}', '${OWNER}', 'checker@bank.example', '${CHECKER}')`);
await assert.rejects(db.query(`insert into sentinel_workspace_checkers (workspace_id, owner_id, checker_email, checker_id) values ('${ws}', '${OWNER}', 'me@bank.example', '${OWNER}')`), /check constraint/, "the owner cannot be their own checker");
await assert.rejects(db.query(`insert into sentinel_workspace_checkers (workspace_id, owner_id, checker_email) values ('${ws}', '${OWNER}', 'Mixed@Case.example')`), /check constraint/, "emails are stored lower-case");
const raise = async (key) => (await db.query(`insert into sentinel_alerts (workspace_id, owner_id, alert_key, source, check_id, title, severity, raised_at, due_at) values ('${ws}', '${OWNER}', '${key}', 'annual_report', 'caro:caro_ix', 'Default on borrowings', 'high', now(), now() + interval '30 days') returning id`)).rows[0].id;
const a = await raise("k1");
await assert.rejects(raise("k1"), /unique|duplicate/, "an alert is raised once");
const set = (id, cols) => db.query(`update sentinel_alerts set ${cols} where id = '${id}'`);
// one signature is never enough
await assert.rejects(set(a, `status = 'closed'`), /cannot go from open to closed/);
await assert.rejects(set(a, `status = 'proposed', maker_id = '${OWNER}', maker_outcome = 'no_concern'`), /needs the maker, an outcome and a note/);
await assert.rejects(set(a, `status = 'proposed', maker_id = '${CHECKER}', maker_outcome = 'no_concern', maker_note = 'fine'`), /only the company's owner/);
await set(a, `status = 'proposed', maker_id = '${OWNER}', maker_outcome = 'no_concern', maker_note = 'Dues paid after the year end, receipt on file'`);
await assert.rejects(set(a, `status = 'closed', checker_id = '${OWNER}', checker_note = 'ok'`), /only a checker the owner named/, "the maker cannot check their own proposal");
await assert.rejects(set(a, `status = 'closed', checker_id = '${STRANGER}', checker_note = 'ok'`), /only a checker the owner named/);
await assert.rejects(set(a, `status = 'escalated', checker_id = '${CHECKER}', checker_note = 'agree'`), /only an alert proposed for escalation/);
await assert.rejects(set(a, `due_at = due_at + interval '30 days'`), /clock cannot be changed/, "the clock cannot be moved");
await set(a, `status = 'open', checker_id = '${CHECKER}', checker_note = 'Attach the receipt first'`);
await set(a, `status = 'proposed', maker_outcome = 'no_concern', maker_note = 'Receipt attached on page 2 of the file'`);
await set(a, `status = 'closed', checker_id = '${CHECKER}', checker_note = 'Agree'`);
await assert.rejects(set(a, `status = 'open'`), /closed and cannot change/, "closed is final");
const ev = (await db.query(`select action, actor_id, from_status, to_status, note from sentinel_alert_events where alert_id = '${a}' order by at, action`)).rows;
assert.deepEqual(ev.map((e) => e.action).sort(), ["closed", "proposed", "proposed", "raised", "sent_back"].sort());
assert.equal(ev.find((e) => e.action === "closed").actor_id, CHECKER, "the history records who closed it");
await assert.rejects(db.query(`update sentinel_alert_events set note = 'changed' where alert_id = '${a}'`), /append-only/);
await assert.rejects(db.query(`delete from sentinel_alert_events where alert_id = '${a}'`), /append-only/);
// escalation, and a revoked checker
const b = await raise("k2");
await set(b, `status = 'proposed', maker_id = '${OWNER}', maker_outcome = 'escalate', maker_note = 'Lender default in note 18'`);
await db.query(`update sentinel_workspace_checkers set revoked_at = now() where checker_id = '${CHECKER}'`);
await assert.rejects(set(b, `status = 'escalated', checker_id = '${CHECKER}', checker_note = 'agree'`), /not revoked/);
await db.query(`update sentinel_workspace_checkers set revoked_at = null where checker_id = '${CHECKER}'`);
await assert.rejects(set(b, `status = 'closed', checker_id = '${CHECKER}', checker_note = 'agree'`), /cannot be closed/);
await set(b, `status = 'escalated', checker_id = '${CHECKER}', checker_note = 'Agree, send to the red-flag review'`);
// closed to the browser
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${OWNER}'`);
assert.equal((await db.query(`select * from sentinel_alerts`)).rows.length, 0, "closed to browser reads");
await db.exec(`reset role`);
// deleting the company takes its alerts and their history
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_alert_events`)).rows[0].n, 0);
assert.equal((await db.query(`select count(*)::int as n from sentinel_alerts`)).rows[0].n, 0);
console.log("ok  alerts migration: two signatures, a fixed clock and an append-only history");
}

async function annualNotesMigration() {
const db = new PGlite();
await db.exec(`create table sentinel_statements (id uuid primary key default gen_random_uuid(), period_label text);`);
const sql = fs.readFileSync(root + "20261112000000_sentinel_annual_report_notes.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.query(`insert into sentinel_statements (period_label, annual_report_notes) values ('FY26', '{"v":1,"f":[]}')`);
assert.equal((await db.query(`select annual_report_notes from sentinel_statements`)).rows[0].annual_report_notes, '{"v":1,"f":[]}');
console.log("ok  annual-report notes migration");
}

async function rateLimitMigration() {
const db = new PGlite();
const sql = fs.readFileSync(root + "20261114000000_sentinel_rate_limit.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
const hit = async (key, max = 3, window = 600, bucket = "narrative") => (await db.query(`select sentinel_rate_hit('${bucket}', '${key}', ${max}, ${window}) as r`)).rows[0].r;
assert.deepEqual([await hit("a"), await hit("a"), await hit("a")], [0, 0, 0], "the first three are allowed");
const wait = await hit("a");
assert.ok(wait >= 1 && wait <= 600, `the fourth is refused with a wait in seconds, got ${wait}`);
assert.equal(await hit("b"), 0, "another person is counted separately");
assert.equal(await hit("a", 3, 600, "ocr"), 0, "another bucket is counted separately");
// Hits older than the window stop counting.
await db.exec(`update sentinel_rate_hits set hit_at = now() - interval '11 minutes' where key = 'a' and bucket = 'narrative'`);
assert.equal(await hit("a"), 0, "after the window the person may go again");
assert.equal((await db.query(`select relrowsecurity from pg_class where relname = 'sentinel_rate_hits'`)).rows[0].relrowsecurity, true);
console.log("ok  shared rate limit migration");
}

async function schemaCheckFile() {
// supabase/compare-live-schema.sql is generated from the migrations; it must be current, find nothing on a database built from them, and find
// what is wrong on one that is not.
assert.equal(fs.readFileSync(SCHEMA_CHECK_FILE, "utf8"), await buildSchemaCheck(), "supabase/compare-live-schema.sql is out of date: run npm run schema:check");
const sql = fs.readFileSync(SCHEMA_CHECK_FILE, "utf8");
const stub = `create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$; create role authenticated; grant usage on schema auth to authenticated;`;
const run = async (db) => { const out = await db.exec(sql); return out.map((r) => r.rows); };
const good = new PGlite();
await good.exec(stub); await good.exec(buildBundle());
await good.exec(`alter table sentinel_workspaces disable row level security`);
const [cols0, rls0] = await run(good);
assert.deepEqual(cols0, [], "a database built from the migrations has no column differences");
assert.deepEqual(rls0.map((r) => r.table_name), ["sentinel_workspaces"], "a table with row-level security switched off is reported");
const bad = new PGlite();
await bad.exec(stub); await bad.exec(buildBundle());
await bad.exec(`alter table sentinel_statements drop column total_equity; alter table sentinel_statements alter column revenue_from_operations type text using revenue_from_operations::text; alter table sentinel_workspaces add column shoe_size int; drop table sentinel_rate_hits;`);
const [cols1] = await run(bad);
const found = Object.fromEntries(cols1.map((r) => [`${r.table_name}.${r.column_name}`, r.problem]));
assert.equal(found["sentinel_statements.total_equity"], "MISSING IN LIVE");
assert.equal(found["sentinel_statements.revenue_from_operations"], "TYPE DIFFERS");
assert.equal(found["sentinel_workspaces.shoe_size"], "EXTRA IN LIVE");
assert.equal(found["sentinel_rate_hits.bucket"], "MISSING IN LIVE", "a whole missing table is reported column by column");
console.log("ok  live-schema comparison file is current and finds missing, differing and extra columns");
}

async function bundleMigration() {
// The one-paste bundle (npm run migrations:bundle) must build a database from nothing, run twice without error, and also run on a database that
// already has the five base tables (the live one). Then, on the fresh database, two accounts must not be able to see or change each other's rows.
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
const stub = `
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  grant usage on schema auth to authenticated;
`;
const sql = buildBundle();
assert.ok(sql.includes("sentinel_workspaces_read"), "the bundle must include the row-level-security file");
assert.ok(!sql.includes("PROPOSED, NOT APPLIED"), "no file may still be marked as a proposal");

// 1. A database that already has the base tables (as the live one does).
const live = new PGlite();
await live.exec(stub);
await live.exec(fs.readFileSync(root + "20261026000000_sentinel_base_schema.sql", "utf8"));
await live.exec(sql);
await live.exec(sql); // idempotent

// 2. An empty database.
const db = new PGlite();
await db.exec(stub);
await db.exec(sql);
await db.exec(sql); // idempotent
const made = (await db.query(`select count(*)::int as n from information_schema.tables where table_name like 'sentinel_%'`)).rows[0].n;
assert.ok(made >= 12, `expected the migrations to add tables, found ${made} in all`);
for (const t of ["sentinel_workspaces", "sentinel_statements", "sentinel_investigations", "sentinel_recommendations", "sentinel_review_cycles"]) {
  assert.equal((await db.query(`select relrowsecurity from pg_class where relname = '${t}'`)).rows[0].relrowsecurity, true, `${t} must have row-level security on`);
}

// Two accounts. Each owns a company with one row in every child table; one public reference company exists.
const mk = async (owner, name, pub) => {
  const w = (await db.query(`insert into sentinel_workspaces (owner_id, company_name, sector, is_public_reference) values (${owner ? `'${owner}'` : "null"}, '${name}', 'Auto', ${pub}) returning id`)).rows[0].id;
  await db.query(`insert into sentinel_statements (workspace_id, period_type, period_label, period_end_date, basis, revenue_from_operations, profit_before_tax, profit_after_tax) values ('${w}', 'FY', 'FY25', '2025-03-31', 'consolidated', 100, 12, 9)`);
  await db.query(`insert into sentinel_review_cycles (workspace_id, label, period_type) values ('${w}', 'Q1', 'annual')`);
  return w;
};
const w1 = await mk(U1, "Alpha", false), w2 = await mk(U2, "Beta", false), wRef = await mk(null, "Reference Co", true);
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`); // Supabase grants these; RLS is what must stop them

await db.exec(`set role authenticated`);
const names = async (uid, table = "sentinel_workspaces", col = "company_name") => {
  await db.exec(`set test.uid = '${uid}'`);
  return (await db.query(`select ${col} as v from ${table} order by 1`)).rows.map((r) => r.v);
};
assert.deepEqual(await names(U1), ["Alpha", "Reference Co"], "person 1 sees their own company and the reference company, not person 2's");
assert.deepEqual(await names(U2), ["Beta", "Reference Co"], "person 2 sees their own company and the reference company, not person 1's");
assert.deepEqual(await names(U1, "sentinel_review_cycles", "label"), ["Q1"], "person 1 sees only their own review cycle");
await db.exec(`set test.uid = '${U1}'`);
const stmts = async () => (await db.query(`select workspace_id from sentinel_statements`)).rows.map((r) => r.workspace_id).sort();
assert.deepEqual(await stmts(), [w1, wRef].sort(), "person 1 reads statements of their own and the reference company only");
assert.ok(!(await stmts()).includes(w2), "person 1 cannot read person 2's statements");
await db.exec(`set test.uid = '${U2}'`);
assert.ok(!(await stmts()).includes(w1), "person 2 cannot read person 1's statements");
// Nobody signed in sees private rows.
await db.exec(`set test.uid = ''`);
assert.deepEqual((await db.query(`select company_name from sentinel_workspaces`)).rows.map((r) => r.company_name), ["Reference Co"], "a signed-out visitor sees only the reference company");

// Writes from the browser are refused on all five tables, for the owner and for the other person alike.
const tables = {
  sentinel_workspaces: [`insert into sentinel_workspaces (owner_id, company_name, sector) values ('${U1}', 'Mine', 'Auto')`, `update sentinel_workspaces set company_name = 'X' where id = '${w1}'`, `delete from sentinel_workspaces where id = '${w1}'`],
  sentinel_statements: [`insert into sentinel_statements (workspace_id, period_type, period_label, period_end_date, basis, revenue_from_operations, profit_before_tax, profit_after_tax) values ('${w1}', 'FY', 'FY26', '2026-03-31', 'consolidated', 1, 1, 1)`, `update sentinel_statements set revenue_from_operations = 1 where workspace_id = '${w1}'`, `delete from sentinel_statements where workspace_id = '${w1}'`],
  sentinel_review_cycles: [`insert into sentinel_review_cycles (workspace_id, label, period_type) values ('${w1}', 'Q2', 'annual')`, `update sentinel_review_cycles set label = 'X' where workspace_id = '${w1}'`, `delete from sentinel_review_cycles where workspace_id = '${w1}'`],
  sentinel_investigations: [`insert into sentinel_investigations (workspace_id, period_label) values ('${w1}', 'FY25')`],
  sentinel_recommendations: [`insert into sentinel_recommendations (workspace_id, title, priority, difficulty) values ('${w1}', 'T', 'High', 'Easy')`],
};
await db.exec(`reset role`);
await db.query(`insert into sentinel_investigations (workspace_id, period_label) values ('${w1}', 'FY25')`);
await db.query(`insert into sentinel_recommendations (workspace_id, title, priority, difficulty) values ('${w1}', 'T', 'High', 'Easy')`);
await db.exec(`set role authenticated`);
for (const uid of [U1, U2]) {
  await db.exec(`set test.uid = '${uid}'`);
  for (const [t, statements] of Object.entries(tables)) {
    for (const st of statements) {
      let wrote = false;
      try { wrote = ((await db.query(st + (st.startsWith("insert") ? "" : " returning 1"))).affectedRows ?? 0) > 0; } catch { wrote = false; }
      assert.equal(wrote, false, `${uid === U1 ? "owner" : "other person"} must not be able to write ${t}: ${st.slice(0, 60)}`);
    }
  }
}
await db.exec(`reset role`);
// Server (service role, which bypasses these policies) still sees and changes everything.
assert.equal((await db.query(`select count(*)::int as n from sentinel_workspaces`)).rows[0].n, 3, "no browser write got through");
console.log("ok  fresh database: bundle builds it, runs twice, and two accounts cannot read or change each other's rows");
}

async function facilitiesMigration() {
// Facility terms: the checks hold, terms can be versioned by effective date, the table is closed to the browser, the covenant metric list
// widens on a database that already has covenants, and the file runs twice.
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant usage on schema auth to authenticated;
`);
await db.exec(fs.readFileSync(root + "20261111000000_sentinel_covenants.sql", "utf8"));
const sql = fs.readFileSync(root + "20261215000000_sentinel_facilities.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
const ins = (cols = "", vals = "") =>
  `insert into sentinel_facilities (workspace_id, owner_id, name, kind, sanctioned_limit, effective_from${cols}) values ('${ws}','${U1}','Cash credit','working_capital',50000000,'2025-04-01'${vals})`;
await db.query(ins(", margin_stock, margin_receivables", ", 0.25, 0.4"));
await db.query(ins(", margin_stock", ", 0.3").replace("2025-04-01", "2026-04-01")); // renewal with new terms: a second version
await db.query(ins()); // a term loan style row with no margins
await assert.rejects(db.query(ins(", margin_stock", ", 1")), /check constraint/);
await assert.rejects(db.query(ins(", margin_receivables", ", -0.1")), /check constraint/);
await assert.rejects(db.query(ins().replace("50000000", "0")), /check constraint/);
await assert.rejects(db.query(ins().replace("'working_capital'", "'overdraft'")), /check constraint/);
await assert.rejects(db.query(`insert into sentinel_facilities (workspace_id, owner_id, name, kind, sanctioned_limit) values ('${ws}','${U1}','CC','working_capital',1)`), /null value|not-null/);
const cov = (metric) => db.query(`insert into sentinel_covenants (workspace_id, owner_id, name, metric, comparator, limit_value) values ('${ws}','${U1}','TL','${metric}','max',3)`);
await cov("tol_tnw");
await cov("min_net_worth");
await assert.rejects(cov("pe_ratio"), /check constraint/);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_facilities`)).rows.length, 0, "closed to browser reads");
await assert.rejects(db.query(ins()), /row-level security/);
await db.exec(`reset role`);
await db.query(`delete from sentinel_workspaces where id = '${ws}'`);
assert.equal((await db.query(`select count(*)::int as n from sentinel_facilities`)).rows[0].n, 0, "deleting the company takes its facilities");

// On a database without the covenants table the file still runs.
const bare = new PGlite();
await bare.exec(`create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);`);
await bare.exec(sql);
console.log("ok  facilities migration");
}

async function documentAlertsMigration() {
// Alerts raised from documents: the source check widens on a database with the alert desk, refuses an unknown source, runs twice, and does
// nothing on a database without the alert desk.
const stub = `
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid);
  grant usage on schema auth to authenticated;
`;
const OWNER = "11111111-1111-1111-1111-111111111111";
const sql = fs.readFileSync(root + "20261216000000_sentinel_document_alerts.sql", "utf8");
const bare = new PGlite();
await bare.exec(stub);
await bare.exec(sql);
assert.equal((await bare.query(`select to_regclass('public.sentinel_alerts') as t`)).rows[0].t, null, "no alert desk is created");
const db = new PGlite();
await db.exec(stub);
await db.exec(fs.readFileSync(root + "20261116000000_sentinel_alerts.sql", "utf8"));
const ws = (await db.query(`insert into sentinel_workspaces (owner_id) values ('${OWNER}') returning id`)).rows[0].id;
const raise = (key, source) => db.query(`insert into sentinel_alerts (workspace_id, owner_id, alert_key, source, check_id, title, severity, raised_at, due_at) values ('${ws}', '${OWNER}', '${key}', '${source}', 'doc:stock.age', 'Stale stock statement', 'high', now(), now() + interval '30 days')`);
await assert.rejects(raise("d0", "document"), /check constraint/, "before the file, a document alert is refused");
await db.exec(sql);
await db.exec(sql); // idempotent
await raise("d1", "document");
await raise("d2", "annual_report");
await assert.rejects(raise("d3", "rumour"), /check constraint/, "an unknown source is still refused");
console.log("ok  document alerts migration: a fourth source on the alert desk");
}

async function reportViewsMigration() {
// Reporting views: made on a database with facilities (and the alert desk when it exists), runs twice, works out is_current, the review day
// count and overdue alerts, and is closed to the browser's roles.
const stub = `
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  create role anon;
  create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid, company_name text);
  grant usage on schema auth to authenticated;
`;
const U1 = "11111111-1111-1111-1111-111111111111";
const sql = fs.readFileSync(root + "20261217000000_sentinel_report_views.sql", "utf8");
const bare = new PGlite();
await bare.exec(stub);
await bare.exec(fs.readFileSync(root + "20261215000000_sentinel_facilities.sql", "utf8"));
await bare.exec(sql);
assert.equal((await bare.query(`select to_regclass('public.sentinel_report_alerts') as t`)).rows[0].t, null, "no alerts view without the alert desk");
const db = new PGlite();
await db.exec(stub);
await db.exec(fs.readFileSync(root + "20261116000000_sentinel_alerts.sql", "utf8"));
await db.exec(fs.readFileSync(root + "20261215000000_sentinel_facilities.sql", "utf8"));
await db.exec(sql);
await db.exec(sql); // idempotent
const ws = (await db.query(`insert into sentinel_workspaces (owner_id, company_name) values ('${U1}', 'Alpha Traders') returning id`)).rows[0].id;
const fac = (from, due) => db.query(`insert into sentinel_facilities (workspace_id, owner_id, name, kind, sanctioned_limit, effective_from, review_due_date) values ('${ws}','${U1}','Cash credit','working_capital',50000000,${from},${due})`);
await fac("current_date - 400", "current_date - 35");
await fac("current_date - 30", "current_date + 335");
await fac("current_date + 30", "null"); // a renewal that has not taken effect yet
const rows = (await db.query(`select company_name, is_current, days_to_review from sentinel_report_facilities order by effective_from`)).rows;
assert.deepEqual(rows.map((r) => r.is_current), [false, true, false], "only the version in force today is current");
assert.equal(rows[0].company_name, "Alpha Traders");
assert.equal(rows[0].days_to_review, -35);
assert.equal(rows[1].days_to_review, 335);
const alert = (key, status, due) => db.query(`insert into sentinel_alerts (workspace_id, owner_id, alert_key, source, check_id, title, severity, status, raised_at, due_at) values ('${ws}', '${U1}', '${key}', 'manual', 'm', 'Check', 'high', '${status}', now() - interval '40 days', ${due})`);
await alert("a1", "open", "now() - interval '10 days'");
await alert("a2", "open", "now() + interval '10 days'");
await alert("a3", "closed", "now() - interval '10 days'");
const al = (await db.query(`select alert_key, is_overdue, days_open from sentinel_report_alerts v join sentinel_alerts a using (id) order by alert_key`)).rows;
assert.deepEqual(al.map((r) => r.is_overdue), [true, false, false], "a closed alert is never overdue");
assert.equal(al[0].days_open, 40);
for (const role of ["anon", "authenticated"]) {
  for (const v of ["sentinel_report_facilities", "sentinel_report_alerts"]) {
    const can = (await db.query(`select has_table_privilege('${role}', '${v}', 'select') as ok`)).rows[0].ok;
    assert.equal(can, false, `${role} cannot read ${v}`);
  }
}
console.log("ok  report views migration: facilities and alerts views, closed to the browser");
}

async function statementChecksMigration() {
// The data checks on a saved period: a true negative net worth saves, the other refusals still hold, and the file runs twice.
const db = new PGlite();
await db.exec(`create table sentinel_statements (id uuid primary key default gen_random_uuid(), total_assets numeric, total_liabilities numeric, total_equity numeric, current_assets numeric, current_liabilities numeric, inventory numeric, trade_receivables numeric, trade_payables numeric, total_debt numeric, fixed_assets numeric, cash_and_equivalents numeric, revenue_from_operations numeric);`);
const sql = fs.readFileSync(root + "20261213000000_sentinel_statement_checks.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
const add = (cols, vals) => db.query(`insert into sentinel_statements (${cols}) values (${vals})`);
await add("total_assets, total_liabilities, total_equity", "1000, 3276.49, -2276.49"); // Gammon India FY18: negative net worth is a true figure
await assert.rejects(add("total_debt", "-1"), /Total debt cannot be negative/);
await assert.rejects(add("total_assets, total_liabilities, total_equity", "1000, 500, 100"), /does not balance/);
await assert.rejects(add("current_assets, total_assets", "200, 100"), /cannot exceed total assets/);
await add("total_assets, total_liabilities, total_equity", "1000, 995, 10"); // within the 1% rounding allowance
await assert.rejects(db.query(`update sentinel_statements set revenue_from_operations = -5`), /Revenue from operations cannot be negative/);
assert.equal((await db.query(`select count(*)::int n from sentinel_statements`)).rows[0].n, 2);
console.log("ok  statement checks migration: negative equity saves, the other checks still refuse");
}

async function requestExpiryMigration() {
// Upload links that end: the column is added, links already out get at least a week, used or closed ones are left alone, and the file runs twice.
const db = new PGlite();
await db.exec(`create table sentinel_data_requests (id uuid primary key default gen_random_uuid(), status text not null default 'open', created_at timestamptz not null default now());`);
await db.exec(`insert into sentinel_data_requests (status, created_at) values ('open', now() - interval '90 days'), ('open', now() - interval '2 days'), ('submitted', now() - interval '90 days'), ('closed', now());`);
const sql = fs.readFileSync(root + "20261214000000_sentinel_request_expiry.sql", "utf8");
await db.exec(sql);
const rows = (await db.query(`select status, extract(epoch from (expires_at - now())) / 86400 as days_left from sentinel_data_requests order by created_at, status`)).rows;
const [oldOpen, oldSubmitted, recentOpen, closed] = rows;
assert.ok(oldOpen.days_left >= 6.99 && oldOpen.days_left <= 7.01, `an old open link gets 7 days, got ${oldOpen.days_left}`);
assert.ok(recentOpen.days_left >= 27.9 && recentOpen.days_left <= 28.1, `a recent open link keeps 30 days from when it was opened, got ${recentOpen.days_left}`);
assert.equal(oldSubmitted.days_left, null, "a used link is not given a date");
assert.equal(closed.days_left, null, "a closed link is not given a date");
await db.exec(`update sentinel_data_requests set expires_at = now() + interval '1 day' where status = 'open'`);
await db.exec(sql); // idempotent: dates already set are not moved
const again = (await db.query(`select count(*)::int n from sentinel_data_requests where status = 'open' and expires_at < now() + interval '2 days'`)).rows[0].n;
assert.equal(again, 2, "running the file again must not move dates already set");
console.log("ok  request expiry migration: links already out get at least a week, used and closed ones are left alone");
}

async function ewsPolicyMigration() {
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;
  grant usage on schema auth to authenticated;
`);
const sql = fs.readFileSync(root + "20261230000000_sentinel_ews_policy.sql", "utf8");
await db.exec(sql);
await db.exec(sql); // idempotent
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
await db.query(`insert into sentinel_ews_policies (owner_id, rows, approved_by) values ('${U1}', '[{"item_id":"fig_beneish","enabled":false}]', 'RMC')`);
await assert.rejects(db.query(`insert into sentinel_ews_policies (owner_id) values ('${U1}')`), /duplicate|unique/); // one list per person
await assert.rejects(db.query(`insert into sentinel_ews_policies (owner_id, approved_by) values ('22222222-2222-2222-2222-222222222222', '${"x".repeat(121)}')`), /check constraint/);
await db.exec(`set role authenticated`);
await db.exec(`set test.uid = '${U1}'`);
assert.equal((await db.query(`select * from sentinel_ews_policies`)).rows.length, 0, "closed to browser reads, even the owner's own row");
await assert.rejects(db.query(`insert into sentinel_ews_policies (owner_id) values ('${U1}')`), /row-level security|duplicate/);
await db.exec(`reset role`);
console.log("ok  warning list migration: one list per person, closed to the browser");
}

await auditMigration();
await otherMigrations();
await filingsAndDiscussionMigration();
await estimatesMigration();
await transcriptsMigration();
await annualChecksMigration();
await covenantsMigration();
await annualNotesMigration();
await holdingsMigration();
await rateLimitMigration();
await decisionsMigration();
await alertsMigration();
await statementChecksMigration();
await requestExpiryMigration();
await facilitiesMigration();
await documentAlertsMigration();
await reportViewsMigration();
await ewsPolicyMigration();
await bundleMigration();
await schemaCheckFile();
