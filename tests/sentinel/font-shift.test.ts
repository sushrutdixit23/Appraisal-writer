// A PDF whose font stores every character shifted by a fixed amount (lib/autofill/fontShift.ts): found, checked against real words, and undone exactly.

import { test } from "node:test";
import assert from "node:assert/strict";
import { repairShiftedFont } from "../../app/sentinel/lib/autofill/fontShift";

const enc = (s: string) => [...s].map((c) => String.fromCharCode(c.charCodeAt(0) - 31)).join("");

test("shifted runs are decoded with the shift the words agree on, ligatures included, and ordinary text beside them is untouched", () => {
  const line = (s: string) => `${enc(s)}\t214.76 \t${enc("713.34 ")}`;
  const phrases = ["Net profit before taxation for the year ", "Depreciation and amortisation expense ", "Finance costs on borrowings ", "Provision for doubtful debts ", "Interest income from investments "];
  const body = Array.from({ length: 30 }, (_, i) => line(phrases[i % phrases.length])).join("\n");
  const pages = [{ num: 1, text: `WOCKHARDT LIMITED\n${body}\nPro\u00f6t for the year` }];
  const r = repairShiftedFont(pages);
  assert.equal(r.shift, 31);
  assert.match(r.pages[0].text, /^WOCKHARDT LIMITED\nNet profit before taxation for the year \t214\.76 \t713\.34 /);
  assert.equal(r.pages[0].text.includes("\x01"), false);
  assert.deepEqual(repairShiftedFont(r.pages).pages, r.pages); // a second pass changes nothing
});

test("control characters that do not decode to words are left exactly as they were", () => {
  const junk = Array.from({ length: 40 }, (_, i) => `\x02\x05\x09${String.fromCharCode(1 + (i % 20))}\x13`).join(" ");
  const pages = [{ num: 1, text: junk }];
  const r = repairShiftedFont(pages);
  assert.equal(r.shift, null);
  assert.equal(r.pages[0].text, junk);
});

test("a shifted comma that the text layer turned into a space is put back", () => {
  const phrases = ["Net profit before taxation for the year ", "Depreciation and amortisation expense ", "Finance costs on borrowings ", "Provision for doubtful debts ", "Interest income from investments "];
  const body = Array.from({ length: 30 }, (_, i) => `${enc(phrases[i % phrases.length])}\t${enc("2")} ${enc("350.84 ")}`).join("\n");
  const r = repairShiftedFont([{ num: 1, text: body }]);
  assert.match(r.pages[0].text, /^Net profit before taxation for the year \t2,350\.84 /);
});
