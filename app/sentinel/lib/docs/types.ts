// Sentinel - the contract every report type meets (annual report, GSTR-3B, stock statement, bank statement...).
// A reader is pure: bytes (or the PDF's page text) in, dated facts and findings out. It calls no network and no
// model, so the same file gives the same answer every time. See docs/doctypes/README.md for how to add one.

export type Grain = "month" | "quarter" | "year";
export type DimensionType = "total" | "state" | "store" | "channel" | "segment" | "hsn" | "gstin" | "counterparty" | "account";
export type Confidence = "high" | "medium" | "low";
export type FileKind = "pdf" | "xlsx" | "csv" | "json" | "xml" | "text";

/** One dated figure a document gave. A blank stays a blank (value null), never a zero. */
export type PeriodFact = {
  period_start: string; // ISO date, first day of the period
  period_end: string; // ISO date, last day of the period
  grain: Grain;
  metric: string; // a key from docs/performance/METRICS.md, e.g. "gst_taxable_outward"
  dimension_type: DimensionType;
  dimension_key: string; // "" for total; a state code, store id, GSTIN, HSN...
  value: number | null;
  unit: string; // "INR" for rupees, "sqft", "count", "pct"
  source_ref: string; // where it was read: "p.3, table 3.1 (a)" or "row 14, column Sales"
  confidence: Confidence;
};

export type DocFindingState = "finding" | "clean" | "not_read" | "not_applicable";

/** What a reader or a cross-check concluded, in the same four states as the rest of Sentinel. */
export type DocFinding = {
  id: string; // stable, e.g. "gstr3b.late_fee"
  state: DocFindingState;
  severity: "high" | "medium" | "info";
  title: string;
  detail: string;
  source_ref: string | null; // page or row, with the printed words where there are any
  threshold_note?: string; // "starting assumption: above 10%"
};

export type DocRead = {
  doc_type: string;
  reader_version: number;
  period_start: string | null;
  period_end: string | null;
  facts: PeriodFact[];
  findings: DocFinding[];
  /** Which months or parts were read, and which were looked for and not found. */
  coverage: { periods: string[]; not_read: string[] };
  notes: string[];
  /** Small summary for the document list (entity name, GSTIN, bank...). Never a whole file; a bank statement adds one short row per day
   * (date and three amounts) for the conduct checks. */
  summary: Record<string, string | number | null | (string | number | null)[][]>;
};

export type RawFile = {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  kind: FileKind;
  /** PDF page text, already extracted once by the route, so each reader does not parse the PDF again. */
  pages?: { num: number; text: string }[];
  /** Decoded text for csv, json, xml and text files. */
  text?: string;
  /** Rows for xlsx and csv. */
  rows?: string[][];
};

export type ReadContext = {
  fyStartMonth: number;
  /** The borrower's PAN when known, so a GSTIN outside it can be flagged. */
  pan?: string | null;
};

/** A comparison between this document's facts and facts from other documents on file. */
export type CrossCheck = {
  id: string;
  label: string;
  run: (mine: PeriodFact[], others: { doc_type: string; facts: PeriodFact[] }[], ctx: ReadContext) => DocFinding[];
};

export type StarTable = "FactMonthly" | "FactQuarterly" | "FactAnnual" | "FactByState" | "FactByStore";

export type DocType = {
  id: string;
  label: string;
  version: number; // stored with each read; bump it when the reader changes what it returns
  accepts: FileKind[];
  /** 0 to 1: how sure this reader is that the file is its kind. The highest wins; a tie asks the person. */
  sniff: (file: RawFile) => number;
  read: (file: RawFile, ctx: ReadContext) => Promise<DocRead> | DocRead;
  checks: CrossCheck[];
  /** Where this type's facts land in the Excel workbook and the Power BI star schema. */
  exportMap: { table: StarTable; metrics: string[] }[];
  /** Set when this type is saved through another Sentinel page (annual reports go through Import files and become
   * statements). The documents route then points the person there instead of saving a second copy. */
  importVia?: string;
};

/** A reader throws this when the file is its kind but the parts it needs (a period, an identifier) cannot be read. The documents
 * route answers 422 with the message, so the person learns what was missing instead of seeing a server error. */
export class DocReadError extends Error {}
