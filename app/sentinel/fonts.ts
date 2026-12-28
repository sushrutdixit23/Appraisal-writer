// Sentinel - its typefaces, self-hosted with next/font instead of a runtime Google Fonts @import.
//
// Why: the old @import sat after other rules inside the shell's <style> block, and CSS ignores an @import that
// is not at the top of a stylesheet, so Source Serif 4 and Source Sans 3 never actually loaded - every label and
// every paragraph fell back to Segoe UI / Georgia. next/font downloads the files at build time, serves them from
// this app's own origin (no request to Google from the reader's browser), and sets size-adjusted fallbacks so
// the page does not jump when the font arrives.
//
// All three are SIL Open Font License 1.1, free for commercial use:
//   Newsreader         - Production Type, fonts.google.com/specimen/Newsreader (headings and the wordmark)
//   JetBrains Mono     - JetBrains, fonts.google.com/specimen/JetBrains+Mono
//   Source Serif 4     - Adobe, fonts.google.com/specimen/Source+Serif+4
//   Source Sans 3      - Adobe, fonts.google.com/specimen/Source+Sans+3

import { JetBrains_Mono, Newsreader, Source_Sans_3, Source_Serif_4 } from "next/font/google";

export const displaySerif = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal"],
  display: "swap",
  variable: "--sn-font-display",
});

export const readingSerif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "600"],
  style: ["normal"],
  display: "swap",
  variable: "--sn-font-reading",
});

export const labelSans = Source_Sans_3({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--sn-font-sans",
});

export const figuresMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--sn-font-figures",
});

/** Put on the shell's root element so every page under /sentinel gets the three CSS variables. */
export const fontVariables = `${displaySerif.variable} ${readingSerif.variable} ${labelSans.variable} ${figuresMono.variable}`;
