// Sentinel - daylight identity (Dec 2026), replacing the parchment academic-press look:
// cool white paper, Oxford-blue ink, every neutral in the same hue. Was: academic-press identity, ported from the companion Python prototype's
// docs/brand.md: "the product is careful reading, citation and a human signature, so it
// should look like a journal that has been checked, not like a control panel."
//
// Parchment paper, ink text, one brand colour (Oxford blue). Oxblood, ochre and green carry
// meaning only (rejected, pending, approved) and are never the only signal - a status word
// is always printed beside them. Gold and faint are decoration (diamond markers, focus
// rings, hairlines) and are never used as text colour.
//
// Chart MARK colours are a separate, smaller set (app/sentinel/lib/viz/tokens.ts): Oxford
// blue fails the data-viz palette validator's lightness/chroma checks on this paper surface
// (it reads as a near-black wash at small sizes, the same reason the sandstone brand colour
// failed before it), so marks keep the already-validated bronze/steel-blue pair. See
// docs/sentinel-viz.md for the validator output.

export const T = {
  background: "#F7F9FC", // paper
  card: "#FFFFFF", // surface: cards, quotes, notes
  ink: "#0E1D33",
  inkSoft: "#3C5273", // muted
  sidebar: "#001A38", // Ledger: the dark Oxford rail
  sidebarText: "#EAF0F7",
  sidebarTextMuted: "#A3B3C9",
  sidebarRule: "rgba(163,179,201,0.22)", // hairlines on the dark rail
  mark: "#FFB800", // Ledger amber: the brand mark - active page, rule under headings, latest year, switch marker
  markSoft: "#FFF3D1", // amber wash for the latest-year column and hovers
  accent: "#002147", // oxford: wordmark, headings, primary buttons, active state
  accentStrong: "#0B3566", // oxford-2: hover
  accentSoft: "#E3E8EF", // a light oxford wash for highlighted rows/backgrounds
  rule: "#D6DEEA",
  faint: "#8A9AB2", // decoration only - rules, borders; never text
  gold: "#A67C1F", // decoration only - diamond markers, focus rings; never text
  slate: "#46597A", // secondary brand accent
  green: "#25593A", // approved / healthy
  ochre: "#7A5200", // pending / watch / caution
  oxblood: "#7A1E2C", // rejected / critical / negative
  concern: "#A14A1E", // a step between watch and critical
  info: "#2D4A78",
  chartPrimary: "#0E1D33",
  chartAccent: "#002147",
} as const;

// Display and figures: Inter (was Cormorant Garamond), used for the wordmark, headings and the big figures.
// The constant keeps its old name so every page picks the change up.
export const SERIF = `var(--sn-font-display), Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;
// Reading text: a sturdier serif for commentary - the AI-drafted and signed-off narrative.
export const READING = `var(--sn-font-reading), "Source Serif 4", Georgia, "Times New Roman", serif`;
// Labels and controls: quiet contrast to the reading serif, in sentence case.
// Figures: a code font with a slashed zero, so ledger columns read like a ledger.
export const FIGURES = `var(--sn-font-figures), "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace`;
export const SANS = `var(--sn-font-sans), "Source Sans 3", -apple-system, "Segoe UI", sans-serif`;
