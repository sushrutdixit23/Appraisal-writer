// Sentinel - time-series arithmetic for the Performance page, the Excel workbook and the Power BI kit. Pure.
// A missing input gives null, never zero. Growth on a base that is zero or negative is null: a loss turning into a
// profit is not a percentage change, and printing one misleads.

import { addMonths, fiscalMonths, fiscalYearOfMonth } from "../docs/facts";

export type Monthly = Map<string, number | null>; // "YYYY-MM" -> value

export function growth(current: number | null | undefined, prior: number | null | undefined): number | null {
  if (current == null || prior == null || !Number.isFinite(current) || !Number.isFinite(prior) || prior <= 0) return null;
  return current / prior - 1;
}

export const ratio = (a: number | null | undefined, b: number | null | undefined): number | null =>
  a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || b === 0 ? null : a / b;

/** Sum of `n` consecutive months ending at `key`; null if any month is missing. */
export function sumMonths(m: Monthly, key: string, n: number): number | null {
  let total = 0;
  for (let i = 0; i < n; i++) {
    const v = m.get(addMonths(key, -i));
    if (v == null) return null;
    total += v;
  }
  return total;
}

export const ttm = (m: Monthly, key: string) => sumMonths(m, key, 12);
export const movingAverage12 = (m: Monthly, key: string) => {
  const t = ttm(m, key);
  return t == null ? null : t / 12;
};
export const sameMonthLastYear = (m: Monthly, key: string) => growth(m.get(key) ?? null, m.get(addMonths(key, -12)) ?? null);

/** Year to date: the fiscal year's months up to and including `key`. Null if any is missing. */
export function ytd(m: Monthly, key: string, fyStartMonth: number): { value: number | null; months: number } {
  const fy = fiscalYearOfMonth(key, fyStartMonth);
  const months = fiscalMonths(fy, fyStartMonth);
  const upTo = months.slice(0, months.indexOf(key) + 1);
  let total = 0;
  for (const k of upTo) {
    const v = m.get(k);
    if (v == null) return { value: null, months: upTo.length };
    total += v;
  }
  return { value: total, months: upTo.length };
}

export function ytdVsLastYtd(m: Monthly, key: string, fyStartMonth: number): number | null {
  return growth(ytd(m, key, fyStartMonth).value, ytd(m, addMonths(key, -12), fyStartMonth).value);
}

/** October and November together against the same two months a year earlier: Diwali moves between them. */
export function festiveWindow(m: Monthly, calendarYear: number): { value: number | null; prior: number | null; growth: number | null } {
  const value = sumMonths(m, `${calendarYear}-11`, 2);
  const prior = sumMonths(m, `${calendarYear - 1}-11`, 2);
  return { value, prior, growth: growth(value, prior) };
}

/** Sum of four quarter values ending on `end` (ISO dates of quarter ends), null if any is missing. */
export function trailingFourQuarters(byEnd: Map<string, number | null>, end: string): number | null {
  let total = 0;
  for (let i = 0; i < 4; i++) {
    const k = `${addMonths(end.slice(0, 7), -3 * i)}`;
    const hit = [...byEnd.entries()].find(([e]) => e.startsWith(k));
    if (!hit || hit[1] == null) return null;
    total += hit[1];
  }
  return total;
}
