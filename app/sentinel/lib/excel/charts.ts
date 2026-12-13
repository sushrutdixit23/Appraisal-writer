// Sentinel - native Excel charts. ExcelJS writes tables, formulas and styles but not charts, so this adds them afterwards:
// it opens the finished workbook, writes one DrawingML chart part per chart, a drawing that places them on a sheet, and the
// relationships and content types that tie them in. Each series points at a range on a data sheet, so the chart follows the
// table if the analyst edits it, and carries a cached copy of the values so it draws before Excel recalculates.
// Column charts always start the value axis at zero. A blank stays a gap in the line, never a drop to zero.

import JSZip from "jszip";

export type ChartSeries = { name: string; ref: string; values: (number | null)[]; color?: string };
export type ChartSpec = {
  type: "column" | "line";
  title: string;
  /** Category labels and the range they come from, e.g. 'Annual'!$A$2:$A$6. */
  categories: { ref: string; labels: string[] };
  series: ChartSeries[];
  /** Where on the sheet: top-left cell (0-based column and row) and size in columns and rows. */
  at: { col: number; row: number; cols: number; rows: number };
  numFmt?: string; // "#,##0", "0.0%", "0.00\"x\""
};

const PALETTE = ["002147", "A67C1F", "46597A", "7A1E2C", "25593A"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function seriesXml(s: ChartSeries, i: number, spec: ChartSpec): string {
  const color = s.color ?? PALETTE[i % PALETTE.length];
  const pts = s.values.map((v, k) => (v == null || !Number.isFinite(v) ? "" : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join("");
  const cats = spec.categories.labels.map((l, k) => `<c:pt idx="${k}"><c:v>${esc(l)}</c:v></c:pt>`).join("");
  const fill = spec.type === "column" ? `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>` : `<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr></c:marker>`;
  return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx>${fill}`
    + `<c:cat><c:strRef><c:f>${esc(spec.categories.ref)}</c:f><c:strCache><c:ptCount val="${spec.categories.labels.length}"/>${cats}</c:strCache></c:strRef></c:cat>`
    + `<c:val><c:numRef><c:f>${esc(s.ref)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${s.values.length}"/>${pts}</c:numCache></c:numRef></c:val>`
    + (spec.type === "line" ? `<c:smooth val="0"/>` : "")
    + `</c:ser>`;
}

export function chartXml(spec: ChartSpec): string {
  const ser = spec.series.map((s, i) => seriesXml(s, i, spec)).join("");
  const plot = spec.type === "column"
    ? `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/><c:axId val="5001"/><c:axId val="5002"/></c:barChart>`
    : `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="5001"/><c:axId val="5002"/></c:lineChart>`;
  const fmt = esc(spec.numFmt ?? "#,##0");
  // Columns: the axis starts at zero. Lines (margins, multiples): Excel's own scale, which may start above zero.
  const min = spec.type === "column" ? `<c:min val="0"/>` : "";
  const txt = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="585245"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="en-IN"/></a:p></c:txPr>`;
  const grid = `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D2C9B2"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart>`
    + `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="en-IN" sz="1200" b="1"/><a:t>${esc(spec.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
    + `<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}`
    + `<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${txt}<c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
    + `<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/>${min}</c:scaling><c:delete val="0"/><c:axPos val="l"/>${grid}<c:numFmt formatCode="${fmt}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${txt}<c:crossAx val="5001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`
    + `</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

function anchorXml(spec: ChartSpec, i: number): string {
  const { col, row, cols, rows } = spec.at;
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`
    + `<xdr:to><xdr:col>${col + cols}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row + rows}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`
    + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${esc(spec.title)}" descr="${esc(spec.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>`
    + `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
}

/** Elements that must come after <drawing> in a worksheet, in schema order. */
const AFTER_DRAWING = ["<legacyDrawing", "<legacyDrawingHF", "<drawingHF", "<picture", "<oleObjects", "<controls", "<webPublishItems", "<tableParts", "<extLst"];

/** Adds the charts to the named sheet of a finished workbook. The sheet must not already have a drawing. */
export async function addCharts(xlsx: Buffer | Uint8Array, sheetName: string, charts: ChartSpec[]): Promise<Buffer> {
  const zip = await JSZip.loadAsync(xlsx);
  if (!charts.length) return Buffer.from(await zip.generateAsync({ type: "uint8array" }));
  const wb = await zip.file("xl/workbook.xml")!.async("string");
  const sheetTag = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`name="${esc(sheetName)}"`));
  if (!sheetTag) throw new Error(`No sheet named ${sheetName}`);
  const rid = /r:id="([^"]+)"/.exec(sheetTag)![1];
  const wbRels = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const relTag = [...wbRels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`Id="${rid}"`))!;
  const target = /Target="([^"]+)"/.exec(relTag)![1].replace(/^\/?xl\//, "");
  const sheetPath = `xl/${target}`;
  const sheetFile = sheetPath.split("/").pop()!;
  const relsPath = `xl/worksheets/_rels/${sheetFile}.rels`;

  const existingCharts = Object.keys(zip.files).filter((f) => /^xl\/charts\/chart\d+\.xml$/.test(f)).length;
  const existingDrawings = Object.keys(zip.files).filter((f) => /^xl\/drawings\/drawing\d+\.xml$/.test(f)).length;
  const drawingN = existingDrawings + 1;
  const drawingRels: string[] = [];
  const overrides: string[] = [];
  charts.forEach((spec, i) => {
    const n = existingCharts + i + 1;
    zip.file(`xl/charts/chart${n}.xml`, chartXml(spec));
    drawingRels.push(`<Relationship Id="rId${i + 1}" Type="${REL}/chart" Target="../charts/chart${n}.xml"/>`);
    overrides.push(`<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
  });
  zip.file(`xl/drawings/drawing${drawingN}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}">${charts.map(anchorXml).join("")}</xdr:wsDr>`);
  zip.file(`xl/drawings/_rels/drawing${drawingN}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRels.join("")}</Relationships>`);
  overrides.push(`<Override PartName="/xl/drawings/drawing${drawingN}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);

  // The sheet's relationship to the drawing.
  let rels = zip.file(relsPath) ? await zip.file(relsPath)!.async("string") : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
  const used = new Set([...rels.matchAll(/Id="([^"]+)"/g)].map((m) => m[1]));
  let k = 1;
  while (used.has(`rIdChart${k}`)) k++;
  const drawingRid = `rIdChart${k}`;
  rels = rels.replace("</Relationships>", `<Relationship Id="${drawingRid}" Type="${REL}/drawing" Target="../drawings/drawing${drawingN}.xml"/></Relationships>`);
  zip.file(relsPath, rels);

  let sheet = await zip.file(sheetPath)!.async("string");
  if (/<drawing\b/.test(sheet)) throw new Error(`${sheetName} already has a drawing`);
  if (!/xmlns:r=/.test(sheet.slice(0, 600))) sheet = sheet.replace(/<worksheet\b/, `<worksheet xmlns:r="${NS_R}"`);
  const tag = `<drawing r:id="${drawingRid}"/>`;
  const at = AFTER_DRAWING.map((t) => sheet.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
  sheet = at == null ? sheet.replace("</worksheet>", `${tag}</worksheet>`) : sheet.slice(0, at) + tag + sheet.slice(at);
  zip.file(sheetPath, sheet);

  let types = await zip.file("[Content_Types].xml")!.async("string");
  types = types.replace("</Types>", `${overrides.join("")}</Types>`);
  zip.file("[Content_Types].xml", types);
  return Buffer.from(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
}

/** An absolute range on a sheet: rangeRef("Annual", "C", 2, 6) is 'Annual'!$C$2:$C$6. */
export const rangeRef = (sheet: string, col: string, from: number, to: number) => `'${sheet.replace(/'/g, "''")}'!$${col}$${from}:$${col}$${to}`;
