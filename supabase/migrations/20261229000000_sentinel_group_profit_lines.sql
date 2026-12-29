-- Two optional statement lines for group (consolidated) statements, so their profit lines can be checked against each other.
-- NOT APPLIED: run it in the Supabase SQL editor (safe to run twice). The app works before and after: it only sends these
-- columns when they hold a value.
--   share_of_associates  the share of associates' and joint ventures' profit (a share of a loss is negative)
--   minority_interest    the minority (non-controlling) interests' share of the year's profit (a share of a loss is negative)

alter table sentinel_statements add column if not exists share_of_associates numeric;
alter table sentinel_statements add column if not exists minority_interest numeric;
