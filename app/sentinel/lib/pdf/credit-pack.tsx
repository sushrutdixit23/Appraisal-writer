// Sentinel - the credit pack PDF. It replaces the old "MIS Pack" (a KPI sheet in Helvetica that led with the health score and could print "Healthy"
// above a fraud answer in CARO). It reads in the order a credit officer reads: the verdict, the findings to read first with their PDF pages and the
// filing's own words, covenant headroom, what was not read, and only then the figures, the trend and the ratio checks. The figures come last because
// they are the company's own; the findings are what the filing says about them.
//
// Pure presentation: every figure and sentence arrives computed (creditRead.ts and the export route), so the PDF cannot say what the app would not.
// The brand's own typefaces are embedded (SIL Open Font License 1.1, see fonts/OFL-*.txt), which also gives the rupee sign its proper glyph.

import path from "node:path";
import { Document, Font, Page, Rect, Svg, Text, View, StyleSheet, Line } from "@react-pdf/renderer";
import type { CreditRead } from "../creditRead";
import { BRAND, COVENANT_COLOUR, FOOTER_NOTE, HEALTH_COLOUR, HEALTH_LABEL, SEVERITY, TAGLINE, TONE } from "../exportBrand";

const FONT_DIR = path.join(process.cwd(), "app", "sentinel", "lib", "pdf", "fonts");
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({ family: "Cormorant", fonts: [{ src: path.join(FONT_DIR, "CormorantGaramond-SemiBold.ttf"), fontWeight: 600 }] });
  Font.register({
    family: "SourceSerif",
    fonts: [
      { src: path.join(FONT_DIR, "SourceSerif4-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "SourceSerif4-SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(FONT_DIR, "SourceSerif4-Italic.ttf"), fontWeight: 400, fontStyle: "italic" },
    ],
  });
  Font.register({
    family: "SourceSans",
    fonts: [
      { src: path.join(FONT_DIR, "SourceSans3-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "SourceSans3-SemiBold.ttf"), fontWeight: 600 },
    ],
  });
  // Words are never split across lines: a figure or a clause number broken by a hyphen reads as a different figure.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

export type PackKpi = { label: string; value: string; note: string | null };
export type PackStatementRow = { label: string; values: (string | null)[]; bold?: boolean };
export type PackInvestigation = { periodLabel: string; verdict: string | null; narrative: string; namedPeer: string | null };

export type CreditPackData = {
  read: CreditRead;
  generatedAt: string;
  kpis: PackKpi[];
  periodLabels: string[];
  statementUnit: string;
  statementRows: PackStatementRow[];
  /** Only investigations the analyst signed off (approved or edited). Drafts are not printed. */
  investigations: PackInvestigation[];
};

const DOT = "\u00b7";
const DIAMOND = "\u25c6";

const SOURCE = { notes: "Notes to the accounts", auditor: "Auditor's report", covenant: "Covenant" } as const;

const s = StyleSheet.create({
  page: { backgroundColor: BRAND.paper, paddingTop: 54, paddingBottom: 58, paddingHorizontal: 48, fontFamily: "SourceSans", fontSize: 9, color: BRAND.ink, lineHeight: 1.4 },
  runHead: { position: "absolute", top: 24, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: BRAND.inkSoft, letterSpacing: 0.6, textTransform: "uppercase" },
  footer: { position: "absolute", top: 800, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: BRAND.inkSoft, borderTopWidth: 0.5, borderTopColor: BRAND.rule, borderTopStyle: "solid", paddingTop: 6 },
  eyebrow: { fontSize: 7.5, letterSpacing: 1.4, textTransform: "uppercase", color: BRAND.inkSoft },
  wordRow: { flexDirection: "row", alignItems: "center", marginBottom: 46 },
  diamond: { width: 6, height: 6, backgroundColor: BRAND.gold, transform: "rotate(45deg)", marginRight: 8 },
  word: { fontFamily: "Cormorant", fontWeight: 600, fontSize: 15, lineHeight: 1.2, color: BRAND.oxford, letterSpacing: 0.4 },
  company: { fontFamily: "Cormorant", fontWeight: 600, fontSize: 38, color: BRAND.ink, lineHeight: 1.05, marginTop: 8 },
  meta: { fontSize: 9.5, color: BRAND.inkSoft, marginTop: 8 },
  verdict: { marginTop: 26, padding: 14, borderLeftWidth: 3, borderLeftStyle: "solid" },
  verdictLabel: { fontSize: 7.5, letterSpacing: 1.2, textTransform: "uppercase", fontWeight: 600, marginBottom: 5 },
  verdictText: { fontFamily: "SourceSerif", fontSize: 12, lineHeight: 1.45, color: BRAND.ink },
  stats: { flexDirection: "row", marginTop: 18, borderTopWidth: 1, borderTopColor: BRAND.ink, borderTopStyle: "solid" },
  stat: { flex: 1, paddingTop: 9, paddingRight: 10 },
  statNum: { fontFamily: "Cormorant", fontWeight: 600, fontSize: 30, lineHeight: 1.2 },
  statLabel: { fontSize: 7.5, color: BRAND.inkSoft, textTransform: "uppercase", letterSpacing: 0.8, marginTop: 2 },
  h2: { fontFamily: "Cormorant", fontWeight: 600, fontSize: 19, lineHeight: 1.25, color: BRAND.oxford, marginTop: 18, marginBottom: 2 },
  lede: { fontSize: 8.5, color: BRAND.inkSoft, marginBottom: 9 },
  item: { flexDirection: "row", paddingVertical: 9, borderTopWidth: 0.5, borderTopColor: BRAND.rule, borderTopStyle: "solid" },
  rank: { width: 24, fontFamily: "SourceSans", fontWeight: 600, fontSize: 12, color: BRAND.gold, lineHeight: 1.2 },
  itemBody: { flex: 1 },
  itemHead: { flexDirection: "row", alignItems: "flex-start" },
  tag: { fontSize: 6.5, fontWeight: 600, letterSpacing: 0.8, textTransform: "uppercase", paddingVertical: 2, paddingHorizontal: 5, marginRight: 7, marginTop: 1.5 },
  itemTitle: { flex: 1, fontSize: 10, fontWeight: 600, lineHeight: 1.35 },
  invTitle: { fontSize: 10, fontWeight: 600, lineHeight: 1.35 },
  quote: { fontFamily: "SourceSerif", fontStyle: "italic", fontSize: 9, color: BRAND.ink, marginTop: 5, paddingLeft: 8, borderLeftWidth: 1.5, borderLeftColor: BRAND.rule, borderLeftStyle: "solid" },
  itemMeta: { fontSize: 7.5, color: BRAND.inkSoft, marginTop: 5 },
  table: { width: "100%", marginTop: 2 },
  th: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BRAND.ink, borderBottomStyle: "solid", paddingBottom: 3 },
  thCell: { fontSize: 7, color: BRAND.inkSoft, textTransform: "uppercase", letterSpacing: 0.6 },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: BRAND.rule, borderBottomStyle: "solid", paddingVertical: 3 },
  td: { fontSize: 8.5 },
  num: { textAlign: "right" },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 2 },
  kpi: { width: "25%", paddingVertical: 8, paddingRight: 10, borderTopWidth: 0.5, borderTopColor: BRAND.rule, borderTopStyle: "solid" },
  kpiLabel: { fontSize: 6.8, color: BRAND.inkSoft, textTransform: "uppercase", letterSpacing: 0.6 },
  kpiValue: { fontFamily: "Cormorant", fontWeight: 600, fontSize: 19, lineHeight: 1.25, marginTop: 2 },
  kpiNote: { fontSize: 6.8, color: BRAND.inkSoft },
  healthGrid: { flexDirection: "row", flexWrap: "wrap" },
  health: { width: "49%", marginBottom: 6, padding: 7, backgroundColor: BRAND.card, borderLeftWidth: 2, borderLeftStyle: "solid" },
  bullet: { flexDirection: "row", marginBottom: 3 },
  dot: { width: 10, color: BRAND.gold },
  note: { fontSize: 7.5, color: BRAND.inkSoft, fontStyle: "normal", marginTop: 6 },
  chartRow: { flexDirection: "row", marginTop: 4 },
  chartBox: { flex: 1, marginRight: 14 },
  chartTitle: { fontSize: 7.5, color: BRAND.inkSoft, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 },
  signRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: BRAND.rule, borderBottomStyle: "solid", height: 24, alignItems: "flex-end", paddingBottom: 3 },
});

const fmt = (v: number | null, digits = 0) => (v == null ? "-" : v.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits }));

function RunningHead({ read }: { read: CreditRead }) {
  return (
    <View
      style={s.runHead}
      fixed
      render={({ pageNumber }) =>
        pageNumber === 1 ? null : (
          <>
            <Text>Sentinel credit read</Text>
            <Text>{read.company}{read.period_label ? ` ${DOT} ${read.period_label}` : ""}</Text>
          </>
        )
      }
    />
  );
}

function Footer() {
  return (
    <View style={s.footer} fixed>
      <Text>{FOOTER_NOTE}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

function Tag({ severity }: { severity: "high" | "medium" | "info" }) {
  const sv = SEVERITY[severity];
  return <Text style={[s.tag, { color: BRAND[sv.colour], backgroundColor: sv.wash }]}>{sv.label}</Text>;
}

function Bullets({ items }: { items: string[] }) {
  return (
    <View>
      {items.map((t, i) => (
        <View key={i} style={s.bullet} wrap={false}>
          <Text style={s.dot}>{DIAMOND}</Text>
          <Text style={{ flex: 1 }}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

/** Bars for an amount by year, with the latest year in Oxford blue and the value printed above each bar. */
function BarChart({ points, title }: { points: { label: string; value: number | null }[]; title: string }) {
  const W = 230, H = 78, top = 8, base = H - 14;
  const max = Math.max(1, ...points.map((p) => Math.abs(p.value ?? 0)));
  const bw = Math.min(30, (W - 10) / Math.max(1, points.length) - 10);
  return (
    <View style={s.chartBox} wrap={false}>
      <Text style={s.chartTitle}>{title}</Text>
      <Svg width={W} height={H}>
        <Line x1={0} y1={base} x2={W} y2={base} stroke={BRAND.ink} strokeWidth={0.6} />
        {points.map((p, i) => {
          const x = 5 + i * ((W - 10) / points.length) + ((W - 10) / points.length - bw) / 2;
          const h = p.value == null ? 0 : (Math.max(0, p.value) / max) * (base - top);
          return <Rect key={p.label} x={x} y={base - h} width={bw} height={h} fill={i === points.length - 1 ? BRAND.oxford : BRAND.rule} />;
        })}
      </Svg>
      <View style={{ flexDirection: "row", marginTop: -14 + 2 }}>
        {points.map((p) => (
          <View key={p.label} style={{ flex: 1, alignItems: "center" }}>
            <Text style={{ fontSize: 6.8, color: BRAND.inkSoft }}>{p.label}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row" }}>
        {points.map((p) => (
          <View key={p.label} style={{ flex: 1, alignItems: "center" }}>
            <Text style={{ fontSize: 7, fontWeight: 600 }}>{fmt(p.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A headroom bar: how much room is left on the limit (green), or how far past it the figure is (oxblood). */
function HeadroomBar({ headroom, status }: { headroom: number | null; status: keyof typeof COVENANT_COLOUR }) {
  const W = 90, H = 7;
  if (headroom == null) return <Text style={{ fontSize: 7.5, color: BRAND.inkSoft }}>-</Text>;
  const frac = Math.max(-1, Math.min(1, headroom));
  const mid = W / 2;
  const w = Math.abs(frac) * mid;
  return (
    <Svg width={W} height={H}>
      <Rect x={0} y={0} width={W} height={H} fill={BRAND.card} />
      <Rect x={frac >= 0 ? mid : mid - w} y={0} width={w} height={H} fill={BRAND[COVENANT_COLOUR[status]]} />
      <Line x1={mid} y1={-1} x2={mid} y2={H + 1} stroke={BRAND.ink} strokeWidth={0.8} />
    </Svg>
  );
}

export function CreditPackDocument({ data }: { data: CreditPackData }) {
  registerFonts();
  const { read } = data;
  const tone = TONE[read.verdict.tone];
  const stats: [number, string, string][] = [
    [read.verdict.high, "High findings", BRAND.oxblood],
    [read.verdict.medium, "Medium findings", BRAND.ochre],
    [read.verdict.covenants_breached, read.covenants.length === 0 ? "Covenants (none on file)" : "Covenants breached", read.verdict.covenants_breached > 0 ? BRAND.oxblood : BRAND.ink],
    [read.verdict.not_read, "Areas not read", BRAND.ink],
  ];
  const trend = read.trend;
  const pctOf = (v: number | null) => (v == null ? null : Math.round(v * 1000) / 10);

  return (
    <Document title={`${read.company}: credit read${read.period_label ? `, ${read.period_label}` : ""}`} author="Sentinel" subject="Forensic credit read of an annual report" creator="Sentinel" producer="Sentinel">
      <Page size="A4" style={s.page}>
        <RunningHead read={read} />
        <View style={s.wordRow}>
          <View style={s.diamond} />
          <Text style={s.word}>Sentinel</Text>
          <Text style={[s.eyebrow, { marginLeft: 10 }]}>{TAGLINE}</Text>
        </View>
        <Text style={s.eyebrow}>Credit read{read.period_label ? ` ${DOT} ${read.period_label}` : ""}{read.basis ? ` (${read.basis})` : ""}</Text>
        <Text style={s.company}>{read.company}</Text>
        <Text style={s.meta}>{read.sector} {DOT} prepared {data.generatedAt} {DOT} amounts in {data.statementUnit}</Text>

        <View style={[s.verdict, { borderLeftColor: BRAND[tone.colour], backgroundColor: tone.wash }]}>
          <Text style={[s.verdictLabel, { color: BRAND[tone.colour] }]}>Verdict</Text>
          <Text style={s.verdictText}>{read.verdict.headline}</Text>
        </View>

        <View style={s.stats}>
          {stats.map(([n, label, colour]) => (
            <View key={label} style={s.stat}>
              <Text style={[s.statNum, { color: n > 0 ? colour : BRAND.ink }]}>{n}</Text>
              <Text style={s.statLabel}>{label}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h2}>Read first</Text>
        <Text style={s.lede}>
          {read.read_first.length === 0
            ? "No finding at medium or high in what was read."
            : `${read.read_first.length} finding${read.read_first.length === 1 ? "" : "s"} in reading order, each with its PDF page and the words as printed.${read.more > 0 ? ` ${read.more} more at medium or high are on the project page.` : ""}`}
        </Text>
        {read.read_first.map((i) => (
          <View key={`${i.rank}`} style={s.item} wrap={false}>
            <Text style={s.rank}>{i.rank}</Text>
            <View style={s.itemBody}>
              <View style={s.itemHead}>
                <Tag severity={i.severity} />
                <Text style={s.itemTitle}>{i.title}</Text>
              </View>
              {i.detail ? <Text style={s.quote}>{i.detail}</Text> : null}
              <Text style={s.itemMeta}>
                {i.page != null ? `PDF page ${i.page}` : "No page"} {DOT} {SOURCE[i.source]} {DOT} {i.category} {DOT} why here: {i.reasons.join("; ")}
              </Text>
            </View>
          </View>
        ))}

        {read.covenants.length > 0 && (
          <View wrap={false}>
            <Text style={s.h2}>Covenant headroom</Text>
            <Text style={s.lede}>Tested on the filed annual statement against the limits the analyst entered. A facility agreement may define the ratio differently.</Text>
            <View style={s.table}>
              <View style={s.th}>
                <Text style={[s.thCell, { width: "26%" }]}>Covenant</Text>
                <Text style={[s.thCell, { width: "18%" }]}>Limit</Text>
                <Text style={[s.thCell, { width: "16%" }, s.num]}>Actual</Text>
                <Text style={[s.thCell, { width: "22%", paddingLeft: 12 }]}>Headroom</Text>
                <Text style={[s.thCell, { width: "18%" }]}>Status</Text>
              </View>
              {read.covenants.map((c) => (
                <View key={c.name} style={s.tr}>
                  <View style={{ width: "26%" }}>
                    <Text style={[s.td, { fontWeight: 600 }]}>{c.name}</Text>
                    <Text style={{ fontSize: 7, color: BRAND.inkSoft }}>{c.metric}</Text>
                  </View>
                  <Text style={[s.td, { width: "18%" }]}>{c.limit}</Text>
                  <Text style={[s.td, { width: "16%" }, s.num]}>{c.actual}</Text>
                  <View style={{ width: "22%", paddingLeft: 12, paddingTop: 2 }}>
                    <HeadroomBar headroom={c.headroom} status={c.status} />
                    <Text style={{ fontSize: 7, color: BRAND.inkSoft, marginTop: 2 }}>{c.headroom == null ? "" : `${(c.headroom * 100).toFixed(1)}%`}</Text>
                  </View>
                  <Text style={[s.td, { width: "18%", fontWeight: 600, color: BRAND[COVENANT_COLOUR[c.status]] }]}>{c.status_label}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View wrap={false}>
          <Text style={s.h2}>What was not read</Text>
          {read.not_read.length > 0 ? (
            <>
              <Text style={s.lede}>No finding here is not a clean result for any of these.</Text>
              <Bullets items={read.not_read} />
            </>
          ) : (
            <Text style={s.lede}>Every note and check Sentinel is set up to read was recognised in the latest report.</Text>
          )}
        </View>

        <View wrap={false}>
          <Text style={s.h2}>Findings by category</Text>
          <View style={s.table}>
            <View style={s.th}>
              <Text style={[s.thCell, { flex: 1 }]}>Category</Text>
              <Text style={[s.thCell, { width: 60 }, s.num]}>High</Text>
              <Text style={[s.thCell, { width: 60 }, s.num]}>Medium</Text>
            </View>
            {read.categories.map((c) => (
              <View key={c.category} style={s.tr}>
                <Text style={[s.td, { flex: 1 }]}>{c.category}</Text>
                <Text style={[s.td, { width: 60, fontWeight: c.high > 0 ? 600 : 400, color: c.high > 0 ? BRAND.oxblood : BRAND.ink }, s.num]}>{c.high}</Text>
                <Text style={[s.td, { width: 60, fontWeight: c.medium > 0 ? 600 : 400, color: c.medium > 0 ? BRAND.ochre : BRAND.ink }, s.num]}>{c.medium}</Text>
              </View>
            ))}
          </View>
          <Text style={s.note}>A zero is a count, not a clean result; see What was not read.</Text>
        </View>

        <View wrap={false}>
        <Text style={s.h2}>The figures</Text>
        <Text style={s.lede}>As reported by the company, {read.period_label ?? "latest year"}. Peer gaps are against the closest company in the reference set for the sector.</Text>
        <View style={s.kpiGrid}>
          {data.kpis.map((k) => (
            <View key={k.label} style={s.kpi} wrap={false}>
              <Text style={s.kpiLabel}>{k.label}</Text>
              <Text style={s.kpiValue}>{k.value}</Text>
              {k.note ? <Text style={s.kpiNote}>{k.note}</Text> : null}
            </View>
          ))}
        </View>
        </View>

        {trend.length >= 2 && (
          <View wrap={false}>
            <Text style={s.h2}>Five-year trend</Text>
            <View style={s.chartRow}>
              <BarChart title={`Revenue, ${data.statementUnit}`} points={trend.map((t) => ({ label: t.period_label, value: t.revenue }))} />
              <BarChart title={`Profit after tax, ${data.statementUnit}`} points={trend.map((t) => ({ label: t.period_label, value: t.pat }))} />
            </View>
            <View style={[s.table, { marginTop: 10 }]}>
              <View style={s.th}>
                <Text style={[s.thCell, { width: "28%" }]}>Ratio</Text>
                {trend.map((t) => <Text key={t.period_label} style={[s.thCell, { flex: 1 }, s.num]}>{t.period_label}</Text>)}
              </View>
              {([["EBITDA margin, %", (t) => fmt(pctOf(t.ebitda_margin), 1)], ["Debt / equity, x", (t) => fmt(t.debt_equity, 2)], ["Current ratio, x", (t) => fmt(t.current_ratio, 2)]] as [string, (t: (typeof trend)[number]) => string][]).map(([label, f]) => (
                <View key={label} style={s.tr}>
                  <Text style={[s.td, { width: "28%" }]}>{label}</Text>
                  {trend.map((t) => <Text key={t.period_label} style={[s.td, { flex: 1 }, s.num]}>{f(t)}</Text>)}
                </View>
              ))}
            </View>
          </View>
        )}

        <View wrap={false}>
          <Text style={s.h2}>Income statement</Text>
          <View style={s.table}>
            <View style={s.th}>
              <Text style={[s.thCell, { width: "34%" }]}>{data.statementUnit}</Text>
              {data.periodLabels.map((p) => <Text key={p} style={[s.thCell, { flex: 1 }, s.num]}>{p}</Text>)}
            </View>
            {data.statementRows.map((r) => (
              <View key={r.label} style={s.tr}>
                <Text style={[s.td, { width: "34%", fontWeight: r.bold ? 600 : 400 }]}>{r.label}</Text>
                {r.values.map((v, i) => <Text key={i} style={[s.td, { flex: 1, fontWeight: r.bold ? 600 : 400 }, s.num]}>{v ?? "-"}</Text>)}
              </View>
            ))}
          </View>
        </View>

        {read.health && (
          <View wrap={false}>
            <Text style={s.h2}>What the ratios say</Text>
            <Text style={s.lede}>
              Sentinel&apos;s ratio checks on the statements alone: {HEALTH_LABEL[read.health.overall] ?? read.health.overall}. They do not read the auditor&apos;s report or the notes, so they never outrank the findings above.
            </Text>
            <View style={s.healthGrid}>
              {read.health.categories.map((c, idx) => (
                <View key={c.key} style={[s.health, { marginRight: idx % 2 === 0 ? "2%" : 0, borderLeftColor: BRAND[HEALTH_COLOUR[c.status] ?? "inkSoft"] }]}>
                  <Text style={{ fontSize: 8.5, fontWeight: 600 }}>
                    {c.label} <Text style={{ color: BRAND[HEALTH_COLOUR[c.status] ?? "inkSoft"] }}>{HEALTH_LABEL[c.status] ?? c.status}</Text>
                  </Text>
                  {c.detail ? <Text style={{ fontSize: 7.5, color: BRAND.inkSoft, marginTop: 2 }}>{c.detail}</Text> : null}
                </View>
              ))}
            </View>
          </View>
        )}

        {data.investigations.length > 0 && (
          <View>
            <Text style={s.h2}>Investigations signed off by the analyst</Text>
            {data.investigations.map((inv, i) => (
              <View key={i} style={s.item} wrap={false}>
                <View style={s.itemBody}>
                  <Text style={s.invTitle}>{inv.periodLabel}{inv.verdict ? `: ${inv.verdict}` : ""}</Text>
                  <Text style={[s.quote, { fontStyle: "normal" }]}>{inv.narrative}</Text>
                  {inv.namedPeer ? <Text style={s.itemMeta}>Compared with {inv.namedPeer}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        )}

        <View wrap={false}>
          <Text style={s.h2}>Sign-off</Text>
          <Text style={s.lede}>To complete on the printed or saved pack. Sentinel gives no rating, view or recommendation; the conclusion is the analyst&apos;s.</Text>
          {["Prepared by (maker)", "Checked by (checker)", "Approved by"].map((role) => (
            <View key={role} style={s.signRow}>
              <Text style={{ width: "34%", fontSize: 8.5 }}>{role}</Text>
              <Text style={{ width: "33%", fontSize: 7, color: BRAND.inkSoft }}>Name</Text>
              <Text style={{ width: "33%", fontSize: 7, color: BRAND.inkSoft }}>Date and signature</Text>
            </View>
          ))}
        </View>

        <View wrap={false}>
          <Text style={s.h2}>Basis and limits</Text>
          <Bullets
            items={[
              read.caveat,
              "Page numbers are PDF page numbers; the number printed on the page itself can differ.",
              "Findings come from fixed rules reading the filed document, not from a model. Their thresholds are starting assumptions, not calibrated values.",
              "The ratio checks and peer gaps use the company's statements as reported. Sentinel does not audit or restate them.",
            ]}
          />
        </View>
        <Footer />
      </Page>
    </Document>
  );
}
