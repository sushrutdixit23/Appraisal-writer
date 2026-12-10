// Browser checks only: makes bseindia.com unreachable from the app server, whatever network it runs on.
//
// The "Import from BSE" check tests the honest failure path (BSE cannot be reached: say so, add nothing). It
// was written where bseindia.com is unreachable. On a GitHub runner the live site IS reachable, so the same check
// fetched a real filing and failed for an unrelated reason. Loaded into `next dev` with --require by
// scripts/e2e.mjs, this keeps the check about one thing on every machine. The fetch-from-BSE success path is
// covered against a fake BSE in tests/sentinel/route-annual-report.test.ts.

const realFetch = globalThis.fetch;
globalThis.fetch = async function offlineBseFetch(input, init) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
  let host = "";
  try { host = new URL(raw).hostname; } catch { /* not an absolute address: let the real fetch decide */ }
  if (host === "bseindia.com" || host.endsWith(".bseindia.com")) {
    throw new TypeError("fetch failed (bseindia.com is switched off for the browser checks)");
  }
  return realFetch(input, init);
};
