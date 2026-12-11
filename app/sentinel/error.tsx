"use client";

// Sentinel - what a page shows when it throws, instead of Next's blank default. The shell (sidebar, top bar)
// stays in place because this boundary sits inside app/sentinel/layout.tsx, so the reader can move on to
// another page without reloading. The technical message is kept out of view: a digest is enough for the logs.

import { useEffect } from "react";
import Link from "next/link";
import { SERIF, T } from "./lib/theme";

export default function SentinelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[sentinel] page error", error.digest ?? error.message);
  }, [error]);

  return (
    <div role="alert" data-testid="sentinel-error" style={{ maxWidth: 560, margin: "4rem auto", padding: "1.6rem 1.8rem", background: T.card, border: `1px solid ${T.rule}`, borderLeft: `3px solid ${T.oxblood}`, borderRadius: 3 }}>
      <p style={{ fontSize: "0.68rem", fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.inkSoft, margin: "0 0 0.4rem 0" }}>Something went wrong</p>
      <h1 style={{ fontFamily: SERIF, fontSize: "1.7rem", fontWeight: 600, color: T.accent, margin: "0 0 0.7rem 0" }}>This page could not be shown</h1>
      <p style={{ fontSize: "0.92rem", lineHeight: 1.6, color: T.ink, margin: "0 0 1.2rem 0" }}>
        Figures and findings you have already saved are safe: they live on the server, not in this page. Anything typed into a form here and not yet saved may be lost. Try again, or go back to your projects.
      </p>
      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
        <button type="button" onClick={reset} style={{ fontSize: "0.85rem", fontWeight: 600, color: T.background, background: T.accent, border: "none", borderRadius: 3, padding: "0.55rem 1rem", cursor: "pointer" }}>
          Try again
        </button>
        <Link href="/sentinel/projects" style={{ fontSize: "0.85rem", fontWeight: 600, color: T.accent, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0.5rem 1rem", textDecoration: "none" }}>
          All projects
        </Link>
      </div>
      {error.digest && <p style={{ fontSize: "0.72rem", color: T.inkSoft, margin: "1rem 0 0 0" }}>Reference: {error.digest}</p>}
    </div>
  );
}
