"use client";

// Sentinel - the shell. A company is a project, and everything hangs off the project you are in:
//
//   top bar   Projects / <project switcher> / <page>            Ctrl+K            Display: As reported | Crore | Lakh | Million
//   sidebar   + New project and All projects (pick a company), then THE PROJECT'S nav in the order an analyst works: Overview, Bring in data, Read, Decide,
//             Export and share, Settings, then the pages that look across the whole book
//
// The choice of project is shared (see useSelectedWorkspace): the switcher, the palette, every page's own picker
// and every link move together. The side nav only offers a project's write pages (Add, Import, Edit) when the
// signed-in person owns it - reference companies are read-only.
//
// Scoped to /sentinel/* only. See docs/sentinel-ux.md for the reasoning.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import { usePathname } from "next/navigation";
import { CommandPalette } from "./lib/shell/CommandPalette";
import { DisplayUnitControl } from "./lib/shell/DisplayUnitControl";
import { bookNav, isActive, projectNav } from "./lib/shell/nav";
import { ProjectSwitcher } from "./lib/shell/ProjectSwitcher";
import { ShellProvider, useShell } from "./lib/shell/ShellData";
import { fontVariables } from "./fonts";
import { SANS, SERIF, T } from "./lib/theme";
import { unitLabel } from "./lib/units";
import { setSelectedWorkspace, useSelectedWorkspace } from "./lib/useSelectedWorkspace";

const PORTFOLIO_PATHS = ["/sentinel/projects", "/sentinel/new-project", "/sentinel/executive", "/sentinel/home", "/sentinel/portfolio", "/sentinel/digest", "/sentinel/calendar", "/sentinel/calibration"];
const UUID_IN_PATH = /^\/sentinel\/projects\/([0-9a-f-]{36})(?:\/|$)/i;

const PORTFOLIO_LABELS: Record<string, string> = {
  "/sentinel/projects": "All projects",
  "/sentinel/home": "All projects",
  "/sentinel/new-project": "New project",
  "/sentinel/executive": "Executive dashboard",
  "/sentinel/portfolio": "Portfolio",
  "/sentinel/digest": "Coverage digest",
  "/sentinel/calendar": "Results calendar",
  "/sentinel/calibration": "Confidence calibration",
};

const GLOBAL_CSS = `
  /* Links inside running text are underlined so they do not rely on colour alone (WCAG 1.4.1). */
  #sentinel-main p a, #sentinel-main li a { text-decoration: underline; text-underline-offset: 2px; }
  /* Fonts are self-hosted by next/font - see ./fonts.ts for why the old @import here never loaded. */
  /* Lining, tabular numerals everywhere keep ledger columns aligned. */
  .sn-root { font-variant-numeric: lining-nums tabular-nums; }
  .sn-root a:focus-visible, .sn-root button:focus-visible, .sn-root select:focus-visible, .sn-root input:focus-visible, .sn-root textarea:focus-visible, .sn-root summary:focus-visible, .sn-root [tabindex]:focus-visible { outline: 2px solid ${T.link}; outline-offset: 2px; }
  /* Quoted findings hang their opening quote mark outside the text edge, so every line starts on one edge. */
  .sn-quote { text-indent: -0.45em; hanging-punctuation: first; }
  /* Margin: every page heading carries a pencil-red underline, drawn once from the left. */
  #sentinel-main h1 { letter-spacing: -0.015em; }
  #sentinel-main h1::after { content: ""; display: block; width: 56px; height: 3px; margin-top: 12px; border-radius: 2px; background: ${T.mark}; transform-origin: left; animation: sn-mark 600ms cubic-bezier(0.22, 1, 0.36, 1) both; }
  @keyframes sn-mark { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @media (prefers-reduced-motion: reduce) { #sentinel-main h1::after { animation: none; } }
  .sn-nav a { transition: background 120ms ease, color 120ms ease; }
  .sn-nav a:hover { background: rgba(255,255,255,0.06); color: ${T.sidebarText}; }
  .sn-aside a:focus-visible, .sn-aside button:focus-visible { outline-color: ${T.sidebarText}; }
  .sn-unit-btn:hover { background: ${T.accentSoft}; }
  .sn-switcher:hover, .sn-palette-btn:hover { background: ${T.accentSoft}; }
  .sn-skip { position: absolute; left: -9999px; top: 0; background: ${T.ink}; color: ${T.background}; padding: 0.6rem 1rem; z-index: 100; }
  .sn-skip:focus { left: 0; }
  .sn-aside { transition: width 200ms ease, padding 200ms ease; }
  @media print { .sn-aside, .sn-skip, [data-testid="demo-banner"] { display: none !important; } .sn-root { display: block !important; } button, input[type=file] { display: none !important; } }
  .sn-aside-inner { transition: opacity 150ms ease; }
  .sn-toggle:hover { background: ${T.accentSoft}; }
  @media (prefers-reduced-motion: reduce) { .sn-nav a, .sn-aside, .sn-aside-inner { transition: none; } }
  /* Phone width. The pages are laid out with inline styles for a wide screen, so the narrow-screen rules below match on those styles: rows of
     controls wrap instead of running off the right edge, wide stat grids fold to two columns, and the page margins shrink. Tables keep
     their own sideways scroll. */
  @media (max-width: 640px) {
    #sentinel-main { padding: 1.25rem 1rem !important; }
    #sentinel-main div[style*="display: flex"] { flex-wrap: wrap; }
    #sentinel-main [style*="repeat(5, 1fr)"], #sentinel-main [style*="repeat(4, 1fr)"], #sentinel-main [style*="repeat(3, 1fr)"] { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    #sentinel-main button, #sentinel-main select { max-width: 100%; }
  }
`;

const SIDEBAR_KEY = "sentinel-sidebar-collapsed";

export default function SentinelLayout({ children }: { children: React.ReactNode }) {
  return (
    // reducedMotion "user": animations that move things are skipped for anyone whose system asks for less motion.
    <MotionConfig reducedMotion="user">
      <ShellProvider>
        <Shell>{children}</Shell>
      </ShellProvider>
    </MotionConfig>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { workspaces, userId, loading } = useShell();
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Open by default. A remembered choice wins; with none, a narrow window starts closed so the page gets the room.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_KEY);
      setCollapsed(stored === null ? window.innerWidth < 900 : stored === "1");
    } catch {
      /* storage blocked: stay open */
    }
  }, []);
  const toggleSidebar = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? "0" : "1");
      } catch {
        /* the choice just is not remembered */
      }
      return !c;
    });

  const ids = useMemo(() => workspaces.map((w) => w.id), [workspaces]);
  const [selected] = useSelectedWorkspace(ids);

  // A page under /sentinel/projects/<id> names its project in the address; that wins.
  const routeId = UUID_IN_PATH.exec(pathname)?.[1] ?? null;
  useEffect(() => {
    if (routeId && ids.includes(routeId)) setSelectedWorkspace(routeId, { url: false });
  }, [routeId, ids]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCollapsed((c) => {
          try {
            localStorage.setItem(SIDEBAR_KEY, c ? "0" : "1");
          } catch {
            /* the choice just is not remembered */
          }
          return !c;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const portfolio = PORTFOLIO_PATHS.includes(pathname);
  const projectId = portfolio ? "" : routeId && ids.includes(routeId) ? routeId : selected;
  const project = workspaces.find((w) => w.id === projectId) ?? null;
  const canWrite = !!project && project.owner_id === userId;
  const nav = project ? projectNav(project.id, canWrite) : [];

  const pageLabel = portfolio
    ? PORTFOLIO_LABELS[pathname]
    : nav.flatMap((g) => g.items).find((i) => isActive(pathname, i.href, i.exact))?.label ?? "";

  const linkStyle = (active: boolean): React.CSSProperties => ({
    display: "block",
    textDecoration: "none",
    fontSize: "0.86rem",
    fontWeight: active ? 600 : 400,
    color: T.sidebarText,
    padding: "0.4rem 0.7rem",
    borderRadius: 6,
    background: active ? "rgba(255,255,255,0.10)" : "transparent",
  });
  const groupLabel: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.8125rem", fontWeight: 600, color: T.sidebarTextMuted, margin: "0.95rem 0 0.25rem 0.7rem",
  };
  // A short pencil-red tick before each stage: the identity's own marker (decoration only, the word carries the meaning).
  const stage = (text: string) => (
    <p style={groupLabel}><span aria-hidden="true" style={{ width: 8, height: 2, background: T.markOnDark, borderRadius: 1, flexShrink: 0 }} />{text}</p>
  );
  const book = bookNav();

  return (
    <div className={`sn-root ${fontVariables}`} style={{ display: "flex", minHeight: "100vh", background: T.background, fontFamily: SANS, color: T.ink }}>
      <style>{GLOBAL_CSS}</style>
      <a href="#sentinel-main" className="sn-skip">Skip to content</a>
      {/* Set NEXT_PUBLIC_SENTINEL_DEMO=1 when recording or screenshotting fictional data, so every frame says what it is. */}
      {process.env.NEXT_PUBLIC_SENTINEL_DEMO === "1" && (
        <div role="note" data-testid="demo-banner" style={{ position: "fixed", left: "50%", bottom: 14, transform: "translateX(-50%)", width: "max-content", maxWidth: "calc(100vw - 24px)", boxSizing: "border-box", textAlign: "center", zIndex: 90, background: T.ink, color: T.background, fontSize: "0.8125rem", padding: "0.4rem 0.9rem", borderRadius: 3, opacity: 0.92, pointerEvents: "none" }}>
          {process.env.NEXT_PUBLIC_SENTINEL_DEMO_LABEL || "Illustrative demo data: a fictional company, not a real filing"}
        </div>
      )}

      <aside
        id="sentinel-sidebar"
        className="sn-aside"
        aria-label="Sentinel navigation"
        aria-hidden={collapsed}
        inert={collapsed}
        style={{
          position: "sticky", top: 0, alignSelf: "flex-start", height: "100vh", overflowY: collapsed ? "hidden" : "auto", overflowX: "hidden",
          width: collapsed ? 0 : 232, flexShrink: 0, boxSizing: "border-box", background: T.sidebar,
          // No border at all when closed: a border-box cannot be narrower than its own border, which left a 1px sliver.
          borderRight: "none",
          padding: collapsed ? "1.4rem 0" : "1.4rem 1.1rem", display: "flex", flexDirection: "column",
        }}
      >
        <div className="sn-aside-inner" style={{ width: 195, display: "flex", flexDirection: "column", flex: 1, minHeight: 0, opacity: collapsed ? 0 : 1 }}>
        <div style={{ paddingBottom: "0.9rem", borderBottom: `1px solid ${T.sidebarRule}`, marginBottom: "0.9rem" }}>
          <Link href="/sentinel/projects" style={{ textDecoration: "none" }}>
            <p style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: SERIF, fontWeight: 600, fontSize: "1.5rem", color: T.sidebarText, margin: 0, letterSpacing: "-0.01em" }}><svg aria-hidden="true" viewBox="0 0 32 32" width="26" height="26" style={{ flexShrink: 0 }}><path d="M12 7H8v18h4" fill="none" stroke={T.markOnDark} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M15.5 12.5h9M15.5 19.5h6" stroke={T.sidebarText} strokeWidth="3" strokeLinecap="round" /></svg>Sentinel</p>
          </Link>
        </div>

        <Link
          href="/sentinel/new-project"
          style={{ display: "block", textAlign: "center", textDecoration: "none", fontSize: "0.82rem", fontWeight: 600, color: "#FFFFFF", background: T.positive, padding: "0.6rem 0.7rem", borderRadius: 8, marginBottom: "0.7rem" }}
        >
          + New project
        </Link>

        <nav aria-label="Projects" className="sn-nav">
          <Link href="/sentinel/projects" style={linkStyle(pathname === "/sentinel/projects" || pathname === "/sentinel/home")} aria-current={pathname === "/sentinel/projects" ? "page" : undefined}>
            All projects
          </Link>
        </nav>

        {project && (
          <>
            <div style={{ margin: "1.1rem 0 0.2rem 0", padding: "0.75rem 0.8rem 0.7rem", background: "rgba(255,255,255,0.05)", border: `1px solid ${T.sidebarRule}`, borderRadius: 8 }} data-testid="project-block">
              <p style={{ fontFamily: SERIF, fontSize: "1.02rem", fontWeight: 500, color: T.sidebarText, margin: "0 0 0.25rem 0", lineHeight: 1.25 }}>{project.company_name}</p>
              <p style={{ fontSize: "0.7rem", color: T.sidebarTextMuted, margin: 0, lineHeight: 1.5 }}>
                {canWrite ? "Your project" : "Reference company, read-only"}
                <br />
                {project.sector} - {unitLabel(project.currency_unit)} - {project.comparison_basis}
              </p>
            </div>
            <nav aria-label={`${project.company_name} pages`} className="sn-nav">
              {nav.map((group, gi) => (
                <div key={gi}>
                  {group.label && stage(group.label)}
                  {group.items.map((item) => {
                    const active = isActive(pathname, item.href, item.exact);
                    return (
                      <Link key={item.label} href={item.href} title={item.hint} style={linkStyle(active)} aria-current={active ? "page" : undefined}>
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </>
        )}

        {!project && !loading && workspaces.length === 0 && (
          <p style={{ fontSize: "0.78rem", color: T.sidebarTextMuted, margin: "1.2rem 0.7rem", lineHeight: 1.5 }}>No projects yet. Create one to start.</p>
        )}

        <nav aria-label="Portfolio" className="sn-nav" style={{ marginTop: "0.4rem" }}>
          {book.label && stage(book.label)}
          {book.items.map((item) => (
            <Link key={item.label} href={item.href} title={item.hint} style={linkStyle(pathname === item.href)} aria-current={pathname === item.href ? "page" : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>

        <p style={{ marginTop: "auto", paddingTop: "1.2rem", fontSize: "0.68rem", lineHeight: 1.5, color: T.sidebarTextMuted }}>
          AI-drafted, human-approved.
          <br />
          Nothing is final without sign-off.
        </p>
        </div>
      </aside>

      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header
          style={{ position: "sticky", top: 0, zIndex: 30, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", padding: "0.6rem 2.8rem", background: T.background, borderBottom: `1px solid ${T.rule}` }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.7rem", minWidth: 0 }}>
          <button
            type="button"
            className="sn-toggle"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
            aria-expanded={!collapsed}
            aria-controls="sentinel-sidebar"
            aria-keyshortcuts="Control+B Meta+B"
            title={collapsed ? "Show sidebar (Ctrl+B)" : "Hide sidebar (Ctrl+B)"}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, flexShrink: 0, background: "transparent", border: "none", borderRadius: 3, color: T.inkSoft, cursor: "pointer" }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <rect x="1.75" y="2.75" width="14.5" height="12.5" rx="2" stroke="currentColor" strokeWidth="1.4" />
              <line x1="6.75" y1="2.75" x2="6.75" y2="15.25" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
          <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: "0.55rem", fontSize: "0.85rem", minWidth: 0 }}>
            <Link href="/sentinel/projects" style={{ color: T.inkSoft, textDecoration: "none" }}>Projects</Link>
            {!portfolio && (
              <>
                <span aria-hidden="true" style={{ color: T.rule }}>/</span>
                <ProjectSwitcher currentId={projectId} />
              </>
            )}
            {pageLabel && (
              <>
                <span aria-hidden="true" style={{ color: T.rule }}>/</span>
                <span aria-current="page" style={{ color: T.ink, fontWeight: 600 }}>{pageLabel}</span>
              </>
            )}
          </nav>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
            <button
              type="button"
              className="sn-palette-btn"
              onClick={() => setPaletteOpen(true)}
              aria-keyshortcuts="Control+K Meta+K"
              style={{ fontFamily: "inherit", fontSize: "0.78rem", color: T.inkSoft, background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0.32rem 0.7rem", cursor: "pointer" }}
            >
              Search or run a command <kbd style={{ fontFamily: "inherit", border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0 0.3rem", marginLeft: 6 }}>Ctrl K</kbd>
            </button>
            <DisplayUnitControl />
          </div>
        </header>

        <main id="sentinel-main" tabIndex={-1} style={{ flex: 1, display: "flex", justifyContent: "center", padding: "2rem 2.8rem" }}>
          <div style={{ width: "100%", maxWidth: 1080 }}>{children}</div>
        </main>
      </div>

      <CommandPalette currentId={project ? project.id : null} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
