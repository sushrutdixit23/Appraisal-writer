// supabase/migrations/20261118000000_sentinel_documents.sql on an embedded Postgres: safe to run twice, a fact needs
// its document, deleting a document deletes its facts, and row-level security lets only the company's owner write.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(join(__dirname, "..", "..", "..", "..", "..", "supabase", "migrations", "20261118000000_sentinel_documents.sql"), "utf8");
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";

test("documents migration: idempotent, cascades, owner-only writes, reference companies readable", async () => {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create role authenticated;
    create table sentinel_workspaces (id uuid primary key default gen_random_uuid(), owner_id uuid, is_public_reference boolean default false);
    grant usage on schema auth to authenticated;
  `);
  await db.exec(SQL);
  await db.exec(SQL);
  await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated`);
  const ws = (await db.query<{ id: string }>(`insert into sentinel_workspaces (owner_id) values ('${U1}') returning id`)).rows[0].id;
  const ref = (await db.query<{ id: string }>(`insert into sentinel_workspaces (owner_id, is_public_reference) values ('${U2}', true) returning id`)).rows[0].id;
  const doc = (await db.query<{ id: string }>(`insert into sentinel_documents (workspace_id, owner_id, doc_type, file_name, sha256) values ('${ws}', '${U1}', 'gstr3b', 'a.pdf', 'x') returning id`)).rows[0].id;
  await db.exec(`insert into sentinel_period_facts (workspace_id, document_id, period_start, period_end, grain, metric, value, unit, source_ref) values ('${ws}', '${doc}', '2026-10-01', '2026-10-31', 'month', 'sales', 5, 'INR', 'p.1')`);
  await assert.rejects(db.exec(`insert into sentinel_period_facts (workspace_id, document_id, period_start, period_end, grain, metric, value, unit, source_ref) values ('${ws}', '${doc}', '2026-10-01', '2026-10-31', 'month', 'sales', 6, 'INR', 'p.1')`), "one fact per metric, period and dimension in a document");
  await assert.rejects(db.exec(`insert into sentinel_period_facts (workspace_id, document_id, period_start, period_end, grain, metric, unit, source_ref) values ('${ws}', '${doc}', '2026-10-31', '2026-10-01', 'month', 'x', 'INR', 'p.1')`), "period_end before period_start");
  await assert.rejects(db.exec(`insert into sentinel_period_facts (workspace_id, document_id, period_start, period_end, grain, metric, unit, source_ref) values ('${ws}', '${doc}', '2026-10-01', '2026-10-31', 'week', 'x', 'INR', 'p.1')`), "grain is month, quarter or year");
  await db.exec(`insert into sentinel_period_facts (workspace_id, document_id, period_start, period_end, grain, metric, unit, source_ref) values ('${ws}', '${doc}', '2026-11-01', '2026-11-30', 'month', 'sales', 'INR', 'p.2')`);
  assert.equal((await db.query(`select * from sentinel_period_facts where value is null`)).rows.length, 1, "a blank is stored as null");

  await db.exec(`set role authenticated`);
  await db.exec(`set test.uid = '${U2}'`);
  assert.equal((await db.query(`select * from sentinel_documents`)).rows.length, 0, "another person sees none");
  await db.exec(`insert into sentinel_documents (workspace_id, owner_id, doc_type, file_name, sha256) values ('${ref}', '${U2}', 'gstr3b', 'r.pdf', 'y')`);
  await assert.rejects(db.exec(`insert into sentinel_documents (workspace_id, owner_id, doc_type, file_name, sha256) values ('${ws}', '${U2}', 'gstr3b', 'b.pdf', 'z')`), "cannot write to someone else's company");
  await db.exec(`set test.uid = '${U1}'`);
  assert.equal((await db.query(`select * from sentinel_documents`)).rows.length, 2, "owner sees their own and the reference company's");
  assert.equal((await db.query(`select * from sentinel_period_facts`)).rows.length, 2);
  await db.exec(`reset role`);

  await db.exec(`delete from sentinel_documents where id = '${doc}'`);
  assert.equal((await db.query(`select * from sentinel_period_facts`)).rows.length, 0, "facts go with their document");
  await db.close();
});
