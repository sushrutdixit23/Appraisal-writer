// Sentinel - its typefaces, self-hosted from app/sentinel/fonts/ with next/font/local.
//
// Why: the old @import sat after other rules inside the shell's <style> block, and CSS ignores an @import that
// is not at the top of a stylesheet, so Source Serif 4 and Source Sans 3 never actually loaded - every label and
// every paragraph fell back to Segoe UI / Georgia. The woff2 files are in the repo (from Fontsource, latin subset), so a
// build needs no network; next/font serves them from this app's own origin (no request to Google from the reader's browser), and sets size-adjusted fallbacks so
// the page does not jump when the font arrives.
//
// All three are SIL Open Font License 1.1, free for commercial use:
//   Newsreader         - Production Type, fonts.google.com/specimen/Newsreader (headings and the wordmark)
//   JetBrains Mono     - JetBrains, fonts.google.com/specimen/JetBrains+Mono
//   Source Serif 4     - Adobe, fonts.google.com/specimen/Source+Serif+4
//   Source Sans 3      - Adobe, fonts.google.com/specimen/Source+Sans+3

import localFont from "next/font/local";

export const displaySerif = localFont({
  src: [
    { path: "./fonts/newsreader-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/newsreader-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/newsreader-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--sn-font-display",
  fallback: ["Georgia", "serif"],
});

export const readingSerif = localFont({
  src: [
    { path: "./fonts/source-serif-4-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/source-serif-4-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--sn-font-reading",
  fallback: ["Georgia", "serif"],
});

export const labelSans = localFont({
  src: [
    { path: "./fonts/source-sans-3-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/source-sans-3-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/source-sans-3-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--sn-font-sans",
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
});

export const figuresMono = localFont({
  src: [
    { path: "./fonts/jetbrains-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/jetbrains-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/jetbrains-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--sn-font-figures",
  fallback: ["Consolas", "monospace"],
});

/** Put on the shell's root element so every page under /sentinel gets the three CSS variables. */
export const fontVariables = `${displaySerif.variable} ${readingSerif.variable} ${labelSans.variable} ${figuresMono.variable}`;
