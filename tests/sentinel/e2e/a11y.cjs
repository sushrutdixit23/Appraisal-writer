// Accessibility check with axe-core (WCAG 2.0/2.1 A and AA rules) on every Sentinel page the crawl can reach, desktop width only.
// Reports violations; exits non-zero if any "serious" or "critical" one is found. Automated rules catch only part of what a person using
// a screen reader would meet, so a pass is not a claim of full accessibility.
//
//   npm run demo   (or the fake backend and dev server as in browser.cjs)
//   node tests/sentinel/e2e/a11y.cjs [--out a11y.json]
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const IDS = require(path.join(__dirname, "ids.json"));
const args = process.argv.slice(2);
const OUT = args.indexOf("--out") >= 0 ? args[args.indexOf("--out") + 1] : "";
const A = IDS.alpha;
const PAGES = [
  "/sentinel/projects", `/sentinel/projects/${A}`, `/sentinel/projects/${A}/import`, `/sentinel/projects/${A}/settings`,
  `/sentinel/statements?workspace=${A}`, `/sentinel/kpi?workspace=${A}`, `/sentinel/credit?workspace=${A}`, `/sentinel/analysis?workspace=${A}`, `/sentinel/covenants?workspace=${A}`,
  `/sentinel/reviews?workspace=${A}`, `/sentinel/export?workspace=${A}`, `/sentinel/add-period?workspace=${A}`, `/sentinel/data-entry?workspace=${A}`,
  "/sentinel/digest", "/sentinel/portfolio", "/sentinel/warning-list", "/sentinel/executive", "/sentinel/calendar", "/sentinel/calibration", "/sentinel/results", "/sentinel/new-project",
];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const now = Math.floor(Date.now() / 1000);
  const payload = { access_token: "tok-a", token_type: "bearer", expires_in: 31536000, expires_at: now + 31536000, refresh_token: "r-a", user: { id: IDS.A, aud: "authenticated", role: "authenticated", email: "a@example.com" } };
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch {} }, ["zyntask-engage-session", JSON.stringify(payload)]);
  const page = await ctx.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const axePath = require.resolve("axe-core/axe.min.js");
  const report = {};
  let serious = 0;
  for (const u of PAGES) {
    await page.goto(BASE + u, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500); // entrance animations blend colours mid-fade and give false contrast failures
    await page.addScriptTag({ path: axePath });
    const res = await page.evaluate(async () => {
      const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, exclude: [["nextjs-portal"]] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => ({ target: n.target.join(" "), html: n.html.slice(0, 140), why: (n.failureSummary || "").replace(/\s+/g, " ").slice(0, 220) })) }));
    });
    report[u] = res;
    const bad = res.filter((v) => v.impact === "serious" || v.impact === "critical");
    serious += bad.length;
    console.log(`${bad.length ? "FAIL" : "ok  "} ${u}  ${res.length ? res.map((v) => `${v.id}(${v.impact},${v.count})`).join(" ") : "no violations"}`);
    for (const v of bad) for (const n of v.sample) console.log(`     ${v.id}: ${n.html} -- ${n.why}`);
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  await browser.close();
  process.exit(serious ? 1 : 0);
})();
