// Sentinel - Margin brand with the cyanotype gradient (Dec 2026). The values live in brand/tokens.json,
// shared with the public page; scripts/brand-tokens.mjs writes them to ./brand.ts. This file maps them to the
// names the app has always used, so every page picks the change up.
//
// White paper, ink text, the pencil-red mark. Actions carry meaning: green moves work forward, red stops or
// removes it, blue is a link or information. A status word is always printed beside a status colour.
// The one gradient (cyanotype) appears only on progress bars.
//
// Chart MARK colours are a separate, smaller set (app/sentinel/lib/viz/tokens.ts).

import { BRAND, CYANOTYPE, CYANOTYPE_FALLBACK } from "./brand";

const L = BRAND.light;
export const T = {
  background: L.surface, // the page behind cards
  card: L.paper, // surface: cards, quotes, notes
  ink: L.ink,
  inkSoft: L.inkSoft, // muted
  sidebar: L.rail, // the ink rail
  sidebarText: L.railText,
  sidebarTextMuted: L.railMuted,
  sidebarRule: L.railRule, // hairlines on the dark rail
  mark: L.mark, // pencil red: the brand mark, the rule under headings
  markOnDark: L.markOnDark, // pencil red on the ink rail
  markSoft: L.wash, // pale cyanotype wash: the latest-year column and hovers
  accent: L.ink, // headings, active state, quiet markers
  accentStrong: "#000000",
  accentSoft: L.wash,
  positive: L.positive, // buttons that move work forward: save, approve, create
  positiveHover: L.positiveHover,
  negative: L.negative, // dismiss, reject, delete
  link: L.link, // links and information
  progress: CYANOTYPE, // the one gradient: progress bars only (see brand/tokens.json gradientRule)
  progressFallback: CYANOTYPE_FALLBACK,
  rule: L.rule,
  faint: "#9AA1AD", // decoration only - rules, borders; never text
  gold: L.mark, // decoration only - markers, focus rings; never text
  slate: L.inkSoft, // secondary
  green: "#0F6B34", // approved / healthy, as text (darker than the button green so it reads on washes)
  ochre: "#7A5200", // pending / watch / caution
  oxblood: "#A3261A", // rejected / critical, as text (darker than the button red so it reads on washes)
  concern: "#A14A1E", // a step between watch and critical
  info: L.link,
  chartPrimary: L.ink,
  chartAccent: L.ink,
} as const;

// Display: Newsreader, for the wordmark and headings (Margin brand, Dec 2026; see brand/tokens.json).
// The constant keeps its old name so every page picks the change up.
export const SERIF = `var(--sn-font-display), Newsreader, Georgia, "Times New Roman", serif`;
// Reading text: a sturdier serif for commentary - the AI-drafted and signed-off narrative.
export const READING = `var(--sn-font-reading), "Source Serif 4", Georgia, "Times New Roman", serif`;
// Labels and controls: quiet contrast to the reading serif, in sentence case.
// Figures: a code font with a slashed zero, so ledger columns read like a ledger.
export const FIGURES = `var(--sn-font-figures), "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace`;
export const SANS = `var(--sn-font-sans), "Source Sans 3", -apple-system, "Segoe UI", sans-serif`;
