// The Content-Security-Policy on Sentinel's pages (app/sentinel/lib/csp.ts, middleware.ts): a fresh nonce per request, scripts only with that
// nonce, inline styles allowed, and nothing loaded or framed from elsewhere. Whether a real browser runs the pages under it is checked by the
// browser tests in CI.
import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { middleware, config } from "../../middleware";
import { buildCsp, coversPath, newNonce } from "../../app/sentinel/lib/csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d === name || d.startsWith(`${name} `)) ?? "";

test("the policy allows scripts only with the nonce, keeps inline styles, and blocks plugins, framing and other origins", () => {
  const csp = buildCsp("abc123", { supabaseUrl: "https://xyz.supabase.co" });
  assert.equal(directive(csp, "script-src"), "script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  assert.ok(!csp.includes("unsafe-eval"), "no eval in production");
  assert.equal(directive(csp, "style-src"), "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
  assert.equal(directive(csp, "font-src"), "font-src 'self' data: https://fonts.gstatic.com");
  assert.equal(directive(csp, "connect-src"), "connect-src 'self' https://xyz.supabase.co wss://xyz.supabase.co");
  assert.equal(directive(csp, "object-src"), "object-src 'none'");
  assert.equal(directive(csp, "frame-ancestors"), "frame-ancestors 'none'");
  assert.equal(directive(csp, "base-uri"), "base-uri 'self'");
  assert.equal(directive(csp, "form-action"), "form-action 'self'");
  assert.equal(directive(csp, "upgrade-insecure-requests"), "upgrade-insecure-requests");
});

test("in development the policy allows eval for fast refresh; a missing or odd Supabase address adds no origin", () => {
  const dev = buildCsp("n", { dev: true, supabaseUrl: "not a url" });
  assert.ok(directive(dev, "script-src").includes("'unsafe-eval'"));
  assert.equal(directive(dev, "connect-src"), "connect-src 'self' ws:");
  assert.equal(directive(buildCsp("n", {}), "connect-src"), "connect-src 'self'");
  assert.equal(directive(buildCsp("n", { supabaseUrl: "javascript:alert(1)" }), "connect-src"), "connect-src 'self'");
});

test("every nonce is new and is 16 random bytes in base64", () => {
  const seen = new Set(Array.from({ length: 200 }, () => newNonce()));
  assert.equal(seen.size, 200);
  for (const n of seen) assert.match(n, /^[A-Za-z0-9+/]{22}==$/);
});

test("the policy covers Sentinel and its two public link pages, and nothing else", () => {
  for (const p of ["/sentinel", "/sentinel/projects", "/submit/AbCdEfGhIjKlMnOpQrStUvWxYz012345", "/sentinel-review/x"]) assert.ok(coversPath(p), p);
  for (const p of ["/", "/dashboard", "/sentinelx", "/submitted", "/api/sentinel/requests"]) assert.ok(!coversPath(p), p);
  for (const m of ["/sentinel", "/sentinel/:path*", "/submit/:path*", "/sentinel-review/:path*"]) assert.ok(config.matcher.includes(m), m);
});

test("middleware sends the same nonce on the request (for Next.js) and the policy on the response (for the browser), fresh each time", () => {
  const run = (path: string) => middleware(new NextRequest(`https://example.com${path}`));
  const a = run("/sentinel/projects");
  const b = run("/sentinel/projects");
  const csp = a.headers.get("Content-Security-Policy") ?? "";
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  assert.ok(nonce, csp);
  assert.equal(a.headers.get("x-middleware-request-x-nonce"), nonce);
  assert.equal(a.headers.get("x-middleware-request-content-security-policy"), csp);
  assert.notEqual(b.headers.get("Content-Security-Policy"), csp);
  assert.equal(run("/dashboard").headers.get("Content-Security-Policy"), null, "other apps are unchanged");
});
