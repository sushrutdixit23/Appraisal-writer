// Sentinel back-test v2 - the population of failures, taken mechanically from IBBI's own lists, so that no case is picked by hand.
//
// IBBI publishes, every quarter, the corporate insolvency processes that yielded a resolution plan and those that ended in liquidation. Each row carries the
// company's CIN and the date the process commenced. A CIN that starts with "L" belongs to a listed company. The population is every listed company whose
// process commenced inside the window, less the companies the readers have already been run on. See docs/backtest/PROTOCOL-v2.md.

export type PopulationRow = { company: string; cin: string; commenced: string; list: "resolution" | "liquidation" | "unknown" };

const CIN = /\b([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})\b/;
const DATE = /\b(\d{2})[-./](\d{2})[-./](\d{4})\b/;

/** Rows read from the text of one IBBI list. A row is a CIN, the company's name after it and the first date after that (commencement). Rows split over
 * two lines are joined first. */
export function readIbbiList(text: string, list: PopulationRow["list"]): PopulationRow[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: PopulationRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = CIN.exec(lines[i]);
    if (!m) continue;
    // The name can run onto the next line before the dates; join until a date is seen or the next CIN starts.
    let row = lines[i].slice((m.index ?? 0) + m[0].length);
    let j = i + 1;
    while (!DATE.test(row) && j < lines.length && !CIN.test(lines[j]) && j - i <= 3) row += " " + lines[j++];
    const d = DATE.exec(row);
    if (!d) continue;
    const name = row.slice(0, d.index).replace(/\b(?:FC|OC|CD|Others?|Yes|No)\b/g, " ").replace(/[\s|]+/g, " ").trim();
    if (!name) continue;
    out.push({ company: name, cin: m[0], commenced: `${d[3]}-${d[2]}-${d[1]}`, list });
  }
  return out;
}

export const isListedCin = (cin: string) => cin.startsWith("L");

/** The reports to fetch for a case: the annual reports for the last full years whose report was out before the process began. An Indian annual report is
 * taken as public by 30 September after its 31 March year end. Newest first. */
export function reportsBefore(commenced: string, howMany = 2): { fy_end: string; label: string }[] {
  const c = new Date(commenced + "T00:00:00Z");
  let y = c.getUTCFullYear();
  // The latest year end Y with its report out (30 September of Y) before the process began.
  while (new Date(`${y}-09-30T00:00:00Z`) >= c) y--;
  return Array.from({ length: howMany }, (_, k) => {
    const end = y - k;
    return { fy_end: `${end}-03-31`, label: `FY${String(end - 1)}-${String(end).slice(2)}` };
  });
}

export const slug = (name: string) =>
  name.toLowerCase().replace(/\b(?:limited|ltd|private|pvt|the|india|industries)\b\.?/g, "").replace(/[^a-z0-9]+/g, "").slice(0, 24);

/** A fixed-seed shuffle, so the same lists always give the same sample (mulberry32). */
export function sample<T>(xs: T[], n: number, seed = 20261229): T[] {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const arr = [...xs];
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr.slice(0, n);
}

export type PopulationOptions = { from: string; to: string; exclude: string[]; size: number };

/** The listed companies whose process commenced in [from, to], one row each (the earliest commencement), less those already read, then a fixed-seed
 * sample of `size` in order of commencement. */
export function buildPopulation(rows: PopulationRow[], o: PopulationOptions) {
  const byCin = new Map<string, PopulationRow>();
  for (const r of rows) {
    if (!isListedCin(r.cin) || r.commenced < o.from || r.commenced > o.to) continue;
    const prev = byCin.get(r.cin);
    if (!prev || r.commenced < prev.commenced) byCin.set(r.cin, r);
  }
  const ex = new Set(o.exclude.map(slug));
  const eligible = [...byCin.values()].filter((r) => !ex.has(slug(r.company))).sort((a, b) => a.commenced.localeCompare(b.commenced) || a.cin.localeCompare(b.cin));
  const chosen = sample(eligible, o.size).sort((a, b) => a.commenced.localeCompare(b.commenced));
  return { eligible: eligible.length, chosen: chosen.map((r) => ({ ...r, reports: reportsBefore(r.commenced).map((x) => ({ ...x, file: `v2-case-${slug(r.company)}-fy${x.fy_end.slice(2, 4)}` })) })) };
}
