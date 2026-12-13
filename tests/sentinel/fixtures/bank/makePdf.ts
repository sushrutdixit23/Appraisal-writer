// Made-up bank statements drawn as text PDFs in three common layouts, from the same transactions as make.ts. Each cell
// is its own piece of text, so the PDF's text layer drops empty cells the way a bank's own PDF does. No real account.

import React from "react";
import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { T } from "./make";

const h = React.createElement;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const inr = (v: number) => {
  const [i, d] = Math.abs(v).toFixed(2).split(".");
  const last3 = i.slice(-3), rest = i.slice(0, -3);
  return `${v < 0 ? "-" : ""}${rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : ""}${last3}.${d}`;
};
const monthWord = (d: string) => { const [dd, mm, yy] = d.split("/"); return `${dd} ${MON[Number(mm) - 1]} ${yy}`; };

type Col = { w: number; right?: boolean };
type Sheet = { top: string[]; cols: Col[]; head: string[]; rows: string[][]; foot?: string[]; perPage: number; repeatTop?: boolean };

async function draw(s: Sheet): Promise<Buffer> {
  const pages: string[][][] = [];
  for (let i = 0; i < s.rows.length; i += s.perPage) pages.push(s.rows.slice(i, i + s.perPage));
  const row = (cells: string[], k: string | number, bold = false) => h(View, { key: k, style: { flexDirection: "row", marginBottom: 2 } },
    ...cells.map((c, j) => h(Text, { key: j, style: { width: s.cols[j].w, textAlign: s.cols[j].right ? "right" : "left", paddingRight: 4, fontFamily: bold ? "Helvetica-Bold" : "Helvetica" } }, c)));
  const doc = h(Document, null, ...pages.map((rows, p) => h(Page, { key: p, size: "A4", orientation: "landscape", style: { padding: 24, fontSize: 7 } },
    ...(p === 0 || s.repeatTop ? s.top.map((t, i) => h(Text, { key: `t${i}`, style: { marginBottom: 2 } }, t)) : []),
    row(s.head, "head", true),
    ...rows.map((r, i) => row(r, i)),
    ...(p === pages.length - 1 ? (s.foot ?? []).map((t, i) => h(Text, { key: `f${i}`, style: { marginTop: 4 } }, t)) : []),
    h(Text, { key: "pg", style: { marginTop: 8 } }, `Page ${p + 1} of ${pages.length}`),
  )));
  return Buffer.from(await renderToBuffer(doc));
}

/** HDFC-like: withdrawal and deposit columns, a value date, a long narration carried onto a second line, opening
 * balance in a summary above the table, letterhead and heading repeated on every page. */
export function splitPdf(ts: T[], o: { opening?: number; account?: string; tamperRow?: number } = {}): Promise<Buffer> {
  let bal = o.opening ?? 200_000;
  const rows: string[][] = [];
  ts.forEach((t, i) => {
    bal += (t.cr ?? 0) - (t.dr ?? 0);
    const shown = o.tamperRow === i ? bal + 50_000 : bal;
    const first = t.narr.slice(0, 28), rest = t.narr.slice(28);
    rows.push([t.date, first, i % 3 === 0 ? `000${612340 + i}` : "", t.date, t.dr ? inr(t.dr) : "", t.cr ? inr(t.cr) : "", inr(shown)]);
    if (rest) rows.push(["", rest, "", "", "", "", ""]);
  });
  return draw({
    top: ["HDFC BANK LIMITED", "Statement of account", `Account No : ${o.account ?? "XXXXXXXX1234"}`, "Statement From : 01/08/2026 To : 31/10/2026", `Opening Balance : ${inr(o.opening ?? 200_000)}`],
    cols: [{ w: 60 }, { w: 170 }, { w: 70 }, { w: 60 }, { w: 80, right: true }, { w: 80, right: true }, { w: 90, right: true }],
    head: ["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"],
    rows,
    perPage: 14,
    repeatTop: true,
    foot: ["STATEMENT SUMMARY", "This is a computer generated statement and does not require a signature."],
  });
}

/** SBI-like: dates as "05 Aug 2026", a dash in the empty cell, balance with a Cr suffix, newest transaction first,
 * opening balance as the last line (Balance B/F). */
export function sbiPdf(ts: T[]): Promise<Buffer> {
  let bal = 150_000;
  const rows: string[][] = [];
  for (const t of ts) {
    bal += (t.cr ?? 0) - (t.dr ?? 0);
    rows.push([monthWord(t.date), monthWord(t.date), t.narr, "", t.dr ? inr(t.dr) : "-", t.cr ? inr(t.cr) : "-", `${inr(bal)} Cr`]);
  }
  rows.reverse();
  rows.push(["", "", "BALANCE B/F", "", "", "", `${inr(150_000)} Cr`]);
  return draw({
    top: ["State Bank of India", "Account Statement", "Account Number : 00000031234567890", "Branch : MG ROAD   IFSC : SBIN0000001"],
    cols: [{ w: 60 }, { w: 60 }, { w: 210 }, { w: 50 }, { w: 75, right: true }, { w: 75, right: true }, { w: 90, right: true }],
    head: ["Txn Date", "Value Date", "Description", "Ref No.", "Debit", "Credit", "Balance"],
    rows,
    perPage: 40,
  });
}

/** One amount column with a Dr/Cr column, no opening balance anywhere: the first line is sided by its Dr or Cr. */
export function drcrPdf(ts: T[]): Promise<Buffer> {
  let bal = 200_000;
  const rows: string[][] = [];
  for (const t of ts) {
    bal += (t.cr ?? 0) - (t.dr ?? 0);
    const [d, m, y] = t.date.split("/");
    rows.push([`${d}-${MON[Number(m) - 1]}-${y}`, t.narr, inr(t.cr ?? t.dr ?? 0), t.cr ? "Cr" : "Dr", inr(bal)]);
  }
  return draw({
    top: ["Kotak Mahindra Bank", "Account Statement", "A/c No. 0001234567"],
    cols: [{ w: 70 }, { w: 260 }, { w: 90, right: true }, { w: 40 }, { w: 100, right: true }],
    head: ["Date", "Particulars", "Amount (INR)", "Dr/Cr", "Balance (INR)"],
    rows,
    perPage: 60,
  });
}
