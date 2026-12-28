// Sentinel's own sign-in. Every Sentinel page that finds no session sends the visitor here, not to Zyntask's /login,
// and the emailed link or Google comes back to /sentinel/auth, which returns them to the page they were on.

/** The sign-in page, remembering where to come back to. Call it in the browser. */
export function signInHref(next?: string): string {
  const here = next ?? (typeof window === "undefined" ? "/sentinel/projects" : window.location.pathname + window.location.search);
  const safe = safeNext(here);
  return safe === "/sentinel/projects" ? "/sentinel/sign-in" : `/sentinel/sign-in?next=${encodeURIComponent(safe)}`;
}

/** Only Sentinel paths on this site: never another host, never the sign-in pages themselves. */
export function safeNext(next: string | null | undefined): string {
  if (!next || typeof next !== "string") return "/sentinel/projects";
  if (!/^\/sentinel(?:[/?#]|$)/.test(next) || next.includes("://") || next.includes("\\")) return "/sentinel/projects";
  if (next.startsWith("/sentinel/sign-in") || next.startsWith("/sentinel/auth")) return "/sentinel/projects";
  return next;
}

/** Where Supabase sends the emailed link or the Google sign-in back to. */
export function authReturnUrl(next: string): string {
  return `${window.location.origin}/sentinel/auth?next=${encodeURIComponent(safeNext(next))}`;
}
