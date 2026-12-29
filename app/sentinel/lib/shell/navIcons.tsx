// Sentinel shell - one small line drawing per side-nav item, drawn on a 16 px grid with a 1.5 px stroke in the text colour, so the eye can find a
// page by shape before reading its name. Decoration only: the label next to it carries the meaning, so each icon is hidden from screen readers.

import type { NavIcon } from "./nav";

const PATHS: Record<NavIcon, string> = {
  overview: "M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z",
  import: "M8 2v7.5M5 6.5l3 3 3-3M2.5 10.5v3h11v-3",
  edit: "M10.5 2.5l3 3-7.5 7.5h-3v-3zM9 4l3 3",
  statements: "M3 2.5h10v11h-10zM5.5 5.5h5M5.5 8h5M5.5 10.5h3",
  credit: "M2 6l6-3.5 6 3.5M3.5 6.5v5.5M6.5 6.5v5.5M9.5 6.5v5.5M12.5 6.5v5.5M2 13.5h12",
  kpi: "M2.5 12a5.5 5.5 0 0 1 11 0M8 12l2.5-4M2.5 13.5h11",
  retail: "M3 5.5h10l-1 8h-8zM5.5 5.5v-1a2.5 2.5 0 0 1 5 0v1",
  peers: "M3 13.5v-5M6.3 13.5v-9M9.7 13.5v-7M13 13.5v-11",
  investigations: "M7 2.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9zM10.3 10.3l3.2 3.2",
  covenants: "M8 2l5 2v4c0 3-2.2 5-5 6c-2.8-1-5-3-5-6v-4zM5.8 8l1.6 1.6 3-3",
  reviews: "M8 2.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11zM5.5 8l1.8 1.8 3.2-3.3",
  export: "M8 10V2.5M5 5.5l3-3 3 3M2.5 10.5v3h11v-3",
  settings: "M8 5.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4",
  projects: "M2 4.5h4l1.5 1.5h6.5v7.5h-12z",
  digest: "M2.5 3h11v10h-11zM2.5 9.5h3.5l1 1.5h2l1-1.5h3.5",
  alerts: "M4 11.5v-4a4 4 0 0 1 8 0v4l1.5 1.5h-11zM6.8 14.5h2.4",
  portfolio: "M8 2.5a5.5 5.5 0 1 0 5.5 5.5h-5.5zM10 1.8a5.5 5.5 0 0 1 4.2 4.2h-4.2z",
  calendar: "M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3",
  executive: "M2.5 13.5h11M4 11l3-3.5 2.5 2 3.5-4.5",
  results: "M4 2h5.5l2.5 2.5v9.5h-8zM9.5 2v2.5h2.5M6 8.5h4M6 11h4",
  calibration: "M8 2.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11zM8 5.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5z",
  warninglist: "M2.5 3.5l1 1 1.5-1.5M2.5 8l1 1 1.5-1.5M3 12.5h1.5M7 4h6.5M7 8.5h6.5M7 12.5h4.5",
};

export function NavIconGlyph({ name }: { name: NavIcon | undefined }) {
  if (!name) return <span aria-hidden="true" style={{ width: 16, flexShrink: 0 }} />;
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.85 }}>
      <path d={PATHS[name]} />
    </svg>
  );
}
