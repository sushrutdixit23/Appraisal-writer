-- A lender's own early-warning list (lib/ewsPolicy.ts): which indicators are on, in the lender's own words and severity, and who approved the list and when.
-- RBI's fraud risk directions in force since 31 July 2026 leave each lender's board committee to approve its own indicators; this records that choice.
-- One row per person. Written and read only through the app's server route (service role); with row-level security on and no policy, the table is closed to
-- direct browser access. Safe to run twice. Nothing breaks before it is run: the Warning list page says it is not set up yet.

create table if not exists sentinel_ews_policies (
  owner_id uuid primary key,
  rows jsonb not null default '[]'::jsonb,
  approved_by text check (approved_by is null or char_length(approved_by) <= 120),
  approved_on date,
  updated_at timestamptz not null default now()
);

alter table sentinel_ews_policies enable row level security;
