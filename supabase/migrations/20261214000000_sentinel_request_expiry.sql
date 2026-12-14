-- Upload links that end. A data request's link used to take files for as long as the request was open or submitted,
-- with no end date. After this file:
--   expires_at   when the link stops taking files. New requests get 30 days; reopening a request gives it 30 more.
-- The app also refuses a link once a file has come in (status 'submitted'); the analyst reopens it to take another.
-- NOT APPLIED: run it in the Supabase SQL editor (safe to run twice). Before it is run the app still works and the
-- links simply have no end date.

alter table sentinel_data_requests add column if not exists expires_at timestamptz;

-- Links already out get 30 days from when they were opened, and never less than 7 days from now, so no CA finds a
-- link dead the day this is run. Only rows still waiting for a file, and only ones not yet given a date.
update sentinel_data_requests
   set expires_at = greatest(created_at + interval '30 days', now() + interval '7 days')
 where expires_at is null and status = 'open';
