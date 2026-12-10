"use client";

// Sentinel viz - a part-to-whole ring. Used only where the parts add up to a real whole and there are five or fewer of them (where the assets
// sit, how they are funded). Made readable by what surrounds it: slices run largest first from 12 o'clock, each is named with its value and share
// in a list beside the ring (nothing depends on telling two blues apart), the whole is written in the centre, hovering or focusing a row lifts
// its slice, and the Table view carries every number. Anything that is not a part of one whole stays a bar.

import { useId, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { T } from "../theme";
import { ChartShell } from "./ChartShell";
import { formatPercent } from "./format";
import { arcPath, composeParts, donutArcs, type Part } from "./geometry";
import { MOTION, VIZ } from "./tokens";

const SIZE = 196;
const THICK = 26;

export function DonutChart({ parts, format, ariaLabel, centreLabel, centreValue, unitHeader = "", caption }: { parts: Part[]; format: (v: number) => string; ariaLabel: string; centreLabel: string; centreValue: string; unitHeader?: string; caption?: string | null }) {
  const reduce = useReducedMotion();
  const uid = useId();
  const [hover, setHover] = useState<string | null>(null);
  const shown = composeParts(parts);
  const total = shown.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <p style={{ fontSize: "0.85rem", color: T.inkSoft }}>No data for this selection.</p>;
  const shownDisplay = (p: Part) => format(p.value);
  const colour = (i: number, p: Part) => (p.id === "other" || p.id === "rest" ? VIZ.other : VIZ.ramp[Math.min(i, VIZ.ramp.length - 1)]);
  const arcs = donutArcs(shown.map((p) => ({ id: p.id, value: p.value })));
  const r = (SIZE - THICK) / 2 - 2;
  const c = SIZE / 2;
  const summary = shown.map((p) => `${p.label} ${formatPercent(p.value / total, 0)}`).join(", ");

  return (
    <ChartShell
      ariaLabel={ariaLabel}
      caption={caption}
      table={{ head: [unitHeader ? `Part (${unitHeader})` : "Part", "Amount", "Share"], rows: shown.map((p) => [p.label, shownDisplay(p), formatPercent(p.value / total)]), caption: ariaLabel }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: "1.2rem 2rem", alignItems: "center" }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`${ariaLabel}: ${summary}`} style={{ flex: "0 0 auto" }}>
          <circle cx={c} cy={c} r={r} fill="none" stroke={VIZ.grid} strokeWidth={THICK} opacity={0.5} />
          {arcs.map((a, i) => {
            const p = shown.find((x) => x.id === a.id)!;
            const active = hover === a.id;
            return (
              <motion.path
                key={`${uid}-${a.id}`}
                d={arcPath(c, c, r, a.start, a.end)}
                fill="none"
                stroke={colour(i, p)}
                strokeWidth={active ? THICK + 5 : THICK}
                strokeLinecap="butt"
                initial={reduce ? false : { pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: hover && !active ? 0.45 : 1 }}
                transition={{ pathLength: { duration: MOTION.draw, ease: MOTION.ease, delay: reduce ? 0 : i * 0.09 }, opacity: { duration: MOTION.fast } }}
                onPointerEnter={() => setHover(a.id)}
                onPointerLeave={() => setHover(null)}
              >
                <title>{`${p.label}: ${shownDisplay(p)} (${formatPercent(a.share, 1)})`}</title>
              </motion.path>
            );
          })}
          <text x={c} y={c - 4} textAnchor="middle" style={{ fontSize: 11, fill: VIZ.textSoft, letterSpacing: "0.04em", textTransform: "uppercase" }}>{centreLabel}</text>
          <text x={c} y={c + 18} textAnchor="middle" style={{ fontSize: 20, fontWeight: 600, fill: VIZ.ink, fontVariantNumeric: "tabular-nums" }}>{centreValue}</text>
        </svg>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, flex: "1 1 220px", minWidth: 200 }}>
          {shown.map((p, i) => (
            <li
              key={p.id}
              tabIndex={0}
              onPointerEnter={() => setHover(p.id)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(p.id)}
              onBlur={() => setHover(null)}
              style={{ display: "grid", gridTemplateColumns: "14px 1fr auto auto", alignItems: "baseline", gap: "0 0.7rem", padding: "0.42rem 0.3rem", borderBottom: `1px solid ${VIZ.grid}`, fontSize: "0.84rem", background: hover === p.id ? VIZ.wash : "transparent", outline: "none" }}
            >
              <span aria-hidden="true" style={{ width: 11, height: 11, background: colour(i, p), borderRadius: 2, alignSelf: "center" }} />
              <span style={{ color: T.ink, fontWeight: hover === p.id ? 600 : 400 }}>{p.label}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", color: VIZ.textSoft }}>{shownDisplay(p)}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", color: T.ink, fontWeight: 600, minWidth: "3.2em", textAlign: "right" }}>{formatPercent(p.value / total, 0)}</span>
            </li>
          ))}
        </ul>
      </div>
    </ChartShell>
  );
}
