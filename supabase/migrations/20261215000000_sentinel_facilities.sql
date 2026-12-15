-- Facilities: the borrower's sanctioned limits and the drawing power terms in the sanction letter (margin on stock, margin on debtors,
-- whether creditors come off stock first), entered by the analyst. With them Sentinel works out drawing power itself from each month's
-- stock statement and sets it beside the borrower's own figure. Terms change at renewal, so each change is a new row with the date it
-- takes effect from; a month uses, for each facility name, the row with the latest effective_from on or before that month's end.
-- Also widens the covenant metrics with TOL / TNW (a cap) and tangible net worth (a floor, an amount in the company's currency unit).
-- NOT APPLIED: run it in the Supabase SQL editor (safe to run twice). Nothing breaks before it is run: the facility form says it is not
-- set up yet and the stock statement views show the borrower's drawing power only, as before.
-- Written and read only through the app's server routes (service role); no policy is added, so with row-level security on the table is
-- closed to direct browser access. Each row belongs to the person who entered it.

create table if not exists sentinel_facilities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  owner_id uuid not null,
  name text not null,
  lender text,
  kind text not null check (kind in ('working_capital', 'term_loan', 'non_fund')),
  sanctioned_limit numeric not null check (sanctioned_limit > 0), -- rupees
  effective_from date not null,
  review_due_date date,
  margin_stock numeric check (margin_stock >= 0 and margin_stock < 1),
  margin_receivables numeric check (margin_receivables >= 0 and margin_receivables < 1), -- null: debtors do not count towards drawing power
  deduct_creditors boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sentinel_facilities_workspace_idx on sentinel_facilities (workspace_id, owner_id);

alter table sentinel_facilities enable row level security;

do $$
begin
  if to_regclass('public.sentinel_covenants') is not null then
    alter table sentinel_covenants drop constraint if exists sentinel_covenants_metric_check;
    alter table sentinel_covenants add constraint sentinel_covenants_metric_check
      check (metric in ('net_debt_ebitda', 'debt_equity', 'interest_cover', 'current_ratio', 'tol_tnw', 'min_net_worth'));
  end if;
end $$;
