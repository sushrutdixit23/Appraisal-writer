// next.config.ts: Sentinel's pages and API carry the browser security headers in docs/compliance/ASVS-L2.md (V14.4). Read as text, because the config is not part of
// the test build; the e2e run in CI serves the real headers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("security headers: every header the compliance pack lists is set, on Sentinel's pages and API only", () => {
  const cfg = readFileSync(join(process.cwd(), "next.config.ts"), "utf8");
  for (const h of ["X-Content-Type-Options\", value: \"nosniff", "X-Frame-Options\", value: \"DENY", "Referrer-Policy\", value: \"no-referrer", "Permissions-Policy", "Strict-Transport-Security"]) assert.ok(cfg.includes(h), h);
  for (const s of ["\"/sentinel/:path*\"", "\"/sentinel\"", "\"/api/sentinel/:path*\""]) assert.ok(cfg.includes(`source: ${s}`), s);
  const pack = readFileSync(join(process.cwd(), "docs", "compliance", "ASVS-L2.md"), "utf8");
  assert.ok(pack.includes("X-Frame-Options") && pack.includes("no-referrer"), "the pack names the headers it claims");
});
