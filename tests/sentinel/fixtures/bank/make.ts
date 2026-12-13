// Made-up bank statement exports in two common layouts, with a balance that follows from the rows. No real account.
import ExcelJS from "exceljs";

export type T = { date: string; narr: string; dr?: number; cr?: number };

/** Three whole months (Aug to Oct 2026) of a retailer's current account. Receipts each month are `receipts` rupees. */
export function txns(o: { receipts?: number; cashOut?: number; ownBounce?: boolean; lender?: boolean } = {}): T[] {
  const rec = o.receipts ?? 1_000_000;
  const out: T[] = [];
  for (const m of ["08", "09", "10"]) {
    const d = (day: string) => `${day}/${m}/2026`;
    out.push({ date: d("01"), narr: "UPI/CR/612345678901/RAMESH TRADERS/PAYMENT", cr: rec * 0.3 });
    out.push({ date: d("03"), narr: "POS SETTLEMENT 0310 CARD SALES", cr: rec * 0.4 });
    out.push({ date: d("05"), narr: "CASH DEPOSIT BY SELF - BRANCH", cr: rec * 0.3 });
    out.push({ date: d("07"), narr: "NEFT DR-SUPPLIER ONE PVT LTD-PURCHASE", dr: rec * 0.6 });
    out.push({ date: d("10"), narr: "ATM WDL 0004 MG ROAD", dr: o.cashOut ?? rec * 0.05 });
    out.push({ date: d("15"), narr: "RENT TRF TO LANDLORD", dr: rec * 0.1 });
    out.push({ date: d("20"), narr: "TRF FROM OWN A/C 99887766", cr: 50_000 });
    out.push({ date: d("28"), narr: "SALARY PAYMENTS", dr: rec * 0.2 });
  }
  out.push({ date: "30/09/2026", narr: "INT PD ON BALANCE", cr: 1_200 });
  out.push({ date: "12/10/2026", narr: "O/W CHQ RET 000456 DRAWER SIGN DIFFERS", dr: 25_000 });
  if (o.ownBounce) {
    out.push({ date: "18/10/2026", narr: "NACH RTN EMI ABC FINANCE INSUFFICIENT FUNDS", cr: 0.01 });
    out.push({ date: "18/10/2026", narr: "NACH RTN CHGS INCL GST", dr: 590 });
  }
  if (o.lender) out.push({ date: "22/09/2026", narr: "NEFT CR-QUICKCASH FINANCE LTD-LOAN DISB", cr: 300_000 });
  out.push({ date: "31/10/2026", narr: "MONTH END CHARGES", dr: 118 });
  return out.sort((a, b) => key(a.date).localeCompare(key(b.date)));
}
const key = (d: string) => d.split("/").reverse().join("-");
const money = (v?: number) => (v ? v.toFixed(2) : "");

/** Withdrawal and deposit columns, closing balance, account number in the header block. */
export function splitLayout(ts: T[], o: { opening?: number; tamperRow?: number; newestFirst?: boolean; account?: string } = {}): string[][] {
  let bal = o.opening ?? 200_000;
  const body = ts.map((t, i) => {
    bal += (t.cr ?? 0) - (t.dr ?? 0);
    const shown = o.tamperRow === i ? bal + 50_000 : bal;
    return [t.date, t.narr, "", t.date, money(t.dr), money(t.cr), shown.toFixed(2)];
  });
  if (o.newestFirst) body.reverse();
  return [
    ["HDFC Bank Ltd", "", "", "", "", "", ""],
    ["Statement of account", "", "", "", "", "", ""],
    [`Account No : ${o.account ?? "XXXXXXXX1234"}`, "", "", "", "", "", ""],
    ["Statement From : 01/08/2026 To : 31/10/2026", "", "", "", "", "", ""],
    ["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"],
    ["", "Opening Balance", "", "", "", "", (o.opening ?? 200_000).toFixed(2)],
    ...body,
  ];
}

/** One amount column with Dr/Cr, dates as "05-Aug-2026", balance with a Cr suffix, a narration on two lines. */
export function drcrLayout(ts: T[]): string[][] {
  let bal = 200_000;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const rows: string[][] = [["Account Statement"], ["A/c No. 000123456789"], ["Txn Date", "Description", "Amount (INR)", "Dr/Cr", "Balance"]];
  for (const t of ts) {
    bal += (t.cr ?? 0) - (t.dr ?? 0);
    const [d, m, y] = t.date.split("/");
    rows.push([`${d}-${mon[Number(m) - 1]}-${y}`, t.narr.slice(0, 20), (t.cr ?? t.dr ?? 0).toFixed(2), t.cr ? "CR" : "DR", `${bal.toFixed(2)} Cr`]);
    if (t.narr.length > 20) rows.push(["", t.narr.slice(20), "", "", ""]);
  }
  return rows;
}

export async function toXlsx(rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Statement");
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
