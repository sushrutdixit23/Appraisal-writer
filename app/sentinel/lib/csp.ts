// Sentinel - the Content-Security-Policy for its pages (OWASP ASVS 4.0.3, 14.4.3). middleware.ts makes a fresh nonce for every page request
// and sends this policy on the request, where Next.js reads the nonce and puts it on the scripts it writes into the page, and on the response,
// where the browser enforces it. The root layout is force-dynamic, so every page is rendered per request and gets its nonce.
//
// Scripts: only ones carrying this request's nonce, and what they load ('strict-dynamic'). An injected <script> or inline handler does not run.
// Styles: 'unsafe-inline' stays. The pages set style={...} on about 1,600 elements, and a nonce cannot cover style attributes. The cost is small:
// CSS can restyle a page but cannot run code or read the session.
// Google Fonts: app/globals.css (shared with the rest of the app) @imports a stylesheet from fonts.googleapis.com, which loads its
// files from fonts.gstatic.com, on every page. Sentinel's own typefaces are self-hosted (fonts.ts) and do not need it, but blocking
// it fills the console and the public link pages use those fonts, so both hosts are allowed for styles and fonts only.
// Connections: this origin and the Supabase project only. Nothing else is fetched from the browser; the model is called by the server.
//
// Edge-safe: no Node imports, because middleware runs on the edge runtime.

/** The pages the policy covers: Sentinel itself and the two public link pages (a CA's upload, a reviewer's view). */
export const CSP_PATHS = ["/sentinel", "/submit", "/sentinel-review"] as const;

export function coversPath(pathname: string): boolean {
  return CSP_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** The Supabase project's https and wss origins, or nothing when the address is missing or not a URL. */
function supabaseOrigins(url: string | undefined): string[] {
  if (!url) return [];
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return [];
    return [u.origin, `${u.protocol === "https:" ? "wss:" : "ws:"}//${u.host}`];
  } catch {
    return [];
  }
}

export function buildCsp(nonce: string, opts: { dev?: boolean; supabaseUrl?: string } = {}): string {
  // next dev evaluates modules with eval for fast refresh; a production build does not.
  const script = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(opts.dev ? ["'unsafe-eval'"] : [])];
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", script],
    ["style-src", ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"]],
    ["img-src", ["'self'", "data:", "blob:"]],
    ["font-src", ["'self'", "data:", "https://fonts.gstatic.com"]],
    ["connect-src", ["'self'", ...supabaseOrigins(opts.supabaseUrl), ...(opts.dev ? ["ws:"] : [])]],
    // The PDF viewer's worker is /pdf.worker.min.mjs; pdf.js may also start one from a blob.
    ["worker-src", ["'self'", "blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  const parts = directives.map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!opts.dev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** A nonce from 16 random bytes, base64. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
