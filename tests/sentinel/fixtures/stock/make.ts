// Made-up stock statements in two bank layouts, as spreadsheet rows and as .xlsx bytes. No real borrower's figures.
import ExcelJS from "exceljs";

/** One month, a typical drawing-power template: amounts in lakh, a margin column the reader must skip. */
export function oneMonthRows(opts: { asOn?: string; total?: string; outstanding?: string } = {}): string[][] {
  return [
    ["Made-up Retail Pvt Ltd"],
    ["Statement of stock and book debts as on " + (opts.asOn ?? "31.10.2026")],
    ["(Rs in lakh)"],
    ["S.No", "Particulars", "Amount", "Margin %", "Drawing power"],
    ["1", "Raw materials", "120.50", "25", "90.38"],
    ["2", "Work-in-progress", "30", "25", "22.5"],
    ["3", "Finished goods", "200", "25", "150"],
    ["4", "Stock-in-trade", "-", "", ""],
    ["", "Total stock", opts.total ?? "350.50", "", ""],
    ["", "Less: Sundry creditors", "80", "", ""],
    ["", "Paid stock", "270.50", "", ""],
    ["5", "Debtors up to 90 days", "150", "40", "90"],
    ["6", "Debtors above 90 days", "25", "", ""],
    ["", "Sales during the month", "410", "", ""],
    ["", "Purchases during the month", "300", "", ""],
    ["", "Drawing power", "292.88", "", ""],
    ["", "Sanctioned limit", "300", "", ""],
    ["", "Balance outstanding in CC account", opts.outstanding ?? "250", "", ""],
    ["", "Insurance policy number", "", "", ""],
  ];
}

/** Months side by side, rupees, no unit printed. */
export function acrossRows(): string[][] {
  return [
    ["Stock statement", "", "", ""],
    ["Particulars", "Aug-26", "Sep-26", "Oct-26"],
    ["Closing stock", "3,00,00,000", "3,20,00,000", "3,50,00,000"],
    ["Sundry debtors", "1,50,00,000", "1,60,00,000", "1,75,00,000"],
    ["Sundry creditors", "80,00,000", "", "90,00,000"],
    ["Sales", "4,00,00,000", "4,10,00,000", "4,50,00,000"],
    ["Drawing power", "2,80,00,000", "2,90,00,000", "3,00,00,000"],
    ["Outstanding", "2,70,00,000", "2,95,00,000", "2,90,00,000"],
  ];
}

export async function toXlsx(rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Stock");
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
