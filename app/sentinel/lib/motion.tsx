"use client";
// Sentinel - shared motion pieces for the Ledger look, on framer-motion. Every piece honours the reader's
// "reduce motion" setting through useReducedMotion (and the shell's MotionConfig): with it on, things sit in
// their final place and nothing slides.

import { motion, useReducedMotion } from "framer-motion";
import { T, FIGURES } from "./theme";

export const EASE = [0.22, 1, 0.36, 1] as const;

/** A two-or-more-way switch with a sliding marker (amber), in place of a checkbox squeezed into a toolbar. */
export function Segmented<V extends string>({ label, value, options, onChange, id }: { label: string; value: V; options: readonly { value: V; label: string }[]; onChange: (v: V) => void; id: string }) {
  const reduce = useReducedMotion();
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", padding: 4, borderRadius: 10, background: T.card, border: `1px solid ${T.rule}`, gap: 2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            style={{ position: "relative", fontFamily: "inherit", fontSize: "0.875rem", fontWeight: 600, height: 36, padding: "0 1rem", border: 0, background: "transparent", color: on ? "#FFFFFF" : T.inkSoft, borderRadius: 7, cursor: "pointer", whiteSpace: "nowrap" }}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                aria-hidden="true"
                transition={reduce ? { duration: 0 } : { duration: 0.38, ease: EASE }}
                style={{ position: "absolute", inset: 0, borderRadius: 7, background: T.ink }}
              />
            )}
            <span style={{ position: "relative" }}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Fades and lifts its children in once, on first paint. */
export function Reveal({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: React.CSSProperties }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE, delay }} style={style}>
      {children}
    </motion.div>
  );
}

/** The amber rule under a page heading: draws left to right once. */
export function LedgerRule() {
  const reduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      initial={reduce ? false : { scaleX: 0 }}
      animate={{ scaleX: 1 }}
      transition={{ duration: 0.7, ease: EASE, delay: 0.1 }}
      style={{ height: 2, background: T.mark, transformOrigin: "left", borderRadius: 1, margin: "0 0 1.5rem 0" }}
    />
  );
}

/** Figures in the Ledger look: the code font, tabular, with a slashed zero so 0 never reads as O. */
export const figureStyle: React.CSSProperties = { fontFamily: FIGURES, fontVariantNumeric: "tabular-nums slashed-zero", fontFeatureSettings: '"zero" 1, "tnum" 1' };
