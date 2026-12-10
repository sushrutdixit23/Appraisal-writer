// Sentinel - an address under /sentinel that does not exist (a mistyped link, a deleted project's page).
// Rendered inside the shell, so the sidebar still offers every real page.

import Link from "next/link";
import { SERIF, T } from "./lib/theme";

export default function SentinelNotFound() {
  return (
    <div data-testid="sentinel-not-found" style={{ maxWidth: 560, margin: "4rem auto", padding: "1.6rem 1.8rem", background: T.card, border: `1px solid ${T.rule}`, borderLeft: `3px solid ${T.accent}`, borderRadius: 3 }}>
      <p style={{ fontSize: "0.68rem", fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.inkSoft, margin: "0 0 0.4rem 0" }}>Not found</p>
      <h1 style={{ fontFamily: SERIF, fontSize: "1.7rem", fontWeight: 600, color: T.accent, margin: "0 0 0.7rem 0" }}>There is no page at this address</h1>
      <p style={{ fontSize: "0.92rem", lineHeight: 1.6, color: T.ink, margin: "0 0 1.2rem 0" }}>
        The link may be mistyped, or the project it pointed to may have been removed.
      </p>
      <Link href="/sentinel/projects" style={{ fontSize: "0.85rem", fontWeight: 600, color: T.background, background: T.accent, borderRadius: 3, padding: "0.55rem 1rem", textDecoration: "none", display: "inline-block" }}>
        All projects
      </Link>
    </div>
  );
}
