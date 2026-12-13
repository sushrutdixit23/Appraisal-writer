// Sentinel - helpers for dated facts: fiscal labels, month arithmetic, validation and a stable key per fact.
// Pure functions; no database and no network.

import { fiscalYearOf, fyLabel, lastDayOfMonth } from "../autofill/periods";
import type { DimensionType, Grain, PeriodFact } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const GRAINS: Grain[] = ["month", "quarter", "year"];
const DIMS: DimensionType[] = ["total", "state", "store", "channel", "segment", "hsn", "gstin", "counterparty", "account"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const isIsoDate = (s: unknown): s is string => typeof s === "string" && ISO.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

/** First and last day of a calendar month. */
export function monthBounds(year: number, month: number): { period_start: string; period_end: string } {
  return { period_start: `${year}-${pad(month)}-01`, period_end: `${year}-${pad(month)}-${pad(lastDayOfMonth(year, month))}` };
}

/** "2026-10" from an ISO date. */
export const monthKey = (iso: string) => iso.slice(0, 7);

/** Move a "YYYY-MM" key by n months. */
export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** Fiscal year (named by the year it ends in) for a "YYYY-MM" key. */
export function fiscalYearOfMonth(key: string, fyStartMonth: number): number {
  const [y, m] = key.split("-").map(Number);
  return fiscalYearOf(y, m, fyStartMonth);
}

/** Months of a fiscal year, first to last, as "YYYY-MM" keys. */
export function fiscalMonths(fy: number, fyStartMonth: number): string[] {
  const startYear = fyStartMonth > 1 ? fy - 1 : fy;
  const first = `${startYear}-${pad(fyStartMonth)}`;
  return Array.from({ length: 12 }, (_, i) => addMonths(first, i));
}

/** "Oct 2026" */
export const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

/** A part year is labelled with its months, so it is never read as a full year: "FY27 YTD (Apr-Sep)". */
export function ytdLabel(fy: number, monthsOnFile: string[], fyStartMonth: number): string {
  const months = fiscalMonths(fy, fyStartMonth);
  const have = months.filter((k) => monthsOnFile.includes(k));
  if (have.length === 12) return fyLabel(fy);
  if (have.length === 0) return `${fyLabel(fy)} (no months)`;
  const short = (k: string) => MONTHS[Number(k.slice(5)) - 1];
  return `${fyLabel(fy)} YTD (${short(months[0])}-${short(have[have.length - 1])})`;
}

/** The key that makes one fact unique within a document (same as the table's unique constraint). */
export const factKey = (f: Pick<PeriodFact, "metric" | "period_end" | "grain" | "dimension_type" | "dimension_key">) =>
  [f.metric, f.period_end, f.grain, f.dimension_type, f.dimension_key].join("|");

/** Later facts with the same key replace earlier ones; order of first appearance is kept. */
export function dedupeFacts(facts: PeriodFact[]): PeriodFact[] {
  const map = new Map<string, PeriodFact>();
  for (const f of facts) map.set(factKey(f), f);
  return [...map.values()];
}

/** Check a fact that arrived from the browser before it is saved. Returns the cleaned fact or a reason. */
export function validateFact(raw: unknown): { ok: true; fact: PeriodFact } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "A fact must be an object." };
  const r = raw as Record<string, unknown>;
  if (!isIsoDate(r.period_start) || !isIsoDate(r.period_end)) return { ok: false, error: "A fact needs period_start and period_end as YYYY-MM-DD." };
  if (r.period_end < r.period_start) return { ok: false, error: "A fact's period_end is before its period_start." };
  if (!GRAINS.includes(r.grain as Grain)) return { ok: false, error: "A fact's grain must be month, quarter or year." };
  const metric = typeof r.metric === "string" ? r.metric.trim() : "";
  if (!/^[a-z][a-z0-9_.]{0,63}$/.test(metric)) return { ok: false, error: "A fact's metric must be a lower-case key." };
  const dimType = (r.dimension_type ?? "total") as DimensionType;
  if (!DIMS.includes(dimType)) return { ok: false, error: "A fact's dimension_type is not one Sentinel knows." };
  const dimKey = typeof r.dimension_key === "string" ? r.dimension_key.trim().slice(0, 80) : "";
  if (dimType !== "total" && !dimKey) return { ok: false, error: "A fact split by a dimension needs its dimension_key." };
  let value: number | null = null;
  if (r.value !== null && r.value !== undefined && r.value !== "") {
    const n = typeof r.value === "number" ? r.value : Number(r.value);
    if (!Number.isFinite(n)) return { ok: false, error: `The value for ${metric} is not a number.` };
    value = n;
  }
  const unit = typeof r.unit === "string" && r.unit.trim() ? r.unit.trim().slice(0, 20) : "";
  if (!unit) return { ok: false, error: `The fact ${metric} needs a unit.` };
  const source = typeof r.source_ref === "string" ? r.source_ref.trim().slice(0, 300) : "";
  if (!source) return { ok: false, error: `The fact ${metric} needs the page or row it was read from.` };
  const confidence = r.confidence === "medium" || r.confidence === "low" ? r.confidence : "high";
  return {
    ok: true,
    fact: { period_start: r.period_start, period_end: r.period_end, grain: r.grain as Grain, metric, dimension_type: dimType, dimension_key: dimType === "total" ? "" : dimKey, value, unit, source_ref: source, confidence },
  };
}
