// Sentinel - the brand kit every export shares (PDF, PowerPoint, Word, Excel). The app's own tokens live in theme.ts; this file maps them to what each
// file format needs, so the deck, the PDF and the memo carry one look: parchment paper, ink text, one brand colour (Oxford blue), and status colours
// that always sit beside a status word, never alone.
//
// Fonts: the PDF embeds the brand's own typefaces (app/sentinel/lib/pdf/fonts, SIL Open Font License 1.1). A PowerPoint or Word file cannot carry a font
// safely to every reader, so those use typefaces every copy of Office has (Georgia for display, Calibri for text), in the same colours and scale.

import { T } from "./theme";

const hex = (c: string) => c.replace(/^#/, "").toUpperCase();

/** Colours as "#RRGGBB" (PDF, CSS) and as "RRGGBB" (PowerPoint, Word, Excel). */
export const BRAND = {
  paper: T.background,
  card: T.card,
  ink: T.ink,
  inkSoft: T.inkSoft,
  rule: T.rule,
  oxford: T.accent,
  oxfordSoft: T.accentSoft,
  gold: T.gold,
  slate: T.slate,
  green: T.green,
  ochre: T.ochre,
  oxblood: T.oxblood,
  concern: T.concern,
  white: "#FFFFFF",
} as const;

export type BrandColour = keyof typeof BRAND;
export const OOXML: Record<BrandColour, string> = Object.fromEntries(Object.entries(BRAND).map(([k, v]) => [k, hex(v)])) as Record<BrandColour, string>;

/** Office-safe typefaces for files that cannot embed fonts. */
export const OFFICE_FONTS = { display: "Georgia", text: "Calibri", mono: "Consolas" } as const;

export const WORDMARK = "Sentinel";
export const TAGLINE = "Forensic reading of Indian annual reports, for credit";
export const FOOTER_NOTE = "Draft for analyst review. Every finding names its PDF page; open it before relying on it.";

export type Severity = "high" | "medium" | "info";
export const SEVERITY: Record<Severity, { label: string; colour: BrandColour; wash: string }> = {
  high: { label: "High", colour: "oxblood", wash: "#F3E3E3" },
  medium: { label: "Medium", colour: "ochre", wash: "#F4EBD6" },
  info: { label: "For information", colour: "slate", wash: "#E3E8EF" },
};

export type Tone = "attention" | "watch" | "clear";
/** The verdict strip's colour. "clear" never means clean: it means nothing at medium or high was found in what was read. */
export const TONE: Record<Tone, { label: string; colour: BrandColour; wash: string }> = {
  attention: { label: "Read before relying on the figures", colour: "oxblood", wash: "#F3E3E3" },
  watch: { label: "Points to read", colour: "ochre", wash: "#F4EBD6" },
  clear: { label: "Nothing at medium or high in what was read", colour: "green", wash: "#E2ECE4" },
};

export const HEALTH_LABEL: Record<string, string> = { healthy: "Healthy", watch: "Watch", concern: "Concern", critical: "Critical", no_data: "No data" };
export const HEALTH_COLOUR: Record<string, BrandColour> = { healthy: "green", watch: "ochre", concern: "concern", critical: "oxblood", no_data: "inkSoft" };

export const COVENANT_LABEL = { breach: "Breached", tight: "Tight", ok: "Within limit", unknown: "Cannot be tested" } as const;
export const COVENANT_COLOUR: Record<keyof typeof COVENANT_LABEL, BrandColour> = { breach: "oxblood", tight: "ochre", ok: "green", unknown: "inkSoft" };
