-- Sentinel - alerts raised from the monthly documents on file (stock statements, GST returns, bank statements, store MIS) and from the
-- facility terms: a stock statement older than two or three months, outstanding above the drawing power worked out from the terms.
-- These are a fourth source on the alert desk, next to the annual report, an exchange filing and a manual alert.
--
-- Run by hand in the Supabase SQL editor after 20261116000000_sentinel_alerts.sql. Safe to run twice. On a database without the alert
-- desk it does nothing.

do $$
begin
  if to_regclass('public.sentinel_alerts') is not null then
    alter table sentinel_alerts drop constraint if exists sentinel_alerts_source_check;
    alter table sentinel_alerts add constraint sentinel_alerts_source_check
      check (source in ('annual_report', 'filing', 'manual', 'document'));
  end if;
end $$;
