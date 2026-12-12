// Sentinel - the credit committee deck (was the "Board Deck"). The same story as the credit pack PDF, in the same order, as slides an analyst can
// present and edit: the verdict, the findings to read first with their pages and printed words, covenant headroom, what was not read, then the
// figures, a five-year trend as native (editable) PowerPoint charts, the income statement, the ratio checks labelled as the figures' view only,
// signed-off investigations, and the basis and sign-off.
//
// Pure layout: every figure arrives computed (creditRead.ts, exportFigures.ts). PowerPoint files cannot carry fonts safely to every reader, so the
// deck uses Georgia for display and Calibri for text, both in every copy of Office, in the brand's colours (exportBrand.ts). Calibri carries the
// rupee sign; Georgia does not, so no amount or unit is set in Georgia.
//
// Table cells are passed untyped (cast "as never" at addTable): pptxgenjs's exported table type names change between versions.

import pptxgen from "pptxgenjs";
import type { CreditRead } from "../creditRead";
import type { PackInvestigation, PackKpi, PackStatementRow } from "../exportFigures";
import { COVENANT_COLOUR, FOOTER_NOTE, HEALTH_COLOUR, HEALTH_LABEL, OFFICE_FONTS, OOXML, SEVERITY, TAGLINE, TONE } from "../exportBrand";

export type CreditDeckData = {
  read: CreditRead;
  generatedAt: string;
  kpis: PackKpi[];
  periodLabels: string[];
  statementUnit: string;
  statementRows: PackStatementRow[];
  investigations: PackInvestigation[];
};

const C = OOXML;
const DISPLAY = OFFICE_FONTS.display;
const TEXT = OFFICE_FONTS.text;
const DOT = "\u00b7";
const W = 13.333;
const M = 0.6; // side margin
const CW = W - 2 * M; // content width
const SOURCE = { notes: "Notes to the accounts", auditor: "Auditor's report", covenant: "Covenant" } as const;

type Slide = ReturnType<pptxgen["addSlide"]>;
type Cell = { text: string; options?: Record<string, unknown> };

function defineMasters(pres: pptxgen, read: CreditRead) {
  const runningHead = `${read.company}${read.period_label ? ` ${DOT} ${read.period_label}` : ""}`;
  pres.defineSlideMaster({
    title: "SENTINEL",
    background: { color: C.paper },
    objects: [
      { rect: { x: M, y: 0.42, w: 0.09, h: 0.09, fill: { color: C.gold }, rotate: 45 } },
      { text: { text: "Sentinel", options: { x: M + 0.18, y: 0.3, w: 2, h: 0.32, fontFace: DISPLAY, fontSize: 13, color: C.oxford } } },
      { text: { text: runningHead.toUpperCase(), options: { x: W - M - 6, y: 0.3, w: 6, h: 0.32, align: "right", fontFace: TEXT, fontSize: 9, color: C.inkSoft, charSpacing: 1 } } },
      { line: { x: M, y: 6.95, w: CW, h: 0, line: { color: C.rule, width: 0.75 } } },
      { text: { text: FOOTER_NOTE, options: { x: M, y: 7.0, w: 10, h: 0.3, fontFace: TEXT, fontSize: 8, color: C.inkSoft } } },
    ],
    slideNumber: { x: W - M - 0.8, y: 7.0, w: 0.8, h: 0.3, fontFace: TEXT, fontSize: 8, color: C.inkSoft, align: "right" },
  });
}

function title(slide: Slide, text: string, lede?: string) {
  slide.addText(text, { x: M, y: 0.8, w: CW, h: 0.7, fontFace: DISPLAY, fontSize: 28, color: C.oxford, margin: 0 });
  if (lede) slide.addText(lede, { x: M, y: 1.45, w: CW, h: 0.4, fontFace: TEXT, fontSize: 12, color: C.inkSoft, margin: 0 });
}

const th = (text: string, align: "left" | "right" = "left"): Cell => ({
  text: text.toUpperCase(),
  options: { fontFace: TEXT, fontSize: 9, color: C.inkSoft, bold: false, align, charSpacing: 1, border: [{ type: "none" }, { type: "none" }, { pt: 1.25, color: C.ink }, { type: "none" }] },
});
const td = (text: string, opts: Record<string, unknown> = {}): Cell => ({
  text,
  options: { fontFace: TEXT, fontSize: 11, color: C.ink, border: [{ type: "none" }, { type: "none" }, { pt: 0.5, color: C.rule }, { type: "none" }], ...opts },
});

function cover(pres: pptxgen, d: CreditDeckData) {
  const s = pres.addSlide();
  s.background = { color: C.paper };
  s.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: 7.5, fill: { color: C.oxford }, line: { color: C.oxford } });
  s.addShape(pres.ShapeType.rect, { x: 1.1, y: 0.95, w: 0.13, h: 0.13, fill: { color: C.gold }, line: { color: C.gold }, rotate: 45 });
  s.addText("Sentinel", { x: 1.35, y: 0.78, w: 3, h: 0.45, fontFace: DISPLAY, fontSize: 20, color: C.oxford, margin: 0 });
  s.addText(TAGLINE.toUpperCase(), { x: 4.0, y: 0.82, w: 8.3, h: 0.4, fontFace: TEXT, fontSize: 10, color: C.inkSoft, charSpacing: 2, margin: 0 });
  const r = d.read;
  s.addText(`CREDIT COMMITTEE READ${r.period_label ? ` ${DOT} ${r.period_label}` : ""}${r.basis ? ` (${r.basis.toUpperCase()})` : ""}`, {
    x: 1.1, y: 2.55, w: 11, h: 0.4, fontFace: TEXT, fontSize: 12, color: C.inkSoft, charSpacing: 2, margin: 0,
  });
  s.addText(r.company, { x: 1.1, y: 2.95, w: 11.5, h: 1.3, fontFace: DISPLAY, fontSize: 54, color: C.ink, margin: 0 });
  s.addText(`${r.sector} ${DOT} prepared ${d.generatedAt} ${DOT} amounts in ${d.statementUnit}`, {
    x: 1.1, y: 4.25, w: 11, h: 0.4, fontFace: TEXT, fontSize: 14, color: C.inkSoft, margin: 0,
  });
  s.addShape(pres.ShapeType.line, { x: 1.1, y: 6.3, w: 11.4, h: 0, line: { color: C.rule, width: 0.75 } });
  s.addText(FOOTER_NOTE, { x: 1.1, y: 6.4, w: 11.4, h: 0.35, fontFace: TEXT, fontSize: 10, color: C.inkSoft, margin: 0 });
}

function verdict(pres: pptxgen, d: CreditDeckData) {
  const s = pres.addSlide({ masterName: "SENTINEL" });
  const r = d.read;
  const tone = TONE[r.verdict.tone];
  title(s, "The verdict");
  s.addShape(pres.ShapeType.rect, { x: M, y: 1.65, w: CW, h: 1.9, fill: { color: tone.wash.replace("#", "") }, line: { color: tone.wash.replace("#", "") } });
  s.addShape(pres.ShapeType.rect, { x: M, y: 1.65, w: 0.08, h: 1.9, fill: { color: C[tone.colour] }, line: { color: C[tone.colour] } });
  s.addText("VERDICT", { x: M + 0.35, y: 1.8, w: CW - 0.6, h: 0.35, fontFace: TEXT, fontSize: 11, bold: true, color: C[tone.colour], charSpacing: 2, margin: 0 });
  s.addText(r.verdict.headline, { x: M + 0.35, y: 2.15, w: CW - 0.7, h: 1.3, fontFace: DISPLAY, fontSize: 22, color: C.ink, valign: "top", margin: 0 });

  const stats: [number, string, string][] = [
    [r.verdict.high, "High findings", C.oxblood],
    [r.verdict.medium, "Medium findings", C.ochre],
    [r.verdict.covenants_breached, r.covenants.length === 0 ? "Covenants (none on file)" : "Covenants breached", C.oxblood],
    [r.verdict.not_read, "Areas not read", C.ink],
  ];
  s.addShape(pres.ShapeType.line, { x: M, y: 4.0, w: CW, h: 0, line: { color: C.ink, width: 1.25 } });
  const cw = CW / stats.length;
  stats.forEach(([n, label, colour], i) => {
    s.addText(String(n), { x: M + i * cw, y: 4.15, w: cw, h: 1.1, fontFace: DISPLAY, fontSize: 60, color: n > 0 ? colour : C.ink, margin: 0 });
    s.addText(label.toUpperCase(), { x: M + i * cw, y: 5.3, w: cw - 0.2, h: 0.35, fontFace: TEXT, fontSize: 11, color: C.inkSoft, charSpacing: 1.5, margin: 0 });
  });
  const figures = r.health ? HEALTH_LABEL[r.health.overall] ?? r.health.overall : "no score";
  s.addText(`The ratio checks on the statements alone score ${figures.toLowerCase()}. They do not read the auditor's report or the notes, so they never outrank the findings.`, {
    x: M, y: 6.0, w: CW, h: 0.6, fontFace: TEXT, fontSize: 12, color: C.inkSoft, margin: 0,
  });
}

function readFirst(pres: pptxgen, d: CreditDeckData) {
  const items = d.read.read_first;
  // At most four to a slide, spread evenly (five findings make three and two, not four and one).
  const pages = Math.max(1, Math.ceil(items.length / 4));
  const perSlide = Math.max(1, Math.ceil(items.length / pages));
  for (let p = 0; p < pages; p++) {
    const s = pres.addSlide({ masterName: "SENTINEL" });
    const lede =
      items.length === 0
        ? "No finding at medium or high in what was read. See What was not read before treating that as clean."
        : `In reading order, each with its PDF page and the words as printed.${d.read.more > 0 ? ` ${d.read.more} more at medium or high are on the project page.` : ""}`;
    title(s, pages > 1 ? `Read first (${p + 1} of ${pages})` : "Read first", lede);
    items.slice(p * perSlide, (p + 1) * perSlide).forEach((i, k) => {
      const y = 2.0 + k * 1.2;
      const sv = SEVERITY[i.severity];
      s.addShape(pres.ShapeType.line, { x: M, y: y - 0.05, w: CW, h: 0, line: { color: C.rule, width: 0.75 } });
      s.addText(String(i.rank), { x: M, y: y + 0.02, w: 0.45, h: 0.4, fontFace: TEXT, fontSize: 18, bold: true, color: C.gold, margin: 0 });
      s.addText(sv.label.toUpperCase(), { x: M + 0.5, y: y + 0.07, w: 0.95, h: 0.28, fontFace: TEXT, fontSize: 9, bold: true, align: "center", color: C[sv.colour], fill: { color: sv.wash.replace("#", "") }, charSpacing: 1, margin: 0 });
      s.addText(i.title, { x: M + 1.6, y: y, w: CW - 1.6, h: 0.42, fontFace: TEXT, fontSize: 15, bold: true, color: C.ink, margin: 0, fit: "shrink" });
      s.addText(i.detail, { x: M + 1.6, y: y + 0.4, w: CW - 1.6, h: 0.42, fontFace: TEXT, fontSize: 11.5, italic: true, color: C.ink, margin: 0, fit: "shrink", valign: "top" });
      s.addText(`${i.page != null ? `PDF page ${i.page}` : "No page"} ${DOT} ${SOURCE[i.source]} ${DOT} ${i.category}`, {
        x: M + 1.6, y: y + 0.8, w: CW - 1.6, h: 0.28, fontFace: TEXT, fontSize: 9.5, color: C.inkSoft, margin: 0,
      });
    });
  }
}

function covenants(pres: pptxgen, d: CreditDeckData) {
  const r = d.read;
  if (r.covenants.length === 0) return;
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "Covenant headroom", "Tested on the filed annual statement against the limits the analyst entered. A facility agreement may define the ratio differently.");
  const rows: Cell[][] = [[th("Covenant"), th("Measure"), th("Limit"), th("Actual", "right"), th("Headroom", "right"), th("Status")]];
  r.covenants.forEach((c) => {
    rows.push([
      td(c.name, { bold: true }),
      td(c.metric, { color: C.inkSoft }),
      td(c.limit),
      td(c.actual, { align: "right" }),
      td(c.headroom == null ? "-" : `${(c.headroom * 100).toFixed(1)}%`, { align: "right" }),
      td(c.status_label, { bold: true, color: C[COVENANT_COLOUR[c.status]] }),
    ]);
  });
  s.addTable(rows as never, { x: M, y: 2.0, w: CW, colW: [2.8, 2.2, 1.9, 1.6, 1.5, 2.13], rowH: 0.42, valign: "middle" });

  // Headroom bars: room left on the limit to the right of the line, how far past it to the left.
  const top = 2.25 + 0.42 * (r.covenants.length + 1);
  s.addText("HEADROOM, AS A SHARE OF THE LIMIT", { x: M, y: top, w: 6, h: 0.3, fontFace: TEXT, fontSize: 9, color: C.inkSoft, charSpacing: 1, margin: 0 });
  const barX = M + 2.8, barW = 6, mid = barX + barW / 2;
  r.covenants.forEach((c, i) => {
    const y = top + 0.4 + i * 0.42;
    s.addText(c.name, { x: M, y, w: 2.7, h: 0.3, fontFace: TEXT, fontSize: 10.5, color: C.ink, margin: 0 });
    s.addShape(pres.ShapeType.rect, { x: barX, y: y + 0.06, w: barW, h: 0.18, fill: { color: C.card }, line: { color: C.card } });
    if (c.headroom != null) {
      const frac = Math.max(-1, Math.min(1, c.headroom));
      const w = Math.max(0.03, Math.abs(frac) * (barW / 2));
      s.addShape(pres.ShapeType.rect, { x: frac >= 0 ? mid : mid - w, y: y + 0.06, w, h: 0.18, fill: { color: C[COVENANT_COLOUR[c.status]] }, line: { color: C[COVENANT_COLOUR[c.status]] } });
    }
    s.addShape(pres.ShapeType.line, { x: mid, y: y, w: 0, h: 0.3, line: { color: C.ink, width: 1 } });
    s.addText(c.headroom == null ? "cannot be tested" : `${(c.headroom * 100).toFixed(1)}%`, { x: barX + barW + 0.2, y, w: 1.6, h: 0.3, fontFace: TEXT, fontSize: 10.5, bold: true, color: C[COVENANT_COLOUR[c.status]], margin: 0 });
  });
  s.addText("Past the limit", { x: barX, y: top + 0.4 + r.covenants.length * 0.42, w: 2, h: 0.25, fontFace: TEXT, fontSize: 8.5, color: C.inkSoft, margin: 0 });
  s.addText("Room left", { x: mid + barW / 2 - 2, y: top + 0.4 + r.covenants.length * 0.42, w: 2, h: 0.25, fontFace: TEXT, fontSize: 8.5, color: C.inkSoft, align: "right", margin: 0 });
}

function gaps(pres: pptxgen, d: CreditDeckData) {
  const r = d.read;
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "What was not read, and where the findings sit");
  const half = (CW - 0.5) / 2;
  s.addText("WHAT WAS NOT READ", { x: M, y: 1.7, w: half, h: 0.3, fontFace: TEXT, fontSize: 10, bold: true, color: C.inkSoft, charSpacing: 1.5, margin: 0 });
  const notRead = r.not_read.length > 0 ? r.not_read : ["Every note and check Sentinel is set up to read was recognised in the latest report."];
  s.addText(
    notRead.map((t) => ({ text: t, options: { bullet: { code: "25C6" }, paraSpaceAfter: 8 } })),
    { x: M, y: 2.05, w: half, h: 3.6, fontFace: TEXT, fontSize: 13, color: C.ink, valign: "top", margin: 0 }
  );
  if (r.not_read.length > 0) {
    s.addText("No finding here is not a clean result for any of these.", { x: M, y: 5.85, w: half, h: 0.4, fontFace: TEXT, fontSize: 11, italic: true, color: C.inkSoft, margin: 0 });
  }
  const x2 = M + half + 0.5;
  s.addText("FINDINGS BY CATEGORY", { x: x2, y: 1.7, w: half, h: 0.3, fontFace: TEXT, fontSize: 10, bold: true, color: C.inkSoft, charSpacing: 1.5, margin: 0 });
  const rows: Cell[][] = [[th("Category"), th("High", "right"), th("Medium", "right")]];
  r.categories.forEach((c) =>
    rows.push([
      td(c.category, { fontSize: 11.5 }),
      td(String(c.high), { align: "right", bold: c.high > 0, color: c.high > 0 ? C.oxblood : C.ink }),
      td(String(c.medium), { align: "right", bold: c.medium > 0, color: c.medium > 0 ? C.ochre : C.ink }),
    ])
  );
  s.addTable(rows as never, { x: x2, y: 2.05, w: half, colW: [half - 2, 1, 1], rowH: 0.4, valign: "middle" });
  s.addText("A zero is a count, not a clean result.", { x: x2, y: 2.15 + 0.4 * (rows.length + 0.3), w: half, h: 0.3, fontFace: TEXT, fontSize: 10, color: C.inkSoft, margin: 0 });
}

function figures(pres: pptxgen, d: CreditDeckData) {
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "The figures", `As reported by the company, ${d.read.period_label ?? "latest year"}. Peer gaps are against the closest company in the reference set for the sector.`);
  const cols = 4, tw = CW / cols, thH = 1.4;
  d.kpis.forEach((k, i) => {
    const x = M + (i % cols) * tw;
    const y = 2.0 + Math.floor(i / cols) * thH;
    s.addShape(pres.ShapeType.line, { x, y, w: tw - 0.2, h: 0, line: { color: C.rule, width: 0.75 } });
    s.addText(k.label.toUpperCase(), { x, y: y + 0.1, w: tw - 0.2, h: 0.3, fontFace: TEXT, fontSize: 9, color: C.inkSoft, charSpacing: 1, margin: 0 });
    // Calibri, not Georgia, for the value: Georgia has old-style numerals and no rupee sign.
    s.addText(k.value, { x, y: y + 0.4, w: tw - 0.2, h: 0.55, fontFace: TEXT, fontSize: 26, bold: true, color: C.ink, margin: 0 });
    if (k.note) s.addText(k.note, { x, y: y + 0.95, w: tw - 0.2, h: 0.3, fontFace: TEXT, fontSize: 9.5, color: C.inkSoft, margin: 0 });
  });
}

function trend(pres: pptxgen, d: CreditDeckData) {
  const t = d.read.trend;
  if (t.length < 2) return;
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "Five-year trend", `On the ${d.read.basis ?? "reported"} basis, amounts in ${d.statementUnit}. The charts are PowerPoint charts: right-click, Edit Data to see or change the figures.`);
  const labels = t.map((p) => p.period_label);
  const chart = (name: string, values: (number | null)[], x: number) => {
    s.addText(name.toUpperCase(), { x, y: 2.0, w: 6, h: 0.3, fontFace: TEXT, fontSize: 10, bold: true, color: C.inkSoft, charSpacing: 1.5, margin: 0 });
    s.addChart(pres.ChartType.bar, [{ name, labels, values: values.map((v) => v ?? 0) }], {
      x, y: 2.3, w: 5.9, h: 2.55,
      barDir: "col",
      chartColors: labels.map((_, i) => (i === labels.length - 1 ? C.oxford : C.rule)),
      showValue: true,
      dataLabelFontFace: TEXT,
      dataLabelFontSize: 10,
      dataLabelColor: C.ink,
      dataLabelFormatCode: "#,##0",
      catAxisLabelFontFace: TEXT,
      catAxisLabelFontSize: 10,
      catAxisLabelColor: C.inkSoft,
      catAxisLineShow: true,
      catAxisLineColor: C.ink,
      valAxisHidden: true,
      valGridLine: { style: "none" },
      showLegend: false,
      barGapWidthPct: 60,
    } as never);
  };
  chart(`Revenue, ${d.statementUnit}`, t.map((p) => p.revenue), M);
  chart(`Profit after tax, ${d.statementUnit}`, t.map((p) => p.pat), M + 6.25);
  const f = (v: number | null, digits: number) => (v == null ? "-" : v.toFixed(digits));
  const rows: Cell[][] = [[th("Ratio"), ...labels.map((l) => th(l, "right"))]];
  rows.push([td("EBITDA margin, %"), ...t.map((p) => td(p.ebitda_margin == null ? "-" : (p.ebitda_margin * 100).toFixed(1), { align: "right" }))]);
  rows.push([td("Debt / equity, x"), ...t.map((p) => td(f(p.debt_equity, 2), { align: "right" }))]);
  rows.push([td("Current ratio, x"), ...t.map((p) => td(f(p.current_ratio, 2), { align: "right" }))]);
  const first = 3.2;
  s.addTable(rows as never, { x: M, y: 5.05, w: CW, colW: [first, ...labels.map(() => (CW - first) / labels.length)], rowH: 0.36, valign: "middle" });
}

function statement(pres: pptxgen, d: CreditDeckData) {
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "Income statement", `${d.statementUnit}, as reported.`);
  const first = 4.2;
  const rows: Cell[][] = [[th(d.statementUnit), ...d.periodLabels.map((p) => th(p, "right"))]];
  d.statementRows.forEach((r) => rows.push([td(r.label, { bold: !!r.bold }), ...r.values.map((v) => td(v ?? "-", { align: "right", bold: !!r.bold }))]));
  s.addTable(rows as never, { x: M, y: 2.0, w: CW, colW: [first, ...d.periodLabels.map(() => (CW - first) / Math.max(1, d.periodLabels.length))], rowH: 0.44, valign: "middle" });
}

function ratioChecks(pres: pptxgen, d: CreditDeckData) {
  const h = d.read.health;
  if (!h) return;
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "What the ratios say", `Sentinel's ratio checks on the statements alone: ${(HEALTH_LABEL[h.overall] ?? h.overall).toLowerCase()}. They do not read the auditor's report or the notes, so they never outrank the findings.`);
  const cols = 2, gap = 0.3, bw = (CW - gap) / cols, bh = 0.95;
  h.categories.forEach((c, i) => {
    const x = M + (i % cols) * (bw + gap);
    const y = 2.0 + Math.floor(i / cols) * (bh + 0.15);
    const colour = C[HEALTH_COLOUR[c.status] ?? "inkSoft"];
    s.addShape(pres.ShapeType.rect, { x, y, w: bw, h: bh, fill: { color: C.card }, line: { color: C.card } });
    s.addShape(pres.ShapeType.rect, { x, y, w: 0.07, h: bh, fill: { color: colour }, line: { color: colour } });
    s.addText(
      [
        { text: `${c.label}  `, options: { bold: true, color: C.ink } },
        { text: HEALTH_LABEL[c.status] ?? c.status, options: { bold: true, color: colour } },
      ],
      { x: x + 0.25, y: y + 0.1, w: bw - 0.4, h: 0.35, fontFace: TEXT, fontSize: 13, margin: 0 }
    );
    if (c.detail) s.addText(c.detail, { x: x + 0.25, y: y + 0.45, w: bw - 0.4, h: 0.42, fontFace: TEXT, fontSize: 10.5, color: C.inkSoft, margin: 0, fit: "shrink", valign: "top" });
  });
}

function investigations(pres: pptxgen, d: CreditDeckData) {
  if (d.investigations.length === 0) return;
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "Investigations signed off by the analyst");
  d.investigations.slice(0, 3).forEach((inv, i) => {
    const y = 1.75 + i * 1.65;
    s.addShape(pres.ShapeType.line, { x: M, y, w: CW, h: 0, line: { color: C.rule, width: 0.75 } });
    s.addText(`${inv.periodLabel}${inv.verdict ? `: ${inv.verdict}` : ""}`, { x: M, y: y + 0.1, w: CW, h: 0.4, fontFace: TEXT, fontSize: 15, bold: true, color: C.ink, margin: 0 });
    s.addText(inv.narrative, { x: M, y: y + 0.5, w: CW, h: 0.9, fontFace: TEXT, fontSize: 11.5, color: C.ink, margin: 0, fit: "shrink", valign: "top" });
    if (inv.namedPeer) s.addText(`Compared with ${inv.namedPeer}`, { x: M, y: y + 1.35, w: CW, h: 0.25, fontFace: TEXT, fontSize: 9.5, color: C.inkSoft, margin: 0 });
  });
}

function close(pres: pptxgen, d: CreditDeckData) {
  const s = pres.addSlide({ masterName: "SENTINEL" });
  title(s, "Basis, limits and sign-off");
  const half = (CW - 0.5) / 2;
  s.addText(
    [
      d.read.caveat,
      "Page numbers are PDF page numbers; the number printed on the page itself can differ.",
      "Findings come from fixed rules reading the filed document, not from a model. Their thresholds are starting assumptions, not calibrated values.",
      "The ratio checks and peer gaps use the company's statements as reported. Sentinel does not audit or restate them.",
    ].map((t) => ({ text: t, options: { bullet: { code: "25C6" }, paraSpaceAfter: 10 } })),
    { x: M, y: 1.75, w: half, h: 4.8, fontFace: TEXT, fontSize: 13, color: C.ink, valign: "top", margin: 0 }
  );
  const x2 = M + half + 0.5;
  s.addText("SIGN-OFF", { x: x2, y: 1.75, w: half, h: 0.3, fontFace: TEXT, fontSize: 10, bold: true, color: C.inkSoft, charSpacing: 1.5, margin: 0 });
  s.addText("Sentinel gives no rating, view or recommendation; the conclusion is the analyst's.", { x: x2, y: 2.05, w: half, h: 0.5, fontFace: TEXT, fontSize: 11, color: C.inkSoft, margin: 0 });
  ["Prepared by (maker)", "Checked by (checker)", "Approved by"].forEach((role, i) => {
    const y = 2.8 + i * 1.05;
    s.addText(role, { x: x2, y, w: half, h: 0.3, fontFace: TEXT, fontSize: 12, color: C.ink, margin: 0 });
    s.addShape(pres.ShapeType.line, { x: x2, y: y + 0.7, w: half, h: 0, line: { color: C.rule, width: 0.75 } });
    s.addText("Name, date and signature", { x: x2, y: y + 0.72, w: half, h: 0.2, fontFace: TEXT, fontSize: 8.5, color: C.inkSoft, margin: 0 });
  });
}

export async function buildCreditDeck(d: CreditDeckData): Promise<Buffer> {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.author = "Sentinel";
  pres.company = "Sentinel";
  pres.title = `${d.read.company}: credit committee read${d.read.period_label ? `, ${d.read.period_label}` : ""}`;
  pres.subject = "Forensic credit read of an annual report";
  pres.theme = { headFontFace: DISPLAY, bodyFontFace: TEXT };
  defineMasters(pres, d.read);
  cover(pres, d);
  verdict(pres, d);
  readFirst(pres, d);
  covenants(pres, d);
  gaps(pres, d);
  figures(pres, d);
  trend(pres, d);
  statement(pres, d);
  ratioChecks(pres, d);
  investigations(pres, d);
  close(pres, d);
  return (await pres.write({ outputType: "nodebuffer" })) as Buffer;
}
