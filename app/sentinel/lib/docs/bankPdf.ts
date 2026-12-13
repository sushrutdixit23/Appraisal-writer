// Sentinel - a bank statement downloaded as a text PDF, turned into the same rows an Excel or CSV export gives, so the
// one bank reader (bankStatement.ts) sorts, checks and totals it. A PDF's text keeps each line of the table but drops
// empty cells, so a transaction line reads "date, narration, amount, balance" and does not say whether the amount
// was a debit or a credit. This file tells them apart by the running balance: if the balance went up by the amount it
// was a credit, if it went down a debit. A Dr or Cr printed next to the amount is used when the balance cannot say.
// Scanned PDFs have no text and are refused before this runs. See docs/doctypes/bank_statement.md.

import { parseDayCell } from "./sheet";

/** The rows given to readBankRows: the statement's top lines one cell each, then this header, then one row a transaction. */
export const PDF_HEADER = ["Date", "Narration", "Debit", "Credit", "Balance"];

export type PdfTxnLine = {
  page: number;
  date: string; // ISO
  narration: string;
  amounts: number[]; // trailing amounts in printed order (amount, balance) or (debit, credit, balance)
  balanceDr: boolean; // the balance was printed with Dr or a minus sign (an overdrawn account)
  marker: "dr" | "cr" | null; // a Dr or Cr printed next to the transaction amount, not the balance
};

export type BankPdfRows = { rows: string[][]; notes: string[]; lines: PdfTxnLine[] };

// A date at the start of a line: 05/08/2026, 05-08-26, 05.08.2026, 05-Aug-2026, 05 Aug 2026, 05 Aug 26, 2026-08-05.
const LEAD_DATE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[-./]\d{1,2}[-./](?:\d{4}|\d{2})|\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[- ,]*(?:\d{4}|\d{2}))(?=\s|$)/i;
// An amount as banks print it: always two decimals, Indian or western commas, maybe a minus sign or brackets.
const AMOUNT = /^\(?-?(?:\d{1,3}(?:,\d{2,3})*|\d+)\.\d{2}\)?$/;
const MARK = /^(cr|dr)\.?$/i;
const HEADER_WORDS = /\b(narration|description|particulars|details|remarks)\b/i;
const END_WORDS = /^(closing balance|statement summary|summary of|total\b|grand total|\*+\s*end of statement|end of statement|transaction total|this is a (computer|system) generated)/i;
const PAGE_NOISE = /^((page|sub)[- ]?total\b.*|(balance )?(carried forward|c\/f)\b.*|page\s*\d+(\s*(of|\/)\s*\d+)?|\d+\s*(of|\/)\s*\d+|continued|contd\.?|.*computer generated.*|.*does not require (a )?signature.*|.*registered office.*|.*www\.[a-z0-9-]+\..*|.*customer care.*|.*toll[- ]free.*|.*call us.*)$/i;

const amountOf = (t: string): number => {
  const neg = /^\(.*\)$/.test(t) || t.startsWith("-");
  return (neg ? -1 : 1) * Number(t.replace(/[(),\-]/g, ""));
};

/** True for the table's column heading line: a date column, a narration column and a balance column on one line. */
export function isHeaderLine(line: string): boolean {
  const l = line.toLowerCase();
  return /\b(date|dt)\b/.test(l) && HEADER_WORDS.test(l) && /\bbalance\b/.test(l) && /(debit|credit|withdrawal|deposit|amount|dr|cr)/.test(l);
}

/** Split one line into a dated transaction: the date, the words, and the amounts at its end. null when the line has
 * no date at its start. */
export function splitTxnLine(line: string, page: number): PdfTxnLine | null {
  const s = line.replace(/\s+/g, " ").trim();
  const m = s.match(LEAD_DATE);
  if (!m) return null;
  const date = parseDayCell(m[1]);
  if (!date) return null;
  const tokens = s.slice(m[0].length).trim().split(" ").filter(Boolean);
  // Walk back from the end: amounts, Dr/Cr marks, and dashes printed in empty cells.
  const tail: string[] = [];
  while (tokens.length) {
    const t = tokens[tokens.length - 1];
    if (AMOUNT.test(t) || MARK.test(t) || t === "-" || /^\d[\d,]*\.\d{2}(cr|dr)\.?$/i.test(t)) tail.unshift(tokens.pop()!);
    else break;
  }
  // A value date printed between the narration and the amounts.
  while (tokens.length && parseDayCell(tokens[tokens.length - 1]) && tail.length) tokens.pop();
  // Make each amount carry its own mark: "1,000.00 Cr" and "1,000.00Cr" read the same.
  const items: { v: number; mark: "dr" | "cr" | null; neg: boolean }[] = [];
  for (const t of tail) {
    if (t === "-") continue;
    const glued = t.match(/^(.*\d)(cr|dr)\.?$/i);
    if (glued) { items.push({ v: Math.abs(amountOf(glued[1])), mark: glued[2].toLowerCase() as "dr" | "cr", neg: false }); continue; }
    if (MARK.test(t)) { if (items.length && !items.at(-1)!.mark) items.at(-1)!.mark = t.toLowerCase().replace(".", "") as "dr" | "cr"; continue; }
    const v = amountOf(t);
    items.push({ v: Math.abs(v), mark: null, neg: v < 0 });
  }
  const last = items.at(-1);
  return {
    page,
    date,
    narration: tokens.join(" "),
    amounts: items.map((i) => i.v),
    balanceDr: !!last && items.length >= 2 && (last.mark === "dr" || last.neg),
    marker: items.length >= 2 ? items[0].mark : items[0]?.mark ?? null,
  };
}

/** An opening balance printed in a summary block or as a "B/F" line, read off any line. Dr makes it negative. */
function openingFrom(line: string): number | null {
  const m = line.match(/(?:opening balance|balance b\/?f|b\/f balance|brought forward)\s*:?\s*(?:rs\.?|inr)?\s*\(?(-?[\d,]+\.\d{2})\)?\s*(cr|dr)?/i);
  if (!m) return null;
  const v = amountOf(m[1]);
  return m[2]?.toLowerCase() === "dr" ? -Math.abs(v) : v;
}

const fmt = (v: number) => v.toFixed(2);

/** Turn a bank statement PDF's page text into rows for readBankRows. Lines before the first column heading are kept
 * one cell each (the bank's name, the account number, the unit). Throws nothing: a statement with no transactions
 * gives no transaction rows, and readBankRows explains what is missing. */
export function bankPdfToRows(pages: { num: number; text: string }[]): BankPdfRows {
  const notes: string[] = [];
  const top: string[] = [];
  const txns: PdfTxnLine[] = [];
  let opening: number | null = null;
  let seenHeader = false;
  let ended = false;
  let pending: PdfTxnLine | null = null; // a dated line whose amounts are printed on the next line
  let skippedHeaders = 0;
  let noAmount = 0;
  for (const p of pages) {
    const lines = p.text.split("\n").map((l) => l.replace(/\t+/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
    const headAt = lines.findIndex(isHeaderLine);
    // On later pages the bank repeats its letterhead and the column heading; everything above that heading is skipped.
    const startAt = seenHeader && headAt >= 0 ? headAt + 1 : 0;
    if (seenHeader && headAt >= 0) skippedHeaders++;
    for (let i = startAt; i < lines.length; i++) {
      const line = lines[i];
      const ob = openingFrom(line);
      if (ob != null && !LEAD_DATE.test(line)) { if (opening == null) opening = ob; continue; }
      if (!seenHeader) {
        if (isHeaderLine(line)) { seenHeader = true; continue; }
        if (top.length < 40) top.push(line);
        continue;
      }
      if (ended) continue;
      if (END_WORDS.test(line)) { ended = true; continue; }
      if (PAGE_NOISE.test(line) || isHeaderLine(line)) continue;
      const t = splitTxnLine(line, p.num);
      if (t && /^(opening balance|balance b\/?f|b\/f|brought forward)\b/i.test(t.narration)) {
        if (opening == null && t.amounts.length) opening = t.balanceDr || t.marker === "dr" ? -t.amounts.at(-1)! : t.amounts.at(-1)!;
        continue;
      }
      if (t) {
        if (pending) { noAmount++; pending = null; }
        if (t.amounts.length) txns.push(t);
        else pending = t;
        continue;
      }
      // A line with no date: amounts for the line above, or the rest of its narration.
      const words = line.split(" ");
      const amountTail = words.length && words.every((w) => AMOUNT.test(w) || MARK.test(w) || w === "-");
      if (pending) {
        const filled = splitTxnLine(`01/01/2000 ${line}`, p.num);
        if (filled && filled.amounts.length) {
          txns.push({ ...pending, narration: [pending.narration, filled.narration].filter(Boolean).join(" "), amounts: filled.amounts, balanceDr: filled.balanceDr, marker: filled.marker });
          pending = null;
          continue;
        }
        pending.narration = [pending.narration, line].filter(Boolean).join(" ");
        continue;
      }
      if (txns.length && !amountTail && line.length <= 80) txns.at(-1)!.narration += " " + line;
    }
    // A dated line with no amounts at the very end of a page waits for the next page only if nothing else came.
  }
  if (pending) noAmount++;
  if (!seenHeader) notes.push("No column heading with date, narration and balance was found in the PDF, so no transactions were read.");
  if (skippedHeaders) notes.push(`The column heading repeats on ${skippedHeaders} later page${skippedHeaders > 1 ? "s" : ""}; the lines above it on those pages were skipped as the bank's letterhead.`);
  if (noAmount) notes.push(`${noAmount} dated line${noAmount > 1 ? "s" : ""} had no amount and ${noAmount > 1 ? "were" : "was"} left out.`);

  // Decide debit or credit in date order, so a statement printed newest first still compares each balance with the one before it.
  const newestFirst = txns.length > 1 && txns[0].date > txns.at(-1)!.date;
  const order = newestFirst ? [...txns].reverse() : txns;
  const side = new Map<PdfTxnLine, { debit: number; credit: number; balance: number | null } | null>();
  let prev: number | null = opening;
  let byBalance = 0, byMarker = 0, byColumns = 0;
  const unsure: PdfTxnLine[] = [];
  for (const t of order) {
    const a = t.amounts;
    const signed = (v: number) => (t.balanceDr ? -Math.abs(v) : v);
    let out: { debit: number; credit: number; balance: number | null } | null = null;
    if (a.length >= 3) {
      // Debit, credit and balance all printed (one of the first two usually 0.00).
      const [d, c, b] = a.slice(-3);
      out = { debit: d, credit: c, balance: signed(b) };
      byColumns++;
    } else if (a.length === 2) {
      const [amt, b] = a;
      const bal = signed(b);
      if (prev != null && Math.abs(prev + amt - bal) <= 1) { out = { debit: 0, credit: amt, balance: bal }; byBalance++; }
      else if (prev != null && Math.abs(prev - amt - bal) <= 1) { out = { debit: amt, credit: 0, balance: bal }; byBalance++; }
      else if (t.marker) { out = t.marker === "cr" ? { debit: 0, credit: amt, balance: bal } : { debit: amt, credit: 0, balance: bal }; byMarker++; }
      else if (prev != null) {
        // The balance breaks here (a row may be missing). Take the nearer side; the reader's balance check reports the break.
        out = Math.abs(prev + amt - bal) <= Math.abs(prev - amt - bal) ? { debit: 0, credit: amt, balance: bal } : { debit: amt, credit: 0, balance: bal };
        byBalance++;
      } else unsure.push(t);
      prev = bal;
    } else if (a.length === 1 && t.marker) {
      out = t.marker === "cr" ? { debit: 0, credit: a[0], balance: null } : { debit: a[0], credit: 0, balance: null };
      byMarker++;
      if (prev != null) prev = prev + out.credit - out.debit;
    } else unsure.push(t);
    if (out?.balance != null) prev = out.balance;
    side.set(t, out);
  }
  if (byBalance) notes.push(`Read from a PDF: debit or credit was decided from the change in the running balance for ${byBalance} transaction${byBalance > 1 ? "s" : ""}.`);
  if (byMarker) notes.push(`${byMarker} transaction${byMarker > 1 ? "s were" : " was"} sided by the Dr or Cr printed next to the amount.`);
  if (byColumns && !byBalance && !byMarker) notes.push("Read from a PDF with debit, credit and balance printed on every line.");
  if (unsure.length) notes.push(`${unsure.length} transaction${unsure.length > 1 ? "s" : ""} could not be told as debit or credit (no opening balance before ${unsure.length > 1 ? "them" : "it"} and no Dr or Cr printed) and ${unsure.length > 1 ? "were" : "was"} left out: ${unsure.slice(0, 4).map((t) => `${t.date} p.${t.page}`).join(", ")}.`);

  const rows: string[][] = top.map((l) => [l]);
  rows.push([...PDF_HEADER]);
  if (opening != null) rows.push(["", "Opening Balance", "", "", fmt(opening)]);
  for (const t of txns) {
    const s = side.get(t);
    if (!s) continue;
    rows.push([t.date, t.narration, s.debit ? fmt(s.debit) : "", s.credit ? fmt(s.credit) : "", s.balance == null ? "" : fmt(s.balance)]);
  }
  return { rows, notes, lines: txns };
}

/** How sure the bank reader is that a PDF is a bank statement: a column heading and dated lines with amounts. */
export function sniffBankPdf(pages: { num: number; text: string }[]): number {
  const text = pages.slice(0, 3).map((p) => p.text).join("\n");
  const lines = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim());
  const header = lines.some(isHeaderLine);
  const dated = lines.filter((l) => { const t = splitTxnLine(l, 1); return !!t && t.amounts.length >= 2; }).length;
  const words = /account statement|statement of account|bank statement|a\/c no|account no|account number|ifsc/i.test(text);
  if (header && dated >= 3) return words ? 0.95 : 0.85;
  if (header && dated >= 1) return 0.6;
  return words && dated >= 3 ? 0.4 : 0;
}
