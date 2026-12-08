// Sentinel viz - mark geometry. Pure.

/** A column rooted on the baseline: square at the baseline, `r` px rounded at the data end. `dir` 1 rises, -1 hangs.
 * Every call returns a path with the SAME commands, so an animation from height 0 to full height interpolates. */
export function columnPath(x: number, baseY: number, w: number, h: number, r: number, dir: 1 | -1 = 1): string {
  const hh = Math.max(0, h);
  const rr = Math.max(0, Math.min(r, hh, w / 2));
  const tip = baseY - dir * hh; // the data end
  const inner = tip + dir * rr;
  const f = (v: number) => v.toFixed(2);
  return [
    `M${f(x)} ${f(baseY)}`,
    `L${f(x)} ${f(inner)}`,
    `Q${f(x)} ${f(tip)} ${f(x + rr)} ${f(tip)}`,
    `L${f(x + w - rr)} ${f(tip)}`,
    `Q${f(x + w)} ${f(tip)} ${f(x + w)} ${f(inner)}`,
    `L${f(x + w)} ${f(baseY)}`,
    "Z",
  ].join(" ");
}

// ---- Part-to-whole (donut) ----------------------------------------------------------------------------------------

export type Part = { id: string; label: string; value: number };

/** Largest first, parts that are zero or negative dropped, and everything past `max - 1` folded into one "Other" so the ring never has more than
 * `max` slices (more than five cannot be told apart by size or colour). A single remainder is kept as itself, not renamed "Other". */
export function composeParts(parts: Part[], max = 5): Part[] {
  const live = parts.filter((p) => Number.isFinite(p.value) && p.value > 0).sort((a, b) => b.value - a.value);
  if (live.length <= max) return live;
  const keep = live.slice(0, max - 1);
  const rest = live.slice(max - 1);
  return [...keep, { id: "other", label: "Other", value: rest.reduce((s, p) => s + p.value, 0) }];
}

export type Arc = { id: string; start: number; end: number; share: number };

/** Angles in radians, clockwise from 12 o'clock. Each slice is shortened by `gap` radians (split either side) so a hairline of surface shows
 * between slices; a slice too small to survive the gap keeps a minimum sliver rather than vanishing. */
export function donutArcs(values: { id: string; value: number }[], gap = 0.03): Arc[] {
  const total = values.reduce((s, v) => s + Math.max(0, v.value), 0);
  if (total <= 0) return [];
  const live = values.filter((v) => v.value > 0);
  const g = live.length > 1 ? gap : 0;
  let a = 0;
  return live.map((v) => {
    const share = v.value / total;
    const span = share * Math.PI * 2;
    // The slice sits centred in its own slot; a slice too small for the gap keeps a minimum sliver, centred, so it neither vanishes nor
    // runs backwards. The ring closes just short of a full turn so the last arc never meets the first.
    const len = Math.max(0.012, span - g);
    let start = a + (span - len) / 2;
    let end = start + len;
    if (end > Math.PI * 2 - 0.0001) { end = Math.PI * 2 - 0.0001; start = end - len; }
    if (start < 0) { start = 0; end = Math.min(len, Math.PI * 2 - 0.0001); }
    a += span;
    return { id: v.id, start, end, share };
  });
}

/** The centre line of an arc as an SVG path, so a stroke of the ring's thickness draws the slice and its length can be animated. */
export function arcPath(cx: number, cy: number, r: number, start: number, end: number): string {
  const pt = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
  const [x0, y0] = pt(start), [x1, y1] = pt(end);
  const large = end - start > Math.PI ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
