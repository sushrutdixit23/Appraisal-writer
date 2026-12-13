-- Documents Sentinel has read for a company (annual report, GSTR-3B, stock statement, bank statement...) and the
-- dated facts each one gave, at month, quarter or year grain. NOT APPLIED: run it in the Supabase SQL editor (safe
-- to run twice). See app/sentinel/lib/docs/types.ts for the reader contract and docs/doctypes/README.md.
--
-- A fact keeps the document it came from, so two documents can be compared (GST sales against audited revenue,
-- a stock statement against audited inventory) and every figure points back to its page or row. Deleting a
-- document deletes its facts.

create table if not exists sentinel_documents (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  owner_id        uuid not null,
  doc_type        text not null,
  file_name       text not null,
  sha256          text not null,
  period_start    date,
  period_end      date,
  reader_version  integer not null default 1,
  read_summary    jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  unique (workspace_id, sha256, doc_type)
);
create index if not exists sentinel_documents_workspace_idx on sentinel_documents (workspace_id, doc_type, period_end);

create table if not exists sentinel_period_facts (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  document_id     uuid not null references sentinel_documents (id) on delete cascade,
  period_start    date not null,
  period_end      date not null,
  grain           text not null check (grain in ('month', 'quarter', 'year')),
  metric          text not null,
  dimension_type  text not null default 'total' check (dimension_type in ('total', 'state', 'store', 'channel', 'segment', 'hsn', 'gstin', 'counterparty', 'account')),
  dimension_key   text not null default '',
  value           numeric,
  unit            text not null,
  source_ref      text not null,
  confidence      text not null default 'high' check (confidence in ('high', 'medium', 'low')),
  created_at      timestamptz not null default now(),
  check (period_end >= period_start),
  unique (document_id, metric, period_end, grain, dimension_type, dimension_key)
);
create index if not exists sentinel_period_facts_workspace_idx on sentinel_period_facts (workspace_id, metric, grain, period_end);

alter table sentinel_documents enable row level security;
alter table sentinel_period_facts enable row level security;

drop policy if exists sentinel_documents_read on sentinel_documents;
create policy sentinel_documents_read on sentinel_documents for select to authenticated
  using (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and (w.owner_id = auth.uid() or w.is_public_reference = true)));
drop policy if exists sentinel_documents_write on sentinel_documents;
create policy sentinel_documents_write on sentinel_documents for all to authenticated
  using (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and w.owner_id = auth.uid()));

drop policy if exists sentinel_period_facts_read on sentinel_period_facts;
create policy sentinel_period_facts_read on sentinel_period_facts for select to authenticated
  using (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and (w.owner_id = auth.uid() or w.is_public_reference = true)));
drop policy if exists sentinel_period_facts_write on sentinel_period_facts;
create policy sentinel_period_facts_write on sentinel_period_facts for all to authenticated
  using (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and w.owner_id = auth.uid()));
