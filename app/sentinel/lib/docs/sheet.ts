// Sentinel - small helpers for readers of borrower-made spreadsheets (stock statements, store MIS): month headings,
// amounts as printed, the unit a sheet says it is in, and a row's label. Indian dates are read day first.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A month from a heading or a date cell: "2026-10-31", "31-10-2026", "31.10.2026", "31/10/26", "Oct-26", "Oct 2026", "October, 2026", "Oct'26". */
export function parseMonthCell(raw: string): { year: number; month: number } | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!s || s.length > 40) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return ok(Number(m[1]), Number(m[2]));
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})$/);
  if (m) return ok(year(m[3]), Number(m[2]));
  m = s.match(/^([a-z]{3,9})[\s,.'-]*(\d{2}|\d{4})$/);
  if (m) {
    const i = MONTHS.indexOf(m[1].slice(0, 3));
    if (i >= 0 && (m[1].length === 3 || "january february march april may june july august september october november december sept".split(" ").includes(m[1]))) return ok(year(m[2]), i + 1);
  }
  return null;
}
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const ok = (y: number, m: number) => (m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? { year: y, month: m } : null);

/** A month named inside a sentence: "Stock statement as on 31.10.2026", "for the month of October 2026". */
export function monthInText(text: string): { year: number; month: number } | null {
  const t = text.toLowerCase();
  const patterns = [/as (?:on|at)\s*:?\s*(?:\d{1,2}(?:st|nd|rd|th)?\s+)?([0-9]{1,2}[-./][0-9]{1,2}[-./][0-9]{2,4}|\d{4}-\d{2}-\d{2}|[a-z]{3,9}[\s,.'-]*\d{2,4})/, /(?:for the month of|month)\s*:?\s*([a-z]{3,9}[\s,.'-]*\d{2,4})/, /(?:month ending|period ending|ended)\s*:?\s*(?:\d{1,2}(?:st|nd|rd|th)?\s+)?([0-9]{1,2}[-./][0-9]{1,2}[-./][0-9]{2,4}|[a-z]{3,9}[\s,.'-]*\d{2,4})/];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const p = parseMonthCell(m[1]) ?? parseMonthCell(m[1].replace(/^\d{1,2}(st|nd|rd|th)?\s+/, ""));
      if (p) return p;
    }
  }
  return null;
}

/** An amount as printed: "1,23,456.50", "(1,200)", "-". A blank or a dash is null; "Nil" is a printed zero. */
export function parseAmount(raw: string | undefined): number | null | undefined {
  if (raw == null) return undefined;
  const s = raw.trim().replace(/^(rs\.?|₹|inr)\s*/i, "");
  if (!s) return undefined;
  if (/^[-–—]$/.test(s)) return null;
  if (/^nil$/i.test(s)) return 0;
  const neg = /^\(.*\)$/.test(s);
  const n = s.replace(/[(),\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(n)) return undefined;
  return (neg ? -1 : 1) * Number(n);
}

/** Rupees per printed unit, from words like "(Rs in lakh)", "Amount in crores", "Rs '000". null when the sheet does not say. */
export function unitFactor(rows: string[][]): { factor: number; label: string } | null {
  for (const row of rows.slice(0, 40)) {
    for (const cell of row) {
      const c = cell.toLowerCase();
      if (!/(rs|₹|inr|amount|figures|value|rupees)/.test(c) && !/^\(?in /.test(c)) continue;
      if (/\bcrores?\b|\bcr\.?\)/.test(c)) return { factor: 1e7, label: "crore" };
      if (/\b(lakhs?|lacs?|lakh)\b/.test(c)) return { factor: 1e5, label: "lakh" };
      if (/\bmillions?\b|\bmn\b/.test(c)) return { factor: 1e6, label: "million" };
      if (/'000|\bthousands?\b/.test(c)) return { factor: 1e3, label: "thousand" };
      if (/in (rs\.?|₹|inr|rupees)\s*\)?$|in absolute|in rupees/.test(c)) return { factor: 1, label: "rupees" };
    }
  }
  return null;
}

/** The words of a row before its first amount, joined: the row's label. */
export function rowLabel(row: string[]): { label: string; firstValueCol: number } {
  const words: string[] = [];
  let first = -1;
  for (let i = 0; i < row.length; i++) {
    const v = parseAmount(row[i]);
    if (v !== undefined && words.length) { first = i; break; }
    if (v === undefined && row[i].trim()) words.push(row[i].trim());
    else if (v !== undefined && !words.length && /^\d{1,2}(\.\d)?$/.test(row[i].trim())) continue; // a serial number column
  }
  return { label: words.join(" "), firstValueCol: first };
}

/** A month in a file name: "stock_Oct-2026.xlsx", "SS 31.10.2026.csv". */
export function monthInFilename(name: string): { year: number; month: number } | null {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "");
  for (const part of base.split(/[_\s]+/)) {
    const m = parseMonthCell(part);
    if (m) return m;
  }
  return monthInText(base.replace(/[_]+/g, " "));
}

/** A day from a transaction date cell, read day first: "2026-10-05", "05/10/2026", "05-10-26", "05-Oct-2026", "05 Oct 26". ISO "YYYY-MM-DD" or null. */
export function parseDayCell(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/ \d{1,2}:\d{2}(:\d{2})?( ?[ap]m)?$/, "");
  let y: number, m: number, d: number;
  let r = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (r) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})$/))) [y, m, d] = [year(r[3]), Number(r[2]), Number(r[1])];
  else if ((r = s.match(/^(\d{1,2})[-./ ]([a-z]{3,9})[-./ ,]*(\d{2}|\d{4})$/))) {
    const i = MONTHS.indexOf(r[2].slice(0, 3));
    if (i < 0) return null;
    [y, m, d] = [year(r[3]), i + 1, Number(r[1])];
  } else return null;
  if (!ok(y, m) || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
