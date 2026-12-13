// A made-up retailer's store MIS: four stores, two of them trading both years, one opened mid-way and one closed.
import ExcelJS from "exceljs";

const months = (fromY: number, fromM: number, n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(fromY, fromM - 1 + i, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; });
export const FY26_27 = months(2025, 4, 24); // Apr 2025 to Mar 2027

/** Long layout, sales in lakh. S01 and S02 trade both years; S03 opens Oct 2025; S04 closes after Jun 2026. */
export function longRows(o: { growth?: number; dupe?: boolean } = {}): string[][] {
  const g = o.growth ?? 0.1;
  const rows: string[][] = [["Store-wise MIS (Rs in lakh)"], ["Store Code", "Store Name", "City", "Month", "Net Sales", "Carpet Area (sq ft)", "Bills", "Opening Date", "Closing Date"]];
  for (const [i, m] of FY26_27.entries()) {
    const second = i >= 12;
    const mon = new Date(m + "-01T00:00:00Z").toLocaleString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(" ", "-");
    rows.push(["S01", "Andheri", "Mumbai", mon, String(10 * (second ? 1 + g : 1)), "10000", "5000", "15-06-2019", ""]);
    rows.push(["S02", "Pune Camp", "Pune", mon, String(5 * (second ? 1 + g : 1)), "5000", "2500", "", ""]);
    if (m >= "2025-10") rows.push(["S03", "Thane", "Thane", mon, "8", "8000", "4000", "01-10-2025", ""]);
    if (m <= "2026-06") rows.push(["S04", "Nashik", "Nashik", mon, "2", "3000", "900", "", "30-06-2026"]);
  }
  if (o.dupe) rows.push(["S01", "Andheri", "Mumbai", "Apr-25", "99", "10000", "1", "", ""]);
  rows.push(["Total", "", "", "", "", "", "", "", ""]);
  return rows;
}

/** Wide layout: one row per store, months across, rupees with no unit printed. */
export function wideRows(): string[][] {
  const ms = ["Apr-26", "May-26", "Jun-26"];
  return [["Store", "Area sq ft", ...ms], ["S01", "10000", "1100000", "1150000", "1200000"], ["S02", "5000", "550000", "", "560000"]];
}

export async function toXlsx(rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("MIS");
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
