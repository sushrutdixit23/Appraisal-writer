// Sentinel - turn uploaded bytes into a RawFile every reader can use: PDF page text extracted once, a spreadsheet's
// rows, or decoded text for CSV, JSON and XML. No reader parses the file again.

import "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import { parseCsv } from "../autofill/sheet";
import { xlsxToRows } from "../autofill/xlsx";
import type { FileKind, RawFile } from "./types";

export class RawFileError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const MAX_TEXT_BYTES = 25 * 1024 * 1024;

export function decodeText(buffer: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

export function fileKind(buffer: Buffer, filename: string, mimeType: string): FileKind | "xls" | "unknown" {
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) return /\.xls[xm]$/i.test(filename) || /spreadsheetml/.test(mimeType) ? "xlsx" : "unknown";
  if (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) return "xls";
  const head = buffer.subarray(0, 4096);
  if (head.includes(0)) return "unknown";
  const start = head.toString("utf8").replace(/^﻿/, "").trimStart();
  if (/\.json$/i.test(filename) || /json/.test(mimeType) || start.startsWith("{") || start.startsWith("[")) return "json";
  if (/\.(xml|xbrl)$/i.test(filename) || /xml/.test(mimeType) || start.startsWith("<")) return "xml";
  if (/\.(csv|tsv)$/i.test(filename) || /csv/.test(mimeType)) return "csv";
  if (/\.txt$/i.test(filename) || /^text\//.test(mimeType)) return "text";
  return "unknown";
}

export async function toRawFile(buffer: Buffer, filename: string, mimeType: string): Promise<RawFile> {
  const kind = fileKind(buffer, filename, mimeType);
  if (kind === "xls") throw new RawFileError("Old Excel files (.xls) cannot be read. Open it in Excel and Save As .xlsx or .csv.", 400);
  if (kind === "unknown") throw new RawFileError("That file type is not supported. Use a text PDF, .xlsx, .csv, .json or .xml file.", 400);
  if (kind !== "pdf" && buffer.length > MAX_TEXT_BYTES) throw new RawFileError("That file is larger than the 25MB limit for spreadsheets and data files.", 413);
  const base = { buffer, filename, mimeType, kind };
  if (kind === "pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const parsed = await parser.getText();
      const pages = parsed.pages.map((p) => ({ num: p.num, text: p.text }));
      if (pages.reduce((n, p) => n + p.text.trim().length, 0) < 100) {
        throw new RawFileError("This looks like a scanned PDF with no text to read. Download the text PDF from the portal, or use the spreadsheet export.", 422);
      }
      return { ...base, pages };
    } catch (e) {
      if (e instanceof RawFileError) throw e;
      throw new RawFileError("Could not read this PDF. It may be corrupted or password protected.", 400);
    } finally {
      await parser.destroy();
    }
  }
  if (kind === "xlsx") {
    try {
      const { rows } = await xlsxToRows(buffer);
      return { ...base, rows };
    } catch {
      throw new RawFileError("Could not read this Excel file.", 400);
    }
  }
  const text = decodeText(buffer);
  if (kind === "csv") return { ...base, text, rows: parseCsv(text) };
  return { ...base, text };
}
