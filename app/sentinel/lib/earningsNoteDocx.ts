// Sentinel - renders a note (the draft earnings note, earningsNote.ts, and the forensic memo, forensicMemo.ts) to a Word file in the brand's look:
// A4, Georgia headings in Oxford blue over Calibri text, a running header and a footer with page x of y, tables ruled like a printed report, and
// severity and covenant words coloured, always beside the word itself. Still a file the analyst edits and sends: real Word heading styles (so the
// navigation pane works), no text boxes, nothing locked. Runs on the server only (the route returns the bytes).

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { EarningsNote, NoteBlock, NoteTable } from "./earningsNote";
import { OFFICE_FONTS, OOXML, SEVERITY, TONE, type BrandColour } from "./exportBrand";

const C = OOXML;
const FONT = OFFICE_FONTS.text;
const DISPLAY = OFFICE_FONTS.display;
const TEXT_WIDTH = 9026; // A4 text width with one-inch side margins, in twentieths of a point
const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const wash = (hex: string) => hex.replace(/^#/, "").toUpperCase();

type RunOpts = { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string; caps?: boolean };
const run = (text: string, o: RunOpts = {}) =>
  new TextRun({ text, font: o.font ?? FONT, size: o.size ?? 21, bold: o.bold, italics: o.italics, color: o.color ?? C.ink, allCaps: o.caps });

/** Words that carry a status get its colour, and stay bold, so the colour is never the only signal. */
const STATUS_COLOUR: Record<string, BrandColour> = {
  High: SEVERITY.high.colour,
  Medium: SEVERITY.medium.colour,
  BREACH: "oxblood",
  Breach: "oxblood",
  Breached: "oxblood",
  Tight: "ochre",
  Met: "green",
  "Within limit": "green",
};

function cell(text: string, o: { head?: boolean; right?: boolean; width: number }) {
  const status = o.head ? undefined : STATUS_COLOUR[text.trim()];
  return new TableCell({
    width: { size: o.width, type: WidthType.DXA },
    margins: { top: 70, bottom: 70, left: 80, right: 80 },
    borders: {
      top: NONE,
      left: NONE,
      right: NONE,
      bottom: o.head ? { style: BorderStyle.SINGLE, size: 10, color: C.ink } : { style: BorderStyle.SINGLE, size: 4, color: C.rule },
    },
    children: [
      new Paragraph({
        alignment: o.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
        children: [
          o.head
            ? run(text, { size: 16, color: C.inkSoft, caps: true })
            : run(text, { size: 19, bold: !!status, color: status ? C[status] : C.ink }),
        ],
      }),
    ],
  });
}

function tableOf(t: NoteTable): Table {
  const total = TEXT_WIDTH;
  let widths: number[];
  if (t.numeric) {
    const first = Math.round(total * 0.34);
    const rest = Math.floor((total - first) / Math.max(t.head.length - 1, 1));
    widths = t.head.map((_, i) => (i === 0 ? first : rest));
  } else {
    // Text tables: each column in proportion to the longest text it holds (kept between 4 and 60 characters' weight), so a "#" column stays narrow and a "Why" column gets room.
    const weight = t.head.map((h, i) => Math.min(60, Math.max(4, h.length, ...t.rows.map((r) => (r[i] ?? "").length))));
    // No column narrower than its longest single word needs (so "Severity" or "BREACH" never breaks mid-word); the rest is shared by weight.
    const word = t.head.map((h, i) => Math.max(...[h, ...t.rows.map((r) => r[i] ?? "")].flatMap((c) => c.split(/\s+/)).map((w) => w.length)));
    const floor = word.map((w) => (Math.min(w, 14) + 2) * 105);
    const spare = Math.max(0, total - floor.reduce((a, b) => a + b, 0));
    const sum = weight.reduce((a, b) => a + b, 0);
    widths = floor.map((f, i) => f + Math.floor((spare * weight[i]) / sum));
  }
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE },
    rows: [
      new TableRow({ tableHeader: true, children: t.head.map((h, i) => cell(h, { head: true, right: t.numeric && i > 0, width: widths[i] })) }),
      ...t.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, { right: t.numeric && i > 0, width: widths[i] })) })),
    ],
  });
}

function blockOf(b: NoteBlock): (Paragraph | Table)[] {
  if (b.kind === "paragraph") {
    if (b.tone) {
      // The verdict: a shaded panel with a bar in the tone's colour, like the PDF's and the deck's.
      const tone = TONE[b.tone];
      return [
        new Paragraph({
          spacing: { before: 60, after: 160 },
          shading: { type: ShadingType.CLEAR, color: "auto", fill: wash(tone.wash) },
          border: { left: { style: BorderStyle.SINGLE, size: 24, color: C[tone.colour], space: 8 } },
          indent: { left: 160, right: 120 },
          children: [run(b.text, { font: DISPLAY, size: 24, color: C.ink })],
        }),
      ];
    }
    return [new Paragraph({ spacing: { after: 120, line: 288 }, children: [run(b.text, { italics: b.italic, color: b.italic ? C.inkSoft : C.ink })] })];
  }
  if (b.kind === "bullets") return b.items.map((text) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 70, line: 276 }, children: [run(text)] }));
  return [tableOf(b.table), new Paragraph({ spacing: { after: 160 }, children: [] })];
}

export async function renderEarningsNoteDocx(note: EarningsNote): Promise<Buffer> {
  const header = new Header({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: TEXT_WIDTH }],
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: C.rule, space: 4 } },
        children: [run("\u25c6 ", { size: 16, color: C.gold }), run("Sentinel", { font: DISPLAY, size: 20, color: C.oxford }), run(`\t${note.title}`, { size: 15, color: C.inkSoft })],
      }),
    ],
  });
  const footer = new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: TEXT_WIDTH }],
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: C.rule, space: 4 } },
        children: [
          run("Draft for analyst review. Check each figure against the filing.", { size: 15, color: C.inkSoft }),
          new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], font: FONT, size: 15, color: C.inkSoft }),
        ],
      }),
    ],
  });

  const doc = new Document({
    creator: "Sentinel",
    title: note.title,
    description: note.description ?? "Draft earnings note generated from figures on file",
    styles: {
      default: {
        document: { run: { font: FONT, size: 21, color: C.ink } },
        heading2: {
          run: { font: DISPLAY, size: 30, color: C.oxford, bold: false },
          paragraph: { spacing: { before: 320, after: 120 } },
        },
      },
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1200, left: 1440, right: 1440, header: 600, footer: 600 } } },
        headers: { default: header },
        footers: { default: footer },
        children: [
          new Paragraph({ heading: HeadingLevel.TITLE, spacing: { before: 240, after: 80 }, children: [run(note.title, { font: DISPLAY, size: 48, color: C.ink })] }),
          new Paragraph({ spacing: { after: 200 }, children: [run(note.subtitle, { color: C.inkSoft })] }),
          new Paragraph({
            spacing: { after: 280 },
            shading: { type: ShadingType.CLEAR, color: "auto", fill: wash(TONE.watch.wash) },
            border: { left: { style: BorderStyle.SINGLE, size: 18, color: C.ochre, space: 8 } },
            indent: { left: 160, right: 120 },
            children: [run(note.banner, { size: 18, color: C.ochre, bold: true })],
          }),
          ...note.sections.flatMap((s) => [
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              keepNext: true,
              border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: C.rule, space: 4 } },
              children: [run(s.heading, { font: DISPLAY, size: 30, color: C.oxford })],
            }),
            ...s.blocks.flatMap(blockOf),
          ]),
        ],
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
