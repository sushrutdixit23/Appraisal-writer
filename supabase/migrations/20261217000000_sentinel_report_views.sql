-- Reporting views: plain tables for the SQL editor, a Power BI or Excel connection to the database, or any other tool that reads Postgres.
-- Each joins the company's name and works out the simple day counts, so a query does not repeat the arithmetic:
--   sentinel_report_facilities  every version of each facility's terms, with is_current for the version in force today and days_to_review
--                               (negative once the review date has passed; RBI's IRACP Directions 2025 para 42(5) puts a working capital
--                               account that is not reviewed within 180 days of the due date in NPA).
--   sentinel_report_alerts      the alert desk, with days_open and is_overdue (open or proposed past its due date). Made only when the alert
--                               desk is set up.
-- NOT APPLIED: run it in the Supabase SQL editor (safe to run twice). Nothing in the app reads these views, so nothing breaks before it is run.
-- security_invoker: a view reads its tables as the person querying it, so the row-level security on the tables still holds. The views are
-- also closed to the browser's roles (anon, authenticated): read them from the SQL editor or a database connection, not from the app.

create or replace view sentinel_report_facilities with (security_invoker = true) as
select
  f.id,
  f.workspace_id,
  w.company_name,
  f.owner_id,
  f.name as facility,
  f.lender,
  f.kind,
  f.sanctioned_limit,
  f.effective_from,
  f.review_due_date,
  f.margin_stock,
  f.margin_receivables,
  f.deduct_creditors,
  f.effective_from <= current_date
    and not exists (
      select 1 from sentinel_facilities g
      where g.workspace_id = f.workspace_id and g.owner_id = f.owner_id and g.name = f.name
        and g.effective_from <= current_date and g.effective_from > f.effective_from
    ) as is_current,
  f.review_due_date - current_date as days_to_review
from sentinel_facilities f
join sentinel_workspaces w on w.id = f.workspace_id;

do $$
begin
  if to_regclass('public.sentinel_alerts') is not null then
    execute $v$
      create or replace view sentinel_report_alerts with (security_invoker = true) as
      select
        a.id,
        a.workspace_id,
        w.company_name,
        a.owner_id,
        a.source,
        a.check_id,
        a.severity,
        a.status,
        a.title,
        a.raised_at,
        a.due_at,
        a.checked_at,
        (coalesce(case when a.status = 'closed' then a.checked_at end, now())::date - a.raised_at::date) as days_open,
        (a.status in ('open', 'proposed') and a.due_at < now()) as is_overdue
      from sentinel_alerts a
      join sentinel_workspaces w on w.id = a.workspace_id
    $v$;
  end if;
end $$;

do $$
declare
  v text;
  r text;
begin
  foreach v in array array['sentinel_report_facilities', 'sentinel_report_alerts'] loop
    if to_regclass('public.' || v) is not null then
      execute format('revoke all on %I from public', v);
      foreach r in array array['anon', 'authenticated'] loop
        if exists (select 1 from pg_roles where rolname = r) then
          execute format('revoke all on %I from %I', v, r);
        end if;
      end loop;
    end if;
  end loop;
end $$;
