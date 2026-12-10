-- Row-level security for the five core Sentinel tables: a signed-in browser can READ its own companies and the public reference companies, and
-- can write nothing. Every save goes through a server route (/api/sentinel/statement and /api/sentinel/records), which identifies the caller from
-- their token, checks they own the company (app/sentinel/lib/access.ts) and writes with the service-role key, which bypasses these policies.
--
-- Why read-only: the browser used to write these tables itself with the public key, so the policies had to police writes. Now it does not, so
-- the safest rule is the shortest one: there is no browser write path to get wrong.
--
-- STATUS: NOT YET APPLIED TO THE LIVE DATABASE (as of 2026-12-11). The automated check (npm run test:migrations, group "two people") proves the
-- policies on a database built from these migrations. Before applying to the live one, follow docs/sentinel-tech-checklist.md step C3: two real
-- accounts, and confirm A cannot read B's company or change anything from the browser. The child tables are assumed to carry workspace_id; the
-- base-schema migration (20261026000000) defines them that way, but the live tables were created by hand, so confirm it there.

alter table sentinel_workspaces enable row level security;
alter table sentinel_statements enable row level security;
alter table sentinel_investigations enable row level security;
alter table sentinel_recommendations enable row level security;
alter table sentinel_review_cycles enable row level security;

-- Older versions of this file also granted browser writes. Remove those if they were ever applied.
drop policy if exists sentinel_workspaces_insert on sentinel_workspaces;
drop policy if exists sentinel_workspaces_update on sentinel_workspaces;
drop policy if exists sentinel_workspaces_delete on sentinel_workspaces;
drop policy if exists sentinel_statements_write on sentinel_statements;

-- Companies: your own, and the public reference companies.
drop policy if exists sentinel_workspaces_read on sentinel_workspaces;
create policy sentinel_workspaces_read on sentinel_workspaces for select to authenticated
  using (owner_id = auth.uid() or is_public_reference = true);

-- Statements: readable when the company is readable.
drop policy if exists sentinel_statements_read on sentinel_statements;
create policy sentinel_statements_read on sentinel_statements for select to authenticated
  using (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and (w.owner_id = auth.uid() or w.is_public_reference = true)));

-- Investigations, recommendations, review cycles: the owner's company only.
do $$
declare t text;
begin
  foreach t in array array['sentinel_investigations', 'sentinel_recommendations', 'sentinel_review_cycles'] loop
    execute format('drop policy if exists %I on %I', t || '_owner', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format(
      'create policy %I on %I for select to authenticated
         using (exists (select 1 from sentinel_workspaces w where w.id = workspace_id and w.owner_id = auth.uid()))',
      t || '_read', t);
  end loop;
end $$;
