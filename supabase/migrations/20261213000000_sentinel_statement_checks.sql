-- Data checks on every saved period: the balance sheet must balance (within 1%), going-concern figures cannot be
-- negative, and a subtotal cannot exceed its own total. Safe to run twice.
--
-- This trigger already ran on the live database but was never in the repo, so a database built from these
-- migrations had no checks at all. The live copy refused negative total equity; that check was removed there on
-- 2026-12-13 and is left out here on purpose: negative net worth is real for a distressed company (Gammon India,
-- Hindustan Construction Company), and app/sentinel/lib/validate.ts warns on it instead of refusing it.
-- Running this file on the live database changes nothing further.

CREATE OR REPLACE FUNCTION public.sentinel_validate_statement()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  implied_total numeric;
  diff numeric;
  tolerance numeric;
BEGIN
  -- Balance sheet must balance, within a 1% tolerance (or absolute 1,
  -- whichever is larger) for real-world rounding in filed statements.
  IF NEW.total_assets IS NOT NULL AND NEW.total_liabilities IS NOT NULL AND NEW.total_equity IS NOT NULL THEN
    implied_total := NEW.total_liabilities + NEW.total_equity;
    diff := abs(NEW.total_assets - implied_total);
    tolerance := greatest(abs(NEW.total_assets) * 0.01, 1);
    IF diff > tolerance THEN
      RAISE EXCEPTION 'Balance sheet does not balance: Total Assets (%) vs Total Liabilities + Total Equity (%) - difference of %.',
        NEW.total_assets, implied_total, round(diff, 2);
    END IF;
  END IF;

  -- Fields that should never be negative for a going concern.
  -- Total equity is deliberately NOT here: negative net worth is real for a
  -- distressed company, and the app warns on it instead of refusing it.
  IF NEW.current_assets IS NOT NULL AND NEW.current_assets < 0 THEN
    RAISE EXCEPTION 'Current assets cannot be negative (got %).', NEW.current_assets;
  END IF;
  IF NEW.current_liabilities IS NOT NULL AND NEW.current_liabilities < 0 THEN
    RAISE EXCEPTION 'Current liabilities cannot be negative (got %).', NEW.current_liabilities;
  END IF;
  IF NEW.inventory IS NOT NULL AND NEW.inventory < 0 THEN
    RAISE EXCEPTION 'Inventory cannot be negative (got %).', NEW.inventory;
  END IF;
  IF NEW.trade_receivables IS NOT NULL AND NEW.trade_receivables < 0 THEN
    RAISE EXCEPTION 'Trade receivables cannot be negative (got %).', NEW.trade_receivables;
  END IF;
  IF NEW.trade_payables IS NOT NULL AND NEW.trade_payables < 0 THEN
    RAISE EXCEPTION 'Trade payables cannot be negative (got %).', NEW.trade_payables;
  END IF;
  IF NEW.total_debt IS NOT NULL AND NEW.total_debt < 0 THEN
    RAISE EXCEPTION 'Total debt cannot be negative (got %).', NEW.total_debt;
  END IF;
  IF NEW.total_assets IS NOT NULL AND NEW.total_assets < 0 THEN
    RAISE EXCEPTION 'Total assets cannot be negative (got %).', NEW.total_assets;
  END IF;
  IF NEW.total_liabilities IS NOT NULL AND NEW.total_liabilities < 0 THEN
    RAISE EXCEPTION 'Total liabilities cannot be negative (got %).', NEW.total_liabilities;
  END IF;
  IF NEW.fixed_assets IS NOT NULL AND NEW.fixed_assets < 0 THEN
    RAISE EXCEPTION 'Fixed assets cannot be negative (got %).', NEW.fixed_assets;
  END IF;
  IF NEW.cash_and_equivalents IS NOT NULL AND NEW.cash_and_equivalents < 0 THEN
    RAISE EXCEPTION 'Cash and equivalents cannot be negative (got %).', NEW.cash_and_equivalents;
  END IF;
  IF NEW.revenue_from_operations IS NOT NULL AND NEW.revenue_from_operations < 0 THEN
    RAISE EXCEPTION 'Revenue from operations cannot be negative (got %).', NEW.revenue_from_operations;
  END IF;

  -- A subtotal cannot exceed its own total.
  IF NEW.current_assets IS NOT NULL AND NEW.total_assets IS NOT NULL AND NEW.current_assets > NEW.total_assets THEN
    RAISE EXCEPTION 'Current assets (%) cannot exceed total assets (%).', NEW.current_assets, NEW.total_assets;
  END IF;
  IF NEW.current_liabilities IS NOT NULL AND NEW.total_liabilities IS NOT NULL AND NEW.current_liabilities > NEW.total_liabilities THEN
    RAISE EXCEPTION 'Current liabilities (%) cannot exceed total liabilities (%).', NEW.current_liabilities, NEW.total_liabilities;
  END IF;

  RETURN NEW;
END;
$function$;

drop trigger if exists sentinel_statement_data_quality on public.sentinel_statements;
create trigger sentinel_statement_data_quality before insert or update on public.sentinel_statements
  for each row execute function public.sentinel_validate_statement();
