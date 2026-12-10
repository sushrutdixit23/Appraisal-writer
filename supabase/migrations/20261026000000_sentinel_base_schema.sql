-- The five core Sentinel tables. Every other migration adds to these, but until now none of them created them: they existed only in the live
-- database, so a fresh database could not be built from this repository.
--
-- Written from the application's own types (app/sentinel/lib/types.ts, fields.ts, validate.ts) and from the columns the later migrations add.
-- Everything is "if not exists", so on a database that already has these tables (the live one) this file changes nothing; on an empty database it
-- builds them, and the later migrations then add their columns. Columns that a later migration adds (market price, retained earnings, the notes
-- text, and so on) are deliberately not here.
--
-- NOT CHECKED AGAINST THE LIVE DATABASE. It could not be read from where this was written. Before relying on it for anything but a fresh
-- database, compare it with the real tables (Supabase: Table editor, or `select column_name, data_type from information_schema.columns
-- where table_name like 'sentinel_%'`) and correct whichever side is wrong.

create table if not exists sentinel_workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,                                        -- null = a public reference company
  company_name text not null,
  sector text not null,
  industry text,
  is_public_reference boolean not null default false,
  fiscal_year_start_month integer not null default 4 check (fiscal_year_start_month between 1 and 12),
  currency text not null default 'INR',
  currency_unit text not null default 'INR_CRORE',
  comparison_basis text not null default 'consolidated' check (comparison_basis in ('standalone', 'consolidated')),
  created_at timestamptz not null default now()
);

create table if not exists sentinel_review_cycles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  label text not null,
  period_type text not null check (period_type in ('monthly', 'quarterly', 'annual')),
  status text not null default 'draft' constraint sentinel_review_cycles_status_check check (status in ('draft', 'importing', 'analyzing', 'in_review', 'approved', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists sentinel_statements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  review_cycle_id uuid references sentinel_review_cycles(id) on delete set null,
  period_type text not null check (period_type in ('FY', 'Q1', 'Q2', 'Q3', 'Q4')),
  period_label text not null,
  period_end_date date not null,
  basis text not null default 'consolidated' check (basis in ('standalone', 'consolidated')),
  revenue_from_operations numeric not null,
  other_income numeric,
  total_income numeric,
  total_expenses numeric,
  ebitda numeric,
  depreciation_amortisation numeric,
  finance_costs numeric,
  exceptional_items numeric,
  profit_before_tax numeric not null,
  tax_expense numeric,
  profit_after_tax numeric not null,
  total_assets numeric,
  current_assets numeric,
  cash_and_equivalents numeric,
  trade_receivables numeric,
  inventory numeric,
  fixed_assets numeric,
  total_liabilities numeric,
  current_liabilities numeric,
  trade_payables numeric,
  total_debt numeric,
  total_equity numeric,
  cash_from_operations numeric,
  cash_from_investing numeric,
  cash_from_financing numeric,
  capex numeric,
  source_file text not null default '',
  source_page text,
  extraction_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, period_label, basis)             -- what identifies "the same statement"
);

create table if not exists sentinel_investigations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  review_cycle_id uuid references sentinel_review_cycles(id) on delete set null,
  owner_id uuid,
  statement_id uuid references sentinel_statements(id) on delete set null,
  period_label text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'edited', 'rejected', 'archived')),
  observation jsonb not null default '[]',
  initial_hypothesis text,
  ai_narrative text,
  named_peer text,
  possible_causes text[] not null default '{}',
  financial_impact text,
  confidence_score numeric,
  confidence_signals jsonb not null default '{}',
  suggested_questions text[] not null default '{}',
  suggested_actions text[] not null default '{}',
  final_narrative text,
  reviewer_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists sentinel_recommendations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  investigation_id uuid references sentinel_investigations(id) on delete set null,
  review_cycle_id uuid references sentinel_review_cycles(id) on delete set null,
  owner_id uuid,
  title text not null,
  priority text not null check (priority in ('High', 'Medium', 'Low')),
  business_value text not null default '',
  financial_impact text,
  owner text not null default '',
  timeline text not null default '',
  difficulty text not null check (difficulty in ('Easy', 'Medium', 'Hard')),
  confidence_score numeric,
  evidence text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'implemented')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sentinel_statements_workspace_idx on sentinel_statements (workspace_id);
create index if not exists sentinel_investigations_workspace_idx on sentinel_investigations (workspace_id);
create index if not exists sentinel_recommendations_workspace_idx on sentinel_recommendations (workspace_id);
create index if not exists sentinel_review_cycles_workspace_idx on sentinel_review_cycles (workspace_id);
