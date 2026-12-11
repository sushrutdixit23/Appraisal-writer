-- Finding decisions: for a finding Sentinel raised, the analyst's own call (keep it, or dismiss it with a reason), who made it and when.
-- A dismissed finding is never hidden: the memo lists it under "Dismissed by the analyst" with the reason.
-- NOT APPLIED: run it in the Supabase SQL editor (safe to run twice). Nothing breaks before it is run: the project page says decisions are not set up yet.
-- Written and read only through the app's server routes (service role); no policy is added, so with row-level security on the table is closed to
-- direct browser access. Each row belongs to the person who made the decision.

create table if not exists sentinel_finding_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  owner_id uuid not null,
  finding_key text not null,
  title text not null,
  decision text not null check (decision in ('keep', 'dismiss')),
  reason text,
  decided_at timestamptz not null default now(),
  constraint sentinel_finding_decisions_reason check (decision = 'keep' or (reason is not null and length(btrim(reason)) >= 3)),
  unique (workspace_id, owner_id, finding_key)
);
create index if not exists sentinel_finding_decisions_workspace_idx on sentinel_finding_decisions (workspace_id, owner_id);

alter table sentinel_finding_decisions enable row level security;
