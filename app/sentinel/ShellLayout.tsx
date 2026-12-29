"use client";

// Sentinel - the shell. A company is a project, and everything hangs off the project you are in:
//
//   top bar   Projects / <project switcher> / <page>            Ctrl+K            Display: As reported | Crore | Lakh | Million
//   sidebar   + New project, then THE PROJECT'S nav in the order an analyst works: Overview, Bring in data, Read, Decide, Export and Settings, then
//             the pages that look across the whole book (All projects first), folded away inside a project
//
// The choice of project is shared (see useSelectedWorkspace): the switcher, the palette, every page's own picker
// and every link move together. The side nav only offers a project's write pages (Add, Import, Edit) when the
// signed-in person owns it - reference companies are read-only.
//
// Scoped to /sentinel/* only. See docs/sentinel-ux.md for the reasoning.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";
import { signInHref } from "./lib/session";
import { SignInDialog, SignInMark } from "./lib/shell/SignInDialog";
import { CommandPalette } from "./lib/shell/CommandPalette";
import { DisplayUnitControl } from "./lib/shell/DisplayUnitControl";
import { bookNav, isActive, moreNav, projectNav, type NavItem } from "./lib/shell/nav";
import { NavIconGlyph } from "./lib/shell/navIcons";
import { countLabel, useNavCounts } from "./lib/shell/useNavCounts";
import { ProjectSwitcher } from "./lib/shell/ProjectSwitcher";
import { ShellProvider, useShell } from "./lib/shell/ShellData";
import { fontVariables } from "./fonts";
import { getSectorConfig } from "./lib/config";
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
  .sn-nav a:hover, .sn-more summary:hover { background: rgba(255,255,255,0.07); color: #FFFFFF; }
  .sn-nav a[aria-current="page"]:hover { background: rgba(255,255,255,0.13); }
  .sn-more summary::-webkit-details-marker { display: none; }
  .sn-more-caret { transition: transform 150ms ease; }
  .sn-more[open] .sn-more-caret { transform: rotate(90deg); }
  .sn-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  /* A thin scrollbar on the dark rail, shown only when a short window makes the middle scroll. */
  .sn-aside-scroll { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.18) transparent; }
  .sn-aside a:focus-visible, .sn-aside button:focus-visible, .sn-aside summary:focus-visible { outline-color: ${T.sidebarText}; }
  .sn-unit-btn:hover { background: ${T.accentSoft}; }
  .sn-switcher:hover, .sn-palette-btn:hover { background: ${T.accentSoft}; }
  .sn-skip { position: absolute; left: -9999px; top: 0; background: ${T.ink}; color: ${T.background}; padding: 0.6rem 1rem; z-index: 100; }
  .sn-skip:focus { left: 0; }
  .sn-aside { transition: width 200ms ease, padding 200ms ease; }
  @media print { .sn-aside, .sn-skip, [data-testid="demo-banner"] { display: none !important; } .sn-root { display: block !important; } button, input[type=file] { display: none !important; } }
  .sn-aside-inner { transition: opacity 150ms ease; }
  .sn-toggle:hover { background: ${T.accentSoft}; }
  @media (prefers-reduced-motion: reduce) { .sn-nav a, .sn-aside, .sn-aside-inner, .sn-more-caret { transition: none; } }
  /* Phone width. The pages are laid out with inline styles for a wide screen, so the narrow-screen rules below match on those styles: rows of
     controls wrap instead of running off the right edge, wide stat grids fold to two columns, and the page margins shrink. Tables keep
     their own sideways scroll. */
  @media (max-width: 640px) {
    #sentinel-main { padding: 1.25rem 1rem !important; }
    #sentinel-main div[style*="display: flex"] { flex-wrap: wrap; }
    #sentinel-main [style*="repeat(5, 1fr)"], #sentinel-main [style*="repeat(4, 1fr)"], #sentinel-main [style*="repeat(3, 1fr)"] { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    #sentinel-main [style*="repeat(5, 1fr)"] > :last-child:nth-child(odd), #sentinel-main [style*="repeat(3, 1fr)"] > :last-child:nth-child(odd) { grid-column: span 2; }
    #sentinel-main button, #sentinel-main select { max-width: 100%; }
    /* The top bar on a phone: the page name is already the page's heading, the switcher keeps to the width left, and Ctrl K means nothing on glass. */
    .sn-crumb-page, .sn-crumb-page-sep, .sn-palette-btn kbd, .sn-palette-more { display: none; }
    .sn-switcher { max-width: 52vw !important; }
    .sn-palette-btn { white-space: nowrap; }
  }
`;

const SIDEBAR_KEY = "sentinel-sidebar-collapsed";

/** The sector's own name, or the code itself for a sector this build does not know (an old row), rather than failing the whole shell. */
function sectorName(sector: string): string {
  try {
    return getSectorConfig(sector).display_name;
  } catch {
    return sector;
  }
}

export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    // reducedMotion "user": animations that move things are skipped for anyone whose system asks for less motion.
    <MotionConfig reducedMotion="user">
      <Chooser>{children}</Chooser>
    </MotionConfig>
  );
}

// The public page, once GitHub Pages is on (see .github/workflows/pages.yml).
const PUBLIC_PAGE = "https://sushrutdixit23.github.io/Appraisal-writer/";

function Chooser({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  // Signing in has its own plain page with Sentinel's own top bar, so a signed-out analyst never sees Zyntask.
  if (pathname.startsWith("/sentinel/sign-in") || pathname.startsWith("/sentinel/auth")) return <SignedOutShell>{children}</SignedOutShell>;
  return (
    <ShellProvider>
      <Shell>{children}</Shell>
    </ShellProvider>
  );
}

function SignedOutShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const navLink: React.CSSProperties = { color: T.ink, textDecoration: "none", fontWeight: 500, fontSize: "0.9375rem", padding: "0.5rem 0" };
  return (
    <div className={`sn-root ${fontVariables}`} style={{ minHeight: "100vh", background: T.card, fontFamily: SANS, color: T.ink }}>
      <style>{GLOBAL_CSS}</style>
      <a href="#sentinel-main" className="sn-skip">Skip to content</a>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem", padding: "1.25rem max(1.5rem, calc((100vw - 1080px) / 2))", borderBottom: `1px solid ${T.rule}` }}>
        <Link href="/sentinel/sign-in" style={{ display: "inline-flex", alignItems: "center", gap: 10, color: T.ink, textDecoration: "none", fontFamily: SERIF, fontWeight: 600, fontSize: "1.5rem" }}><SignInMark size={28} />Sentinel</Link>
        <nav aria-label="Sentinel" style={{ display: "flex", alignItems: "center", gap: "1.75rem" }}>
          <a href={PUBLIC_PAGE} style={navLink}>What it does</a>
          <a href={`${PUBLIC_PAGE}#test`} style={navLink}>Back-test</a>
          <button type="button" onClick={() => setOpen(true)} data-testid="sign-in-open" style={{ fontFamily: "inherit", fontSize: "0.9375rem", fontWeight: 600, height: 40, padding: "0 1rem", border: `1px solid ${T.ink}`, borderRadius: 8, background: T.card, color: T.ink, cursor: "pointer" }}>Sign in</button>
        </nav>
      </header>
      <main id="sentinel-main" tabIndex={-1} style={{ padding: "2rem 1.5rem 4rem" }}>{children}</main>
      <SignInDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // If the session ends while a page is open (it expired, or another tab signed out), ask to sign in again in place,
  // so the page and anything typed on it stay put. Signing out on purpose goes to the sign-in page instead.
  const [expired, setExpired] = useState(false);
  const [email, setEmail] = useState("");
  const leaving = useRef(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? ""));
    const sub = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user?.email) setEmail(session.user.email);
      if (event === "SIGNED_OUT" && !leaving.current) setExpired(true);
      if (event === "SIGNED_IN") setExpired(false);
    });
    return () => sub.data.subscription.unsubscribe();
  }, []);
  const signOut = async () => {
    leaving.current = true;
    await supabase.auth.signOut();
    router.replace("/sentinel/sign-in");
  };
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
  const nav = project ? projectNav(project.id, canWrite, { sector: project.sector }) : [];

  const pageLabel = portfolio
    ? PORTFOLIO_LABELS[pathname]
    : nav.flatMap((g) => g.items).find((i) => isActive(pathname, i.href, i.exact))?.label ?? "";

  const counts = useNavCounts(project ? project.id : null, pathname ?? "");

  // Sized so the whole nav fits a 1366 x 768 laptop's browser window (about 700 px tall) with nothing hidden. On a shorter window only the middle
  // scrolls: the logo, + New project and your account stay put, so Sign out is never below the fold.
  const linkStyle = (active: boolean): React.CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    textDecoration: "none",
    fontSize: "0.84rem",
    lineHeight: 1.3,
    fontWeight: active ? 600 : 400,
    color: active ? "#FFFFFF" : T.sidebarText,
    padding: "0.27rem 0.6rem",
    borderRadius: 6,
    background: active ? "rgba(255,255,255,0.13)" : "transparent",
    // Where you are: a light bar on the left edge as well as the brighter fill, so it does not rest on one faint tint.
    boxShadow: active ? `inset 3px 0 0 ${T.sidebarText}` : "none",
  });
  const groupLabel: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.66rem", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: T.sidebarTextMuted, margin: "0.6rem 0 0.15rem 0.6rem",
  };
  // A short pencil-red tick before each stage: the identity's own marker (decoration only, the word carries the meaning).
  const stage = (text: string) => (
    <p style={groupLabel}><span aria-hidden="true" style={{ width: 8, height: 2, background: T.markOnDark, borderRadius: 1, flexShrink: 0 }} />{text}</p>
  );
  const navLink = (item: NavItem, active: boolean, count?: number | null) => {
    const extra = item.label === "Investigations" ? countLabel(count) : null;
    return (
      <Link key={item.label} href={item.href} title={extra ? `${item.hint ?? item.label} - ${extra}` : item.hint} style={linkStyle(active)} aria-current={active ? "page" : undefined}>
        <NavIconGlyph name={item.icon} />
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</span>
        {extra && (
          <span data-testid="nav-count" style={{ fontSize: "0.7rem", fontWeight: 600, lineHeight: 1, padding: "0.18rem 0.42rem", borderRadius: 999, background: "rgba(255,255,255,0.16)", color: "#FFFFFF" }}>
            <span aria-hidden="true">{count}</span>
            <span className="sn-sr">, {extra}</span>
          </span>
        )}
      </Link>
    );
  };
  const book = bookNav();
  const more = moreNav();
  const moreActive = more.items.some((i) => pathname === i.href);
  const bookActive = moreActive || book.items.some((i) => pathname === i.href) || pathname === "/sentinel/projects" || pathname === "/sentinel/home";
  const projectsItem: NavItem = { href: "/sentinel/projects", label: "All projects", icon: "projects", hint: "Every company you cover, and the reference set" };

  return (
    <div className={`sn-root ${fontVariables}`} style={{ display: "flex", minHeight: "100vh", background: T.background, fontFamily: SANS, color: T.ink }}>
      <style>{GLOBAL_CSS}</style>
      <a href="#sentinel-main" className="sn-skip">Skip to content</a>
      {/* Set NEXT_PUBLIC_SENTINEL_DEMO=1 when recording or screenshotting fictional data, so every frame says what it is. It sits in the bottom
          right corner, clear of the tables, which run edge to edge across the middle of most pages. */}
      {process.env.NEXT_PUBLIC_SENTINEL_DEMO === "1" && collapsed && (
        <div role="note" data-testid="demo-banner" style={{ position: "fixed", right: 14, bottom: 14, width: "max-content", maxWidth: "min(320px, calc(100vw - 28px))", boxSizing: "border-box", textAlign: "left", lineHeight: 1.4, zIndex: 90, background: T.ink, color: T.background, fontSize: "0.75rem", padding: "0.4rem 0.75rem", borderRadius: 3, opacity: 0.92, pointerEvents: "none" }}>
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
          position: "sticky", top: 0, alignSelf: "flex-start", height: "100vh", overflow: "hidden",
          width: collapsed ? 0 : 232, flexShrink: 0, boxSizing: "border-box", background: T.sidebar,
          // No border at all when closed: a border-box cannot be narrower than its own border, which left a 1px sliver.
          borderRight: "none",
          padding: collapsed ? "0.85rem 0 0.7rem" : "0.85rem 0.9rem 0.7rem", display: "flex", flexDirection: "column",
        }}
      >
        <div className="sn-aside-inner" style={{ width: 205, display: "flex", flexDirection: "column", flex: 1, minHeight: 0, opacity: collapsed ? 0 : 1 }}>
        {/* The name and + New project share one row, so the project's own pages get the height. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, paddingBottom: "0.55rem", borderBottom: `1px solid ${T.sidebarRule}`, marginBottom: "0.45rem", flexShrink: 0 }}>
          <Link href="/sentinel/projects" style={{ textDecoration: "none" }}>
            <p style={{ display: "flex", alignItems: "center", gap: 9, fontFamily: SERIF, fontWeight: 600, fontSize: "1.25rem", color: T.sidebarText, margin: 0, letterSpacing: "-0.01em" }}><svg aria-hidden="true" viewBox="0 0 32 32" width="22" height="22" style={{ flexShrink: 0 }}><path d="M12 7H8v18h4" fill="none" stroke={T.markOnDark} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M15.5 12.5h9M15.5 19.5h6" stroke={T.sidebarText} strokeWidth="3" strokeLinecap="round" /></svg>Sentinel</p>
          </Link>
          <Link
            href="/sentinel/new-project"
            aria-label="New project"
            title="New project: a company to cover"
            style={{ flexShrink: 0, textDecoration: "none", fontSize: "0.78rem", fontWeight: 600, color: "#FFFFFF", background: T.positive, padding: "0.32rem 0.65rem", borderRadius: 6, whiteSpace: "nowrap" }}
          >
            + New
          </Link>
        </div>

        <div className="sn-aside-scroll" data-testid="nav-scroll" style={{ flex: 1, minHeight: 0, overflowY: collapsed ? "hidden" : "auto", overflowX: "hidden", margin: "0 -0.4rem", padding: "0 0.4rem" }}>
        {project && (
          <>
            <div style={{ margin: "0.2rem 0 0.1rem 0", padding: "0.5rem 0.7rem", background: "rgba(255,255,255,0.05)", border: `1px solid ${T.sidebarRule}`, borderRadius: 8 }} data-testid="project-block">
              <p style={{ fontFamily: SERIF, fontSize: "1rem", fontWeight: 500, color: T.sidebarText, margin: "0 0 0.15rem 0", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={project.company_name}>{project.company_name}</p>
              <p style={{ fontSize: "0.7rem", color: T.sidebarTextMuted, margin: 0, lineHeight: 1.45 }}>
                {project.industry || sectorName(project.sector)} - {unitLabel(project.currency_unit)} - {project.comparison_basis}
                <br />
                {canWrite ? "Your project" : "Reference company, read-only"}
              </p>
            </div>
            <nav aria-label={`${project.company_name} pages`} className="sn-nav">
              {nav.map((group, gi) => (
                <div key={gi}>
                  {group.label ? stage(group.label) : gi > 0 ? <div style={{ height: "0.45rem" }} /> : null}
                  {group.items.map((item) => navLink(item, isActive(pathname, item.href, item.exact), item.label === "Investigations" ? counts.investigations : null))}
                </div>
              ))}
            </nav>
          </>
        )}

        {!project && !loading && workspaces.length === 0 && (
          <p style={{ fontSize: "0.78rem", color: T.sidebarTextMuted, margin: "1rem 0.6rem", lineHeight: 1.5 }}>No projects yet. Create one to start.</p>
        )}

        <nav aria-label="Portfolio" className="sn-nav" style={{ marginTop: "0.2rem" }}>
          {/* Inside a project the book-wide pages fold away, so the project's own pages fit a laptop screen; on a book-wide page, or with no project, they stay open. */}
          <details className="sn-more sn-book" open={!project || bookActive || undefined}>
            <summary style={{ ...groupLabel, cursor: "pointer", listStyle: "none" }}>
              <span aria-hidden="true" style={{ width: 8, height: 2, background: T.markOnDark, borderRadius: 1, flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{book.label}</span>
              <svg className="sn-more-caret" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginRight: "0.6rem" }}><path d="M3 2l3 3-3 3" /></svg>
            </summary>
            {navLink(projectsItem, pathname === "/sentinel/projects" || pathname === "/sentinel/home")}
            {book.items.map((item) => navLink(item, pathname === item.href))}
            <details className="sn-more" open={moreActive || undefined}>
              <summary style={{ ...linkStyle(false), cursor: "pointer", listStyle: "none", color: T.sidebarTextMuted }}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0, opacity: 0.85 }}><circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" /></svg>
                <span style={{ flex: 1 }}>{more.label}</span>
                <svg className="sn-more-caret" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 2l3 3-3 3" /></svg>
              </summary>
              {more.items.map((item) => navLink(item, pathname === item.href))}
            </details>
          </details>
        </nav>
        </div>

        {/* With the rail open the demo's label sits here, above the account, so it never covers a chart or a table; with the rail closed it floats at the
            bottom right as before. */}
        {process.env.NEXT_PUBLIC_SENTINEL_DEMO === "1" && !collapsed && (
          <p role="note" data-testid="demo-banner" style={{ flexShrink: 0, margin: "0.35rem 0 0", padding: "0.4rem 0.55rem", borderRadius: 3, background: "rgba(255,255,255,0.07)", color: T.sidebarTextMuted, fontSize: "0.68rem", lineHeight: 1.4 }}>
            {process.env.NEXT_PUBLIC_SENTINEL_DEMO_LABEL || "Illustrative demo data: a fictional company, not a real filing"}
          </p>
        )}
        <div data-testid="account" style={{ flexShrink: 0, marginTop: "0.35rem", paddingTop: "0.45rem", borderTop: `1px solid ${T.sidebarRule}` }}>
          {email ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }} title="AI-drafted, human-approved. Nothing is final without sign-off.">
              <span aria-hidden="true" style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.12)", color: T.sidebarText, fontSize: "0.7rem", fontWeight: 600 }}>{email.charAt(0).toUpperCase()}</span>
              <p style={{ flex: 1, minWidth: 0, margin: 0, fontSize: "0.74rem", color: T.sidebarTextMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={email}>{email}</p>
              <button type="button" onClick={signOut} style={{ flexShrink: 0, padding: "0.2rem 0", border: 0, background: "none", color: T.sidebarText, fontFamily: "inherit", fontSize: "0.78rem", fontWeight: 600, cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 3 }}>Sign out</button>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: "0.66rem", lineHeight: 1.4, color: T.sidebarTextMuted }}>AI-drafted, human-approved. Nothing is final without sign-off.</p>
          )}
        </div>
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
                <span aria-hidden="true" className="sn-crumb-page-sep" style={{ color: T.rule }}>/</span>
                <span aria-current="page" className="sn-crumb-page" style={{ color: T.ink, fontWeight: 600, whiteSpace: "nowrap" }}>{pageLabel}</span>
              </>
            )}
          </nav>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
            <button
              type="button"
              className="sn-palette-btn"
              aria-label="Search or run a command"
              onClick={() => setPaletteOpen(true)}
              aria-keyshortcuts="Control+K Meta+K"
              style={{ fontFamily: "inherit", fontSize: "0.78rem", color: T.inkSoft, background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0.32rem 0.7rem", cursor: "pointer" }}
            >
              Search <span className="sn-palette-more">or run a command</span> <kbd style={{ fontFamily: "inherit", border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0 0.3rem", marginLeft: 6 }}>Ctrl K</kbd>
            </button>
            <DisplayUnitControl />
          </div>
        </header>

        <main id="sentinel-main" tabIndex={-1} style={{ flex: 1, display: "flex", justifyContent: "center", padding: "2rem 2.8rem" }}>
          <div style={{ width: "100%", maxWidth: 1080 }}>{children}</div>
        </main>
      </div>

      <CommandPalette currentId={project ? project.id : null} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <SignInDialog open={expired} onClose={() => { setExpired(false); router.push(signInHref()); }} next={pathname ?? undefined} />
    </div>
  );
}
