// Proof run for the Sentinel brand: site and app shots on desktop, phone, a cheap screen and with motion off,
// plus measured CPU time, JS heap and frame rate while the opening motion plays. Writes <out>/proof.json.
// node proof.cjs <outDir>   (site on :8099, app demo on :3100)
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd()] }));
const fs = require("fs");
const path = require("path");
const out = process.argv[2];
const A = "10000000-0000-4000-8000-000000000001";
const FRAMES = `window.__f=[];(function t(n){window.__f.push(n);if(window.__f.length<2000)requestAnimationFrame(t)})(performance.now());`;
const CHEAP = "html{filter:contrast(0.82) saturate(0.75) brightness(1.06)}";

async function measure(page, cdp, url, ms) {
  await cdp.send("Performance.enable");
  const before = await cdp.send("Performance.getMetrics");
  const t0 = Date.now();
  await page.goto(url, { waitUntil: "load", timeout: 180000 });
  await page.waitForTimeout(ms);
  const after = await cdp.send("Performance.getMetrics");
  const m = (r, k) => (r.metrics.find((x) => x.name === k) || {}).value || 0;
  const f = await page.evaluate(() => window.__f || []);
  const gaps = f.slice(1).map((v, i) => v - f[i]).filter((g) => g > 0);
  const span = f.length > 1 ? f[f.length - 1] - f[0] : 1;
  return {
    url, windowMs: Date.now() - t0,
    cpuMs: Math.round((m(after, "TaskDuration") - m(before, "TaskDuration")) * 1000),
    scriptMs: Math.round((m(after, "ScriptDuration") - m(before, "ScriptDuration")) * 1000),
    heapMB: +(m(after, "JSHeapUsedSize") / 1048576).toFixed(1),
    fpsAvg: +((f.length - 1) / (span / 1000)).toFixed(1),
    worstFrameMs: +Math.max(0, ...gaps).toFixed(1),
    framesOver20ms: gaps.filter((g) => g > 20).length,
  };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const report = { site: [], app: [] };
  const SITE = "http://localhost:8099/";
  const shots = [
    ["site-desktop", { viewport: { width: 1440, height: 900 } }, null],
    ["site-phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, null],
    ["site-desktop-cheap", { viewport: { width: 1440, height: 900 } }, CHEAP],
    ["site-phone-cheap", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, CHEAP],
    ["site-desktop-nomotion", { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, null],
    ["site-desktop-dark", { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }, null],
  ];
  for (const [name, opts, css] of shots) {
    const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(SITE, { waitUntil: "networkidle", timeout: 60000 });
    if (css) await page.addStyleTag({ content: css });
    if (name.includes("nomotion")) await page.waitForTimeout(150); else await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    if (name === "site-desktop" || name === "site-phone") {
      await page.locator("#walk").scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(out, `${name}-walk.png`) });
    }
    if (name === "site-desktop-nomotion") {
      // with motion off the page must already be final at once: no element still animating
      report.site.push({ check: "reduced motion: running animations right after load", value: await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length) });
    }
    await ctx.close();
  }
  // performance: site, normal and a 4x slower CPU (a cheap phone)
  for (const [label, rate, vp] of [["site desktop", 1, { width: 1440, height: 900 }], ["site phone, CPU 4x slower", 4, { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); await page.addInitScript(FRAMES);
    const cdp = await ctx.newCDPSession(page); if (rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    report.site.push({ label, ...(await measure(page, cdp, SITE, 3000)) });
    await ctx.close();
  }
  // OG image
  {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto("file://" + path.join(process.cwd(), "..", "shots-tool", "og.html"), { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(out, "og.png") });
    await page.close();
  }
  // app
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); await page.addInitScript(FRAMES);
  await page.goto("http://localhost:3100/demo-signin", { waitUntil: "networkidle", timeout: 180000 });
  await page.waitForURL(/\/sentinel\/projects/, { timeout: 180000 });
  const cdp = await ctx.newCDPSession(page);
  for (const [label, url] of [["app overview", `/sentinel/projects/${A}`], ["app statements", `/sentinel/statements?workspace=${A}`]]) {
    await page.goto("http://localhost:3100" + url, { waitUntil: "networkidle", timeout: 240000 }); // warm the dev compile first
    report.app.push({ label, ...(await measure(page, cdp, "http://localhost:3100" + url, 3000)) });
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  report.app.push({ label: "app statements, CPU 4x slower", ...(await measure(page, cdp, `http://localhost:3100/sentinel/statements?workspace=${A}`, 3000)) });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await page.goto(`http://localhost:3100/sentinel/statements?workspace=${A}`, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: CHEAP }); await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, "app-statements-cheap.png") });
  const rm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", storageState: await ctx.storageState() });
  const p2 = await rm.newPage();
  await p2.goto(`http://localhost:3100/sentinel/projects/${A}`, { waitUntil: "networkidle", timeout: 240000 });
  await p2.waitForTimeout(150);
  report.app.push({ check: "reduced motion: running animations on the app overview", value: await p2.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length) });
  await p2.screenshot({ path: path.join(out, "app-overview-nomotion.png") });
  fs.writeFileSync(path.join(out, "proof.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
